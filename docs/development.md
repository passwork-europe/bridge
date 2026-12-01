# Development

How to work on Passwork Bridge. Contribution process: [CONTRIBUTING.md](CONTRIBUTING.md). Feature behaviour: [docs/specs/](specs/README.md).

## Commands

```sh
npm ci
npm run check                      # lint, types, Vitest with coverage — server and web
npm run build                      # server/dist and web/dist
npm run e2e -w web                 # Playwright; needs a build
BRIDGE_PORT=8080 BRIDGE_PUBLIC_DIR=web/dist node server/dist/main.js
```

- `CHROME_PATH=/path/to/chrome` points the e2e at a Chromium that is already installed instead of a downloaded one.
- The server reads `index.html` once at start: restart it after every build.
- Many bridges created in a row hit the rate limit; restart the server.
- The iPhone and iPad apps are never scrolled as a page: see `docs/checklists.md`, "A screen of the iPhone app"; test `web/e2e/appScroll.spec.ts`.
- A layout test must hold with both font hinting modes (`E2E_FONT_HINTING=none` and `full`); do not assert a line of words to a fit of a few points.
- An e2e test that opens Nearby takes a network of its own (`web/e2e/network.ts`).
- Check what you changed: `npx vitest run <file>`, `npx playwright test <file> --project=<desktop|tablet|mobile>`.
- The storage tests (`server/test/storage.*.test.ts`) start their own `mongod` as a one-node replica set; install MongoDB 7 or newer first. Without it the MongoDB suites are skipped, and the pipeline's check step installs MongoDB 8.

## Command-line client

`cli/` is a Python package of its own (`passwork-bridge`, Python 3.11 or newer) with its own implementation of [format.md](format.md); it has no code in common with `web/src/crypto/`.

```sh
cd cli
pip install -e '.[test,lint]'
pytest                             # docs/test-vectors.json, and the CLI against a fake server
ruff check . && mypy && bandit -q -r src
```

- A change to the wire format or to `docs/test-vectors.json` passes `pytest` here as well as `web/test/format.test.ts`.
- GitHub runs the tests on Linux, macOS and Windows with Python 3.11 to 3.14, and checks that the source archive builds and passes its own tests (`.github/workflows/ci.yml`).
- The check tools are pinned in `cli/pyproject.toml` (`lint`); Dependabot proposes their updates.

## Translations

All interface text goes through `t()` (`web/src/i18n/`). A new message is added to `en.json` and to the nine other catalogues in the same commit (`docs/i18n/README.md`).

## Rules that are easy to break

- Before any change, find every place it touches: read `docs/map.md` and the matching list in `docs/checklists.md`, then search the repository. Change every place and the documents in the same commit; `npm run check` fails when `docs/map.md` is out of date (`node scripts/gen-map.mjs` rewrites it).
- A window over the page keeps its buttons fixed and scrolls only its body (`docs/design.md`, "Windows"); it holds the focus through `hooks/useModalFocus.ts`.
- Modals respect safe areas on iPhone (`var(--safe-top|right|bottom|left)`).
- Never ship a layout without autotests and a manual look at every state, in both directions, both themes, desktop, tablet and phone; styles use logical properties.
- No Russian anywhere in the repository, and no hidden characters: `scripts/check-source-characters.mjs` fails `npm run check`.
- New text in the interface is short, plain English; headings have no trailing period.
- Secrets never go to logs, URLs (other than the fragment) or analytics.
- Cryptography only in `web/src/crypto/`, imported as `@/crypto`.
- A change to a feature's behaviour changes its spec in `docs/specs/` too, and cites the requirement numbers it touches.
- One declaration of the API contract: types that cross the wire live in `shared/contract.d.ts`.
- A screen or component is declarative. Crypto, transport, navigation and multi-step flows go into a service or a hook. Keep a component file under about 300 lines.
- Styles sit next to the component (`Component.module.css`). Only tokens and shared primitives live in `styles/global.css`.
- The server's `app.ts` only composes. A new route group is a module in `server/src/routes/`.
- A change that moves a responsibility, adds a route group, changes where state lives or touches the protocol updates `architecture.md`, `threat-model.md` or an ADR in the same commit.
- Before a release `npm ci && npm run check` passes from a clean `node_modules`, and `docker build -f docker/Dockerfile .` is run when `docker/Dockerfile` or the workspaces change.

## How development is published

Bridge is developed in a private repository. Each release arrives on GitHub as one commit, tagged `vX.Y.Z`. Pull requests on GitHub are proposals; they are not merged there. See [CONTRIBUTING.md](CONTRIBUTING.md).
