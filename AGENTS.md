# AGENTS.md — Passwork Bridge

Entry point for any AI agent or new engineer. Read this file first, then only the specs the task needs.

## What this repository is

Passwork Bridge is a zero-knowledge tool for one-time sharing of passwords, secrets, files and private chats. The web client, the API server, the Python command-line client and the Apple shell live in this repository. What the product is, and what it is not, is `01` "What Bridge is".

Stack: the runtime is `05` "Commands". TypeScript, Fastify, React 19, Vite, npm workspaces, Vitest, Playwright, a Python CLI, one Xcode project. Continuous integration is Bitbucket Pipelines and GitHub Actions. What a push does is `13` "What a push does".

## Reading order

1. [`docs/specs/01-product.md`](docs/specs/01-product.md) — what the product is and the limits.
2. [`docs/specs/02-architecture.md`](docs/specs/02-architecture.md) — where a change belongs.
3. [`docs/specs/03-coding-standards.md`](docs/specs/03-coding-standards.md) — language and structure.
4. [`docs/specs/04-security.md`](docs/specs/04-security.md) — secrets and cryptography.
5. [`docs/specs/05-build-and-ci.md`](docs/specs/05-build-and-ci.md) — commands and the reference check.
6. [`docs/specs/06-definition-of-done.md`](docs/specs/06-definition-of-done.md) — the gate.
7. [`docs/specs/07-interface.md`](docs/specs/07-interface.md) — interface text, themes, windows.
8. [`docs/specs/08-http.md`](docs/specs/08-http.md) — how the HTTP contract changes.
9. [`docs/specs/09-data.md`](docs/specs/09-data.md) — which storage engine is in use.
10. [`docs/specs/10-cli.md`](docs/specs/10-cli.md) — the command-line client.
11. [`docs/specs/11-apple.md`](docs/specs/11-apple.md) — the Apple shell.
12. [`docs/specs/12-external-calls.md`](docs/specs/12-external-calls.md) — systems the server calls.
13. [`docs/specs/13-environments.md`](docs/specs/13-environments.md) — pipelines and what they ship.
14. [`docs/specs/14-testing.md`](docs/specs/14-testing.md) — which runner covers a change.

Known defects: [`docs/specs/known-defects.md`](docs/specs/known-defects.md). Do not copy them as the pattern.

Feature behaviour is owned by the feature specs listed in [`docs/specs/README.md`](docs/specs/README.md). Templates live in [`docs/templates/`](docs/templates/). Role skills live in [`.agents/skills/`](.agents/skills/). The doc index is [`docs/README.md`](docs/README.md).

## Ownership

Each fact has one owner. Other documents link to that owner instead of restating the fact. Pages for a person are "Human-readable pages". No fork or variant receives ports from this repository. How references are checked is `05` "Reference check".

## Human-readable pages

These pages are written for a person. They state the fact in plain language, including a number or a tag name. They do not replace that fact with a spec citation.

- `README.md`
- `cli/README.md`
- `apps/apple/README.md`
- `docs/README.md`
- `docs/CONTRIBUTING.md`
- `docs/development.md`
- `docs/self-hosting.md`
- `docs/CODE_OF_CONDUCT.md`
- `docs/SECURITY.md`
- `docs/encryption.md`
- `docs/threat-model.md`
- `docs/post-quantum.md`
- `docs/asvs.md`
- `docs/architecture.md`
- `docs/api.md`
- `docs/format.md`
- `docs/design.md`
- `docs/checklists.md`
- `docs/third-party.md`
- `docs/CHANGELOG.md`
- `docs/legal/privacy.md`
- `docs/legal/responsible-use.md`
- `docs/decisions/README.md`
- `docs/decisions/0001-in-memory-store.md`
- `docs/decisions/0002-in-process-realtime.md`
- `docs/decisions/0003-crypto-protocol.md`
- `docs/decisions/0004-crypto-only-in-web-src-crypto.md`
- `docs/decisions/0005-format-v3.md`
- `docs/decisions/0006-durable-storage.md`
- `docs/decisions/0007-mongodb-storage.md`
- `docs/i18n/README.md`
- `docs/i18n/apple.md`
- `docs/i18n/ar.md`
- `docs/i18n/de.md`
- `docs/i18n/es.md`
- `docs/i18n/fr.md`
- `docs/i18n/hi.md`
- `docs/i18n/ja.md`
- `docs/i18n/ko.md`
- `docs/i18n/pt-BR.md`
- `docs/i18n/zh-Hans.md`

The three entry READMEs print the human form from `01` "Limits". The check that requires it is `05` "Reference check". When code changes a fact that one of these pages also states, that page is updated in the same change. The steps are [`.agents/rules/docs-with-code.md`](.agents/rules/docs-with-code.md).

## Role skills

| Skill | Role | Use for |
| --- | --- | --- |
| [`.agents/skills/bridge-teamlead/SKILL.md`](.agents/skills/bridge-teamlead/SKILL.md) | Team lead | Scope, sequencing, release readiness |
| [`.agents/skills/bridge-developer/SKILL.md`](.agents/skills/bridge-developer/SKILL.md) | Developer | Implementation inside the architecture |
| [`.agents/skills/bridge-tester/SKILL.md`](.agents/skills/bridge-tester/SKILL.md) | Tester | What a test must prove |
| [`.agents/skills/bridge-reviewer/SKILL.md`](.agents/skills/bridge-reviewer/SKILL.md) | Reviewer | Grading a diff against the specs |
| [`.agents/skills/bridge-security-champion/SKILL.md`](.agents/skills/bridge-security-champion/SKILL.md) | Security champion | Secrets, trust boundaries, the pipeline |
| [`.agents/skills/bridge-architect/SKILL.md`](.agents/skills/bridge-architect/SKILL.md) | Architect | Layers, modules, a new dependency |
| [`.agents/skills/bridge-spec/SKILL.md`](.agents/skills/bridge-spec/SKILL.md) | Spec writer | A feature spec |
| [`.agents/skills/bridge-designer/SKILL.md`](.agents/skills/bridge-designer/SKILL.md) | Designer | Web layout and the Apple shell's interface |
| [`.agents/skills/bridge-data/SKILL.md`](.agents/skills/bridge-data/SKILL.md) | Data | Storage engines and records |
| [`.agents/skills/bridge-infrastructure/SKILL.md`](.agents/skills/bridge-infrastructure/SKILL.md) | Infrastructure | Images, compose, pipelines |
| [`.agents/skills/bridge-chat/SKILL.md`](.agents/skills/bridge-chat/SKILL.md) | Secret chat | Chat screens, messages, the shortcut |
| [`.agents/skills/bridge-app-frame/SKILL.md`](.agents/skills/bridge-app-frame/SKILL.md) | App frame | The framed iPhone and iPad layout |
| [`.agents/skills/bridge-auditor/SKILL.md`](.agents/skills/bridge-auditor/SKILL.md) | Auditor | A design walk or a code walk, on request |
| [`.agents/skills/apple-ios-design/SKILL.md`](.agents/skills/apple-ios-design/SKILL.md) | Apple design | The Apple shell against Apple's guidelines |
| [`.agents/skills/product-manager/SKILL.md`](.agents/skills/product-manager/SKILL.md) | Product manager | What a finished product should be |
| [`.agents/skills/project-translation/SKILL.md`](.agents/skills/project-translation/SKILL.md) | Translation | Interface text in the other languages |
| [`.agents/skills/passwork-bridge/SKILL.md`](.agents/skills/passwork-bridge/SKILL.md) | Bridge | A Bridge task with no narrower role |
| [`.agents/skills/bridge-security/SKILL.md`](.agents/skills/bridge-security/SKILL.md) | Security, former name | Points at the security champion |

## How work starts

How a task starts is [`.agents/rules/diagnose-before-acting.md`](.agents/rules/diagnose-before-acting.md).

## Changes on main

The rule for `main` is [`.agents/rules/confirm-main-edits.md`](.agents/rules/confirm-main-edits.md). What a push runs is `13` "What a push does".

## Non-negotiable rules

Violating any of them is a blocking defect. Each is checked as its owner says.

1. See [`.agents/rules/diagnose-before-acting.md`](.agents/rules/diagnose-before-acting.md).
2. See [`.agents/rules/confirm-main-edits.md`](.agents/rules/confirm-main-edits.md).
3. Repository language. See [`.agents/rules/repository-language.md`](.agents/rules/repository-language.md) and `03` "Repository language".
4. No tool attribution in commits. See [`.agents/rules/no-tool-attribution.md`](.agents/rules/no-tool-attribution.md).
5. Docs change with the code. See [`.agents/rules/docs-with-code.md`](.agents/rules/docs-with-code.md).
6. Cryptography stays where `04` "Cryptography" points.
7. See `04` "Secrets".
8. The gate before calling work done is `06` "Always".

## Quick commands

```bash
npm ci
npm run check
npm run build
npm run e2e -w web
```

`npm run check` is the same run Bitbucket and GitHub use for the Node workspaces. `npm run e2e -w web` needs `npm run build` first. Both are quoted from `package.json`.
