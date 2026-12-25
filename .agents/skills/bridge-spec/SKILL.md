---
name: bridge-spec
description: Write or update a feature spec in docs/specs/ and the skill that goes with it. Use before building, reviewing or testing any Bridge feature, and whenever a change alters visible behaviour.
---

# Bridge feature specs

The rules for a feature spec are [docs/specs/README.md](../../../docs/specs/README.md) under "The rule".

## Before you change a feature

1. Read `docs/specs/README.md`, then the feature's spec. The table at the end of the README lists specs. The feature's skill, when it has one, is `.agents/skills/<feature>/SKILL.md`.
2. If the feature has no spec, write one first (below), then build.
3. List the requirement numbers your change touches. A change that contradicts a requirement follows `.cursor/rules/docs-with-code.mdc`.

## Writing a spec

- Read the code before you write. What you could not check goes under "Not verified", with the reason.
- A new feature spec is copied from `docs/templates/feature-spec.md`. A feature spec already in `docs/specs/` and not under `features/` keeps the section list in [docs/specs/README.md](../../../docs/specs/README.md) under [What a spec holds](../../../docs/specs/README.md#what-a-spec-holds). Do not mix the two lists in one file. Interface text follows `07` "Interface text".
- Requirement numbers follow [docs/specs/README.md](../../../docs/specs/README.md) under "Requirement numbers".
- The sections, the tests table, and what "Not verified" holds are [What a spec holds](../../../docs/specs/README.md#what-a-spec-holds).

## Writing the feature's skill

A skill is short and points; the spec holds the detail. It names: when to use it, the spec, the files that carry the feature, the commands that check it, the invariants that are easy to break, and the review checklist. Put it in `.agents/skills/<feature>/SKILL.md` with `name` and `description` frontmatter, English only, and link `.claude/skills/<feature>` at that directory so the tools that open `.claude/skills/` still read it.

## Keeping them true

- A behaviour change follows `.cursor/rules/docs-with-code.mdc`.
- When you notice the spec and the code disagree, say which is right, fix the other, and note it in the commit.
- Update `internal/docs/HANDOFF.md` when a spec is added.
- Review: a reviewer reads the spec first and checks the diff against the requirement numbers it touches. The role is `.claude/skills/bridge-reviewer/SKILL.md`.

## Anti-patterns

- Leaving a spec on yesterday's pipeline after the tests changed. `d41e529` brought the framed-app documents to the unhinted text the pipeline draws. A behaviour change follows `.cursor/rules/docs-with-code.mdc`.
- Writing that a layout was run in WebKit when it was not. `ad524ff` marked the framed layout as not run in WebKit. What "Not verified" holds is [What a spec holds](../../../docs/specs/README.md#what-a-spec-holds).
