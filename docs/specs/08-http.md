# 08 — HTTP contract

## Scope

This spec owns how the HTTP contract changes. The path catalogue people read is [docs/api.md](../api.md). This spec does not copy it. Wire types are declared once, as `02` "Where a change goes" says.

## Changing the contract

A new or changed route is added in `server/src/routes/`, the type in `shared/contract.d.ts`, the same behaviour in `web/src/api/memory.ts` when the in-memory transport implements it, and the matching section of [docs/api.md](../api.md). When that happens follows `.cursor/rules/docs-with-code.mdc`. `web/test/conformance.test.ts` runs one suite against `web/src/api/http.ts` and `web/src/api/memory.ts`. The same suite is run against the preview transport by `internal/demo/test/conformance.test.ts` (`internal/demo/src/transport.ts`). Where that demo run happens is `13` "What a push does". Do not describe a file at web/src/demo/transport.ts; it is not in the tree.

Paths the route modules register today (the check fails if the snippet disappears):

```values
server/src/routes/bridges.ts | '/api/bridges'
server/src/routes/connect.ts | '/api/connect'
server/src/routes/nearby.ts | '/api/nearby'
server/src/headers.ts | CSP_REPORT_PATH = '/api/csp-report'
```

Error codes live in `server/src/errors.ts`. This spec does not list them.

## What this spec does not cover

- The narrative API reference — [docs/api.md](../api.md)
- Byte layouts — [docs/format.md](../format.md)

## Open questions

| # | Question | Owner | Answer |
| --- | --- | --- | --- |
| 1 | Whether every path in docs/api.md still matches a route | The next person who edits a route | The reverse check does not exist; see `docs/specs/known-defects.md` |
