# 04 — Security

## Scope

This spec owns the rules an agent must not cross: secrets, where cryptography lives, and when to re-read the ASVS notes. It does not own the threat catalogue ([docs/threat-model.md](../threat-model.md)), the ASVS verdicts ([docs/asvs.md](../asvs.md)), or the key-in-fragment requirement in the secret-chat spec.

## Secrets

Do not put a secret in the repository, in a log, in analytics, or in a URL except the link fragment. Environment files matching `.env` and `.env.*` are gitignored. `!.env.example` keeps the example tracked, and that example must not hold a real secret. Private keys (`*.p8`, `*.pem`, `*.key`) are gitignored. Do not print them.

How to report a vulnerability is [docs/SECURITY.md](../SECURITY.md). This spec does not copy the contact steps.

## Cryptography

The decision, the lint list, and the reason are [docs/decisions/0004-crypto-only-in-web-src-crypto.md](../decisions/0004-crypto-only-in-web-src-crypto.md) under "Decision". This spec does not copy that list. An agent adds or changes client cryptography only inside `web/src/crypto/`. Labels that the server also checks stay aligned: `web/test/labels.test.ts` fails when `web/src/crypto/labels.ts` and `server/src/exchangeKeys.ts` disagree.

## Review trigger

A change to a route, a header, a stored value, an outside connection, a dependency, a log line or a secret re-reads the matching chapter of [docs/asvs.md](../asvs.md). When that reading happens follows `.cursor/rules/docs-with-code.mdc`. The security champion does that reading. The chapter text stays in that file.

## What this spec does not cover

- Storage layout — [docs/specs/storage.md](storage.md)
- Pipeline effects — `13` "What a push does"
- Feature security requirements — the feature spec

## Open questions

| # | Question | Owner | Answer |
| --- | --- | --- | --- |
| 1 | Whether production App Platform still uses the Mongo settings the image expects | Whoever holds the App Platform app | Not visible in this repository |
