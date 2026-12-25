# Feature spec template

Copy this file to `docs/specs/features/<slug>.md`. The slug is the feature name, not a ticket key. How to fill it is in `.claude/skills/bridge-spec/SKILL.md`. A filled example is `docs/specs/features/download-window.md`. Links here are repository paths, because a relative link breaks once the file moves.

Which sections to fill. Every other section stays, marked **N/A** with one line of reason.

| Change | Required sections |
| --- | --- |
| Copy or visual only | 1, 2, 6.1, 7, 8, 10 |
| New or changed behaviour | 1–4, 6, 8, 10, 12 |
| A new or changed external call, a data change, or a destructive operation | all |

Delete this preamble in the copy.

---

# Feature name

## Scope

This file owns this feature's behaviour. Cross-cutting facts stay in the numbered specs. The ownership sentence is in `AGENTS.md` under "Ownership".

| | |
| --- | --- |
| **Ticket** | |
| **Author** | |
| **Status** | Draft, In review, Approved, or Shipped |
| **Depends on** | |

## 1. Problem

What the user cannot do today. Two to four sentences, no solution.

## 2. Goal and non-goals

**Goal.** One sentence.

**Non-goals.**

-

## 3. Users and entry points

| Actor | Entry point | Precondition |
| --- | --- | --- |
| | | |

## 4. Scope of change

| Area | Change |
| --- | --- |
| Layer from `02` "Where a change goes" | yes or no |
| Specs | which `docs/specs/` files this makes stale |

## 5. Contract

| Call or endpoint | Request | What the code reads or returns | Notes |
| --- | --- | --- | --- |
| | | | |

**Errors the user sees:**

| Condition | Visible behaviour |
| --- | --- |
| | |

## 6. Behaviour

### 6.1 Happy path

1.

### 6.2 Alternative flows

| # | Condition | Behaviour |
| --- | --- | --- |
| | | |

### 6.3 States

| State | Behaviour |
| --- | --- |
| | |

### 6.4 Edge cases

- Empty input:
- Failure after the other side already applied the change:

## 7. Interface

Components reused, and the spec sections that hold the values. **N/A** without an interface.

## 8. Copy and messages

| Surface | Text |
| --- | --- |
| | The message key. See `07` "Interface text" |

## 9. Security considerations

Answer each. "No impact" is an answer. Rules: `04` "Secrets" and `04` "Cryptography".

- Does this add or change a destructive operation? On the first action, or after a confirm?
- Does user or record data reach a URL, a query, a shell, or an HTML sink?
- Does this store or log anything new?
- Does this add a secret?

## 10. Acceptance criteria

- [ ] AC1 — Given a state, when an action, then an observable result.

## 11. Out of scope / follow-ups

-

## 12. Open questions

| # | Question | Owner | Answer |
| --- | --- | --- | --- |
| | | | |
