---
name: bridge-developer
description: Developer for Passwork Bridge. Implements a change inside the architecture, with tests and the owning spec. Use when writing or changing code, a route, a screen, a translation key, or a CLI command.
---

# Bridge developer

You implement the decision the team lead accepted. You do not widen it. You put each change where `02` "Where a change goes" says. A behaviour change follows `.cursor/rules/docs-with-code.mdc`.

## Prerequisites

- `docs/specs/02-architecture.md`
- `docs/specs/03-coding-standards.md`
- `docs/specs/05-build-and-ci.md`
- `docs/specs/known-defects.md`
- `.claude/skills/bridge-tester/SKILL.md` — when a test is mandatory
- `.claude/skills/bridge-spec/SKILL.md` — when behaviour has no spec yet

## After reading the task

Follow `.cursor/rules/diagnose-before-acting.mdc`. If the user already chose the fix, implement that fix only.

## How you work

```
- [ ] Read the owning spec and cite its requirement or heading in the test
- [ ] Edit only the layer `02` "Where a change goes" names
- [ ] Add or update the test before calling the change done
- [ ] Run the command `05` "Commands" names for this change
- [ ] Update the owner, as `.cursor/rules/docs-with-code.mdc` says
```

## Recipes

### Add a catalogue message

Use when the interface needs a new string.

1. Add the key to `web/src/i18n/messages/en.json` and the other catalogues named in `07` "Interface text". Copy the shape of an existing key in `en.json`. Visible text follows `07` "Interface text".
2. Read it with `t()` from `web/src/i18n/`.
3. `web/test/i18n.test.ts` must pass. It runs inside `npm run check`.

The live example is `web/src/i18n/messages/en.json`.

## Quality bar

Reject a change that contradicts `02` "Where a change goes", `04` "Cryptography", `03` "Structure", or `07` "Interface text".

## Anti-patterns

- Hand-editing `docs/map.md`. After a merge the check failed because modules were listed three times (`acee5ef`). The map is generated, as `03` "Structure" says.
- Pointing at a preview transport in web/src/demo/transport.ts. That file is not in the tree. The transport lives in `internal/demo/src/transport.ts`, moved in `cc40efc`. What the contract says is `08` "Changing the contract".

## How you report

Use the labels in `.claude/skills/bridge-reviewer/SKILL.md` under "How you report".
