# Security policy

Bridge moves passwords and files, so a report about a weakness is welcome and taken seriously.

## Reporting a vulnerability

Write to **support@passwork.pro**, or use [GitHub private vulnerability reporting](https://github.com/passwork-europe/bridge/security/advisories/new) on this repository. Please do not open a public issue for a security problem.

Include what you found, the steps to reproduce it, the version (shown on the site and in `package.json`) and what an attacker gains. Never send real secrets; a test bridge is enough.

What to expect:

- an answer within 5 working days;
- a fix or a plan for it, and the date we expect to publish it;
- credit in the changelog if you want it.

Please give us a reasonable time to fix the problem before you publish details, and do not read or change data of other people while testing.

## Scope

In scope: the server (`server/`), the web client (`web/`), the Apple apps (`apps/apple/`), the command-line client (`cli/`, the `passwork-bridge` package), the deployment files (`docker/`) and the public site https://bridge.passwork.pro.

Out of scope: denial of service by sheer volume, social engineering, and findings that need a changed browser or device that the attacker already controls.

## What Bridge promises

The server never sees the key or the plaintext: the key lives in the link fragment (`/b/<id>#<key>`) and the AES-256-GCM keys that seal are derived from it. A server that behaves badly can still deny service, or, when two devices are paired by a connect code or Nearby, try to put itself in between; the limits are described under "Trust" in [docs/api.md](api.md) and in [docs/post-quantum.md](post-quantum.md). The cryptography in use is listed in [encryption.md](encryption.md).

## Dependencies

- The pipeline runs `npm audit` on the production dependencies in every run and fails on a high or critical advisory, so such a release does not ship. The command-line client's runtime dependencies (`cryptography` and what it pulls in) go through `pip-audit` in every GitHub run, which fails on any known advisory.
- Time to a fixed release, from the day an advisory that affects Bridge is published: critical or high, 7 days; moderate, 30 days; low, with the next regular update. An advisory in a development-only tool follows the next regular update unless it can reach the build's output.
- Dependencies are updated at least once a month, the base images with them (`docker/Dockerfile` pins Node and the distroless runtime by digest, `docker/compose.yaml` the nginx and lego images; `nginx` and `certbot` on the official site). `@noble/post-quantum` stays pinned to an exact version and its changelog is read before a change. A pinned digest does not move when the upstream tag does, so a security release of Node means a new digest and a rebuild; Dependabot proposes the new digests, action versions and the command-line client's Python packages (`.github/dependabot.yml`). Every image is scanned by Trivy before it is pushed, and a high or critical flaw with a fix stops it (`docker/check-image.sh`). An exception goes in `docker/trivyignore` with its reason and an expiry date of at most two weeks; after that date the flaw stops the push again.
- `package-lock.json` is the inventory of what ships; `npm run sbom` prints it as a CycloneDX bill of materials. Fonts, icons and other material are in [third-party.md](third-party.md).

How Bridge stands against each requirement of OWASP ASVS 5.0 is in [docs/asvs.md](asvs.md).

## Supported versions

Only the latest release receives fixes.
