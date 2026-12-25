# 07 — Interface

## Scope

This spec owns cross-cutting interface rules: where text lives, and which document owns layout. It does not own a feature's states (the feature spec) or the token values ([docs/design.md](../design.md)).

## Interface text

Visible interface text goes through `t()` in `web/src/i18n/`. Do not write a visible English string in a component. A new message is added to `web/src/i18n/messages/en.json` and to these catalogues: `de.json`, `fr.json`, `es.json`, `pt-BR.json`, `ja.json`, `ko.json`, `zh-Hans.json`, `hi.json`, `ar.json`. When that addition happens follows `.cursor/rules/docs-with-code.mdc`. `web/src/i18n/messages/untranslated.json` lists keys that are intentionally still the English source; it is not an eleventh catalogue. `web/test/i18n.test.ts` fails a missing key.

Glossary and style per language are in `docs/i18n/`. Headings have no trailing period.

## Themes and layout

Both themes, three widths (desktop, tablet, phone), `prefers-reduced-motion`, and both directions (left to right, and Arabic) are part of an interface change. Styles follow [docs/design.md](../design.md) under [Layout rules](../design.md#layout-rules-every-direction-every-state). Window rules are [docs/design.md](../design.md) under "Windows". Page widths are [docs/design.md](../design.md) under "Breakpoints". Frame behaviour is [docs/specs/app-frame.md](app-frame.md). This spec does not copy those measurements.

A new window joins `web/e2e/modals.spec.ts`, `web/e2e/modalFocus.spec.ts`, `web/e2e/safeAreas.spec.ts` and `web/test/windowFocusOnce.test.tsx`. Windows and sheets read safe areas as `var(--safe-top)`, `var(--safe-right)`, `var(--safe-bottom)` and `var(--safe-left)`. Those variables are defined from the environment insets in `web/src/styles/global.css`. The shell, the site menu and the phone foot in `web/src/components/Layout.module.css`, the guide and the chat padding in `web/src/pages/pages.module.css`, and the toast in `web/src/components/ui.module.css` still read `env(safe-area-inset-*)`.

The iPhone and iPad apps are not scrolled as a page. The check is [docs/checklists.md](../checklists.md) under "A screen of the iPhone app" and `web/e2e/appScroll.spec.ts`.

A layout test must hold with font hinting `none` and `full`. Do not assert a line of words to a fit of a few pixels. The switch is `E2E_FONT_HINTING` in `web/playwright.config.ts`. Where the pipelines set that switch is `13` "What a push does". The `full` run is by hand.

The filled example of a feature spec is [docs/specs/features/download-window.md](features/download-window.md). Current behaviour of that window is owned there.

## What this spec does not cover

- Token values and the window measurements — [docs/design.md](../design.md)
- Apple Human Interface Guidelines — `.claude/skills/apple-ios-design/SKILL.md`

## Open questions

| # | Question | Owner | Answer |
| --- | --- | --- | --- |
| 1 | None | | |
