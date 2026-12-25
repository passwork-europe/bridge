# 05 — Build, release and CI

## Scope

This spec owns the commands and the reference check. What a branch or a tag runs is `13` "What a push does". Release steps that are private stay in `internal/docs/RELEASING.md` and are not copied here.

## Commands

Root scripts in `package.json`:

```bash
npm ci
npm run check
npm run build
npm run e2e -w web
```

`npm run check` runs lint, typecheck, `node scripts/check-copyright-year.mjs`, `node scripts/check-source-characters.mjs`, `node scripts/check-spdx.mjs`, `node scripts/gen-map.mjs --check`, `node scripts/check-docs-refs.mjs`, then `npm test`. Server and web tests are Vitest with coverage (`vitest run --coverage` in each workspace).

`npm run build` writes `server/dist` and `web/dist`. `npm run e2e -w web` is Playwright and needs that build. `npm run build:apple` builds the web client and copies it with `node apps/apple/sync-web.mjs`.

Node on the engines field is `>=22`. The Node version a pipeline uses is `13` "What a push does".

## Reference check

`package.json` puts `node scripts/check-docs-refs.mjs` inside the `check` script. Where `npm run check` runs is `13` "What a push does". It checks relative links, GitHub heading anchors, repo paths in backticks, and citations of the form `` `0N` "Heading" ``, including a citation wrapped onto the next line. Fenced code is skipped. A path whose first segment is not a root directory is ignored. A path that Git ignores may be absent: a clean clone has no build output. The public snapshot has no `.publicignore`. On that snapshot a path named in `scripts/public-omit` may be absent. On the private tree those paths must still exist. A walk directory the tree does not contain is skipped. Root files with no slash are checked only when they are in the list at the top of the script (`AGENTS.md`, `CLAUDE.md`, `LICENSE`, `README.md`, `bitbucket-pipelines.yml`, `knip.json`, `package-lock.json`, `package.json`, `tsconfig.base.json`).

Anchors use GitHub's slug: lowercase, drop characters other than letters, digits, spaces, hyphens and underscores, spaces become hyphens, and a repeated heading gets `-1`, `-2`. An explicit `id` on an anchor counts too, because [docs/api.md](../api.md) uses those. The public repository renders on GitHub, and people also read the files in an editor. Bitbucket prefixes anchors; this check does not target that prefix.

The same script runs fixtures on every invocation: a missing file, a missing heading, a missing path, a missing spec, a wrapped citation that must pass, a fenced link that must be ignored, a gitignored generated path that must pass, and a public-omit path that must pass. It also checks that every `npm` line in a `bash` or `sh` fence in `AGENTS.md` and in this spec's sibling `docs/specs/06-definition-of-done.md` is `npm ci` or `npm run` of a root script, that every `.agents/skills/<name>/SKILL.md` linked from `AGENTS.md` exists, and that every `values` fence snippet occurs in the file it names. The walk also reads `.agents/rules`, `.claude/skills` (the links the tools open) and `.cursor/rules` (the short pointers).

A `values` line may add a third field after the source snippet: the human form from `01` "Limits". That form must appear in `README.md`, `cli/README.md` or `apps/apple/README.md`. Those three files write the form instead of citing `01` "Limits".

## What this spec does not cover

- Pipeline effects — `13` "What a push does"
- Whether the prose is true — listed under checks that do not exist in `docs/specs/known-defects.md`

## Open questions

| # | Question | Owner | Answer |
| --- | --- | --- | --- |
| 1 | None | | |
