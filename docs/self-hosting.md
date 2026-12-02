# Self-hosting Passwork Bridge

One Node process serves both the API and the built web app over plain HTTP; TLS is the job of a reverse proxy in front of it. `docker/compose.yaml` brings one: nginx, with a certificate from Let's Encrypt or one of your own.

Passwork runs the public service at https://bridge.passwork.pro. This page is for running your own copy. The published image is `passwork/bridge` on Docker Hub.

On a self-hosted copy leave `BRIDGE_OFFICIAL_INSTANCE` unset: privacy and responsible-use pages stay off, and the Mac download button points at the official site.

## Docker Compose

The image is the production build: the compiled server and the built site, on a base with no shell and no package manager (distroless Node 22 on Debian 13). It runs as uid 65532, and its code belongs to root, so the process cannot change it. It has no site name in it. Leave `BRIDGE_OFFICIAL_INSTANCE` unset on your copy. There is no development image; hot reload stays on the host ([development.md](development.md)).

`docker/compose.yaml` runs Bridge and, in front of it, nginx on ports 80 and 443; with Let's Encrypt a third container, `lego`, gets the certificate and renews it. The settings live in `docker/.env`, next to the Compose file, where Compose reads them: copy `docker/.env.example` and set `BRIDGE_DOMAIN` (several names are separated by commas). nginx answers for those names only: a request for any other name, or for the machine's address, has its connection closed, and over TLS the handshake is refused.

### With a certificate from Let's Encrypt

Point the domain's DNS record at the machine and open ports 80 and 443; Let's Encrypt checks the domain over port 80 (HTTP-01). Then, from a clone of this repository:

```sh
git clone https://github.com/passwork-europe/bridge.git bridge && cd bridge
cp docker/.env.example docker/.env      # set BRIDGE_DOMAIN; COMPOSE_PROFILES=letsencrypt is already there
docker compose -f docker/compose.yaml up -d --build
docker compose -f docker/compose.yaml logs -f lego nginx
```

Until there is a certificate nginx answers on port 80 only: the Let's Encrypt check, a redirect for pages and 403 for the API. Once lego has written the certificate, nginx says `HTTPS with /var/lib/lego/certificates/bridge.crt` within a minute. lego checks twice a day whether the certificate is due (Let's Encrypt says when, about a third of its life before it ends), and nginx takes a renewed one within a minute, without a restart. After a failed check lego tries again in 15 minutes (Let's Encrypt allows five failures for one name an hour); once DNS or the firewall is fixed, `docker compose -f docker/compose.yaml restart lego` tries at once. While you try things out, set `BRIDGE_ACME_SERVER=letsencrypt-staging`: its certificates are not trusted by browsers, and its limits are far higher. Switching back to `letsencrypt` gets a real certificate on the next run.

The account key and the certificates stay in the `passwork-bridge_lego` volume, readable by uid 101 only. If the volume is lost, lego registers again and gets a new certificate; Let's Encrypt issues at most five for the same names a week.

### With a certificate of your own

Remove `COMPOSE_PROFILES=letsencrypt` from `docker/.env` and put two files in `docker/tls/` (or the directory `BRIDGE_TLS_DIR` names, relative to `docker/`): `fullchain.pem`, the certificate followed by its intermediates, and `privkey.pem`, its key. nginx runs as uid 101 and must be able to read the key; as root on the host:

```sh
chgrp 101 docker/tls/privkey.pem && chmod 640 docker/tls/privkey.pem
docker compose -f docker/compose.yaml up -d --build
```

To renew, replace both files. Once a minute nginx compares them with the pair it serves, tests a new pair with `nginx -t` and reloads; a pair that does not load (a key of another certificate, say) is reported in its log and the previous one stays. A key it cannot read is reported too. Files of your own take precedence over a certificate from Let's Encrypt.

### Behind a proxy of your own

Run Bridge alone, with its port on `127.0.0.1` only (8080, or `BRIDGE_HOST_PORT`):

```sh
docker compose -f docker/compose.yaml -f docker/compose.own-proxy.yaml up -d bridge
```

A mapping of `0.0.0.0` would open the port on every interface, and Docker writes its own packet rules ahead of a host firewall. `docker/nginx/nginx.conf` and `docker/nginx/https.conf` are the configuration to start from: for nginx on the host, proxy to `127.0.0.1:8080` and give it your `server_name` and certificate paths. Whatever the proxy, it must keep buffering off for the event streams (Server-Sent Events), allow request bodies of 8 MB (files of up to 100 MB travel as encrypted chunks of 4 MiB) and keep the rules under "Behind the proxy" below.

The same limits without Compose:

```sh
docker run -d --name bridge --restart unless-stopped --init \
  --read-only --tmpfs /tmp:rw,noexec,nosuid,nodev,size=64m \
  --cap-drop ALL --security-opt no-new-privileges:true \
  --user 65532:65532 \
  --ulimit core=0 --memory 3g --memory-swap 3g --pids-limit 256 --cpus 1 \
  --log-opt max-size=10m --log-opt max-file=5 \
  -e BRIDGE_TRUST_PROXY=1 \
  -p 127.0.0.1:8080:8080 \
  passwork/bridge:X.Y.Z
```

### The published image

Instead of a build of your own, set `BRIDGE_VERSION=X.Y.Z` in `docker/.env` (as in the `vX.Y.Z` tags; pin it rather than `latest`, which changes under you on the next pull) and run:

```sh
docker compose -f docker/compose.yaml pull
docker compose -f docker/compose.yaml up -d --no-build
```

### Settings

`docker/.env` (all but `BRIDGE_DOMAIN` optional; `docker/.env.example` explains each):

- `BRIDGE_DOMAIN`: the names nginx answers for and Let's Encrypt certifies.
- `COMPOSE_PROFILES=letsencrypt`: start lego. Without it, nginx expects files of your own.
- `BRIDGE_ACME_EMAIL`: the contact of the Let's Encrypt account (it no longer sends expiry mail). `BRIDGE_ACME_SERVER`: `letsencrypt` by default, `letsencrypt-staging`, or the address of another ACME directory.
- `BRIDGE_TLS_DIR`: where `fullchain.pem` and `privkey.pem` of your own are (`./tls`, that is `docker/tls`).
- `BRIDGE_TLS_MIN_VERSION`: `1.3` by default, TLS 1.3 only; `1.2` also lets in clients without TLS 1.3.
- `BRIDGE_BEHIND_CLOUDFLARE`: off by default. `1` only when the DNS record is proxied by Cloudflare (see "Behind the proxy"); anything but `0` or `1` stops nginx.
- `BRIDGE_HTTP_PORT` and `BRIDGE_HTTPS_PORT`: the ports on the host, 80 and 443. Let's Encrypt checks port 80, and the redirect goes to 443; other ports only make sense when something forwards 80 and 443 to them.
- `BRIDGE_VERSION` (image tag), `BRIDGE_TRUST_PROXY` (1), `BRIDGE_MEMORY_LIMIT` (3g) and `BRIDGE_CPUS` (1) for the server; `BRIDGE_HOST_PORT` (8080) with `docker/compose.own-proxy.yaml`.

The server's own settings go under `environment:` in `docker/compose.yaml`. The server keeps ciphertext on the disk volume and in MongoDB, up to `BRIDGE_MAX_STORAGE_BYTES` (2 GiB by default): size the `blobs` volume for it. See "Storage" below. `docker/mongo.keyfile`, `docker/mongo.admin.password` and `docker/mongo.bridge.password` are required (Docker secrets).

### What each container may do

- `bridge`: uid 65532, no shell, no capabilities, a read-only file system but for the `blobs` volume (`/tmp` in memory, not executable), no new privileges, no core file, no swap, 256 processes and one core. No port on the host: nginx reaches it over the Compose network.
- `mongo`: uid 999, group 65532, no capabilities, read-only but for the `mongo-data` volume and `/tmp`, authentication, no port on the host, 1 GB (the cache is 0.5 GB).
- `nginx`: the official image of nginx's stable branch (`nginx:1.30.8-alpine-slim`), run as its unprivileged user 101 with the configuration in `docker/nginx`, which writes only to `/tmp`; the certificate and the Let's Encrypt volumes are mounted read-only. The same limits otherwise: no capabilities, read-only, 64 processes, 256 MB.
- `lego` (Let's Encrypt only): uid 101, no capabilities, read-only but for its two volumes, 128 MB.
- `acme-init` (Let's Encrypt only): runs once before lego and hands the two volumes to uid 101. It is the only container that starts as root, with the single capability `CHOWN` and no network.

Every image is pinned by digest, and Dependabot proposes new digests (`.github/dependabot.yml`). `sh docker/check-image.sh <image>` is what the pipeline runs on every Bridge image before it is pushed: hadolint on the Dockerfile, a start with these limits until the container reports healthy, a check of the user, the shell and the owner of the code, a check that the filesystem contains no git repository, and a Trivy scan that fails on a high or critical flaw with a fix and on any secret. It needs Docker and pulls the hadolint and Trivy images.

Update: `git pull && docker compose -f docker/compose.yaml up -d --build`, or the two commands above with the new `BRIDGE_VERSION`. A restart of `bridge` or of `mongo` keeps open bridges (streams reconnect); the first start with MongoDB begins empty. There is no copy of records out of an older Redis.

## Memory, core files and swap

`docker/compose.yaml` gives the `bridge` container `ulimits: core: 0` (no core file) and a memory limit that equals its swap limit (no swap): 3 GiB by default. The server holds only ciphertext and token hashes, so the risk is small, and the measure costs nothing. `BRIDGE_MEMORY_LIMIT` in `docker/.env` changes the limit (1 GiB by default: the process holds Node and the chunks of the requests in flight, 4 MiB each, not the files). A process that reaches the limit is killed by the kernel, and with MongoDB and the disk that no longer takes a bridge with it. The `docker run` line above sets the same limit. Check on the host with `cat /proc/$(pgrep -f server/dist/main.js)/limits` (`Max core file size 0`).

Do not start Node with `--abort-on-uncaught-exception` (it writes a core file on a crash) and do not put it in `NODE_OPTIONS`; nothing in this repository does.

## Behind the proxy

The nginx of `docker/compose.yaml` (`docker/nginx`) follows these rules; keep them if you write a configuration of your own.

- TLS: 1.3 only by default; with `BRIDGE_TLS_MIN_VERSION=1.2`, TLS 1.2 with suites that have forward secrecy and authenticated encryption only (ECDHE with AES-GCM or ChaCha20-Poly1305). The key exchange offers the post-quantum hybrid X25519MLKEM768 first, then X25519, P-256 and P-384. No session tickets, no 0-RTT data. A handshake for a name that is not in `BRIDGE_DOMAIN`, or with no name, is refused; a request for another `Host` over an accepted connection gets 421.
- On port 80 pages are redirected to HTTPS and `/api/` is answered with 403, so a client that calls the API over plain HTTP fails loudly instead of leaking its token on every call. Only the Let's Encrypt check is served there, and only for a token name.
- Requests: only `GET`, `HEAD`, `POST`, `PUT`, `DELETE` and `OPTIONS` reach the server (405 otherwise). Bodies are capped at 1 MiB, 8 MiB for file chunks; if you raise `BRIDGE_MAX_BODY_BYTES` above 960 KiB, raise `client_max_body_size` in `docker/nginx/nginx.conf` with it. A client that sends its headers or body slowly is cut off after 10 seconds. Per client address nginx allows 20 requests a second with bursts of 100 and 128 requests open at once, and answers 429 beyond that; the server's own, stricter limits come after. Behind a CDN other than Cloudflare every visitor shares the CDN's addresses, so these limits would apply to all of them together.
- nginx does not name its version (`server_tokens off`), and its own errors (405, 413, 421, 429 and the rest) have an empty body. Bodies stream to the server and responses stay in memory, so nothing a client sends is written to disk. The event streams turn buffering off themselves (`X-Accel-Buffering: no`) and send a comment every 25 seconds, so nginx's 60-second timeouts never close them.
- Set `BRIDGE_TRUST_PROXY` to the number of proxies in front of the server: `1` for nginx on the same machine (as in `docker/compose.yaml`), `0` when you reach the published port directly, `2` if a CDN or load balancer sits before nginx and nginx does not take the client's address from it. Rate limits and **Nearby** go by the client address this yields: Nearby shows each other the devices behind the same address, so with the wrong number every visitor would land in one group (the proxy's address) or a client could pick its group by sending its own `X-Forwarded-For`. The server only believes that many hops, whatever the client adds.
- Cloudflare: when the domain's DNS record is proxied by Cloudflare, nginx takes the client's address from `CF-Connecting-IP`, but only on a connection from Cloudflare's published ranges (`set_real_ip_from` plus `real_ip_header`); a request from anywhere else keeps its socket address, whatever header it sends. `BRIDGE_TRUST_PROXY` stays `1`. In `docker/compose.yaml` this is `BRIDGE_BEHIND_CLOUDFLARE=1` (`docker/nginx/cloudflare.conf`). Keep the ranges current: https://www.cloudflare.com/ips/.
- The access log prints the path without its query (`$logged_uri`) and no line carries a bridge id, a connect session or a Nearby offer id.
- Upgrading across a new version of the data format ([format.md](format.md), version 3 today): a page or app of one version cannot open or make a bridge on a server of the other, and a reader refuses data of another version, saying it was made by a different version of Bridge. Ship the apps first, then the server; the first start with MongoDB begins empty, and later restarts keep open bridges.
- Every open Bridge page keeps one event stream for Nearby (`/api/nearby`), and a page with a bridge open keeps a second one; give the proxy enough connections for that (`worker_connections 4096` in `docker/nginx/nginx.conf`). A proxy of your own must not buffer the event streams and must keep them open longer than the 25 seconds between the server's comments.
- The app sets its own CSP (`default-src 'self'`); do not add a conflicting one. The server sends `Strict-Transport-Security` for two years on requests that reach it as HTTPS (directly, or as `X-Forwarded-Proto` from a proxy it trusts through `BRIDGE_TRUST_PROXY`), so a platform that cannot add headers, such as App Platform, still has it. The nginx of `docker/compose.yaml` sends the same header itself and hides the server's copy; a proxy of your own should do one or the other, not both.
- If the web app is served from another host, set `BRIDGE_CORS_ORIGINS=https://app.example.com`.
- The native apps (apps/apple) call the API from their own origin, which is always allowed. For their links to open in the app rather than the browser the server publishes the official app (`7FYJ4A5FZ7.com.passwork.bridge`) by default; a build of your own needs `BRIDGE_APPLE_APP_IDS=TEAMID.your.bundle.id` (comma-separated for several apps), and an empty value publishes none (set it by hand if your deployment skips empty settings). The file is `/.well-known/apple-app-site-association`, which Apple fetches over HTTPS when the app is installed.
- Push notifications to the native apps (a secret opened, someone joined a chat, a new message, an offer nearby; never their content) need an APNs key: in Apple Developer → Certificates, Identifiers & Profiles → Keys, create a key with Apple Push Notifications service, download the `.p8` file once, and note its Key ID and the Team ID. Give the server `BRIDGE_APNS_KEY_FILE=/run/apns/apns.p8` (or the key's text in `BRIDGE_APNS_KEY`, line breaks as `\n`; write it to that file yourself), `BRIDGE_APNS_KEY_ID` and `BRIDGE_APNS_TEAM_ID`; `BRIDGE_APNS_TOPIC` is the app's bundle id (`com.passwork.bridge` by default). Mount the directory that holds the file, not the MongoDB secrets: `./apns:/run/apns:ro`, the file mode 0640 and group 65532. One key serves the development and production services. Without these the server sends nothing and everything else works as before.
- Any site may embed Bridge (`<iframe src="https://<bridge>/embed">` with `/embed.js`, see For developers); the default `*` exists so that the snippet works out of the box. A production server should name the sites it serves: `BRIDGE_EMBED_ORIGINS=https://a.example,https://b.example`; `none` forbids framing. Only the tool is frameable: inside a frame a created bridge is shown as a link to copy or to open in its own tab, never as the owner's page, so a site cannot overlay buttons that delete a bridge or hand a key over. If nginx adds its own `X-Frame-Options`, remove it, or the embed will not load.

## Storage

Bridges, connect sessions and uploads in progress are records in **MongoDB**; the chunks of files are on a **disk** volume or in **S3** ([ADR 0007](decisions/0007-mongodb-storage.md)). A restart of Bridge or of MongoDB keeps every bridge that has not expired or been deleted. `docker/compose.yaml` starts both. Every write waits for `w: 'majority'` and the journal (`j: true`), and reads come from the primary, so a view that was spent stays spent and a bridge that was deleted stays deleted.

Event streams, presence and Nearby stay in the process ([ADR 0002](decisions/0002-in-process-realtime.md)). **Run exactly one instance** of the server: a shared MongoDB and S3 make the records and the files shareable, not the streams, so several instances behind one address would miss each other's events. A restart closes every stream, and pages reconnect; an event sent while a page was away can be missed until the page loads the bridge again.

Settings (all in the environment of the `bridge` container):

| Variable | Default | |
|---|---|---|
| `BRIDGE_MONGO_URL` | unset | `mongodb://host:27017` or `mongodb+srv://…`. Unset: everything is in the memory of the process and a restart drops it (development, a trial run); the server logs a warning. A password in the URL is accepted and is not logged; prefer the password file |
| `BRIDGE_MONGO_USERNAME` | unset | The user Bridge connects as. Compose sets `bridge` |
| `BRIDGE_MONGO_PASSWORD` or `BRIDGE_MONGO_PASSWORD_FILE` | | That user's password, or the path of a file holding it. Compose mounts `docker/mongo.bridge.password` as a secret. On Linux that file is owner root, group 65532, mode 0640 |
| `BRIDGE_MONGO_DATABASE` | `bridge` | The database. Collections have fixed names inside it |
| `BRIDGE_MONGO_TLS_CA_FILE` | unset | CA bundle. Set it, and `tls=true` on the URL, when MongoDB is on another machine |
| `BRIDGE_MAX_BRIDGE_TEXT_BYTES` | 64 MiB | Ciphertext of texts one bridge may hold |
| `BRIDGE_MAX_RECORD_BYTES` | 256 MiB | Ciphertext of texts over all bridges. `BRIDGE_MAX_REDIS_BYTES` is the old name and stops the server |
| `BRIDGE_BLOB_STORE` | `disk` | `disk` or `s3` |
| `BRIDGE_BLOB_DIR` | `/var/lib/bridge/blobs` | The directory for chunks (disk). It must be readable by the service user only (mode 0700): the server refuses to start otherwise |
| `BRIDGE_S3_BUCKET`, `BRIDGE_S3_PREFIX`, `BRIDGE_S3_REGION`, `BRIDGE_S3_ENDPOINT`, `BRIDGE_S3_FORCE_PATH_STYLE` | | The bucket and an optional key prefix (`bridge/`), the region (`us-east-1`), the endpoint of a compatible store (MinIO, a platform's S3) and `1` for path-style addresses. Credentials are `BRIDGE_S3_ACCESS_KEY_ID` with `BRIDGE_S3_SECRET_ACCESS_KEY` or `BRIDGE_S3_SECRET_ACCESS_KEY_FILE`, or, when those are unset, the standard `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` or the platform's role: never in the image |

`BRIDGE_BLOB_*`, `BRIDGE_S3_*` and `BRIDGE_MONGO_*` other than the URL, without `BRIDGE_MONGO_URL`, stop the server: files are kept outside the process only together with the records that name them. Any variable whose name starts with `BRIDGE_REDIS_` stops the server as well. Redis is not a store anymore, and falling through to memory would drop every bridge on the next restart.

**There is no fallback.** When MongoDB cannot be reached the server does not start, and a running one answers `503` and `/api/health` reports `{ "ok": false }` until MongoDB answers again. It never serves an empty store in its place. Put `/api/health` where a PaaS asks for a health check. The server also refuses to start unless MongoDB is a replica set of version 7 or newer and a probe write with `w: 'majority', j: true` is acknowledged.

**MongoDB.** The Compose service runs MongoDB 8 (`mongo:8.0`, pinned by digest) as uid 999 and group 65532. It is a one-node replica set with authentication, the journal on, server-side JavaScript off, slow command logging silenced, and a WiredTiger cache of 0.5 GB under a 1 GB limit. The key file is a Docker secret, copied at start to mode 0400 on a memory disk, because a bind mount keeps the mode of the host file. Two users: `admin` (the password in `docker/mongo.admin.password`, used to create the database and to apply a new bridge password) and `bridge` (`readWrite` on the database `bridge` only, the password in `docker/mongo.bridge.password`). Bridge connects as `bridge` and is not given the key file or the admin password. On Linux, Compose mounts each secret with the host file's owner and mode, so the owners have to be the users inside the containers (a numeric id needs no name in `/etc/group`):

```
openssl rand -base64 128 > docker/mongo.keyfile
openssl rand -base64 32 > docker/mongo.admin.password
openssl rand -base64 32 > docker/mongo.bridge.password
sudo chown 999:0 docker/mongo.keyfile docker/mongo.admin.password
sudo chmod 400 docker/mongo.keyfile docker/mongo.admin.password
sudo chown 0:65532 docker/mongo.bridge.password
sudo chmod 640 docker/mongo.bridge.password
```

MongoDB sits only on the internal Compose network `store` (nginx cannot reach it) and publishes no port. The health check and the entrypoint read passwords from the secret files inside `mongosh`, so they are not on the command line, not in `docker inspect`, and not in `mongod`'s environment. It is healthy only when the replica set has a primary. MongoDB on another machine needs TLS (`tls=true` on `BRIDGE_MONGO_URL`, and `BRIDGE_MONGO_TLS_CA_FILE`) and a network only Bridge can reach. A user created in `admin` needs `authSource=admin` on the URL. Inside Compose, TLS is not used.

**Rotating passwords.** The `bridge` password: write the new password into `docker/mongo.bridge.password` (same owner and mode), then restart `mongo` and `bridge` (`docker compose restart mongo bridge`). The entrypoint sets the user's password from that file on start, and the health check and Bridge read the same file. The `admin` password is the one the entrypoint signs in with, so replacing the file alone locks it out. Change it in MongoDB first, while the file still holds the current password, with a `mongosh` script that reads the old and new passwords from files (`fs.readFileSync`) and calls `updateUser` — not from the command line or the environment — then write the new password into `docker/mongo.admin.password` and restart `mongo`. The key file is not a password: stop MongoDB, replace `docker/mongo.keyfile` (owner 999, mode 0400), and start it. A one-node set has no other member to agree with. The production deploy (`internal/deploy/server`) keeps the same three files under `secrets/`, that directory mode 0711 and owned by root so it can be traversed but not listed, and the APNs key under `apns/` rather than beside them.

A full disk is answered `storage_full`, the same as a full byte budget. Messages are stored as their own documents so none of them approaches MongoDB's 16 MiB limit.

**DigitalOcean App Platform.** [`.do/deploy.template.yaml`](../.do/deploy.template.yaml) is the spec behind the Deploy to DigitalOcean button in the README. The button runs `passwork/bridge:latest` from Docker Hub and does not clone the repository. It runs one instance (`instance_count` stays 1: rate limits and Nearby are in the process) and sets `BRIDGE_TRUST_PROXY=1`, because App Platform terminates HTTPS. The form asks for `BRIDGE_MONGO_URL`, `BRIDGE_MONGO_USERNAME`, `BRIDGE_MONGO_PASSWORD`, and for S3 the bucket, endpoint, region and keys (`BRIDGE_BLOB_STORE` is `s3`). Create a Managed MongoDB 8 cluster before you click: a dev database is PostgreSQL only, and the button cannot create or attach a managed database. One node is a replica set and is enough to try; use three before real users. Keep `tls=true` and `authSource=admin` on the URL. `BRIDGE_MONGO_DATABASE` defaults to `bridge`, so records do not land in `admin`. A `readWrite` user on that database is the right account; the provider's admin user also works and can do more than Bridge needs. After the app exists, limit the cluster's trusted sources to it. An empty list is open to the internet. Create the bucket before you click: private, versioning off, endpoint `https://<region>.digitaloceanspaces.com`. The key needs `GetObject`, `PutObject`, `DeleteObject` and `ListBucket` on that bucket (see "S3" below). The container disk is wiped on every deploy. Do not turn on point-in-time recovery: its window is seven days, which is longer than a bridge lives. See "Backups" below.

**Disk.** The `blobs` volume is mounted at `/var/lib/bridge/blobs`, owned by 65532 and closed to everybody else; the container stays read-only apart from it and `/tmp`. Size it for `BRIDGE_MAX_STORAGE_BYTES` (2 GiB by default) and a little more. The disk has no lifecycle rule: the sweep, every 30 seconds and at start, is the backstop for objects whose record is gone.

**S3.** For a platform whose disk is ephemeral, or more than one machine, set `BRIDGE_BLOB_STORE=s3` and the `BRIDGE_S3_*` settings. The bucket needs no versioning (versioning keeps ciphertext after a delete) and no public access. Add a lifecycle rule on the prefix that expires objects one day after `BRIDGE_MAX_TTL_SECONDS` (4 days with the default) as a backstop when the sweep cannot run; the sweep itself keeps the hour for an abandoned upload. The IAM policy needs `GetObject`, `PutObject`, `DeleteObject` and `ListBucket` on the prefix.

**Deleting.** A bridge, a message, an expired bridge and an abandoned upload delete their records and their objects. If an object cannot be deleted (the bucket is away), the prefix stays in MongoDB and the sweep, every 30 seconds, tries again. Before the first request after a start, the server sweeps, retries that list and deletes the objects whose bridge has no record and whose newest object is older than the longest bridge life plus an hour. The same orphan pass runs on the 30 second sweep. A TTL index removes a bridge or a session document an hour after it was due, and does not touch files or the byte ledger; the next sweep puts the counters back and deletes the files. Nothing is kept longer than `BRIDGE_MAX_TTL_SECONDS` plus that hour, plus the time until the next sweep.

**Backups.** A backup or a restore to a point in time is a step backwards: views that were spent are open again, and bridges that were deleted come back. Do not restore a production database from a backup. Start from an empty MongoDB and an empty blob store. Do not keep a backup of the ciphertext longer than a bridge lives unless you have decided to. That includes a provider's point-in-time window of seven days.

**Install id.** MongoDB and the blob store each keep one id (a document, and `meta/install` on the disk or in the bucket). The first start writes the same id to both when both are empty. When only one has an id and neither holds a bridge (a first start cut short), the other gets the same id. If they differ, or one side holds bridges and the other has no id, the server stops and deletes nothing: that is what a replaced volume looks like. Records cannot be rebuilt from the files. To start again, remove the MongoDB data and the blob data (including `meta/install`) together, and start empty.

**Switching on.** There is no migration of records, from memory or from Redis. The deploy that sets `BRIDGE_MONGO_URL` starts empty, and is the last restart that deletes bridges.

## Security headers

Every response carries `X-Content-Type-Options`, `X-Frame-Options` (the embed excepted), `Referrer-Policy: no-referrer`, `Permissions-Policy` and a Content-Security-Policy; the pages carry `Cross-Origin-Opener-Policy: same-origin` (not `/embed`, which lives in other sites' frames), and the API, its chunks and its event streams `Cross-Origin-Resource-Policy: same-origin`. Styles come from the site's own files; only the `style` attribute may be inline. `frame-src` allows only `https://www.google.com`, for the Google map a person shows inside a shared place; the frame is created only on their press. `Content-Security-Policy-Report-Only: require-trusted-types-for 'script'; trusted-types 'none'` is sent as well: a violation shows in the browser's console and in the server's log (both policies name `/api/csp-report`, see docs/api.md; look for `content policy violation`) and nothing is blocked. When the console and the log stay quiet in every flow (`web/e2e` checks the main ones), move the directive into the enforcing policy. The policy also says `object-src 'none'` and `base-uri 'none'`. Your reverse proxy must not remove or replace these headers; the nginx of `docker/compose.yaml` passes them through.

## Logs

What is logged, where it is kept and for how long is listed in [asvs.md](asvs.md), "Logs". An error nothing caught is written to the log before the process stops for its supervisor to start it again, and a promise nobody awaited is logged without stopping it (`server/src/lastResort.ts`).

Requests are logged at `BRIDGE_LOG_LEVEL` (`info` by default) as pino JSON. URLs are written without their query string, so nothing a page says about itself reaches the server's log (tokens are not in URLs at all: the event streams read them from the Authorization header); bodies are never logged. The proxy's access log is the other place a query string could land: the nginx of `docker/compose.yaml` logs every request with a format that leaves the arguments out — keep that if you write your own.

## Health and monitoring

`GET /api/health` returns `{ ok: true }`; the Docker image has a HEALTHCHECK on it. Counts of bridges and sessions are not exposed.

## Checks before a release

```sh
npm run check                 # lint, types, unit tests with coverage thresholds
npm run build && npm run e2e  # (in Pipelines: one step per project) Playwright on desktop, tablet, phone (+ axe)
```
