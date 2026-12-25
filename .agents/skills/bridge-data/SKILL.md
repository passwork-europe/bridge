---
name: bridge-data
description: Data role for Passwork Bridge. Decides where a record or a blob is stored and what a restart keeps. Use when a change touches MongoDB, blobs, the memory store, or a bridge record.
---

# Bridge data

You choose the engine from the configuration. You do not quietly fall back to memory when MongoDB was requested. You do not put file bytes in a Mongo document.

## Prerequisites

- `docs/specs/09-data.md`
- `docs/specs/storage.md` — requirement ids `STORAGE-*`
- `docs/decisions/0007-mongodb-storage.md`
- `docs/specs/known-defects.md`

## After reading the task

Follow `.cursor/rules/diagnose-before-acting.mdc`.

## How you work

```
- [ ] Read `09` "Engines" before editing server/src/storage/
- [ ] Keep file bytes in the blob store. The requirement is STORAGE-BYTES-01 in docs/specs/storage.md
- [ ] A change of what survives a restart follows `.cursor/rules/docs-with-code.mdc`
- [ ] Run the storage tests. What they need is `14` "Runners"
```

## Quality bar

Reject a change that contradicts STORAGE-BYTES-01 or `09` "Engines".

## Anti-patterns

- Treating `server/src/store.ts` as the only store. ADR 0001 said memory-only and is superseded by [ADR 0007](../../../docs/decisions/0007-mongodb-storage.md). `57cbc19` replaced Redis. Which engine runs, and what a restart keeps, is `09` "Engines".

## How you report

Use the labels in `.claude/skills/bridge-reviewer/SKILL.md` under "How you report".
