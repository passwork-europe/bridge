# Changelog

All notable changes to Passwork Bridge are recorded here, grouped by release, with changes not yet released under Unreleased.

The history before the first public release is kept privately. Entries on this page begin with the public repository.

## Unreleased

- **Header links.** About and For developers in the site header and the phone menu open Passwork's pages in the language chosen on this site. Chinese uses `/zh/`, Japanese `/jp/`, and French, Spanish, German and Portuguese `/fr/`, `/es/`, `/de/` and `/pt/`. Korean, Hindi and Arabic open the English pages. The article a browser with scripts off reads still opens the English pages.

- **Reference check.** The public snapshot may name a path that GitHub does not contain. The check no longer stops when a private directory or file is missing from that snapshot.

## 0.32.69 — 2026-12-25

- **Privacy retention.** The privacy page no longer says a restart erases every bridge because the data is only in memory. With MongoDB, a bridge that has not expired remains; without it, a restart drops it. The longest life is still 3 days. The Nearby asleep time is named, not given as a second number.

- **The language list stays open.** Opening the language list could close it again: bringing the chosen language into view could scroll a parent, and a scroll that did not move the button still closed the list. The list now scrolls itself, and it closes on a scroll only when the button has moved.

- **Header links.** About and For developers in the site header, the phone menu, and the article a browser with scripts off reads open Passwork's pages: `https://passwork.pro/bridge/` and `https://passwork.pro/bridge/developers/`. The pages `/cases` and `/developers` stay on this server.

- **Reference check.** A path that Git ignores may be named in the docs even when a clean clone does not have it yet.

## 0.32.68 — 2026-12-23

- **Nearby finds the people on your network.** On App Platform the end of `X-Forwarded-For` is the platform's own ingress server, so the server grouped devices by whichever ingress forwarded them: strangers showed up in the list of nearby devices and colleagues on one Wi-Fi were split apart. The new `BRIDGE_CLIENT_IP_HEADER` names the header in which the trusted proxy gives the visitor's address (`do-connecting-ip` on App Platform); a valid address there becomes the visitor's address for Nearby, connect codes and the rate limits. It needs `BRIDGE_TRUST_PROXY` and is off unless set.

- **Spaces lifecycle keeps the install marker.** The bucket expiry rule covers `bridges/` only. An empty prefix would also delete `meta/install`, and the next start would refuse.

- **Install from the App Store.** The download window's button installs Bridge from the App Store: on a Mac it opens `https://bridge.passwork.pro/download-macos`, on an iPhone or iPad `https://bridge.passwork.pro/download-ios`. The line under it names the system (macOS 13, iOS 16 or iPadOS 16). Under that, one row says Android, Windows and Linux are coming soon. On Windows, Android and Linux the window has no button, only that row. On a short screen the window itself does not scroll; only that row does.

- **Show Bridge in the Dock.** On the Mac, Settings has this switch, on by default. Off hides the Dock icon and leaves Bridge in the menu bar; the menu bar icon stays on while the Dock icon is off, so the app cannot be left with no way to open it.

- **Runtime image.** The container is built on the current distroless Debian 13 index. glibc and OpenSSL in it are the fixed packages.

- **Indexing.** Search engines and other crawlers may index the public pages. `robots.txt` has one rule for every crawler: skip `/b/` only. There is no separate disallow list for AI crawlers, AI search, or web archives. A bridge page and `/api/` still send `X-Robots-Tag: noindex, nofollow`. `index.html` has no robots meta. `/sitemap.xml` lists the public pages of this host. `/privacy` and `/responsible-use` are on that list only when `BRIDGE_OFFICIAL_INSTANCE` is set. `/`, `/cases`, `/developers`, `/agents`, and, on the official site, the two Passwork pages, answer with a title, description, canonical link, Open Graph tags, JSON-LD, and the same text inside `#root` for a browser with scripts off. `/llms.txt` and `/llms-full.txt` are summaries for tools. They are not an access control and they do not promise indexing.

- **For AI agents.** `/agents` is an English guide for an assistant that would use the `passwork-bridge` command, with Copy instructions and View as Markdown. The same text is `/agents.md` (`text/markdown`). Headings in the page and in the file share ids, so links inside the guide work. Links to product pages in that file are absolute and name Passwork's site. The footer links to it, next to Responsible use, and so does the For developers page. On the website those are normal links, so each public page arrives with its own title, description, and share tags. The button labels are translated; the guide stays English. A browser with scripts off reads the English article inside `#root`.

- **For developers page.** The For developers page opens on a CLI sample: `pip install passwork-bridge`, then send and get through that command. The connect-code reference matches the calls the server accepts, and the terminal example includes the message id.

- **CLI publishing to PyPI.** A `cli/<version>` tag publishes `passwork-bridge` to PyPI after the tests, the same way a `server/<version>` tag publishes the image. The tag has to be the version of the archive and the wheel that were just built. The upload uses GitHub's identity for that workflow; no API token is stored.

- **App Platform redeploy.** A `server/<version>` tag, after the image is on Docker Hub, redeploys the App Platform app and asks it to pull the image again. App Platform does not watch Docker Hub. The app id and the API token are GitHub Actions secrets.

## 0.32.65 — 2026-12-02

- **Strict-Transport-Security.** The server sends `Strict-Transport-Security` (two years, subdomains) on HTTPS requests, as a trusted proxy reports them. App Platform cannot add response headers, so a site there had none. The bundled nginx keeps sending its own and hides the server's copy.

- **Not indexed.** The site asks not to be indexed. Every response carries `X-Robots-Tag: noindex, nofollow`, and `/robots.txt` is a real text file. Search engines may fetch, so they see that tag: a disallow would hide it, and an address already known could stay in the index. AI crawlers, AI search, agents that fetch for a person and web archives are disallowed everywhere. The page's own `noindex` meta is unchanged.

- **Deploy to DigitalOcean button.** The Deploy to DigitalOcean button runs `passwork/bridge:latest`. The development image is no longer the one it pulls.

- **Command-line client**, ready for PyPI as `passwork-bridge` 0.1.0. The command is `passwork-bridge`, not `bridge`, which is iproute2's tool on Linux. It needs Python 3.11 or newer and `cryptography` 50 or newer, the first release with no published advisory. Whatever the server says reaches the terminal with its control characters written out and on one line. A claim whose messages name an unknown side or kind, an answer that is not a JSON object, or one over 300 MiB is refused as not what a Bridge sends. An unexpected fault is one line without its message, since that message could quote the server or the secret. A piped secret is written in UTF-8 whatever the locale. The source archive carries the test vectors, so its tests run on their own. GitHub tests it on Linux, macOS and Windows with Python 3.11 to 3.14, runs Ruff, strict mypy, Bandit and pip-audit, and builds the package. Dependabot watches its Python packages.

- **Bridges survive a restart:** records in MongoDB (a replica set, every write `w: 'majority'` and journalled), the chunks of files on a disk volume or in S3, both removed on the bridge's own clock. `BridgeStore` is operation-shaped and atomic (six claims of the last view still give one), the services no longer edit what they read, `/api/health` reports 503 while the store cannot be reached, and nothing falls back to an empty memory store. Without `BRIDGE_MONGO_URL` it is in memory as before. [ADR 0007](decisions/0007-mongodb-storage.md) replaces [0006](decisions/0006-durable-storage.md) for the records; Compose runs MongoDB 8 (user `bridge` with `readWrite` on the `bridge` database, the key file and the admin password mode 0400 owned by uid 999, the bridge password mode 0640 and group 65532, no port on the host) and a `blobs` volume. The deploy that switches the store on starts empty. A backup is not a way back to production: spent views and deleted bridges would return.

- **First public release of the source:** public domain `bridge.passwork.pro`, source on GitHub, [self-hosting guide](self-hosting.md), an official-instance switch (`BRIDGE_OFFICIAL_INSTANCE`), documentation gathered under `docs/`.
