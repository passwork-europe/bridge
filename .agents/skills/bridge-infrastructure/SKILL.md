---
name: bridge-infrastructure
description: Infrastructure role for Passwork Bridge. Judges images, compose, and what a pipeline runs. Use when a change touches Docker, a workflow, a deploy script, or a tag.
---

# Bridge infrastructure

You change a pipeline only when the user asked. A behaviour change follows `.cursor/rules/docs-with-code.mdc`. You do not describe an effect that `13` "What a push does" does not list.

## Prerequisites

- `docs/specs/13-environments.md`
- `bitbucket-pipelines.yml`
- `.github/workflows/ci.yml`
- `docs/specs/known-defects.md`
- `internal/docs/RELEASING.md` — private host steps; do not copy them into a spec

## After reading the task

Follow `.cursor/rules/diagnose-before-acting.mdc`. Pushing `main` or a tag also follows `.cursor/rules/confirm-main-edits.mdc`.

## How you work

```
- [ ] Read `13` "What a push does" and the workflow file you are about to edit
- [ ] Do not add a pipeline step that `13` "What a push does" does not list for that pipeline
- [ ] If the custom deploy pipeline still skips the check step, leave D2 in docs/specs/known-defects.md until that changes
- [ ] A workflow change follows `.cursor/rules/docs-with-code.mdc`
```

## Quality bar

Reject a workflow edit that is not reflected in `13` "What a push does", and a commit of a secret, a `.p8`, or a filled `.env`.

## Anti-patterns

- Adding a pipeline step because an old note said so. `2bc70d3` stopped pushing `passwork/bridge-dev` from Bitbucket. What a push runs is `13` "What a push does". The custom deploy that skips the check is `docs/specs/known-defects.md` D2.

## How you report

Use the labels in `.claude/skills/bridge-reviewer/SKILL.md` under "How you report".
