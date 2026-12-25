# 14 — Testing

## Scope

This spec owns which runner covers which kind of change, and which seam a test uses. The commands that form the gate are `05` "Commands". What a pipeline runs is `13` "What a push does". This spec does not copy those command lists.

## Runners

| Kind of change | Where the test goes | How it is run |
| --- | --- | --- |
| Server rule | `server/test/` | Vitest, inside `npm test` from `05` "Commands" |
| Web client unit or component | `web/test/` | Vitest, same gate |
| HTTP transport shared by the server client and the memory client | `web/test/conformance.test.ts` | Same gate. The preview transport is outside this suite (`08` "Changing the contract") |
| Browser layout, windows, axe | `web/e2e/` | Playwright. Projects are `desktop`, `tablet` and `mobile` in `web/playwright.config.ts`. It needs `npm run build` first |
| Storage engines | `server/test/storage.*.test.ts` | The MongoDB files call `requireMongo` in `server/test/support/mongoServer.ts`. When `mongod` is usable, `requireMongo` returns. When no usable `mongod` is found and `CI` is unset, those suites skip. A skipped file still counts toward the coverage thresholds in `server/vitest.config.ts`, so `npm run check` stays red until `mongod` is available. When no usable `mongod` is found and `CI` is `true` or `1`, `requireMongo` throws. `server/test/storage.memory.test.ts` does not start `mongod`. The pipelines install it with `scripts/storage-deps.sh` (`13` "What a push does") |
| Preview backend | `internal/demo/` | `npx vitest run --config internal/demo/vitest.config.ts`. Where it runs is `13` "What a push does" |
| Command-line client | `cli/` | The GitHub jobs named in `10` "Commands" |

A single file during work is `npx vitest run <file>` from `server/` or `web/`, or `npx playwright test <file> --project=<desktop|tablet|mobile>` from `web/`. Those are not a substitute for the gate.

Font hinting for layout assertions is `07` "Themes and layout". An e2e test that opens Nearby uses `web/e2e/network.ts`.

## What this spec does not cover

- The gate checkboxes — `06` "Always"
- Product limits — `01` "Limits"

## Open questions

| # | Question | Owner | Answer |
| --- | --- | --- | --- |
| 1 | None | | |
