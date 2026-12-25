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
2. Hiding or removing it follows `.cursor/rules/docs-with-code.mdc`. Remove its message from `web/src/i18n/messages/en.json` and from `de`, `fr`, `es`, `pt-BR`, `ja`, `ko`, `zh-Hans`, `hi` and `ar`; remove its test and its `docs/specs/` lines.
3. Changing its format: `lib/format.ts` and every caller; the plural forms in each catalogue; the Arabic digits and the order of the number and the unit (`keepSizesWhole` in `i18n`).
4. A counting number follows [docs/design.md](design.md) under [Rules](design.md#rules).

## A setting (theme, language, quick send, window privacy, server address)

1. The places a setting lives:
   - its storage key (map.md, "Settings, storage keys and platform switches");
   - the web control (`AppSettings`, `QuickSendSettings`, `WindowPrivacySettings`, `LanguagePicker`, the footer);
   - the native app's menu and `apps/apple` (Swift reads some keys);
   - the embed parameters (`lib/embed.ts`).
2. Adding, hiding or removing one: every control that shows it, every reader of its key, the default, the migration of a stored value, the spec and the CHANGELOG.
3. A switch in a window keeps the shared `SwitchRow`; its look is changed there once.

## A window over the page (a dialog, a sheet, a popover)

1. The frame is [docs/design.md](design.md) under [Windows](design.md#windows). A new window joins `web/e2e/modals.spec.ts`, `web/e2e/modalFocus.spec.ts`, `web/e2e/safeAreas.spec.ts` and `web/test/windowFocusOnce.test.tsx`.

## A design token (a custom property of `styles/global.css`)

1. Both theme blocks (light `:root`, dark `[data-theme]` and the media query) change together.
2. map.md, "Tokens", lists the files that use it; look at each in both themes.

## A message (interface text)

1. Visible text goes through `t()` in `web/src/i18n/`. A new message is added to `en.json` and to `de`, `fr`, `es`, `pt-BR`, `ja`, `ko`, `zh-Hans`, `hi` and `ar`. Headings have no trailing period. When the catalogues change follows `.cursor/rules/docs-with-code.mdc`. `web/test/i18n.test.ts` runs inside `npm run check`.
2. map.md, "Messages", lists every reader of the key: a change of meaning is checked in each.
3. Sizes, numbers and the right-to-left languages: no hidden characters in catalogues; `keepSizesWhole` adds the mark at run time.
4. A line break written into a message follows [docs/i18n/README.md](i18n/README.md) under [How the interface is translated](i18n/README.md#how-the-interface-is-translated). The test is `web/test/i18n.test.ts`.
5. A text that appears in the native app (Swift strings, the App Store listing, `apps/apple`) is a separate place.

## An icon

1. `components/Icons.tsx`: a directional icon (an arrow, a chevron) passes `directional` so that it mirrors in Arabic.
2. Every user of the icon (grep its name), both themes, the size in each place.
3. The favicon and the app icons are generated assets under `apps/apple` and `web/public`.

## A style (a rule in a CSS module)

1. Logical properties are [docs/design.md](design.md) under [Layout rules](design.md#layout-rules-every-direction-every-state).
2. A class has all its rules in one file; the importers of the file are in map.md, "Style files".
3. Three widths, both themes, `prefers-reduced-motion`, Arabic; `web/e2e/rtl.spec.ts` and `layout.spec.ts`.
4. The phone layout is FRAME-OFF-01 in `docs/specs/app-frame.md`. Other page widths are [docs/design.md](design.md) under [Breakpoints](design.md#breakpoints). The website guide is FRAME-PANE-06 in that spec.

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

The fixed page is FRAME-KBD-02 and FRAME-KBD-03 in `docs/specs/app-frame.md`. The checks are `web/e2e/appFeel.spec.ts` and `web/e2e/appScroll.spec.ts` (mobile project; the framed iPad on the tablet project). The app itself cannot be run in the cloud, so say that a device check is still due.

A new screen:

- Its content goes inside the shell (it scrolls inside `#root`, or in its own list or window body).
- Its field sits at the foot above the keyboard.
- Nothing uses `100vh`, `position: sticky` against the document or `window.scrollTo`.

Controls and sheets:

- A control gets its hover inside `@media (hover: hover)` (the PostCSS plugin does it; never rely on `:hover` to show a state) and a pressed state a finger sees.
- A new tab, switch or button that matters carries `data-haptic` (`web/src/lib/haptics.ts`).
- A sheet slides out, not just in.
- A list of choices on the phone is a bottom sheet.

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
- Windows and sheets read the safe area as `var(--safe-top)`, `var(--safe-right)`, `var(--safe-bottom)` and `var(--safe-left)`. `web/src/components/Layout.module.css`, `web/src/pages/pages.module.css` and the toast in `web/src/components/ui.module.css` still read `env(safe-area-inset-*)`.
- Not verified in the cloud: real WebKit, a real island (no WebKit there).

### The frame and the strip

A new screen in the frame follows `docs/specs/app-frame.md`. The checks are the tests named there.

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
