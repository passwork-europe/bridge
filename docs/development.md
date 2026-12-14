# Development

How to work on Passwork Bridge: the commands that build and check it, the command-line client, translations and the rules that are easy to break. For contributors; the contribution process is in [CONTRIBUTING.md](CONTRIBUTING.md), and feature behaviour is in [the feature specs in docs/specs/](specs/README.md).

## Commands

```sh
npm ci
npm run check                      # lint, types, Vitest with coverage — server and web
npm run build                      # server/dist and web/dist
npm run e2e -w web                 # Playwright; needs a build
BRIDGE_PORT=8080 BRIDGE_PUBLIC_DIR=web/dist node server/dist/main.js
```

| Command | What it does |
|---|---|
| `npm ci` | Installs the dependencies |
| `npm run check` | Lint, types, Vitest with coverage, for the server and the web app |
| `npm run build` | Builds `server/dist` and `web/dist` |
| `npm run e2e -w web` | Runs the Playwright tests; needs a build |
| `BRIDGE_PORT=8080 BRIDGE_PUBLIC_DIR=web/dist node server/dist/main.js` | Starts the built server on port 8080, serving the built web app from `web/dist` |

### Running the server

- The server reads `index.html` once at start: restart it after every build.
- Many bridges created in a row hit the rate limit; restart the server.

### Tests

- Check what you changed: `npx vitest run <file>`, `npx playwright test <file> --project=<desktop|tablet|mobile>`.
- `CHROME_PATH=/path/to/chrome` points the e2e at a Chromium that is already installed instead of a downloaded one.
- The iPhone and iPad apps are never scrolled as a page: see `docs/checklists.md`, "A screen of the iPhone app"; test `web/e2e/appScroll.spec.ts`.
- A layout test must hold with both font hinting modes (`E2E_FONT_HINTING=none` and `full`); do not assert a line of words to a fit of a few points.
- An e2e test that opens Nearby takes a network of its own (`web/e2e/network.ts`).
- The storage tests (`server/test/storage.*.test.ts`) start their own `mongod` as a one-node replica set; install MongoDB 7 or newer first. Without it the MongoDB suites are skipped, and the pipeline's check step installs MongoDB 8.

## Command-line client

`cli/` is a Python package of its own (`passwork-bridge`, Python 3.11 or newer) with its own implementation of [the data format](format.md); it has no code in common with `web/src/crypto/`.

```sh
cd cli
pip install -e '.[test,lint]'
pytest                             # docs/test-vectors.json, and the CLI against a fake server
ruff check . && mypy && bandit -q -r src
```

| Command | What it does |
|---|---|
| `pip install -e '.[test,lint]'` | Installs the package for editing, with its test and lint tools |
| `pytest` | Runs `docs/test-vectors.json`, and the CLI against a fake server |
| `ruff check . && mypy && bandit -q -r src` | The check tools |

- A change to the wire format or to `docs/test-vectors.json` passes `pytest` here as well as `web/test/format.test.ts`.
- GitHub runs the tests on Linux, macOS and Windows with Python 3.11 to 3.14, and checks that the source archive builds and passes its own tests (`.github/workflows/ci.yml`).
- The check tools are pinned in `cli/pyproject.toml` (`lint`); Dependabot proposes their updates.

## Translations

All interface text goes through `t()` (`web/src/i18n/`). A new message is added to `en.json` and to the nine other catalogues in the same commit (`docs/i18n/README.md`).

## Rules that are easy to break

### Finding every place a change touches

- Before any change, find every place it touches: read `docs/map.md` and the matching list in `docs/checklists.md`, then search the repository. Change every place and the documents in the same commit.
- `npm run check` fails when `docs/map.md` is out of date (`node scripts/gen-map.mjs` rewrites it).
- A change to a feature's behaviour changes its spec in `docs/specs/` too, and cites the requirement numbers it touches.
- A change that moves a responsibility, adds a route group, changes where state lives or touches the protocol updates `architecture.md`, `threat-model.md` or an ADR in the same commit.

### Layout and windows

- A window over the page keeps its buttons fixed and scrolls only its body (`docs/design.md`, "Windows"); it holds the focus through `hooks/useModalFocus.ts`.
- Modals respect safe areas on iPhone (`var(--safe-top|right|bottom|left)`).
- Never ship a layout without autotests and a manual look at every state, in both directions, both themes, desktop, tablet and phone; styles use logical properties.

### Text

- No Russian anywhere in the repository, and no hidden characters: `scripts/check-source-characters.mjs` fails `npm run check`.
- New text in the interface is short, plain English; headings have no trailing period.

### Security

- Secrets never go to logs, URLs (other than the fragment) or analytics.
- Cryptography only in `web/src/crypto/`, imported as `@/crypto`.

### Code structure

- One declaration of the API contract: types that cross the wire live in `shared/contract.d.ts`.
- A screen or component is declarative. Crypto, transport, navigation and multi-step flows go into a service or a hook. Keep a component file under about 300 lines.
- Styles sit next to the component (`Component.module.css`). Only tokens and shared primitives live in `styles/global.css`.
- The server's `app.ts` only composes. A new route group is a module in `server/src/routes/`.

### Before a release

- `npm ci && npm run check` passes from a clean `node_modules`.
- `docker build -f docker/Dockerfile .` is run when `docker/Dockerfile` or the workspaces change.

## Documentation site

The `docs/` folder is also a GitHub Pages site: Jekyll with the [just-the-docs](https://just-the-docs.com/) theme, built by GitHub Pages from `main`, folder `/docs`. The pages are the same Markdown files GitHub shows, with no front matter.

- `docs/_config.yml` holds the navigation: the order of the pages, their parents and the shorter titles the sidebar shows. A new page gets an entry there; without one it still builds, sorted by its first heading.
- The title of a page is its first `#` heading, unless `docs/_config.yml` gives it a shorter one. Links between pages stay relative (`api.md`, `specs/README.md`) and work in both places. A link that leaves `docs/` (`../README.md`, the source code) is sent to the same file on GitHub by `docs/_includes/head_custom.html`.
- Write for both renderers: no GitHub alert syntax (`> [!NOTE]`), which Pages shows as plain text; a caveat is `> **Note:** …`. No two opening curly braces in a row, and no opening curly brace followed by a percent sign, anywhere in a page, code blocks included: Jekyll reads them as Liquid template tags before it reads the Markdown. Diagrams are fenced `mermaid` blocks, which both draw.
- The colours are the app's (`docs/_sass/color_schemes/bridge.scss`), the logo is `docs/assets/images/bridge.svg`.

Preview it locally with Docker, at http://localhost:4000:

```sh
docker run --rm -p 4000:4000 -v "$PWD/docs:/site" -w /site ruby:3.3 \
  bash -lc 'bundle install && bundle exec jekyll serve --host 0.0.0.0'
```

`docs/Gemfile` takes the `github-pages` gem, which carries the versions of Jekyll and the plugins GitHub Pages runs, so the preview builds the way the site does. With Ruby 3 on the host, `cd docs && bundle install && bundle exec jekyll serve` does the same.

## How development is published

Bridge is developed in a private repository. Each release arrives on GitHub as one commit, tagged `vX.Y.Z`. Pull requests on GitHub are proposals; they are not merged there. See [CONTRIBUTING.md](CONTRIBUTING.md).
