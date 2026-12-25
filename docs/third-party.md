# Third-party material

This page lists the open material that Bridge ships or runs with (fonts, icons, the Mac updater, MongoDB and code dependencies) and the licence of each, for anyone who checks licensing before using or redistributing Bridge.

Bridge is licensed under the AGPL-3.0 (see [the LICENSE file](../LICENSE)). It ships the open material below, each under its own licence. Nothing here is a commercial or paid asset.

## Fonts (`web/public/fonts/`)

| Font | Used for | Licence | Licence file |
|---|---|---|---|
| Passwork SF Pro, a modified Inter (The Inter Project Authors, modified by Passwork; Inter has no Reserved Font Name; the years are in the notice file) | the interface | SIL Open Font License 1.1 | `web/public/fonts/Passwork-OFL.txt`, `web/public/fonts/Passwork-NOTICE.txt` |
| Lato (tyPoland Łukasz Dziedzic) — side bearings only, taken letter by letter into Passwork | the interface (metrics) | SIL Open Font License 1.1 | credited in `web/public/fonts/Passwork-NOTICE.txt` |
| Atkinson Hyperlegible Mono, the Atkinson Hyperlegible Mono Project Authors (Braille Institute) | passwords | SIL Open Font License 1.1 | `web/public/fonts/AtkinsonHyperlegibleMono-OFL.txt` |

The fonts are served from the site itself; nothing is loaded from a font service. The scripts that built the Passwork files are not in this repository.

## Icons

| Set | Where | Licence |
|---|---|---|
| Phosphor Icons (bold) | the interface icons, `web/src/components/Icons.tsx` | MIT |
| Lucide (copy, paperclip, alert, the share tabs, devices, settings, the safe, the map icons) | `web/src/components/Icons.tsx` | ISC |
| Octicons (the GitHub mark) | `web/src/components/Icons.tsx` | MIT |
| Fluent UI System Icons (regular) | the icons of what you can send, `web/src/components/AppIcons.tsx` | MIT |

The Bridge mark and the app icon are Passwork's own and fall under the repository licence.

## MongoDB

The Bridge image does not contain MongoDB. `docker/compose.yaml` runs the official `mongo:8.0.38` image from Docker Hub.

| Component | Included in the Bridge image | Licence |
|---|---|---|
| MongoDB Community Server (the official `mongo:8.0.38` image) | no | Server Side Public License (SSPL) |
| The Node driver `mongodb`, which the server does include | yes | Apache-2.0 |

## Code dependencies

| Group | Packages | Licence |
|---|---|---|
| Runtime dependencies | `react`, `react-dom`, `react-router`, `qrcode`, `valibot`, `fastify`, `@fastify/cors`, `@fastify/rate-limit`, `@fastify/static` and `@noble/post-quantum` (ML-KEM-768 only) | all permissive (MIT for the direct ones) |
| The command-line client (`cli/`) | depends on `cryptography` | Apache-2.0 or BSD-3-Clause |
| Development tools | listed in the `package.json` files | their licences are in `package-lock.json`'s packages |
