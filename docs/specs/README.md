# Feature specs

## Scope

This file owns the rules for writing a feature spec and the list of feature specs. It does not own any feature's behaviour. The ownership sentence is in `AGENTS.md` under "Ownership".


A spec says what a feature does down to the smallest detail, so that everyone who builds, reviews and tests it works from one text instead of from memory. The quality of the feature, of its review and of its tests depends on it: a behaviour that is not written here cannot be checked, and a check that is not tied to a written behaviour proves little.

This page holds the rules every spec follows, what a spec contains, how requirements are numbered, and the list of specs.

## The rule

- Every feature has a spec in this folder, and every behaviour a user can see or a server can be asked about is a numbered requirement in it.
- Code, tests and reviews point at requirement numbers (`CHAT-CP-03`).
- A change to behaviour follows `.cursor/rules/docs-with-code.mdc`.
- A spec states what is verified and what is not, in a section called "Not verified": a statement about a thing nobody has run is marked as such.
- The repository language is `03` "Repository language". Specs hold no secrets and no real credentials.

## What a spec holds

1. **Purpose and scope**: what the feature is for, who uses it, what it is not.
2. **Surfaces**: every place it exists (web, Mac app, iPhone and iPad apps, server, CLI) and what differs per place.
3. **Flows**: each path through it, step by step, from the first action to the last state.
4. **States**: a table of every state a screen or object can be in, what shows, what is enabled, how it is entered and left.
5. **Rules and limits**: numbers, timings, sizes, wording that must not drift. Interface text is named by its message key, as `07` "Interface text" says.
6. **Edge cases and failures**: what happens when it goes wrong, and what the person is told.
7. **Security and privacy**: what must never be logged, stored, shown or sent, and where each is enforced.
8. **Layout and motion**: the measurable rules (widths, alignment, themes, reduced motion).
9. **Tests**: which test covers which requirement, and what has no test yet.
10. **Not verified and open questions**.

## Requirement numbers

A requirement number has the form `<FEATURE>-<AREA>-<NN>`.

- A number is never reused and never renumbered.
- A removed requirement is struck through and kept with its number.
- Write one testable sentence per number, using "must" for a rule and "may" for a freedom.

## Specs

| Feature | Spec |
|---|---|
| Secret chat (web, Mac, iPhone, iPad, ⌘⌥S shortcut) | [Secret chat](secret-chat.md) |
| Responsible use (manifesto page) | [Responsible use](responsible-use.md) |
| Privacy (policy page) | [Privacy](privacy.md) |
| The list of chats on the device (the page `/chats`; its tab was replaced by Shared) | [The list of chats on this device](chats-list.md) |
| Folder share (proposal): hotkey/drop a folder, browse and download as zip | [Folder share](folder-share.md) |
| Shared: the links and chats this device made, revoke at any moment (lists in the tools, the Shared page, the Mac's line, the iPhone tab) | [Shared](shared.md) |
| The framed app: iPhone Duo, iPad, a phone on its side (the frame, the rail, the system's strip) | [The framed app](app-frame.md) |
| Storage: records in MongoDB, files on a disk or in S3, what survives a restart | [Storage](storage.md) |
| Public pages, the sitemap, llms files, and the agent guide | [Public pages and agents](discovery.md) |
| Download window (the filled example of the feature-spec template) | [Download window](features/download-window.md) |

How to change the repository: [AGENTS.md](../../AGENTS.md).
