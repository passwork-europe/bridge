---
name: apple-ios-design
description: Apple design for the Bridge iPhone, iPad and Mac shell. Judges native chrome against Apple's Human Interface Guidelines. Use when a change touches the Apple shell, its icon, its native strings, or a system control the shell draws.
---

# Bridge Apple design

The screens of the iPhone, iPad and Mac apps are the web client. The shell is `11` "The project". The framed layout is `docs/specs/app-frame.md`. The file table and the store listing are `apps/apple/README.md`. Native strings are `docs/i18n/apple.md`. This skill judges the native chrome the shell draws. It does not restate those specs.

Do not redraw the web page as a native SwiftUI screen. Do not put cryptography in the shell: `04` "Cryptography". The page does the seal, as `11` "The project" says.

## Prerequisites

- `docs/specs/11-apple.md`
- `docs/specs/app-frame.md`
- `apps/apple/README.md`
- `docs/i18n/apple.md`
- `docs/specs/04-security.md`

## After reading the task

Follow `.cursor/rules/diagnose-before-acting.mdc`.

## How you work

```
- [ ] Read `11` "The project" and `apps/apple/README.md` before editing `apps/apple/`
- [ ] A framed layout change follows `docs/specs/app-frame.md` and `.claude/skills/bridge-app-frame/SKILL.md`
- [ ] For a native control the shell draws, read the matching Human Interface Guidelines page. Do not recall the numbers
- [ ] The icon is rendered by `web/tools/apple-icon`. Do not paint a second icon
- [ ] A native string change follows `docs/i18n/apple.md`
- [ ] A behaviour change follows `.cursor/rules/docs-with-code.mdc`
```

The Human Interface Guidelines are at https://developer.apple.com/design/human-interface-guidelines/. Append `.md` to a page address to read the markdown.

## Quality bar

Reject a shell change that redraws the web page as SwiftUI, that restates a `FRAME-*` requirement, or that moves cryptography out of `web/src/crypto/`.

## Anti-patterns

- Letting the phone's bar drop when Shared opens. `15f2022` kept the bar on the Shared page. The requirement is SHARED-TAB-02 in `docs/specs/shared.md`. The framed layout is `docs/specs/app-frame.md`.

## How you report

Use the labels in `.claude/skills/bridge-reviewer/SKILL.md` under "How you report".
