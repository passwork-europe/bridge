# 03 — Coding standards

## Scope

This spec owns the language of the repository and the structure of a change. It does not own product limits (`01` "Limits") or visual tokens ([docs/design.md](../design.md)).

## Repository language

Code, comments, specs, commit messages and branch names are English. A skill description may keep a short phrase the maintainer says to summon that skill. That phrase is not product text. Product text has no Russian. A hidden character (a bidirectional override, a zero-width space, a byte order mark, a control character other than tab, line feed and carriage return) fails `scripts/check-source-characters.mjs`. That script is part of `05` "Commands". A regular expression that needs one writes an escape.

Interface text follows `07` "Interface text".

The licence is AGPL-3.0-only, in `package.json` and [LICENSE](../../LICENSE). `scripts/check-spdx.mjs` checks the SPDX line. `scripts/check-copyright-year.mjs` checks the copyright year.

## Structure

- Props for a component that has them live in `Component.types.ts` beside the component.
- Styles live in `Component.module.css` beside the component. Shared tokens, the reset and primitives live in `web/src/styles/global.css`.
- Keep a component file under about 300 lines; split before it grows.
- No Prettier config. Do not add one; it would rewrite quotes.
- The generated map `docs/map.md` is rewritten by `node scripts/gen-map.mjs`. Do not edit it by hand. The check that the map is current is `05` "Commands".

## What this spec does not cover

- Where a change belongs — `02` "Where a change goes"
- The gate — `06` "Always"

## Open questions

| # | Question | Owner | Answer |
| --- | --- | --- | --- |
| 1 | None | | |
