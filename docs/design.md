# Design

How the Bridge interface looks and behaves, for anyone who changes it: the product decisions, the tokens, the layout rules, the windows, every screen in detail, the colours, the motion and the native apps.

Source of truth: the Bridge design (1280 px artboards). The interface follows it for the card states (input, encrypting, encrypted, share: link / QR / connect code) and the developers page. The app window at `/` (no landing around it, send / receive intents, options folded under a summary line), the read-only secret view with the decrypt effect and the two-way channel are product decisions (below) and use the same tokens.

On this page:

- [Product decisions](#product-decisions)
- [Tokens](#tokens-websrcstylesglobalcss)
- [Rules](#rules)
- [Layout rules: every direction, every state](#layout-rules-every-direction-every-state)
- [Windows](#windows)
- [Dot background](#dot-background)
- [App window and step guide](#app-window-and-step-guide)
- [Chat](#chat)
- [App window details](#app-window-details)
- [Colours](#colours)
- [Motion](#motion)
- [The native apps](#the-native-apps)
- [The framed app: iPhone Duo, iPad, a phone on its side](#the-framed-app-iphone-duo-ipad-a-phone-on-its-side)
- [The iPhone and iPad apps never scroll as a page](#the-iphone-and-ipad-apps-never-scroll-as-a-page)

## Product decisions

- **Opening the site:** Open the site → the app window, nothing else. “How Bridge works” is a window over the page: it opens from the button under the guide on the first screen; the old `/about` address opens the home page with it.
- **First screen:** three ways to send — **Password or text**, **File**, **Secure chat** — and, set apart below “Or the other way round”, **Receive on this device**; each opens one focused panel (`/?do=…`). Password and file are read-only bridges; secure chat and receive are two-way (`mode: chat`), the owner's intent is kept per bridge (`bridge.purpose.<id>`) for the wording.
- **Read-only sharing:** sharing a password or file is read-only for the recipient (`mode: secret`); a conversation is the Secure chat tile. The recipient's screen says what they got (“Someone shared a secret with you” / “Someone opened a channel with you”).
- **Decrypting in front of the recipient:** the secret decrypts in front of the recipient (`DecryptText`: random glyphs settle into the text), the card unfolds on open; both respect `prefers-reduced-motion`.
- **Messages:** set in the interface font; the owner can delete any item or the whole bridge while the window is open.
- **Settings stay out of the way:** one summary line (“Expires in 24 hours · 1 view”) that expands to two compact pickers (time to live; views, or devices that can join for a chat).
- **The dot field** is flush with the right edge and at least 92 % of the viewport wide; extra columns are generated on the left so the dots always reach past the middle.

## Tokens (`web/src/styles/global.css`)

### Type

The interface face is Passwork SF Pro: the company's own face, a modified Inter, under the SIL Open Font License. Its weights 400, 500 and 700, Latin and Cyrillic files, are in `web/public/fonts/`, served from the site itself; its CSS family name is `Passwork`. The system fonts stand in while it loads.

| Token | Value | Used for |
|---|---|---|
| `--font` | `"Passwork", -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, "Segoe UI", Roboto, sans-serif` | The interface |
| `--mono` | `"Passwork", ui-monospace, "SF Mono", Menlo, Consolas, monospace` | Code samples, set in Passwork SF Pro too |
| `--font-password` | Atkinson Hyperlegible Mono | Passwords |

| Weight | Used for |
|---|---|
| 400 | Text, buttons, labels, chat |
| 700 | Headings, numbers, active tab |

No other weights.

### Sizes

| Element | Size |
|---|---|
| H1 | 56/65 |
| H2 | 40/50 |
| Card title | 28/35 |
| Lead | 18/26 |
| Body | 16/20–22 |
| Small labels | 12 caps with 0.1em tracking |
| Connect code | 80/80 with 0.1em tracking |
| Link in overlay | 40 |

### Theme

Colours: see [Colours](#colours).

Dark theme follows the system (`prefers-color-scheme`) with a three-state switcher in the header (system → light → dark), stored in `localStorage`. Every color is a variable; the dark set is defined for `[data-theme=dark]` and for `[data-theme=auto][data-system=dark]`.

### Radii, shadows and grid

| Radius | Value |
|---|---|
| Controls | 8 |
| Pills | 6 |
| Segmented control | 10/8 |
| Field | 16 |
| Cards and the guide panel | 25 |
| Attach button | 100 |

| Shadow | Value |
|---|---|
| Card | `0 10px 25px rgba(39,66,113,.05)` |
| Buttons | `0 5px 20px rgba(0,0,0,.10)` |

| Grid | Size |
|---|---|
| Container | 1064 px (108 px margins at 1280) |
| Cards | 1065 × 479 |
| Steps panel | 1065 × 240 |

## Rules

- **Headings** have no trailing periods; two-line headings have lines of different length.
- **Only the main message is large;** secondary text is small and never decorative.
- **Components are real controls:** the share tabs use `role=tablist`, expiry and views are radio groups with arrow-key support, dialogs are `role=dialog aria-modal`.
- **Touch targets ≥ 44 px, text contrast ≥ 4.5:1** in both themes (checked by axe in the e2e suite).
- **A number that counts while it is on the screen** (a bridge's countdown, the clock of the Cases page) keeps its width: every digit is drawn in a box as wide as the font's "0" (`components/Digits.tsx`). The interface font has no tabular figures, and `font-variant-numeric: tabular-nums` changes nothing in it: drawn as plain text the number would get wider and narrower every second and move the words after it. What is read aloud, selected and copied is the number itself (`web/e2e/countdown.spec.ts`).
- **The header's words stand on one line in every language.** The links stand in the header from 901 px of window; up to 900 px they are in the menu, behind the menu button, as on a phone (in Spanish the brand and the links need 858 px with the letters' own widths and 864 px with whole pixels). A menu left open closes when the window is widened to where the links are back (`web/e2e/header.spec.ts`).

### Breakpoints

| Width | What changes |
|---|---|
| 1100 | Steps panel to two columns |
| 900 | Single-column cards, stacked controls, the header's links in the menu |
| 599 | The phone's layout: its type scale, one-column steps, sheets from the bottom |

One width ends the phone's layout on every surface, and the wide one starts at 600 (`docs/specs/app-frame.md`, FRAME-OFF-01); on the website the step guide stands beside the tool from 768.

## Layout rules: every direction, every state

- **No layout ships without autotests and a manual look at every state.**
  - The autotests are `web/e2e/rtl.spec.ts` (every main screen in English and in Arabic, in both themes, in the three project widths: nothing runs past the screen, the guide lies inside its card with the card's corners on its outer side, the header is mirrored, the picture on Cases is round, a code reads from the left) and the geometry tests of `layout.spec.ts`.
  - The manual look is every state in both directions, both themes, desktop, tablet and phone: home, the forms (empty and filled), file chosen, chat creation, the share screen (link, QR code, code, Nearby), receive, the bridge page (sealed, opened, expired, not found), settings, the download window, “How Bridge works”, errors and notices.
- **Logical properties, never left and right.** `padding-inline`, `margin-inline`, `inset-inline-start`, `border-start-start-radius`, `text-align: start`, and `--dir-sign` (+1 or -1, `styles/global.css`) for a number that must change sign (a nudge, a slide, a hairline). The only physical left and right in the styles are the device's own safe-area insets. A four-value `padding`, `margin` or `border-radius` with a different left and right is the usual place a layout breaks in Arabic.
- **A picture drawn by coordinates** (the hub on Cases, the diagram in “How Bridge works”) is `direction: ltr` and keeps its words readable (`unicode-bidi: plaintext`); a code sample (`pre`, `code`), a link and the code a person types are left to right in every language.
- **An arrow that points the way things go** (forward, back, out) carries `data-flip` and turns round in a right-to-left language (`glyph(…, true)` in `Icons.tsx`).
- **A size in a right-to-left sentence** (“100 MB”) gets a left-to-right mark in front on the way out (`keepSizesWhole` in `web/src/i18n/index.tsx`); the catalogues hold no hidden characters.

## Windows

A window over the page (a dialog, "How Bridge works", the download window, the settings sheet, the Share dropdown and its phone sheet) is a column with three parts: the head, the body, the buttons.

- The buttons never scroll away; only the body scrolls, and it never passes its scrolling on to the page behind it.
- The head stays too in the short windows (the confirm dialogs, the download window, "How Bridge works", the nearby request, the Share dropdown).
- Nothing sticks with a background, a divider or a shadow of its own.

**Settings is the exception:** the whole window scrolls as one page: the title, the groups and Done are one column, no scrollbar is drawn and nothing stays (no bar, no sticky button; `web/e2e/settingsScroll.spec.ts`). Its switches are the Mac's own size, 38 × 22 with an 18 knob (`SwitchRow.module.css`).

The rules for every window:

- **The shared frame.** Use the shared frame in `components/ui.module.css`: `.modal` (a flex column with a `max-height` of the screen less its margins, `overflow: hidden`), `.modalHead` or the title alone, `.modalBody` (`flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; position: relative`), `.modalActions` or `.modalFoot` for the buttons. "How Bridge works" (`how.module.css`: `.top`, `.scroll`, `.foot`) and the Share popover (`popover.module.css`: `.headBox`, `.body`) are the same frame with their own look. Never patch a single window with its own scrolling.
- **Scrollbars.** Scroll areas look alike everywhere: one thin scrollbar with no visible track, in the theme's own ink (`--scroll-thumb`, `--scroll-thumb-hover`; `scrollbar-width: thin` and `scrollbar-color` for current WebKit, `::-webkit-scrollbar` for older), set once in `styles/global.css`. A new scroll area takes it for free; never style a scrollbar in a component, and never leave the system's thick track showing (a Mac with a mouse shows it).
- **Clipping.** The body is `position: relative` so that nothing placed absolutely inside it escapes the clipping and makes the window itself scroll.
- **The close button.** A close button sits on the window, outside the body, so it stays too.
- **A window holds the focus** (`hooks/useModalFocus.ts`; `docs/specs/app-frame.md`, FRAME-FOCUS-01…05).
  - When it opens the focus is inside it, on the control the window chooses or else on the window itself (which shows no ring).
  - Tab and Shift+Tab go round inside it.
  - When it closes the focus is back on the button that opened it, unless the person has put it elsewhere.
  - The window puts the focus once, when it opens: the page behind may draw itself again every second (a bridge's countdown) and must not get the focus thrown back to Cancel or Close.
  - Of several windows only the top one holds it.
  - Settings in the iPhone and iPad apps moves no focus on opening (WebKit would scroll the sheet to it); the first Tab of an attached keyboard brings it in.
  - A dropdown under its button (Share on the website, the expiry options, a selector's list) is not a window and does not hold the focus.
  - A new window calls the hook after the effect that focuses its first control, reads its close callback in that effect through `lib/useLatest.ts`, and joins `web/e2e/modalFocus.spec.ts` and `web/test/windowFocusOnce.test.tsx`.
- **Windows and sheets respect the safe areas on iPhone.**
  - A window never reaches the status bar, the Dynamic Island or the home indicator: its backdrop pads itself by the top, bottom and side insets, and its `max-height` is the screen less exactly that padding (`ui.module.css` `.backdrop`/`.modal`, `how.module.css` `.dialog`).
  - A bottom sheet's top edge stays below the top inset (`popover.module.css`, the Settings sheet in `Layout.module.css`) and its own bottom padding keeps its buttons clear of the indicator.
  - Styles never read `env(safe-area-inset-*)` directly: they read `--safe-top`, `--safe-right`, `--safe-bottom`, `--safe-left` (`styles/global.css`), which a test can set because `env()` cannot be emulated.
  - A new window or sheet joins `web/e2e/safeAreas.spec.ts`.
- **The Share dropdown.** Below 520 px of height the Share dropdown becomes the phone's bottom sheet, because a dropdown cannot stay on the screen there. As a dropdown it lies whole inside the window, 8 px under its button and 16 px from the window's edges: its end edge on the button's end edge where that fits, its start edge on the button's start edge where the line of buttons has wrapped and the button stands at its start (`hooks/usePopoverPlacement.ts`; `docs/specs/app-frame.md`, FRAME-SHEET-10).
- **Tests for a new window.** A new window is added to `web/e2e/modals.spec.ts` (every window at 240, 320, 400 and 500 px high, light and dark, English and Arabic, desktop, tablet and phone: the buttons (and the head; Settings is tested on its own, as one scrolling page) do not move while the body scrolls, the window stays on the screen and has no scroll of its own from 320 px) and to the "Windows over the page" list of `docs/map.md`.

## Dot background

The hero dots are not a CSS pattern approximation but the design itself. `web/src/assets/dots.json` holds the 67 × 38 grid read from the XD artboard, with each circle's own opacity (the designer randomised them):

| Measure on the 1280 artboard | Value |
|---|---|
| Block | 1195 × 672 at x = 78, y = 9 |
| Circle | r = 2.986 |
| Pitch | 17.916 |
| First centre | at 6.57, 4.48 |

`web/src/components/DotField.tsx` paints it on a canvas and animates it:

- each dot brightens and fades on its own cycle (`web/src/components/dotFieldModel.ts`: ±70 % around the design opacity, 2.2–5.6 s, seeded);
- the whole field breathes ±12 % every 9 s;
- viewers who prefer reduced motion get the design as a single static frame.

The field is a light scattering rather than a fill: the canvas is fixed to the screen and the design grid is tiled from the top-right corner.

| | Desktops and tablets (`PAGE_LOOK`, `PAGE_MASK`) | Phones (`PHONE_LOOK`, `PHONE_MASK`, up to 599 px) |
|---|---|---|
| Dots drawn | 62 % of the dots (the same ones on every visit) | 80 % of the dots |
| Opacity | 50 % of the design opacity | 55 % of the design opacity |
| Twinkle | ±50 % | ±25 % |
| Wave | ±25 % | ±30 % |
| What the mask shows | One wide, pale field from the top-right corner that thins out towards the left edge, nothing at the bottom left | A fine, faint, calm texture across the top of the screen |

A slow wave rolls out from the top-right corner through the dots (8 s per wave, one wave per 14 grid steps), so lighter and darker bands drift across them on top of each dot's own twinkle.

The grid is tighter than the design's and tightens further on smaller screens (`dotScale`):

| Window | `dotScale` |
|---|---|
| Above 900 px | 0.86 |
| Up to 900 px | 0.7 |
| Up to 599 px | 0.56 |

A dot is drawn at 1.09 × the design's size (`DOT_SIZE`), and on phones a touch bigger than its grid shrinks (`dotRadiusScale`: 0.62 against the 0.56 grid, about 3.5 px across every 10 px, the desktop's proportion). The footer has no background, so the field (and the pointer's light) runs on to the very bottom of the screen with no edge. The canvas uses `mix-blend-mode: multiply` (`screen` in the dark theme).

The pointer only changes how bright the dots are (`gustGlow`), nothing moves:

- every 36 px a moving mouse leaves a light touch that comes up in 0.18 s, brightens the dots within about 110 px (widening by half as it fades) by at most 24 %, and fades over 1.8 s;
- this happens also where the mask hides the dots, so the pointer draws on the whole screen;
- a tap does the same;
- nothing with reduced motion.

## App window and step guide

The tool is one card as wide as the page column (1064 px, the same edges as the header and the footer): the step guide where the line starts and the tool beside it.

The guide takes the width the tool's pane leaves of the card:

- 254 to 340 px on the website, where it stands beside the tool from 768 px of window and lies under it in a narrower one, so that a step's name stays on one line and its hint on two;
- 231 to 300 pt in the apps (`docs/specs/app-frame.md`, FRAME-PANE-06).

The guide (`AppCard.tsx`, `lib/flows.ts`) is a panel of its own colour (`--guide-*` in `global.css`). The “i” hint (`--tip-*`) is dark in both themes, so that it does not blend into the page.

| | Light | Dark |
|---|---|---|
| The guide (`--guide-*`) | The tiles' light surface (#f8f9fb; dark text, a hairline on the edge it shares with the tool) | The Passwork sidebar grey (#2d2e30, light text) |
| The “i” hint (`--tip-*`) | Near-black #1c1d21 | The sidebar grey |

The guide lists the steps of the current flow:

| Step | Look |
|---|---|
| Ahead | Grey |
| Current | Blue with a thin ring, from which one bright pulse at a time spreads every 1.7 s, widening about 9 px, its line thinning from 2 px to 1 px as it fades |
| Done | Green with a check |

Step names are bold and bright, the hint under each fainter (`--hint-opacity`, as far as AA contrast allows).

Nothing loads in the middle of the window:

- Creating a bridge shows the share screen at once (`SharePending`: the same layout and words, the link shimmering, the buttons resting) while the steps tick in the guide (0.45 s each, 0.08 s with reduced motion).
- A file upload shows its percentage and a bar under “Store the ciphertext” in the guide.
- The bridge page takes over the same screen without an entrance and fills in the link.
- A link opened by a recipient shows a skeleton of the screen and of the guide until the bridge arrives.

When a chat has done its job — the other side has written — every step turns green and 1.6 s later the panel shows the chat's details instead (`ChatDetails`, made so that nothing repeats the chat's head):

- a small white card “End-to-end encrypted — AES-256-GCM, the key only on the two devices”;
- the other side — its face with a presence dot (green while its page is open, grey once closed), its device (“iPhone · Safari”, from the server's `presence` events) and “Online now” / “Away · left 5 min ago” / “Not here yet”;
- time left with a bar and the moment it is erased;
- how many devices joined and may still join;
- and, under a hairline at the foot, “Create another bridge” (“Create your own bridge” for the recipient).

What was sent is not counted and there is no key fingerprint; a chat already under way opens that way. The chat's head has no status line: just ←, title, topic and the owner's Share and delete; the other side's face in the messages carries the same presence dot.

“How it works” and the developers band are paper cards on the page background, like the app card; only the code sample stays dark (`--code-bg`) in both themes.

## Chat

The two-way bridge looks like a channel in Slack and the Passwork messenger (`ChatView.tsx`, `ChatMessage.tsx`, `chat.module.css`):

- **Header:** the name, the topic and, for the owner, Share and Delete (expiry, views and presence are in the panel beside the chat).
- **Messages:** rows with a 36 px avatar (you — ink, guest or host — blue, your other device — tinted phone), name and time; follow-ups from the same side within five minutes are grouped under one avatar.
- **Actions** (show, copy, delete): in a small floating toolbar on hover, keyboard focus or a tap. Copy answers in place: the icon turns into a green check for a moment and the button keeps its size; screen readers hear “Copied”; no toast.
- **Files:** a card with their own download button.
- **Composer:** one box, the text on top, attach and send (an arrow) below. Enter sends on a computer, Shift + Enter makes a new line, on touch screens Enter is a new line.
- **Showing and hiding:** every text is shown at once, and one eye button hides them all; secrets are set in the same font as the rest.

## App window details

### The first screen

- **The three tiles,** each with an app icon (`AppIcon`: a Fluent UI System Icons glyph, regular weight, MIT, in deep blue on a pale blue square, the same for every kind, flat: a password field, a document with a lock, two speech bubbles, a screen with an arrow coming in; also on the chat and receive panels and in the file drop).
- **The plate:** then “Or the other way round” with one outlined plate (no fill: a white plate with a grey border, its icon on the pale blue square) that is a single button: “Receive on this device — Show a QR code or a link for the other device”, its icon on a white square; no chevron on wide screens, like the tiles above it (on phones, where tiles and plate are rows, both have one). Under the pointer the plate rises a pixel with a blue border and a soft shadow, exactly as the tiles do (on phones neither moves).
- **The line under the plate:**
  - On the left “Visible nearby as Teal Otter” and a small grey round “i” (`InfoTip`) whose hint says how: on the other device choose Share → Nearby and pick that name. The hint shows on mouse hover and keyboard focus, a tap toggles it, Escape hides it; it is dark in both themes (`--tip-*`: near-black #1c1d21 with light text in light, the sidebar grey #2d2e30 in dark), like the theme card, and slides sideways to stay inside the card or the window (the line is kept while the name is on its way, so nothing jumps).
  - On the right a link “Have a code? Enter it ›” to `/connect` (on phones the two stack).
  - With something shared, “Shared · N” stands after it, at the line's end; where the three do not fit one line the two links have the next one, “Have a code?” at its start and “Shared · N” at its end, and on a phone's width a language with long words has “Shared · N” under “Have a code?” (`docs/specs/shared.md`, SHARED-LINE-03).
  - The “Visible nearby” dot's blue ring breathes out every 2.2 s (also with reduced motion).
- **Line breaks:** a tile's two sentences stand on two balanced lines, and the plate's sentence and a step's hint do not end in a lone word where the engine can help it (`text-wrap`).
- **The guide beside it,** “How Bridge works”, says it in plain words: Choose what to send · Locked on your device · Pass it on · Gone after use. At its foot a quiet outlined card on the guide (a round arrow; in light a white card with a grey line, in dark a faint white fill and border) — “Why it’s safe”, “How your secret travels” — its bottom level with the “Visible nearby …” line under the plate. Nothing under the card.
- **What it costs and promises** is a quiet line under the question on the first screen: “Free and open source. End-to-end encrypted, no signup.”

### The header

- The header starts with the logo — the Bridge mark and “BRIDGE” in a pill (in the main button's colour in light, white in dark; on hover the mark draws itself in over a pale copy of itself, the four links at once in 0.55 s, then a soft click, always to the end — `lib/markDraw.ts`) and “by Passwork”.
- It holds “For developers” and an outlined button (a 1 px line and 9 px corners) that reads “Open source” with the GitHub mark (from GitHub's Octicons, MIT; icon only on phones) and links to the repository — `SOURCE_URL` in `web/src/components/sourceUrl.ts`.

### How Bridge works

A window (780 px, a sheet-like card on phones; Escape, the cross or a click outside closes it, the focus goes back to what opened it). “Only the two devices can read it”, one line on the idea, then the picture (`HowDiagram`).

The picture is a calm schematic on a neutral Cloud sheet with a faint dot grid (`--sheet`, `--sheet-dot`, `--sheet-border`, `--sheet-stroke`, `--sheet-track`, `--sheet-unit`, `--sheet-blue`, `--sheet-key`, `--sheet-key-soft`; neutral greys in the dark theme) and a measured layout — the two data lines the same length with the packets in their middles, every step number on what it numbers (1 and 5 lead their captions, 2 and 4 head their packets, 3 rides the key's route), captions centred under their devices. The devices are 1 px slate hairlines:

| Step | What the picture shows |
|---|---|
| 1 | A browser window (three slate dots, address bar) with the secret typed in, tagged AES-256-GCM |
| 2 and 4 | Upload and download: a pale 1 px track with small Passwork-blue dots flowing along it towards an open chevron, each carrying an encrypted pill |
| The server | Three units holding ciphertext, with a neutral crossed-out key badge and “never gets the key” in bold |
| 3 | The key, a thin dashed green line moving the same way over the server, tagged “#key — in the link” |
| 5 | Their phone (with a dynamic-island pill) with the secret back and “decrypted” |

The motion stops for reduced motion; a legend underneath. Two SVGs: across on wide screens, down on phones with the key line running down the right.

Under it three points (encrypted before it leaves, unreadable on the server, gone when it is done), a note on codes and Nearby (the key wrapped with an ECDH P-256 key the two devices agree on) and the source and API links.

### Connect by code

- Connect by code (`/connect`) is part of the app, not a landing: the same window with “Enter the code”, six letter cells, Connect, a short “Where is the code?” and the step guide.
- The code page focuses the first cell on arrival.

### Sharing

- **The share screen:**
  - The tabs carry Lucide line icons (ISC): a link, a QR code, a keyboard for the connect code, the wi-fi arcs for Nearby — in an iOS segmented control (the system's grey track, `--seg-track`, the chosen tab a raised chip, white in light and a lighter grey #636366 in dark, `--seg-chip`; hover only darkens the words).
  - The link field and its Copy button are the same height (46 px); the Copy button darkens into the field on hover.
  - In the demo a short note under the warning offers to open the bridge as its recipient sees it.
  - At the foot the main button (Open the chat, Done…) is on the left and “Create another bridge” on the right, as every button in Bridge sits on the left; on phones the button goes across the width with the link under it.
  - While the connect code is on its way its six cells show faint letters shuffling (every 90 ms, nothing with reduced motion), then the code takes their place.
- **The link field:** one field with the copy button inside on the right (an icon, 40 px), the link vertically centred; while the bridge is being made it shows a small spinner and “Creating a secure link…”. The connect address uses the same field. The tabs are Link, QR code, Code, Nearby; the Share dropdown is 470 px wide so all four fit.
- **Share on an open bridge** is a dropdown under the button (`SharePopover`): Link, QR code, Code and Nearby in a small panel. On phones it rises from the bottom as an iOS sheet: it slides all the way up over a dimmed page, a grabber on top (drag the top down to close it; a short drag springs back), the title centred and bold, a round grey close button, 16 px top corners and no frame. Escape, a click outside or the close button shut it. The full share screen appears only right after creating a bridge.
- **Expiry and views** (`LinkOptions`):
  - The Create button on the left (46 px high, like every main button), then an outlined button of the same height, corners and type: a clock, “1 day · 1 view”, a chevron (for a chat, “1 device”).
  - It drops a compact panel below it with two segmented rows, “Expires in” (10 min, 1 hour, 1 day, 3 days) and “Views” or “Devices” (1, 2, 3, 5, 10, the server's limit).
  - Each row's name sits on the left and its choices in an iOS segmented control on the right (grey track `--seg-track` with 3 px of air, 30 px segments at least 42 px wide so a bold “100” is not cramped, the chosen one a raised chip `--seg-chip`; names above on tablets and phones).
  - Each row is a radio group with arrow keys, a choice applies at once, Escape or a click elsewhere closes it.
  - On phones the button goes across the width, the pill sits centred under it and the panel spans the form.
- **Nearby:** the fourth tab of Share next to Link, QR code and Code.
  - The tab lists the devices on the same Wi-Fi with Bridge open (a character — the same odd blobs as the chat, picked from the device's name, so both screens show the same one; made-up name; device type), with Send on each.
  - While nobody is around, rings spread from this device and after 6 s a hint names what usually hides a device (another network, VPN, iCloud Private Relay).
  - After Send both screens show the same four emoji (64-emoji set, names read out for screen readers; while the other device's key is on its way, the owner's tiles are slot-machine reels spinning through the set, fading in at the top and out at the bottom, and stop one after another — `EmojiReels`; no spin with reduced motion).
  - The owner compares the two screens and presses They match (the key is wrapped only after that tap and the other device's Accept).
  - The other device sees a dialog on whatever page it has open — “Teal Otter wants to send you a secret” or “invites you to a secure chat”, the device type, the emoji, Decline / Accept — and then opens the bridge once the owner has confirmed.
  - For connect codes the owner confirms the joining device too (“iPhone · Safari entered your code”, Allow / Not me).
  - The device's own name shows only while sharing (“This device is …” in the Nearby tab) and in that dialog; the home and connect screens do not carry it.

### Bridge screens

- **Heads:** every head starts with the ← (`BackButton`, to the first screen; after a look as the recipient in the demo, back to your bridge). The chat and shared-secret heads are just ← and the title (no tile), so nothing drifts right.
- **The foot:** the share screen has only its main button at the foot (the main button colour: black in light, blue in dark); “Create another bridge” (`NewBridgeLink`) sits on the finished screens — at the foot of the chat's panel and in the shared secret's foot — and reads “Create your own bridge” for whoever was sent the bridge. “Create another bridge” brings up a soft pale blue pill on hover and its mark draws itself in.
- **The step guide** is a panel of its own colour on every screen (`--guide-*` tokens in `global.css`): the tiles' light surface (#f8f9fb) with a hairline and dark text in light, the dark grey of the Passwork sidebar (#2d2e30) in dark; inside it the colour tokens are redefined from that set, so the steps, the chat details and the skeletons follow without their own rules.
- **The decrypt effect** runs 0.21 s in the text colour.
- **Moving between screens:** only the first card of a visit unfolds. A card that takes over from another keeps the frame — it glides from the last card's height to its own (`AppCard`, a ResizeObserver and a height animation, the content clipped only while it glides) — and its content fades in from 35 % in 0.24 s, the guide's background staying put. Steps inside a card slide 10 px from 30 % opacity. Jumps of the frame under 24 px follow the content as they are.

### Files and chat

- **A chosen file:** the drop area shrinks to a compact card — a 56 px thumbnail of a photo (JPEG, PNG, GIF, WebP, AVIF or SVG up to 15 MB, drawn from an object URL on this device and let go when the file changes) or the file icon on its pale blue square, the name in bold on up to two lines, “PNG · 192 KB”, and a round cross that removes it.
- **Chat:** text and a file go out together, the words first.
- **Faces** (`Avatar`, `characters.ts`): Bridge's own pack of 25 odd characters — a soft tombstone body, each of its own build (wider or narrower, crown a touch off-centre, sides gently bowed), leaning a little but centred, peeking up from the lower edge of a white circle drawn inside the picture (a thin ring in the page's own colour round it), with a big white face (googly, cyclops, three eyes, dizzy, knocked out, vampire, mustache, scream, grumpy, mischief, pirate, robot, half asleep, shocked, spaced out, unhinged, eye roll, side-eye, evil grin, panic, kissy, upside down, enlightened, disgusted, sly).
- **Who gets which face:** in a chat the owner is always Charcoal and the guest Passwork Blue — from the bridge id and the writer's role, so each chat has new faces and both devices see the same; the other device of a receive channel keeps its phone icon.

### Type and icons

- **Type:** every interface text is set in the interface font, Passwork SF Pro — secrets, links and connect codes included; passwords have their own face (`--font-password`) and the API page's code samples use the monospace stack (`--mono`).
- **Icons:** one family for the interface — Phosphor Icons, bold weight (MIT) — in `Icons.tsx`; the QR code icon is drawn in-house in the same 24-unit stroke; the copy icon is Lucide's “copy” (ISC); the tiles keep their Fluent glyphs (`AppIcons.tsx`), and the chat and receive buttons use the tile glyphs (`AppGlyph`).

### The footer and the appearance switch

- **The footer:** two calm rows of one type size (14 px) with no background of their own and no hairline above them.
  - The first row: “Secure one-time sharing for passwords, secrets and files. Free and open source.” on the left and the links (API reference, Source code with the GitHub mark and the app for the visitor's device — “Bridge for Mac”, “Bridge for iPhone” or “Bridge for iPad”, none elsewhere) on the right.
  - Then, under the one hairline, “© 2026 Passwork Europe SL · AGPL-3.0” on the left and “Made with ♥ by Passwork” on the right; the appearance switch (on the left) — three small icons in a pill (system, light, dark; system by default), a radio group with arrow keys.
  - The header does not carry the theme. On phones everything stacks.
- **Footer bottom row:** on the left the appearance switch, then “© 2026 Passwork Europe SL · AGPL-3.0”; on the right “Made with ♥ by Passwork”, a link to https://passwork.pro — grey words and a black heart at rest; on hover or focus a soft pill (paper, a hairline shadow) comes up around it, the heart turns red and beats and a small ↗ slides in (no underline). On phones the rows stack.
- **Appearance switch:**
  - The hovered option gets a pale tint and its icon grows a little.
  - Pointing at an option with a mouse, or reaching it with the keyboard, brings up a card above the track (`ThemePreview`) with a miniature of the Bridge window (112 × 71) in that theme — the app window alone, edge to edge (no page, no header): the tool with three tiles and the main button (black in light, blue in dark), the grey guide — and its name.
  - System shows light and dark side by side, split down the middle, and says which one is on now.
  - The card is a plain rectangle without a pointer; it takes the page's theme (white in light, the card grey in dark) — it is not a text hint.
  - Touch screens skip the card. Escape or leaving hides it.
- **Switching light and dark:** the old page fades into the new one as a whole in 0.35 s (a view transition), the elements' own colour transitions held back meanwhile, so nothing twitches; browsers without view transitions glide every colour together; with reduced motion the change is instant.

### Link previews

`web/public/og.png` (1200 × 630, drawn from `web/tools/og/og.html` with `node web/tools/og/render.mjs`) shows:

- the Bridge logo;
- “Secure one-time sharing”;
- one line on what it does;
- three small facts;
- a browser window sending “hunter2” over a dotted arch to a phone.

The whole composition is centred in the middle 630 px, because Slack's compact card cuts the picture to a square from the middle. `index.html` carries the Open Graph and Twitter tags; the server fills in the picture's full address for each request (`pageForRequest`, from the proxy's protocol and the Host header, only when the host looks like a host) and serves the page with `Cache-Control: no-cache`.

## Colours

Palette (`web/src/styles/global.css`). The light column is the iOS system look (the page #f2f2f6 under white cards, pure black text, the system greys for the secondary text); the dark column is built on the Passwork brand guideline.

| Role | Light | Dark |
|---|---|---|
| Text and headings (`--ink`) | #000000 | #ffffff |
| Body and secondary text (`--ink-2`, `--ink-3`) | #3c3c43, #6c6c70 | #dcdddf, #c2c2c2 |
| Quiet UI, never text (`--muted`) | #8a8a8e | #858585 |
| The page (`--page`, `--site-page`) | #f2f2f6 | #1a1c1f |
| Surfaces (`--paper`, `--paper-2`) | #ffffff, #f7f7fa | #232528, #2d2e30 |
| Lines (`--line`, `--line-soft`, `--line-card`) | #d1d1d6, #e5e5ea, #d1d1d6 | #4a4b4f, #36373a, #36373a |
| Passwork Blue — fills, rings, dots (`--blue`) | #3b82f6 | #3b82f6 |
| Blue words and icons (`--blue-text`), hover and words on a tint (`--blue-deep`) | #2563eb, #1d4ed8 | #60a5fa, #93c5fd |
| Blue tints (`--tint`, `--tint-2`) | #eef4ff, #dde9fd | #262d3b, #2b3a56 |
| Success — Apple's green (`--green`, `--green-text`, `--success-soft`) | #34c759, #1a7f37, #eafaee | #30d158, #30d158, #133020 |
| Danger — Apple's red (`--red`, `--red-text`, `--danger-soft`) | #ff3b30, #dc2318, #fff0ef | #ff453a, #ff6961, #3a2224 |
| Main button (`--btn`, hover) | #000000, #2c2c2e | #2563eb, #1d4ed8 |
| Code samples (`--code-bg`) | #1e2339 | #141517 |

Every text colour keeps AA contrast on the surfaces it sits on:

| Text | Contrast |
|---|---|
| Blue words | 5.2:1 on white |
| Secondary text | 4.8:1 with the hint transparency |
| Red words | 5.4:1 |
| Green words | 5.1:1 |

Slate is for icons, dots and lines only. The dark theme keeps the grey of the Passwork sidebar for its surfaces.

## Motion

Steps inside the app card:

- the card stays and its frame glides to the new height in one move (0.32 s, `cubic-bezier(0.32, 0.72, 0, 1)`; the content takes its height at once, so the two do not animate one after the other);
- the content slides 14 px and fades — forward from the right, back from the left.

All of it is off under `prefers-reduced-motion`.

## The native apps

Bridge for iPhone, iPad and Mac (`apps/apple`) shows the same interface in a system web view: nothing is redrawn natively, so the apps and the site always look the same.

What differs is marked on the document (`html[data-app="ios|ipados|macos"]`, `web/src/lib/app.ts`):

- the page keeps out of the phone's status bar and home indicator (`env(safe-area-inset-*)` on the page and the side gutters);
- links and buttons have no long-press preview and no grey tap flash;
- on the Mac the arrow cursor stays over the interface;
- the footer gains one item beside the appearance switch — the server the app talks to, a small server icon and the host name in the footer's type — which opens a dialog like the confirmations (title, one line of text, the address field, Save first and Cancel after, with a third button to return to the shipped server while another is chosen; the dialog is 500 px wide so the three fit in a row).

The app icon is the Bridge mark in white on Passwork Blue (`#3f87f7 → #2f74ea`, a touch deeper at the bottom like system icons): the full square for iOS and iPadOS, which round it themselves, and the Mac's rounded tile with its shadow, inset on a clear canvas; `web/tools/apple-icon` renders every size.

## The framed app: iPhone Duo, iPad, a phone on its side

From 600 pt of width, and on iPhone Duo at any width, the iPhone and iPad apps stand as the tool stands on the site: one card with a 2 px border, 25 px corners and the window shadow on the dotted page, at a fixed place and size on every screen, with the step guide beside the tool where there is room.

**The rail.** The controls are a layer of their own beside the frame, a rail of two glass capsules (48 pt wide, buttons of 44 pt): the three tools, with the open one marked, then Scan, Settings and “Why it’s safe”.

- iPhone Duo keeps its camera, clock and battery ring in a strip along one side of the screen; the rail stands in that strip, on the system's axis (48 pt from the edge), at its foot, where Apple puts a tab bar, and steps above the camera when the camera is at the foot.
- The strip is hardware and keeps its side in Arabic.
- With no strip the rail stands at the end of the page (an iPad or a phone on its side) or lies under the frame (standing).

**Sheets.** Settings, Share, the expiry options and lists come up as sheets between the screen's side insets, never in the strip, at most 540 pt wide.

**The guide and the pane.**

- Where the frame is too narrow for the guide beside the tool the tool has the whole frame: in a window at most 520 pt tall, and wherever the guide would have less than 240 pt (up to 785 pt of width beside the strip, 777 pt beside the rail's gutter, 644 pt standing).
- The guide takes the width the tool's pane leaves, up to 300 pt, and keeps margins of 20 pt up to 264 pt of width, so that its steps do not break into three and four lines.
- Where the guide leaves the pane less than the 438 pt of its wide layout (the inner display of iPhone Duo standing, half of an iPad's screen, the Mac's window made narrow: `html[data-pane="compact"]`) the pane is as wide as a phone's screen and the tool is laid out as on a phone: buttons across the pane, a picture over its words, the code in smaller cells.

**What opens inside a pane** stays inside it, because the pane clips:

- the expiry options open under their button or, where the button has a line of its own, across the form;
- a hint slides sideways and opens under its button when there is no room above (`hooks/useTipPlacement.ts`, on the site too);
- the map over the whole window keeps its head, the map and its zoom between the side insets;
- a notice shows 14 pt inside the frame's foot, above the keyboard when it is open.

**Short frames.** A screen that everybody opens fits a frame too short for it where it can: the first screen gives up the line under its title, then the label of its second group, then 4 pt of its plates' padding, one step at a time and only while its pane still scrolls (`hooks/useFrameFit.ts`), and "Enter the code" draws its lead as one paragraph and stands closer in a frame at most 520 pt tall.

**Below 600 pt** with no strip a window has the phone's layout, whatever it is a window of: a phone, an iPad's window beside another app, the Mac's window.

**The Mac app** has no frame and no rail; its window shares the guide's width and margins and the compact pane.

**Spec and checks.** Every measure is a numbered requirement in `docs/specs/app-frame.md`; the marks come from `web/src/lib/appFrame.ts` (`html[data-frame]`, `html[data-bar]`, `html[data-pane]`). The checks:

| Test | What it checks |
|---|---|
| `web/e2e/duo.spec.ts` | The frame and the rail |
| `duoSheets.spec.ts`, `duoMap.spec.ts` and `duoKeyboard.spec.ts` | What opens in the frame |
| `duoPanes.spec.ts` | The two panes |
| `duoFoot.spec.ts` | The foot of the first screen |
| `duoNarrow.spec.ts` | Windows of 561 to 599 pt |
| `duoFit.spec.ts` | The screens that fit their frame |

## The iPhone and iPad apps never scroll as a page

They must behave like a native app: everything is one piece.

- No whole-screen scrolling or rubber band.
- When the keyboard opens the screen becomes shorter above it, and the field being typed in stays above the keyboard on every screen with input.
- Only the message list and the bodies of windows scroll.
- The iPad app is held the same way, in its frame and in a window as narrow as a phone, where the chat fills the screen as on the phone (`docs/specs/app-frame.md`, FRAME-KBD-02, FRAME-KBD-03).

Implementation and check: `docs/checklists.md`, "A screen of the iPhone app".
