# Install Bridge on App Platform with doctl

Instructions for an agent. Install Passwork Bridge on the DigitalOcean team of the person you are talking to. Ask every question in [Ask first](#ask-first) and wait for the answers before you create, change, or delete anything. Then follow [Install](#install). The button spec in [deploy.template.yaml](deploy.template.yaml) is the shape of the app; this file is how you fill it in.

The app runs the published image `passwork/bridge:latest` from Docker Hub. It does not build this repository. App Platform terminates HTTPS and talks to the container on port 8080. One instance only: rate limits and Nearby live in the process.

## Rules

- Confirm the team with `doctl account get` before the first create. A token belongs to one team.
- `instance_count` stays `1`.
- Do not set `BRIDGE_OFFICIAL_INSTANCE`. That switch presents the site as operated by Passwork.
- The app connects as a user with `readWrite` on the database `bridge` only. `doadmin` stays out of the app spec. `doctl databases create` prints the admin password; do not repeat it, do not write it into the spec, and do not commit it.
- A database with no trusted sources is open to the internet. After the cluster exists, the only rule is `ip_addr:127.0.0.1` until the app id exists, then the only rule is `app:<app-id>`. Do not add a VPC, a tag, or `0.0.0.0/0`. The public hostname cannot be turned off; the trusted-source list is what closes it.
- Do not turn on point-in-time recovery. Its window is longer than a bridge lives, and a restore brings back spent views and deleted bridges.
- Do not attach the cluster as an App Platform database component. The app uses `BRIDGE_MONGO_*` and the cluster's private hostname.
- Passwords, the Spaces secret, and the admin URI are written only into a temporary spec outside the repository, mode `0600`. Delete that file when the app exists. Do not print them in the conversation, the shell trace, or a commit. Do not run `doctl` with `--trace` or `--verbose` while a token or a password is in the command.
- `doctl auth token` prints the API token. Use it only inside a request header, then `unset` it.

## Ask first

Ask these together, in one message. Offer the choices you actually listed from the account. Do not pick a region, a size, or a name on your own.

1. **Team.** Run `doctl account get` and `doctl auth list`. If this is not the team they mean, stop and ask them to `doctl auth switch`.
2. **Region.** Run `doctl databases options regions --engine mongodb`. App Platform's region slug is that datacenter without the trailing digit (`fra1` is `fra`, `nyc1` is `nyc`). Spaces uses the numbered datacenter. Offer only regions that appear in the command. The app, the cluster, and the bucket are created in that one place.
3. **VPC.** Run `doctl vpcs list`. Ask which VPC only when the chosen region has more than one. Otherwise use the region's default.
4. **Records.** A Managed MongoDB 8 cluster keeps bridges across deploys. Without it, bridges live in the process and the next deploy drops them. Ask which of the two they want. A dev database on the App Platform form cannot be MongoDB; `doctl` creates the cluster itself.
5. **Cluster shape**, only if they want records kept. Run `doctl databases options slugs --engine mongodb` and `doctl databases options versions --engine mongodb`. Use version `8` when it is listed; the server refuses a database older than 7. Ask how many nodes, `1` or `3`: one node is a replica set and is enough to try; use three before other people depend on it. Ask the node size. `db-s-1vcpu-2gb` is the size to offer first when it is in the list.
6. **Files.** On App Platform the container disk is wiped on every deploy, so a durable install keeps file chunks in Spaces. Spaces is used whenever they chose MongoDB. A memory-only trial has neither a cluster nor a bucket: any `BRIDGE_MONGO_*` other than an empty URL, or any `BRIDGE_BLOB_*` or `BRIDGE_S3_*`, stops the server.
7. **App size.** Run `doctl apps tier instance-size list`. Ask which slug. `apps-s-1vcpu-1gb` is enough to try. `apps-s-2vcpu-4gb` is the size to offer when they expect other people's traffic.
8. **Names.** App name, cluster name, and bucket name. The database inside the cluster is `bridge`. The bucket name has to be free in that region.
9. **Project.** Run `doctl projects list`. Ask which project when there is more than one.
10. **Hostname.** Optional. Ask whether to attach a domain after `/api/health` is ok. When the DNS is on Cloudflare, the record stays DNS only: the app believes one proxy hop (`BRIDGE_TRUST_PROXY=1`), and a proxied record would make every visitor look like that proxy. Nearby and the rate limit would then treat them as one client, and App Platform could not issue the certificate.

Repeat a question you cannot answer from their reply. Do not start [Install](#install) with a guess.

## Install

### Trial, records in memory

Skip the cluster and the bucket. Write a spec whose `envs` are only `BRIDGE_TRUST_PROXY=1`, `BRIDGE_CLIENT_IP_HEADER=do-connecting-ip` and `BRIDGE_PORT=8080`, then create the app as in [App](#app). Tell them a deploy drops every bridge.

### Cluster

```sh
doctl databases create "$CLUSTER_NAME" \
  --engine mongodb \
  --version 8 \
  --region "$DB_REGION" \
  --size "$DB_SIZE" \
  --num-nodes "$DB_NODES" \
  --private-network-uuid "$VPC_UUID" \
  --wait
```

Omit `--private-network-uuid` when they are using the region's default VPC. Read the cluster id from `doctl databases list`. The admin password in the create output is not a setting.

Close the cluster before you do anything else:

```sh
doctl databases firewalls replace "$CLUSTER_ID" --rule ip_addr:127.0.0.1
```

If that flag is rejected, use the flag name printed by `doctl databases firewalls replace --help`. An empty rule list is not a closed cluster.

```sh
doctl databases db create "$CLUSTER_ID" bridge
```

`doctl databases user create` cannot limit a MongoDB user to one database. Create `bridge` with `readWrite` on `bridge` only:

```sh
DIGITALOCEAN_TOKEN=$(doctl auth token)
curl -sS -X POST \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $DIGITALOCEAN_TOKEN" \
  -d '{"name":"bridge","settings":{"mongo_user_settings":{"databases":["bridge"],"role":"readWrite"}}}' \
  "https://api.digitalocean.com/v2/databases/${CLUSTER_ID}/users" \
  -o "$TMP/mongo-user.json"
unset DIGITALOCEAN_TOKEN
```

The password is `user.password` in that file. A MongoDB user's role cannot be changed later; a wrong role means delete the user and create it again.

```sh
doctl databases connection "$CLUSTER_ID" --private -o json > "$TMP/mongo-conn.json"
```

Build `BRIDGE_MONGO_URL` from the private host only, with no username and no password in the URL:

```text
mongodb+srv://<private-host>/bridge?authSource=admin&tls=true
```

Keep a `replicaSet` parameter when the private connection details include one. Do not set `BRIDGE_MONGO_TLS_CA_FILE`: the platform certificate is in the public trust store. Managed MongoDB rejects a plaintext connection.

### Bucket

`doctl spaces` manages keys, not buckets. Create a short-lived key, make the bucket with it, then replace it with a key for that bucket.

```sh
doctl spaces keys create "$BUCKET-bootstrap" --grants 'bucket=;permission=fullaccess' -o json > "$TMP/spaces-bootstrap.json"
```

With the AWS CLI, against `https://<DB_REGION>.digitaloceanspaces.com`:

```sh
aws s3api create-bucket \
  --bucket "$BUCKET" \
  --acl private \
  --region "$DB_REGION" \
  --endpoint-url "https://${DB_REGION}.digitaloceanspaces.com" \
  --create-bucket-configuration "LocationConstraint=${DB_REGION}"
```

For `us-east-1`, omit `--create-bucket-configuration`. Leave versioning off. `PutPublicAccessBlock` returns `NotImplemented` on Spaces; the private ACL is the control, and that error does not fail the install.

Expire ciphertext one day after the longest bridge life (4 days at the default `BRIDGE_MAX_TTL_SECONDS`) and abort an unfinished upload after a day. The prefix is `bridges/` only. An empty prefix also deletes `meta/install`, and the next start then refuses because that marker and the MongoDB marker no longer match.

```sh
aws s3api put-bucket-lifecycle-configuration \
  --bucket "$BUCKET" \
  --endpoint-url "https://${DB_REGION}.digitaloceanspaces.com" \
  --lifecycle-configuration '{
    "Rules": [{
      "ID": "expire-ciphertext",
      "Status": "Enabled",
      "Filter": {"Prefix": "bridges/"},
      "Expiration": {"Days": 4},
      "AbortIncompleteMultipartUpload": {"DaysAfterInitiation": 1}
    }]
  }'
```

```sh
doctl spaces keys create "$BUCKET" --grants "bucket=${BUCKET};permission=readwrite" -o json > "$TMP/spaces-key.json"
doctl spaces keys delete "$BOOTSTRAP_ACCESS_KEY_ID"
```

The argument is the access key id from `$TMP/spaces-bootstrap.json`, not the key's name. There is no `--force`. Do not finish while `doctl spaces keys list` still shows the bootstrap key.

`BRIDGE_S3_ENDPOINT` is `https://<DB_REGION>.digitaloceanspaces.com` and `BRIDGE_S3_REGION` is `<DB_REGION>`. Leave `BRIDGE_S3_FORCE_PATH_STYLE` unset.

### App

Write the spec outside the repository, mode `0600`. Take the service from [deploy.template.yaml](deploy.template.yaml): the Docker Hub image `passwork/bridge:latest`, `http_port: 8080`, `instance_count: 1`, their `instance_size_slug`, and the same health check. Set `region` to the App Platform slug. Set `name` to the app name they chose.

For a durable install the runtime env is:

| Key | Value |
|---|---|
| `BRIDGE_TRUST_PROXY` | `1` |
| `BRIDGE_CLIENT_IP_HEADER` | `do-connecting-ip` |
| `BRIDGE_PORT` | `8080` |
| `BRIDGE_MONGO_URL` | the private URL, `SECRET` |
| `BRIDGE_MONGO_USERNAME` | `bridge` |
| `BRIDGE_MONGO_PASSWORD` | the `bridge` user's password, `SECRET` |
| `BRIDGE_MONGO_DATABASE` | `bridge` |
| `BRIDGE_BLOB_STORE` | `s3` |
| `BRIDGE_S3_BUCKET` | the bucket |
| `BRIDGE_S3_ENDPOINT` | `https://<DB_REGION>.digitaloceanspaces.com` |
| `BRIDGE_S3_REGION` | `<DB_REGION>` |
| `BRIDGE_S3_ACCESS_KEY_ID` | the scoped key, `SECRET` |
| `BRIDGE_S3_SECRET_ACCESS_KEY` | the scoped secret, `SECRET` |

```sh
doctl apps create --spec "$TMP/app.yaml" --project-id "$PROJECT_ID" --wait
```

Omit `--project-id` when they kept the default project. Read the app id from `doctl apps list`.

```sh
doctl databases firewalls replace "$CLUSTER_ID" --rule "app:${APP_ID}"
doctl databases firewalls list "$CLUSTER_ID"
```

The list shows that one app and nothing else. Delete `$TMP`, including the spec, the user file, the connection file, and both key files.

`https://<ingress>/api/health` answers `{"ok":true}` when the deployment is active. `503` means the cluster did not answer; check the private URL, `tls=true`, `authSource=admin`, and the firewall rule. Do not open the firewall to find out.

### Hostname

After health is ok, add the domain they asked for to `domains` in the spec and run `doctl apps update`. Read `doctl apps update --help` for the wait flag. Tell them the CNAME App Platform prints. On Cloudflare the cloud stays grey.

A later `passwork/bridge:latest` is not pulled on its own. Roll it out with `doctl apps create-deployment "$APP_ID" --force-rebuild --wait`.

## Report

Tell them the ingress URL, the app name, the region, whether records are in MongoDB or in memory, and the health result. Leave out passwords, keys, the admin URI, and the token.
