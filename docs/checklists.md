# Before you change X, check Y

For contributors: one checklist per kind of change, listing every other place the change has to reach. Read it with `docs/map.md` (generated: who uses what) before every change.

**The rule:** search the repository for the name you change, change every use, update the documents, in one commit. A change that is done in one place and forgotten in another (a number removed from the panel and left in Settings) is the failure this file exists to prevent.

How to search:

- `grep -rn "<name>" web server apps docs shared cli` (the tests, the Swift code and the catalogues are all places).
- `docs/map.md` tells you the readers of a message key, a token, a test id, a storage key, a route and the importers of a module.

On this page:

- [A displayed value](#a-displayed-value-a-number-a-name-a-state-a-count-a-time)
- [A setting](#a-setting-theme-language-quick-send-window-privacy-server-address)
- [A window over the page](#a-window-over-the-page-a-dialog-a-sheet-a-popover)
- [A design token](#a-design-token-a-custom-property-of-stylesglobalcss)
- [A message](#a-message-interface-text)
- [An icon](#an-icon)
- [A style](#a-style-a-rule-in-a-css-module)
- [A server route or a field of the API](#a-server-route-or-a-field-of-the-api)
- [A feature that exists on several platforms](#a-feature-that-exists-on-several-platforms)
- [A screen of the iPhone app](#a-screen-of-the-iphone-app-anything-that-scrolls-anything-with-a-field)
- [A route of the web app](#a-route-of-the-web-app-a-page)
- [A test id](#a-test-id)
- [A release](#a-release)

## A displayed value (a number, a name, a state, a count, a time)

1. Find every place that shows it: search the message key and the data field. Typical places:
   - the screen, the owner's view and the guest's view;
   - the phone layout and the wide layout;
   - the Share popover and the Share screen;
   - the Settings window and the panel;
   - the chat head, the toast, the document title;
   - the aria-label and the tooltip;
   - the native app's window.
2. Hiding or removing it: hide it everywhere in one commit; remove its message from `en.json` and the nine catalogues; remove its test and its `docs/specs/` lines.
3. Changing its format: `lib/format.ts` and every caller; the plural forms in each catalogue; the Arabic digits and the order of the number and the unit (`keepSizesWhole` in `i18n`).
4. A number that counts while it is on the screen (a countdown, a clock) is drawn through `Digits` (`web/src/components/Digits.tsx`): the interface font has no tabular figures, so a number drawn as plain text gets wider and narrower every second and moves its line with it. What is read aloud, selected and copied stays the number itself (`web/test/digits.test.tsx`, `web/e2e/countdown.spec.ts`).

## A setting (theme, language, quick send, window privacy, server address)

1. The places a setting lives:
   - its storage key (map.md, "Settings, storage keys and platform switches");
   - the web control (`AppSettings`, `QuickSendSettings`, `WindowPrivacySettings`, `LanguagePicker`, the footer);
   - the native app's menu and `apps/apple` (Swift reads some keys);
   - the embed parameters (`lib/embed.ts`).
2. Adding, hiding or removing one: every control that shows it, every reader of its key, the default, the migration of a stored value, the spec and the CHANGELOG.
3. A switch in a window keeps the shared `SwitchRow`; its look is changed there once.

## A window over the page (a dialog, a sheet, a popover)

1. Use the shared frame (`docs/design.md`, "Windows"): buttons fixed, the body scrolls; the head is fixed too, except in Settings, where the title scrolls with the content. No window gets its own scrolling and no window styles its own scrollbar (`--scroll-thumb` in `global.css`).
2. Add it to `web/e2e/modals.spec.ts` and check it by eye at 240 to 500 px high, phone, tablet, desktop, light, dark, English and Arabic.
3. Focus: the window calls `useModalFocus(box)` (`web/src/hooks/useModalFocus.ts`; `docs/specs/app-frame.md`, FRAME-FOCUS-01…05) after the effect that focuses its first control.
   - The focus goes in, Tab and Shift+Tab stay inside, and the focus returns to the button that opened the window.
   - That effect runs once per opening: it reads the close callback through `useLatest` (`web/src/lib/useLatest.ts`) and never lists it as a dependency, or the page behind, drawing itself again, takes the focus back each time (`web/test/windowFocusOnce.test.tsx`).
   - Escape and the press on the dimmed screen are the window's own.
   - `aria-modal`, the labelled title.
   - Add it to `web/e2e/modalFocus.spec.ts`.

## A design token (a custom property of `styles/global.css`)

1. Both theme blocks (light `:root`, dark `[data-theme]` and the media query) change together.
2. map.md, "Tokens", lists the files that use it; look at each in both themes.

## A message (interface text)

1. `t()` only; the key goes to `en.json` and the nine other catalogues in one commit (`web/test/i18n.test.ts`).
2. map.md, "Messages", lists every reader of the key: a change of meaning is checked in each.
3. Sizes, numbers and the right-to-left languages: no hidden characters in catalogues; `keepSizesWhole` adds the mark at run time.
4. A line break written into a message (`<br></br>`) has a space before it in a language written with spaces, and none in Japanese and Chinese: a layout that does not draw the break must not run the words on its two sides together (`docs/i18n/README.md`; `web/test/i18n.test.ts`).
5. A text that appears in the native app (Swift strings, the App Store listing, `apps/apple`) is a separate place.

## An icon

1. `components/Icons.tsx`: a directional icon (an arrow, a chevron) passes `directional` so that it mirrors in Arabic.
2. Every user of the icon (grep its name), both themes, the size in each place.
3. The favicon and the app icons are generated assets under `apps/apple` and `web/public`.

## A style (a rule in a CSS module)

1. Logical properties only (`padding-inline`, `margin-inline`, `inset-inline-start`, `border-start-start-radius`); `--dir-sign` for a number that changes sign in Arabic. No `left`, `right`, `translateX` or a corner radius written by hand for one direction.
2. A class has all its rules in one file; the importers of the file are in map.md, "Style files".
3. Three widths, both themes, `prefers-reduced-motion`, Arabic; `web/e2e/rtl.spec.ts` and `layout.spec.ts`.
4. One width ends the phone's layout on every surface: `(max-width: 599px)` is a phone's, `(min-width: 600px)` the wide one (`docs/specs/app-frame.md`, FRAME-OFF-01).
   - Never 560 or 561: a window between two thresholds gets neither layout.
   - A script that must agree with a style sheet asks the same query (`SharePopover.tsx`, `AppSettings.tsx`, `PHONE_MAX` in `dotFieldModel.ts`).
   - The other widths that change a layout: 900 px (the header's links stand in the header from 901 px, `web/e2e/header.spec.ts`) and, on the website, 768 px (the guide stands beside the tool from there).

## A server route or a field of the API

1. `server/src/routes/` (and its JSON schema), `server/src/service/`, `shared/contract.d.ts`, `web/src/api/http.ts` and its checks in `schemas.ts`, `memory.ts` (tests), `docs/api.md`, `docs/format.md` when the wire changes, `cli/`, the Swift code, the conformance test.
2. A change of the protocol: `architecture.md`, `threat-model.md`, an ADR, and the version labels in `labels.ts` and `server/src/exchangeKeys.ts` together.

## A feature that exists on several platforms

The website, the Mac app, the iPhone and iPad app and the embed (`?embed=1`) can each show or hide it (`isApp`, `isEmbed` in map.md).

- When it is hidden on one, check the others for the same entry point:
  - a menu row;
  - a footer link;
  - a settings row;
  - a keyboard shortcut;
  - a deep link;
  - an empty-state text.

## A screen of the iPhone app (anything that scrolls, anything with a field)

### Never scrolled as a page

**The iPhone app is never scrolled as a page, and the iPad app is not either.** It must feel like a native app: no whole-screen scrolling, no rubber band, and when the keyboard opens the screen is shortened above it, not panned under the status bar.

How it is kept:

- The web view's own scrolling is off and its offset is held at zero, on the iPhone and on the iPad (`WebController.swift`).
- `html[data-app='ios']` and `html[data-app='ipados']` are fixed with `overflow: hidden` and `overscroll-behavior: none` (the iPad in its frame and in a window as narrow as a phone, where it is laid out as the phone is: `docs/specs/app-frame.md`, FRAME-KBD-02, FRAME-KBD-03).
- `#root` is the only scroller and is as tall as the visible screen (`lib/appViewport.ts` sets `--app-h` and `--app-top` from `visualViewport`, fallback `100dvh`).

A new screen:

- Its content goes inside the shell (it scrolls inside `#root`, or in its own list or window body).
- Its field sits at the foot above the keyboard.
- Nothing uses `100vh`, `position: sticky` against the document or `window.scrollTo`.

Controls and sheets:

- A control gets its hover inside `@media (hover: hover)` (the PostCSS plugin does it; never rely on `:hover` to show a state) and a pressed state a finger sees.
- A new tab, switch or button that matters carries `data-haptic` (`web/src/lib/haptics.ts`).
- A sheet slides out, not just in.
- A list of choices on the phone is a bottom sheet.

Check with `web/e2e/appFeel.spec.ts` and `web/e2e/appScroll.spec.ts` (mobile project; the framed iPad on the tablet project). The app itself cannot be run in the cloud, so say that a device check is still due.

### Layers

**Layers use the z-index scale.**

- Never write a number for `z-index`: use the tokens in `global.css` (`--z-header` < `--z-sheet-backdrop` < `--z-sheet` < `--z-modal` < `--z-select`/`--z-toast`).
- A new sheet or window sits above the site's header with its backdrop covering the whole screen, and the header is `inert` while a sheet is open (`web/e2e/sheetOverHeader.spec.ts`).

### Safe areas

**Modals respect safe areas on iPhone.**

- Any new window, sheet or full-screen layer is checked on 375, 393, 430 and 440 px with the island stand-in (`--safe-top: 62px`, `--safe-bottom: 34px`, set on `html` by `web/e2e/safeAreas.spec.ts`):
  - its top edge is below the top inset;
  - a centred window ends above the bottom inset;
  - nothing of it covers the status bar zone.
- Landscape side insets and the keyboard case are looked at by hand.
- Use the `--safe-*` variables, never `env()` directly (design.md, "Windows").
- Not verified in the cloud: real WebKit, a real island (no WebKit there).

### The frame and the strip

**The frame and the system's strip (iPhone Duo, iPad, a phone on its side).** From 600 pt of width, and on iPhone Duo at any width, the app stands in a frame with its controls in a rail (`html[data-frame]`, `html[data-bar]`; spec `docs/specs/app-frame.md`).

- A new screen is looked at in the frame too:
  - the outer display of iPhone Duo standing (466 x 678 pt, a strip of 84 pt on the right) and on its side with the strip on either side (678 x 466 pt);
  - the inner display on its side (951 x 669 pt) and standing (669 x 951 pt);
  - an iPad both ways.
- Its content scrolls inside its pane, never the frame.
- Anything it opens under a button stays inside the pane or comes up as a sheet.
- A sheet or a window over the whole screen keeps what it holds between `--safe-left` and `--safe-right`.
- A hint is placed by `useTipPlacement`.
- A breakpoint in the window's width does not say how wide the pane is: beside the strip the frame is 72 pt narrower and beside the rail's gutter 64 pt, and the guide takes 231 to 300 pt of the card. So a row or a panel is also looked at:
  - where the pane is at its narrowest, 369 pt beside the guide (the inner display standing, an iPad window of 645 pt standing, the Mac's window of 600 pt);
  - in windows of 599, 600, 785 and 786 pt with a strip of 84 pt, in the longest languages.
- A window under 600 pt has the phone's layout whatever it is a window of (FRAME-OFF-01): a screen is looked at in an iPad's and the Mac's window of 561 and 599 pt too.
- A screen that everybody opens must fit the shortest frames, the outer display on its side (678 x 466 pt) and a phone on its side (852 x 393 pt), in the languages with the longest words (German, Spanish, French, Portuguese, Japanese): it fits, or it gives up what it can do without (FRAME-FIT-01, FRAME-FIT-02).
- A rule for a pane as narrow as a phone's screen is written for `html[data-pane='compact']` (FRAME-DET-05, FRAME-PANE-07), which the Mac's window carries too, never for a width of the window.
- A phone rule for `.appShell`, `.appShellMain` or `.appCard` is scoped with `html:not([data-frame])`.
- Check with `web/e2e/duo.spec.ts`, `duoSheets.spec.ts`, `duoMap.spec.ts`, `duoKeyboard.spec.ts`, `duoPanes.spec.ts` and `duoFoot.spec.ts` (mobile project), `duoNarrow.spec.ts` and `duoFit.spec.ts` (tablet project).

## A route of the web app (a page)

- `App.tsx`
- the header and the phone menu (`Layout`)
- the footer
- `HomePage` links
- `web/public/robots.txt`, and the sitemap, llms files, and `/agents.md` served by `server/src/pages.ts`
- the document title message
- the server's static fallback (`server/src/pages.ts`)
- the old addresses that redirect

## A test id

- map.md, "Test ids", gives the setter and the readers: rename in all of them (`web/test`, `web/e2e`).

## A release

- `docs/CHANGELOG.md`
- the version in the four `package.json` files and the lock file
- `node apps/apple/sync-web.mjs`
- `node scripts/gen-map.mjs`
- `npm run check`
- the e2e
