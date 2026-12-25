# Security policy

Bridge moves passwords and files, so a report about a weakness is welcome and taken seriously. This page says how to report a vulnerability, what is in scope, what Bridge promises, how its dependencies are kept up to date and which versions receive fixes.

## Reporting a vulnerability

Write to **support@passwork.pro**, or use [GitHub private vulnerability reporting](https://github.com/passwork-europe/bridge/security/advisories/new) on this repository. Please do not open a public issue for a security problem.

Include in the report:

- what you found;
- the steps to reproduce it;
- the version (shown on the site and in `package.json`);
- what an attacker gains.

Never send real secrets; a test bridge is enough.

What to expect:

- an answer within 5 working days;
- a fix or a plan for it, and the date we expect to publish it;
- credit in the changelog if you want it.

Please give us a reasonable time to fix the problem before you publish details, and do not read or change data of other people while testing.

## Scope

In scope:

| Part | Where |
|---|---|
| The server | `server/` |
| The web client | `web/` |
| The Apple apps | `apps/apple/` |
| The command-line client | `cli/`, the `passwork-bridge` package |
| The deployment files | `docker/` |
| The public site | <https://bridge.passwork.pro> |

Out of scope:

- denial of service by sheer volume;
- social engineering;
- findings that need a changed browser or device that the attacker already controls.

## What Bridge promises

- **The server never sees the key or the plaintext.** The link key sits in the share link after `#`, and a browser does not send that part. The server stores ciphertext. The keys that seal a text or a file are derived from that link key on the device.
- **What a server that behaves badly can still do:** deny service, or, when two devices are paired by a connect code or Nearby, try to put itself in between. The limits are described under "Trust" in [the API reference](api.md#trust) and in [the post-quantum key exchange](post-quantum.md).
- **The cryptography in use** is listed in [the encryption notice](encryption.md).

## Dependencies

### Audits in the pipeline

- The pipeline runs `npm audit` on the production dependencies in every run and fails on a high or critical advisory, so such a release does not ship.
- The command-line client's runtime dependencies (`cryptography` and what it pulls in) go through `pip-audit` in every GitHub run, which fails on any known advisory.

### Time to a fixed release

Counted from the day an advisory that affects Bridge is published:

| Advisory | Time to a fixed release |
|---|---|
| Critical or high | 7 days |
| Moderate | 30 days |
| Low | with the next regular update |
| In a development-only tool | follows the next regular update, unless it can reach the build's output |

### Updates, pinning and image scans

- Dependencies are updated at least once a month, and the base images with them: `docker/Dockerfile` pins Node and the distroless runtime by digest, `docker/compose.yaml` the nginx and lego images, and on the official site `nginx` and `certbot`.
- `@noble/post-quantum` stays pinned to an exact version, and its changelog is read before a change.
- A pinned digest does not move when the upstream tag does, so a security release of Node means a new digest and a rebuild. Dependabot proposes the new digests, action versions and the command-line client's Python packages (`.github/dependabot.yml`).
- Every image is scanned by Trivy before it is pushed, and a high or critical flaw with a fix stops it (`docker/check-image.sh`).
- An exception goes in `docker/trivyignore` with its reason and an expiry date of at most two weeks; after that date the flaw stops the push again.

### Inventory

`package-lock.json` is the inventory of what ships; `npm run sbom` prints it as a CycloneDX bill of materials. Fonts, icons and other material are in [the list of third-party material](third-party.md).

How Bridge stands against each requirement of OWASP ASVS 5.0 is in [the ASVS 5.0 review](asvs.md).

## Supported versions

Only the latest release receives fixes.
