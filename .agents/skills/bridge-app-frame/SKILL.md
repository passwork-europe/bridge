---
name: bridge-app-frame
description: Work on, review or test the framed layout of the Bridge iPhone and iPad apps (iPhone Duo, iPad, a phone on its side): the frame, the rail of controls, the system's strip, sheets that keep out of it, the width of the step guide, the compact pane beside it and the screens that fit a short frame. Use for any change to the app's shell, its safe areas, the rail, the two panes of the tool's card, or a window or sheet that opens in the app, and for a hint, the Share dropdown, the focus of a window, the guide's width or the width where the phone's layout ends on any surface (the website and the Mac app too).
---

# The framed app

On iPhone Duo, on an iPad and on a phone on its side the app stands in a frame on the dotted page, with its controls in a rail of glass capsules; on iPhone Duo the rail stands in the system's strip. Every rule is a numbered requirement in `docs/specs/app-frame.md`: read it before you edit, and cite the numbers (`FRAME-RAIL-04`) in the commit, the review and the tests. A behaviour change follows `.cursor/rules/docs-with-code.mdc`.

## Where it lives

| Part | Files |
|---|---|
| Reading the screen: `html[data-frame]`, `html[data-bar="left\|right"]`, `html[data-pane="compact"]` | `web/src/lib/appFrame.ts`, started from `installApp()` in `web/src/lib/app.ts`: `followAppFrame()` for the iPhone and iPad apps, `followWindowPane()` for the Mac app (the pane's mark alone) |
| The guide's width and its margins | `--app-sidebar` in `Layout.module.css` (the apps), `.appSplit` in `pages.module.css` (the website, widths in FRAME-PANE-06, scoped `html:not([data-app])`), the guide's `padding-inline` in `pages.module.css`; the Mac's Settings row on the guide's line in `Layout.module.css` |
| A screen that fits a frame too short for it (FRAME-FIT-01, 02) | `web/src/hooks/useFrameFit.ts` (marks the screen `data-tight="1\|2\|3"`), called by `HomeTiles.tsx`; what each step gives up: the `[data-tight]` rules of `Home.module.css` and `pages.module.css`; "Enter the code" in a short frame: the two `max-height` blocks of `ConnectPage.module.css` |
| The compact pane (the tool laid out as on a phone beside the guide) | the `html[data-pane='compact']` rules of `Home.module.css`, `linkOptions.module.css`, `Share.module.css`, `nearby.module.css`, `chat.module.css`, `SecretView.module.css`, `passwordPlate.module.css`, `ConnectPage.module.css` and `pages.module.css` |
| The shell, the frame's margins (`--frame-top\|right\|bottom\|left`), the rail (`--rail-edge`, `--rail-bottom`) | `web/src/components/Layout.module.css`, the block that starts at "The frame and the rail" |
| The rail's markup | `web/src/components/AppSettings.tsx` (`data-testid="app-rail"`, `rail-password\|chat\|receive\|scan\|settings\|how`) |
| The card as a frame, its panes, the low window | `web/src/pages/pages.module.css`, the `html[data-frame]` rules |
| Sheets out of the strip | Settings: `Layout.module.css`; Share: `popover.module.css` and `isSheet()` in `SharePopover.tsx`; expiry options: `linkOptions.module.css`; selector list: `Select.module.css` |
| The Share dropdown inside the window (the website, the Mac app; FRAME-SHEET-10) | `web/src/hooks/usePopoverPlacement.ts` (sets `--popover-shift`), called by `SharePopover.tsx` while the panel is a dropdown; `translate` and `transition: none` in `popover.module.css` |
| The width where the phone's layout ends (FRAME-OFF-01) | the max-width query in every style sheet; the same query in `isSheet()` of `SharePopover.tsx` and in `AppSettings.tsx`; `PHONE_MAX` in `dotFieldModel.ts` |
| Notices in the frame | `web/src/components/ui.module.css` (`.toastHost`; its foot is counted from `--app-top` and `--app-h`, so it stays above the keyboard) |
| Hints inside what clips them, and never under what lies over them | `web/src/hooks/useTipPlacement.ts`, used by `InfoTip.tsx` and the greyed Share in `SharePopover.tsx`; styles in `infoTip.module.css` (`--tip-shift`, `data-below`) |
| The focus of a window (every surface) | `web/src/hooks/useModalFocus.ts`, called by `ConfirmDialog.tsx`, `IncomingDialog.tsx`, `HowBridgeWorks.tsx`, `DownloadDialog.tsx`, `LocationMap.tsx`, `AppSettings.tsx` and `SharePopover.tsx` (as a sheet); no ring on a window that holds the focus itself: `[data-holds-focus]` in `web/src/styles/global.css` |
| The map over the whole window | `web/src/components/LocationMap.module.css`, the `html[data-frame]` rules |
| Safe-area variables | `web/src/styles/global.css` (`--safe-top\|right\|bottom\|left`) |
| The keyboard's marks | `web/src/lib/appViewport.ts` (`data-keyboard`, `--app-h`, `--app-top`), started for iPhone and iPad alike |
| The fixed page of the iPhone and iPad apps | `web/src/styles/global.css` (`:root:is([data-app='ios'], [data-app='ipados'])`: the document fixed, `#root` the one scroller), `.appShell` in `Layout.module.css`; the chat of a narrow window in `pages.module.css` and `chat.module.css` (FRAME-OFF-01) |

## The device's numbers

The measured sizes are the requirements in `docs/specs/app-frame.md`. This skill does not copy them.

## Invariants that are easy to break

The rule text stays in `docs/specs/app-frame.md`. This list names the requirement and the files.

- FRAME-RAIL-06, FRAME-RAIL-07. The files are the rail row in the table above.
- FRAME-FRM-05. `web/src/styles/global.css`, `.appShell` in `Layout.module.css`. Phone rules that would beat the frame are scoped `html:not([data-frame])` in `Layout.module.css` and `pages.module.css`.
- FRAME-SHEET-01, FRAME-SHEET-03, FRAME-SHEET-04, FRAME-SHEET-06. Safe areas are `07` "Themes and layout". A new sheet joins `web/e2e/duoSheets.spec.ts`, or `duoMap.spec.ts` for a window over the whole screen.
- FRAME-SHEET-03, FRAME-SHEET-05, FRAME-SHEET-08. `web/src/hooks/useTipPlacement.ts`. The case a test window cannot hit-test is `duo.spec.ts`.
- FRAME-PANE-02, FRAME-PANE-06, FRAME-PANE-07, FRAME-DET-05. `--app-sidebar`, `pages.module.css`, `COMPACT_FRAMED` and `COMPACT_WINDOW` in `appFrame.ts`, `duoPanes.spec.ts`, `appFrame.test.ts`.
- FRAME-OFF-01. The query and the scripts are the row in the table above.
- FRAME-FIT-01, FRAME-FIT-02. `web/src/hooks/useFrameFit.ts`, the `[data-tight]` rules, `duo.spec.ts`, `duoFit.spec.ts`.
- FRAME-SHEET-10. `web/src/hooks/usePopoverPlacement.ts`, `popover.module.css`.
- FRAME-SHEET-09. `web/src/components/LocationMap.tsx`, `LocationMap.module.css`.
- The Share sheet's two style blocks are `popover.module.css` and `isSheet()` in `SharePopover.tsx`.
- FRAME-FOCUS-01. `web/src/hooks/useModalFocus.ts`, `web/src/lib/useLatest.ts`, `web/test/windowFocusOnce.test.tsx`. The pipeline failure was the Tab walk of `modalFocus.spec.ts`.
- FRAME-FOCUS-05. Settings in the iPhone and iPad apps, `web/e2e/settingsOpen.spec.ts`.
- FRAME-KBD-02, FRAME-KBD-03. A rule for `html[data-app='ios']` about the page, `#root`, the shell or the chat is written for `ipados` too.
- The two renderings of a line of words are `docs/specs/app-frame.md` section 12. The pipeline setting is `07` "Themes and layout". `foot()` is in `duoFoot.spec.ts`.
- FRAME-OFF-01, FRAME-OFF-02, FRAME-OFF-03, FRAME-PANE-06, FRAME-PANE-07. A website one-column rule is scoped `html:not([data-app])`.

## Checking a change

- `npx vitest run test/appFrame.test.ts test/tipPlacement.test.tsx test/popoverPlacement.test.tsx test/frameFit.test.tsx test/sharePopover.test.tsx test/modalFocus.test.tsx test/windowFocusOnce.test.tsx test/nativeApp.test.ts` in `web/`.
- `npx playwright test e2e/duo.spec.ts e2e/duoSheets.spec.ts e2e/duoMap.spec.ts e2e/duoKeyboard.spec.ts e2e/duoPanes.spec.ts e2e/duoFoot.spec.ts --project=mobile` (the frame, the rail and the marks; the sheets and the greyed Share's card; the hint, the map, the expiry options and the language list; the notice, the keyboard and "Page not found"; the two panes; the foot of the first screen: six files in the mobile project, which the pipeline runs as two shards, with their poses and helpers in `e2e/duoShell.ts`; they set every size and the insets themselves through `Emulation.setSafeAreaInsetsOverride`, and each test has a network of its own, `e2e/network.ts`); the same six again with whole pixels, as `07` "Themes and layout" describes, which the pipeline does not run; `e2e/duoNarrow.spec.ts e2e/duoFit.spec.ts --project=tablet` (the narrow windows FRAME-OFF-01 names; the first screen and "Enter the code" in every pose and language), in both renderings too; then `e2e/appPhoneHome.spec.ts`, `e2e/safeAreas.spec.ts`, `e2e/appScroll.spec.ts`, `e2e/chatNative.spec.ts`, `e2e/settingsOpen.spec.ts`, `e2e/settingsScroll.spec.ts`, `e2e/modals.spec.ts` on the three projects, and `e2e/modalFocus.spec.ts --project=desktop` (it sets every size and shell itself) after a change to a window.
- Look at every pose in the spec's tests table, light and dark, left to right and Arabic: the first screen, a tool, a bridge, the chat, Settings, Share, the greyed Share's card (a second device must use the only view), the expiry options, a notice, the full-screen map, a failed link.
- A row of buttons or a panel inside a pane: also the compact pane at its narrowest and the widths FRAME-PANE-02 names, in the longest languages (German, Portuguese, Arabic).
- A screen that everybody opens: the shortest frames `docs/specs/app-frame.md` names, in the languages `07` "Interface text" names. It fits, or it gives up what it can do without (FRAME-FIT-01, 02); what still scrolls is written into the spec's section 10 with its points.
- The foot of the first screen with something shared (`docs/specs/shared.md`, SHARED-LINE-03) in those languages: the words of Spanish, French and Portuguese do not fit one line on a phone's width.
- The geometry tests run in Chromium. Say plainly what was and was not looked at in the iPhone Duo simulator or on the device (spec section 12).

## Review checklist

1. Which requirement numbers does the diff touch? Is each still true, and is the spec updated?
2. The frame, the page scroll, the rail, the strip, the focus, Arabic, the narrow window and the short frames are the matching FRAME numbers in `docs/specs/app-frame.md`. Measure; do not guess.
