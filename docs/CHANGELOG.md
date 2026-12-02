# Changelog

All notable changes to Passwork Bridge are recorded here.

The history before the first public release is kept privately. Entries on this page begin with the public repository.

## Unreleased

- A `cli/X.Y.Z` tag publishes `passwork-bridge` to PyPI after the tests, the same way a `server/X.Y.Z` tag publishes the image. The tag has to be the version of the archive and the wheel that were just built. The upload uses GitHub's identity for that workflow; no API token is stored.

- A `server/X.Y.Z` tag, after the image is on Docker Hub, redeploys the App Platform app and asks it to pull the image again. App Platform does not watch Docker Hub. The app id and the API token are GitHub Actions secrets.

## 0.32.65 — 2026-12-02

- The server sends `Strict-Transport-Security` (two years, subdomains) on HTTPS requests, as a trusted proxy reports them. App Platform cannot add response headers, so a site there had none. The bundled nginx keeps sending its own and hides the server's copy.

- The site asks not to be indexed. Every response carries `X-Robots-Tag: noindex, nofollow`, and `/robots.txt` is a real text file. Search engines may fetch, so they see that tag: a disallow would hide it, and an address already known could stay in the index. AI crawlers, AI search, agents that fetch for a person and web archives are disallowed everywhere. The page's own `noindex` meta is unchanged.

- The Deploy to DigitalOcean button runs `passwork/bridge:latest`. The development image is no longer the one it pulls.

- Command-line client, ready for PyPI as `passwork-bridge` 0.1.0. The command is `passwork-bridge`, not `bridge`, which is iproute2's tool on Linux. It needs Python 3.11 or newer and `cryptography` 50 or newer, the first release with no published advisory. Whatever the server says reaches the terminal with its control characters written out and on one line. A claim whose messages name an unknown side or kind, an answer that is not a JSON object, or one over 300 MiB is refused as not what a Bridge sends. An unexpected fault is one line without its message, since that message could quote the server or the secret. A piped secret is written in UTF-8 whatever the locale. The source archive carries the test vectors, so its tests run on their own. GitHub tests it on Linux, macOS and Windows with Python 3.11 to 3.14, runs Ruff, strict mypy, Bandit and pip-audit, and builds the package. Dependabot watches its Python packages.

- Bridges survive a restart: records in MongoDB (a replica set, every write `w: 'majority'` and journalled), the chunks of files on a disk volume or in S3, both removed on the bridge's own clock. `BridgeStore` is operation-shaped and atomic (six claims of the last view still give one), the services no longer edit what they read, `/api/health` reports 503 while the store cannot be reached, and nothing falls back to an empty memory store. Without `BRIDGE_MONGO_URL` it is in memory as before. Any `BRIDGE_REDIS_*` variable, or the old `BRIDGE_MAX_REDIS_BYTES`, stops the server. ADR 0007 replaces 0006 for the records; Compose runs MongoDB 8 (user `bridge` with `readWrite` on the `bridge` database, the key file and the admin password mode 0400 owned by uid 999, the bridge password mode 0640 and group 65532, no port on the host) and a `blobs` volume. There is no copy of records out of Redis: the deploy that switches the store on starts empty. A backup is not a way back to production: spent views and deleted bridges would return.

- First public release of the source: public domain `bridge.passwork.pro`, source on GitHub, self-hosting guide, an official-instance switch (`BRIDGE_OFFICIAL_INSTANCE`), documentation gathered under `docs/`.
