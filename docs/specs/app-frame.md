# The framed app: iPhone Duo, iPad and a phone on its side

## Scope

This file owns this feature's behaviour and its requirement numbers. Cross-cutting facts are owned by the numbered specs. The ownership sentence is in `AGENTS.md` under "Ownership".


On a screen with room, and on iPhone Duo at any width, the iPhone and iPad apps stand as a framed window on the dotted page, with their controls in a rail of glass capsules beside the frame; on iPhone Duo the rail stands in the strip the system keeps along one side of the screen. This spec covers the frame, the rail, the panes inside the frame, and how sheets, hints, the map and notices keep out of the strip, together with the rules made with the frame that hold in the Mac app and on the website too.

On this page: [Purpose and scope](#1-purpose-and-scope) · [Surfaces](#2-surfaces) · [How the screen is read](#3-how-the-screen-is-read) · [The frame](#4-the-frame) · [The rail](#5-the-rail) · [The panes](#6-the-panes) · [Sheets, lists and notices](#7-sheets-lists-and-notices) · [The keyboard](#8-the-keyboard) · [What must not change](#9-what-must-not-change) · [Edge cases](#10-edge-cases) · [Tests](#11-tests) · [Not verified](#12-not-verified)

## 1. Purpose and scope

On a screen with room, and on iPhone Duo at any width, the iPhone and iPad apps do not fill the screen edge to edge. The app stands as a framed window on the dotted page, the way the tool stands on the website, and its controls stand in a rail of glass capsules beside the frame, the way the bars of Apple's own apps do. On iPhone Duo the rail stands in the strip the system keeps along one side of the screen for the camera, the clock and the battery ring.

This spec covers:

- where the frame and the rail are, and what the rail holds;
- how the panes inside the frame scroll;
- how sheets, hints, the map and notices keep out of the system's strip and inside what clips them;
- how wide the step guide is beside the tool, and how the tool is laid out in a pane as narrow as a phone's screen (FRAME-PANE-06, FRAME-PANE-07);
- what a screen gives up to fit a frame too short for it (FRAME-FIT-01, FRAME-FIT-02).

It does not cover what each screen holds (the tools have their own behaviour), what the phone's layout below 600 pt looks like (`docs/checklists.md`, "A screen of the iPhone app"), or the rest of the Mac app.

Some rules made with the frame hold off it too, and are written here:

| Rule | Where it holds |
|---|---|
| Where a hint is placed (FRAME-SHEET-08) | every surface |
| How a window over the page holds the focus (FRAME-FOCUS-01…05) | every surface |
| The guide's width, its margins and its line breaks (FRAME-PANE-06) | the Mac's window and the website |
| The compact pane (FRAME-DET-05, FRAME-PANE-07) | the Mac's window |
| Where the Share dropdown lies (FRAME-SHEET-10) | the Mac's window and the website |
| The one width at which the phone's layout ends (FRAME-OFF-01) | every surface |

Sources:

- Apple's Human Interface Guidelines, "Designing for iPhone Duo", "Layout", "Tab bars", "Toolbars" and "Materials";
- Apple's "Preparing your app for iPhone Duo";
- the iPhone Duo simulator of iOS 27.1;
- six screenshots of the device, and three more of the first release on it (2026-11-17), which showed a guide of 196 pt on the inner display standing and "Shared" off its line on the outer display;
- a pass over that release in ten languages in Chromium (2026-11-17), which found the first screen scrolling in its frame in six of them, windows of 561 to 599 pt with neither layout, and the Share dropdown cut by the window.

## 2. Surfaces

| Surface | Marked by | 600 pt wide and more | Narrower than 600 pt |
|---|---|---|---|
| iPhone app | `html[data-app="ios"]` | the frame and the rail (a phone on its side) | on iPhone Duo, at any width, the frame and the rail; with no strip, the phone's layout, unchanged |
| iPad app | `html[data-app="ipados"]` | the frame and the rail | (Slide Over, a narrow Split View) the phone's layout (FRAME-OFF-01), the chat's too (FRAME-KBD-03), with the expiry options as a panel under their button (the sheet of FRAME-SHEET-04 is the iPhone app's) |
| Mac app | `html[data-app="macos"]` | no frame, no strip and no rail. Its window shares the guide's width and margins (FRAME-PANE-06), the compact pane with its mark (FRAME-DET-05, FRAME-PANE-07) and the place of the Share dropdown (FRAME-SHEET-10) | the phone's layout (FRAME-OFF-01); still no frame, no strip and no rail |
| Website | nothing: no marks, no probe | its guide stands beside the tool from 768 px and takes the width the pane leaves, by its own numbers (FRAME-PANE-06); it shares the place of the Share dropdown (FRAME-SHEET-10) | the phone's layout under 600 px (FRAME-OFF-01) |

At every width the iPad app's page is fixed as on the phone (FRAME-KBD-02).

The native shell (`apps/apple`) is not changed: everything is read from the web view's safe-area insets.

## 3. How the screen is read

Constants are in `web/src/lib/appFrame.ts`. `installApp()` in `web/src/lib/app.ts` starts `followAppFrame()` for the iPhone and iPad apps and `followWindowPane()` for the Mac app, which keeps the one mark of FRAME-DET-05.

| Mark | Set when | Requirement |
|---|---|---|
| `html[data-frame]` | the window is at least 600 pt wide, or the system keeps a strip | FRAME-DET-01 |
| `html[data-bar="left"]`, `html[data-bar="right"]` | that side's safe-area inset is at least 64 pt and the other side's is under 24 pt | FRAME-DET-02 |
| `html[data-pane="compact"]` | the guide stands beside a pane narrower than the 438 pt of the tool's wide layout | FRAME-DET-05 |

- **FRAME-DET-01.** `html[data-frame]` must be set when the window is at least 600 pt wide (`(min-width: 600px)`) or the system keeps a strip (FRAME-DET-02), and must be absent otherwise.
- **FRAME-DET-02.** `html[data-bar="left"]` or `html[data-bar="right"]` must be set when that side's safe-area inset is at least 64 pt and the other side's is under 24 pt, and must be absent otherwise. iPhone Duo reports its strip as 84 pt on one side and 0 on the other; a phone on its side reports the same inset on both sides and has no strip; an iPad reports none.
- **FRAME-DET-03.** Both marks must follow the device as it turns, folds or shares the screen: they are read again on `resize`, on `orientationchange`, when the width query changes, and when the insets change (a `ResizeObserver` on a hidden probe whose padding is `var(--safe-left)` and `var(--safe-right)`).
- **FRAME-DET-04.** The insets must be read from `--safe-left` and `--safe-right` (`web/src/styles/global.css`), so the script sees what the styles see.
- **FRAME-DET-05.** `html[data-pane="compact"]` must be set where the guide stands beside a pane narrower than the 438 pt of the tool's wide layout (FRAME-PANE-07), and must be absent otherwise. In the iPhone and iPad apps that is a standing window with no strip, 645 to 737 pt wide (`(min-width: 645px) and (max-width: 737px) and (orientation: portrait)`, and no `data-bar`). In the Mac app it is a window 600 to 701 pt wide (`(min-width: 600px) and (max-width: 701px)`). The mark follows the window: it is read again when its query changes, and in the iPhone and iPad apps on every event of FRAME-DET-03. The four widths are worked out from FRAME-PANE-02 and FRAME-PANE-06 and change with them.

## 4. The frame

Styles: `web/src/components/Layout.module.css` (the shell, the margins, the rail), `web/src/pages/pages.module.css` (the card and its panes).

- **FRAME-FRM-01.** The app's card must be a frame: a border of 2 px in `--line-card`, corners of 25 px (`--radius-card`), the shadow `--shadow-window`, on the page's dotted background (`--site-page` with `--bg-gradient`); what leaves the frame is clipped.
- **FRAME-FRM-02.** The frame's top edge must be `max(12, top inset) + 4` pt from the top of the screen.
- **FRAME-FRM-03.** The frame's foot must be `max(16, bottom inset − 10)` pt above the bottom of the screen: 24 pt over a home indicator of 34 pt, where iPhone Duo ends its own controls, and 16 pt without one. Where the rail lies under the frame (FRAME-RAIL-06) the frame ends 12 pt above the rail.
- **FRAME-FRM-04.** On a side with no strip and no rail the frame must be `max(16, inset + 4)` pt from the screen's edge; beside the strip it must end 4 pt before the strip (`inset + 4`); beside a rail in a gutter (FRAME-RAIL-07) it must end 16 pt before the rail.
- **FRAME-FRM-05.** The app must be one screen: the document never scrolls, in either direction, and the area that holds the frame never scrolls either.
- **FRAME-FRM-06.** The frame must keep its place and size on every screen of the app (the first screen, each tool, a bridge, "Enter the code", a failed link, "Page not found").
- **FRAME-FRM-07.** "Page not found" has no tool card: its card must be the frame, with its words in the middle.

## 5. The rail

Markup: `web/src/components/AppSettings.tsx` (`data-testid="app-rail"`).

- **FRAME-RAIL-01.** The rail must hold six buttons of 44 × 44 pt in two capsules of three. A capsule is 48 pt across with 2 pt of padding, its buttons are 8 pt apart, and the capsules are 12 pt apart. The first capsule holds the tools: "Password, text or file", "Secure chat", "Receive on this device". The second holds "Scan QR code", "Settings", "Why it’s safe", the three of the phone's bar in its order. Icons are 24 pt; the name is the button's accessible label.
- **FRAME-RAIL-02.** With a strip the rail must stand inside it, as a column centred on the system's own axis, 48 pt from the screen's edge.
- **FRAME-RAIL-03.** The rail's foot must stand on the frame's line: `max(16, bottom inset − 10)` pt above the bottom of the screen.
- **FRAME-RAIL-04.** On the outer display of iPhone Duo on its side with the strip on the right, the camera is in the strip's bottom corner (a region 82 pt tall): the rail's foot must be 94 pt above the bottom of the screen (landscape, at most 520 pt tall, `data-bar="right"`).
- **FRAME-RAIL-05.** The rail must stay clear of what the system keeps at the top of the strip: the status column of the outer display standing (174 pt), the camera of the outer display on its side with the strip on the left (82 pt), the status items of the inner display on its side (108 pt).
- **FRAME-RAIL-06.** With no strip in a window taller than wide (the inner display of iPhone Duo standing, an iPad standing), the rail must lie under the frame as a row in the middle of the screen, the first capsule at the start of the line (so its order mirrors in a right-to-left language).
- **FRAME-RAIL-07.** With no strip in a window wider than tall (an iPad or a phone on its side), the rail must stand as a column in a gutter at the end of the page, `max(16, inset + 4)` pt from the screen's edge: the right edge, and the left edge in a right-to-left language.
- **FRAME-RAIL-08.** In the strip the rail keeps the hardware's side in every language. The phone's bar and its Settings row must not show while the rail does.
- **FRAME-RAIL-09.** A tool button must open that tool (`/?do=password`, `/?do=chat`, `/?do=receive`) and carry `aria-current="page"` while it is open; Scan opens the camera, Settings opens the Settings sheet, "Why it’s safe" opens "How Bridge works".
- **FRAME-RAIL-10.** A capsule must be glass over the page (a translucent fill with a backdrop blur of 24 px, corners of 24 px), in both themes; the open tool must be marked with `--tint` and `--blue-text`.

## 6. The panes

### The guide beside the tool

- **FRAME-PANE-01.** The step guide and the tool must stand side by side inside the frame, the guide at the start (mirrored in a right-to-left language), each within the frame.
- **FRAME-PANE-02.** The guide must stand beside the tool only where the frame gives it 240 pt beside the tool's pane: narrower, a step's hint breaks into three and four lines. Elsewhere it must be hidden and the tool must have the whole frame. That is so in four kinds of window.
  - First, a window at most 520 pt tall and at least 600 pt wide (the outer display of iPhone Duo on its side, a phone on its side).
  - Second, beside the system's strip (FRAME-RAIL-02) up to 785 pt of width: the card inside the frame's line is the window less 108 pt there, and the pane keeps the 438 pt of its wide layout.
  - Third, beside the rail's gutter (FRAME-RAIL-07) up to 777 pt: the card is the window less 100 pt.
  - Fourth, in a standing window with no strip up to 644 pt: the card is the window less 36 pt, and the pane keeps the 369 pt of its compact layout (FRAME-PANE-07).

  The guide comes back one point further, 240 pt wide: at 786, 778 and 645 pt. The Mac's window, whose card is the window itself, shows the guide from 600 pt, where it is 231 pt wide.

### Scrolling and the first screen

- **FRAME-PANE-03.** A screen taller than the frame must scroll inside its pane (`overflow-y: auto`, `overscroll-behavior: contain`); the frame and the page stay still.
- **FRAME-PANE-04.** The first screen must fit the outer display of iPhone Duo on its side (678 × 466 pt) without scrolling.
- **FRAME-PANE-05.** On the outer display on its side "Create bridge" and the expiry button must stand on one line, inside the frame.

### The guide's width and the compact pane

- **FRAME-PANE-06.** The guide must take the width the tool's pane leaves of the card, so a wider card gives a wider guide and no window has the narrowest one for no reason.
  - In the apps (`--app-sidebar`, `Layout.module.css`) the pane keeps the 438 pt of its wide layout and the guide has the rest, up to 300 pt. A card with no room for 438 pt and a guide keeps the 369 pt of the pane's compact layout (FRAME-PANE-07), and there the guide stops at 264 pt: `clamp(231px, max(100% - 438px, min(100% - 369px, 264px)), 300px)` of the card. Beside the strip and beside the rail's gutter the pane is never compact: `clamp(240px, 100% - 438px, 300px)`. By hand: the inner display of iPhone Duo standing (669 pt) 264 and 369 pt; iPad mini standing (744 pt) 270 and 438 pt; an iPad of 834 pt standing 300 and 498 pt; the inner display on its side 300 and 543 pt; the Mac's window of 600 pt 231 and 369 pt, of 640 pt 264 and 376 pt, of 702 pt 264 and 438 pt, of 738 pt 300 and 438 pt.
  - On the website (`.appSplit`, `pages.module.css`) the guide stands beside the tool from 768 px of window (a tablet standing). The pane keeps 462 pt and the guide has the rest, never under 254 pt and never over 340 pt: `clamp(254px, 100% - 462px, 340px)` of the card, which is the window less 52 pt. By hand: 768 pt 254 and 462 pt; 820 pt 306 and 462 pt; 900 pt 340 and 508 pt.
  - On the website in a window of 600 to 767 px the card must be one column: the tool has the card's whole width, in its wide layout, and the guide lies under it, as wide as the card. Beside the tool the guide would be 196 to 253 pt wide there (a step's name on two lines, its hint on three and four), and up to 709 px the pane would have less than its 462 pt. Under the first screen "How Bridge works" is shown whole, its four steps one under another. Under a tool the steps fold to one row 44 pt tall (the name of the step you are at, a dot for each step, a chevron), which a press opens; a chat's details fold in the same way. A chat's list of messages keeps its own height there, 260 pt at the least, with the field under it. The apps are not changed by this: an app's window of these widths keeps the guide where FRAME-PANE-02 puts it.
  - An app's guide must keep 20 pt beside its words up to 264 pt of width, and its margins must grow evenly to the 28 pt of the full guide at 300 pt (`clamp(20px, 22.222% - 38.667px, 28px)` of the guide's own width). With 28 pt a guide of 264 pt left its words 168 pt, and a hint of the English guide took a third line. In the Mac's window up to 900 pt wide the Settings row under the card must start on the line the guide's words start on, on the side the language starts from.
  - Words must not end in a lone word where the engine can help it: a tile's words are balanced over their lines, the shortest no less than three quarters of the longest (`text-wrap: balance`; in English the two sentences of "Password, text or file" stand one under the other), a screen's title on two lines is balanced, and the words of "Receive on this device" and of a step's hint keep two words at the least on their last line (`text-wrap: pretty`). An engine without these breaks lines as before.
- **FRAME-PANE-07.** In the compact pane (`html[data-pane="compact"]`, FRAME-DET-05) the pane is 369 to 437 pt wide, a phone's screen, and the tool must be laid out as on a phone. Nothing in the pane may leave it or be cut, on every screen that opens there. One point past the compact pane, and wherever the tool has the frame alone, the wide layout must stay.
  - "Create bridge" spans the pane and the expiry button spans it on the next line; the buttons of any other row of actions span the pane one under another (`Home.module.css`). The expiry options span the form under the row (FRAME-SHEET-05).
  - A tool's opening picture stands over its words, in the middle, the words 15 pt on 22 pt. The keys' hint ("⌘/Ctrl + Enter") steps out of the foot of a field, in a tool and in a chat.
  - A password's plate has a phone's letters (15 pt) and dots (7 pt). Hidden dots that do not fit beside the plate's buttons are out of sight: no dot is cut in half, at any width.
  - On the tool's own screen of the ways to share, "Done" spans the pane, the code's six letters stand in cells of 40 × 50 pt, 6 pt apart, and the four pictures of a device nearby in tiles of 56 pt, inside their stage.
  - "Enter the code" has cells of 42 × 54 pt, 6 pt apart, and its button spans the pane.
  - A chat's topic runs under its name and its buttons, across the pane.
  - A file to open has "Download" under its words, across the card.
  - At the foot of the first screen the two links are 12 pt apart at the least (`docs/specs/shared.md`, SHARED-LINE-03).

### A screen that fits its frame

The iPhone and iPad apps are not scrolled like a page, so a screen that everybody opens should not have to be scrolled inside its pane either. Words are longer in other languages than in English, and a frame is short on a device on its side: there the screen gives up what it can do without.

Hook: `web/src/hooks/useFrameFit.ts`; styles: `web/src/components/Home.module.css`, `web/src/pages/pages.module.css`, `web/src/pages/ConnectPage.module.css`.

- **FRAME-FIT-01.** In a frame the first screen must fit its pane without scrolling wherever what it can give up is enough. While the pane has something to scroll, the screen gives up one step after another, and no step more than it needs. The step taken is marked on the screen (`data-tight="1"`, `"2"` or `"3"`; no mark while nothing is given up), and the styles read the mark.
  - First, the line under its title (`homeTiles.lead`). A phone's layout has no such line, so this step changes nothing there.
  - Second, the label of its second group ("Or the other way round"); the plate under it then stands 14 pt under the tiles.
  - Third, 4 pt of the room above and below the words of the three tiles and of the plate: the tiles keep 8 pt and the plate 12 pt, and in a phone's layout each keeps 10 pt.
  - Where the third step is not enough, the screen keeps it and the pane scrolls what is left (FRAME-PANE-03).
  - The answer must be worked out again, from nothing given up, whenever it may have changed: after every draw of the screen (another language), when the pane or the window changes its size (the device turns or folds), when what the screen holds changes (the name this device has nearby and the "Shared" line come after the first draw), and when a font has loaded. None of what a step changes is glided, so the answer is there in the frame it is asked in.
  - Off the frame nothing is given up and no mark is set: the website and the Mac's window are pages, and a phone with no strip has its own layout.
- **FRAME-FIT-02.** "Enter the code" must fit a short frame. In a framed window at least 600 pt wide and at most 520 pt tall (the outer display of iPhone Duo on its side, a phone on its side) its lead is one paragraph, without the line break it is written with, the cells, the button and the help stand 16 pt under what is above them (26, 24 and 28 pt in a taller frame), and the help keeps 12 pt above its words (20 pt). In a window at most 400 pt tall (a phone on its side) the three stand 10 pt under what is above them. The cells keep the 50 × 60 pt of the wide layout: the tool has the frame alone there (FRAME-PANE-07). The words on the two sides of the lead's break must still stand apart: in a language written with spaces the catalogue has a space before the break (`docs/i18n/README.md`; `web/test/i18n.test.ts` holds every message with a break to it).

## 7. Sheets, lists and notices

### Sheets and the expiry options

- **FRAME-SHEET-01.** The Settings sheet must keep between the left and right safe-area insets, so it never lies in the strip.
- **FRAME-SHEET-02.** The Settings sheet must be at most 540 pt wide, in the middle of the free width, on the bottom edge, and "Done" must be reached by scrolling it.
- **FRAME-SHEET-03.** In the framed app Share must be a sheet at every size (a dropdown would hang out of the pane it sits in, which clips what it holds): on the bottom edge, between the side insets, at most 540 pt wide, in the middle of the free width, at least 12 pt below the top inset. It closes as on a phone (the cross, a drag down, a tap outside, Escape). As a sheet over a dimmed screen the panel must be a window of its own (`aria-modal="true"`), on a phone too; as a dropdown under its button (the website, the Mac app) it must not be.
- **FRAME-SHEET-04.** In the iPhone app the expiry options must come up as a sheet where the window is at most 599 pt wide (the phone's layout, FRAME-OFF-01) or at most 520 pt tall: on the bottom edge, between the side insets, at most 540 pt wide, every choice inside it.
- **FRAME-SHEET-05.** Where the expiry options are not a sheet, the panel must lie inside the tool's pane with every choice whole. Where the button stands beside "Create bridge" (a framed window from 600 pt of width whose pane is not compact) it opens under its button, from the button's far edge back into the pane. Where the button has a line of its own under "Create bridge" (a window under 600 pt that is not the iPhone app's: an iPad's narrow window, the Mac's, the website; and the compact pane of FRAME-PANE-07, in the Mac's window too) it spans the form right under the row of buttons, as wide as the button over it.
- **FRAME-SHEET-06.** The list of a selector (the language) that comes up as a sheet must keep between the side insets.

### Notices, hints and the map

- **FRAME-SHEET-07.** A notice must show inside the frame, 14 pt above its foot and 14 pt from its side: the side where the text ends, and both sides in a window at most 599 pt wide. While the keyboard is open the notice must stay 14 pt above the frame's foot, so above the keyboard.
- **FRAME-SHEET-08.** A hint must lie whole inside the box that clips it (`web/src/hooks/useTipPlacement.ts`): the reason card of the greyed Share and every "i" hint. It slides sideways to stay 4 pt inside the pane (8 pt inside the window where nothing clips it), and it opens under its button where there is no room above it (Share at the head of a chat in the frame) or where something else lies over that place (on the website on a phone the site's header is drawn over the head of a chat). The window's top ends at the top safe-area inset. The hint is measured where it comes to rest, not where its entrance starts it. The same holds off the frame (the website, the phone, the Mac app).
- **FRAME-SHEET-09.** The map over the whole window (a shared place, `web/src/components/LocationMap.tsx`) must cover the screen, the rail with it, and keep its head's words and buttons, the map and its zoom between the left and right safe-area insets, in every language: nothing of it lies in the system's strip or under the Dynamic Island of a phone on its side.

### The Share dropdown

- **FRAME-SHEET-10.** Where Share is a dropdown (off the frame, in a window at least 600 pt wide and taller than 520 pt: the website and the Mac app) it must lie whole inside the window, 8 pt under its button, at least 16 pt from the window's edges and from the edges of a box that clips it (`web/src/hooks/usePopoverPlacement.ts`; the dropdown is never wider than the window less 32 pt). Its end edge stands on the button's end edge where that fits, which suits a button at the end of its line. Where the line of buttons has wrapped and the button stands at its start, the dropdown's start edge stands on the button's start edge instead. Where it fits neither way it is slid back inside, and the edge the reading starts from is the one that is never out. Mirrored in a right-to-left language.
  - The place is worked out when the dropdown opens, when the window changes its size and after every draw of the page behind it (a bridge's page draws itself every second, and the line its button stands on may have wrapped since).
  - The dropdown must be in its place from the first frame it is drawn in, with reduced motion asked for too: the slide is never glided.
  - In any other window off the frame (at most 599 pt wide or at most 520 pt tall) Share is the phone's sheet, and the styles place it. What the styles show is what is placed: a sheet that its window turns into a dropdown while it is open (the window is widened past 599 pt) is placed as any dropdown.

### The focus of a window

One hook, `web/src/hooks/useModalFocus.ts`, for every window over the page, on every surface.

- **FRAME-FOCUS-01.** A window over the page must hold the focus while it is open. The windows are those marked `aria-modal="true"`: "Get the Bridge app", "How Bridge works", a confirmation, the request from a device nearby, Settings, Share as a sheet (FRAME-SHEET-03) and the map over the whole window. When a window opens the focus must be inside it (but FRAME-FOCUS-05): on the control the window chooses (Close, Cancel, Decline, the chosen theme, the open way to share), or else on the window itself, which then shows no focus ring (`data-holds-focus`, `web/src/styles/global.css`). The window puts the focus on its control once, when it opens (the request from a device nearby: once at each of its steps, whose buttons change); while it is open it must not move the focus again by itself, however often the page behind it draws itself. What is not a window does not hold the focus: Share as a dropdown, the expiry options, the list of a selector.
- **FRAME-FOCUS-02.** The Tab key must go round inside the window: from its last control to its first, with Shift from its first to its last, and from the window itself to its first or its last. Pressed while the focus is on the page behind, it must bring the focus into the window. It stops only where Tab stops: not on what is disabled, hidden (by the attribute or by a style), `inert` or out of the tab order (`tabindex="-1"`). A window with nothing to stop on keeps the focus itself. Tab with Control, Command or Option, and a Tab that another handler has already taken, are left alone.
- **FRAME-FOCUS-03.** When the window closes (Escape, its own button, a press on the dimmed screen) the focus must return to what had it when the window opened: the button that opened it. It must not be moved when the person has put it somewhere else meanwhile, or when that button is no longer on the page.
- **FRAME-FOCUS-04.** Of several open windows only the one on top must hold the focus; when it closes, the focus returns into the one under it, which holds it again.
- **FRAME-FOCUS-05.** In the iPhone and iPad apps Settings must not move the focus when it opens: a control focused while the sheet slides up makes WebKit scroll to it (`web/e2e/settingsOpen.spec.ts`). With a keyboard attached the first Tab must bring the focus into the sheet (with Shift, to its last control), and FRAME-FOCUS-02 and FRAME-FOCUS-03 hold from there.

## 8. The keyboard

- **FRAME-KBD-01.** While the keyboard is open (`html[data-keyboard]`, `web/src/lib/appViewport.ts`) the frame must end 8 pt above it and the rail must be hidden; the field stays reachable by scrolling the pane. The iPad app must follow the keyboard by the same marks as the iPhone app: `installApp()` starts `followVisualViewport()` for both, because the shell keeps the web view still on both.
- **FRAME-KBD-02.** The iPad app must be fixed as a page, as the iPhone app is, in its frame and in a window narrower than 600 pt: `html` and `body` are fixed with `overflow: hidden`, and `#root`, as tall as the visible screen (`--app-h`, from `--app-top`), is the only thing that scrolls (`web/src/styles/global.css`). The shell keeps the web view still on both (`apps/apple/Bridge/WebController.swift`), so a document taller than the window could not be scrolled there at all.
- **FRAME-KBD-03.** In an iPad window narrower than 600 pt the chat must fill the screen as on the phone: the messages scroll inside their list and the composer stands at the foot, 8 pt and the bottom inset above the bottom edge, and 8 pt above the keyboard while it is open.

## 9. What must not change

- **FRAME-OFF-01.** A window narrower than 600 pt with no strip must have the phone's layout, whatever it is a window of: a phone (`web/e2e/appPhoneHome.spec.ts`), an iPad's window beside another app, a narrow window of the Mac app, the website. That is no marks and no rail, the tool alone with no guide beside it, and in the apps the bar at the foot of the first screen and Settings and Share as sheets from the bottom edge (the Settings sheet with a grabber in the iPhone and iPad apps); the expiry options follow FRAME-SHEET-04 and FRAME-SHEET-05. The wide layout starts at 600 pt on every surface, and nothing is laid out by another width near it: the style sheets ask `(max-width: 599px)`, and the scripts that must agree with them ask the same (`SharePopover.tsx`, `AppSettings.tsx`, `PHONE_MAX` in `dotFieldModel.ts`).
- **FRAME-OFF-02.** The Mac app must have no frame mark, no strip mark and no rail; the pane's mark (FRAME-DET-05) is its only one. Its bar at the foot of the first screen in a window under 600 pt holds "Shared", "Settings" and "Why it’s safe" and no "Scan QR code": the Mac's shell has no camera sheet to open.
- **FRAME-OFF-03.** The website must have no marks and no probe at any width.
- **FRAME-OFF-04.** Off the frame "Page not found" must keep its place: its card stands 80 pt under what is above it at every width (the website, the phone app, the Mac app, a narrow iPad window).

## 10. Edge cases

### Windows, devices and engines

| Case | What happens |
|---|---|
| iPhone Duo shares its inner display (Split View) | the half beside the strip is framed with the rail in the strip; the other half reports no strip and is a phone (below 600 pt) |
| The device turns while a sheet is open | the sheet keeps to the new insets (they are read by the styles, not stored) |
| A window of 561 to 599 pt with no strip (an iPad's window beside another app, the Mac's window made narrow, the website) | the phone's layout (FRAME-OFF-01). Until 0.32.64 the phone's rules ended at 560 pt and the wide ones began at 600 pt, and such a window had neither layout: the guide lay under the tool, the first screen had no bar at its foot and scrolled as a page, Share was a dropdown and Settings a card in the middle |
| A value that is not a length in the probe | counts as no inset |
| No `ResizeObserver` | the marks are still read on `resize`, on `orientationchange` and when the width query changes |
| No `matchMedia` (no engine the app runs in lacks it) | the width is not read: only a strip gives the frame; the marks are still read on `resize` and `orientationchange` |
| A page that is not a tool (`/developers`, `/cases`, `/responsible-use`) opened in the app | it has no frame: it scrolls between the frame's side margins over the whole height of the screen, so it stays clear of a rail beside the frame and passes under a rail that lies under it; the app has no link to these pages |
| An iPad window too low for the standing rail (316 pt and its margins) | the rail's top leaves the screen; iPhone Duo and every phone on its side are tall enough |

### The guide and the pane

| Case | What happens |
|---|---|
| A window from 600 pt wide with no room for a guide of 240 pt: up to 785 pt beside the strip, 777 pt beside the rail's gutter, 644 pt standing | the tool alone, without the guide, in its wide layout (FRAME-PANE-02) |
| A standing window of 645 to 737 pt with no strip (the inner display of iPhone Duo standing, half of a large iPad's screen), or the Mac's window of 600 to 701 pt | the guide beside a compact pane (FRAME-PANE-07) |
| The window is made wider or narrower across one of these widths, or the device turns | the guide and the pane's layout follow at once: the styles read the width, and the mark is read again (FRAME-DET-05) |
| The Mac's window of 600 to 632 pt | the guide is 231 to 263 pt wide, under the 264 pt its margins are worked out for, and FRAME-PANE-06 gives no more: the pane is at its least. In English the longest step names (a chat's, and those of "Receive on this device") take a second line up to 630 pt, and some hints take a line more than at 264 pt, most of them at 600 pt |
| The "Secure chat" tile in the compact pane of 369 pt (the inner display standing) | its words stand on two balanced lines where the letters keep their own widths: the first line is 206.1 pt of the 207 pt the tile gives its words. Where they are drawn wider (whole pixels: 211 pt) the words take three balanced lines of four words; no line ends in a lone word either way. A chat's topic in the same pane takes two lines or three by the same difference |

### Languages and screens that fit their frame

| Case | What happens |
|---|---|
| A language with longer words than English | a step's name or hint takes a line more; the foot's two links take two lines where they do not fit one (SHARED-LINE-03); in a short frame the first screen gives up what it can do without (FRAME-FIT-01) |
| The first screen on the outer display on its side, with this device named (a name of two words), in a language with longer words | FRAME-PANE-04 holds in every language. English, Arabic, Hindi and Chinese give up nothing. With something shared Japanese and Korean give up two steps, and German, Spanish, French and Portuguese all three; with nothing shared Korean gives up one, German, Spanish, Japanese and Portuguese two (German three where every letter is a whole number of pixels) and French three. Before FRAME-FIT-01 the screen scrolled there with something shared: 67 pt in German, Spanish, French and Portuguese, 47 pt in Japanese and Korean (measured in Chromium) |
| The first screen on the outer display on its side, with something shared, in English with the widest name the server gives ("Crimson Dolphin") | the foot's one line has 11.7 pt to spare of its 522 pt where the letters keep their own widths, and the screen gives up nothing. A browser that rounds every letter to a whole number of pixels (Chromium with full font hinting) draws the three 24 pt wider: the name takes the line above, as SHARED-LINE-03 says, and the screen gives up the line under its title to fit (before FRAME-FIT-01 it scrolled 27 pt there). A short name ("Calm Robin") has 44.7 pt to spare, 26 pt with whole pixels |
| The first screen in a phone's layout inside a frame (the outer display standing, half of the inner display beside the strip) | the first step changes nothing there, since a phone's layout has no line under its title. Spanish (with something shared) and French give up the label of the second group and fit; where every letter is a whole number of pixels Spanish gives it up with nothing shared too, and with something shared the padding as well. Before FRAME-FIT-01 the screen scrolled there with something shared: 10 pt in Spanish and 32 pt in French on the outer display standing, 19 and 41 pt in half of the inner display |
| The first screen in an iPad's window of 600 x 560 pt | German, Spanish, French and Portuguese give up the line under the title and fit; before FRAME-FIT-01 they scrolled 39, 17, 17 and 39 pt |
| The first screen on a phone on its side (852 x 393 pt: 357 pt of pane) | English, Arabic, Hindi and Chinese give up two steps and fit; Korean gives up three and fits. German, Spanish, French, Japanese and Portuguese do not fit at the last step either with something shared: the pane scrolls 44 pt in German and French, 28 pt in Japanese and Portuguese and 16 pt in Spanish (44 pt where every letter is a whole number of pixels). With nothing shared Japanese and Portuguese fit, and German, Spanish and French scroll 16 pt (French 44 pt with whole pixels). Before FRAME-FIT-01 every language scrolled there, 64 to 132 pt |
| "Enter the code" in a short frame | on the outer display on its side the help ends 50 pt above the end of the pane's room, 29 pt in German (and in French and Portuguese where every letter is a whole number of pixels); on a phone on its side (852 x 393 pt) 3 pt above it, in every language and in both renderings. Before FRAME-FIT-02 the screen scrolled 12 pt on the outer display on its side in English, Spanish, French, Japanese and Portuguese and 33 pt in German (Arabic, Hindi, Korean and Chinese fitted, with 12 pt to spare), and on a phone on its side it scrolled in every language, 53 or 77 pt |

### Share and hints

| Case | What happens |
|---|---|
| The line of buttons under a secret has wrapped, and Share stands at the start of its line | the dropdown's start edge stands on the button's start edge, or the dropdown is slid back inside the window (FRAME-SHEET-10). Before, it hung by its end edge from the button's and ran past the start of the window: in English in the Mac's window from 600 to 853 pt of width (by 165 pt at 600 pt) and on the website from 600 to 935 px (by 162 px) |
| The website's window is made wider or narrower across 768 px, or across 600 px | the guide goes beside the tool or under it, and the phone's layout comes or goes, at once: the styles read the width. An open Share sheet becomes a dropdown at 600 px and is placed as one (FRAME-SHEET-10); it stays the window of its own that it opened as (FRAME-SHEET-03), and a dropdown that its window makes a sheet stays no window, until Share is opened again |
| Something lies over the place above a hint's button (the site's header over the head of a chat on a phone) | the hint opens under the button (FRAME-SHEET-08); an engine with no hit testing (a test's window) takes the place for free |

### Focus

| Case | What happens |
|---|---|
| A window opens while nothing has the focus (it was opened by its address, as `/about`, or the engine does not focus a pressed button) | there is nothing to give the focus back to: when the window closes the focus is left where the browser puts it |
| The button that opened a window is gone when it closes (the phone menu closes behind "Get the Bridge app") | the focus is not moved (FRAME-FOCUS-03) |
| A window is closed by a press on the dimmed screen | the browser takes the focus off the button after that press; it is given back once more when the press is over, and only if the focus is nowhere then (FRAME-FOCUS-03) |
| The page behind a window draws itself again while the window is open (a bridge's page does every second, for its countdown) and hands the window a close callback made anew | the focus stays on the control the person moved it to, and Escape calls the newest callback (FRAME-FOCUS-01). The window reads the callback through `web/src/lib/useLatest.ts`; it is never a dependency of the effect that puts the focus, which would run again with every such draw and take the focus back to Cancel or Close |
| An engine that cannot say what is drawn (no `checkVisibility`: WebKit before 17.4) | what the Tab key passes by is read from the styles: `display` up the ancestors and `visibility` (FRAME-FOCUS-02) |
| The focus is inside the map's own frame (the provider's page) | the Tab key is the frame's there; leaving it forward lands on the zoom buttons and back on Close, both inside the window |
| A control the Tab key stops on that the hook does not name (a native radio group, of which Tab stops on one button only; `contenteditable`; `summary`; the controls of a video) | not counted, and no window has one: the app's radio buttons are buttons with a roving `tabindex`. A window that gets one adds it to `STOPS` in `web/src/hooks/useModalFocus.ts`, with a test |

## 11. Tests

### Test files

The framed app's e2e tests are six files of the mobile project, which run side by side, and two files of the tablet project. Their poses and helpers are in `web/e2e/duoShell.ts`.

| File | Project | What it covers |
|---|---|---|
| `web/e2e/duo.spec.ts` | mobile | the frame, the rail, the marks |
| `web/e2e/duoSheets.spec.ts` | mobile | the sheets of Settings and Share, the greyed Share's card |
| `web/e2e/duoMap.spec.ts` | mobile | the hint, the map over the whole window, the expiry options, the language list |
| `web/e2e/duoKeyboard.spec.ts` | mobile | the notice, the keyboard, the back button, "Page not found" |
| `web/e2e/duoPanes.spec.ts` | mobile | the two panes |
| `web/e2e/duoFoot.spec.ts` | mobile | the foot of the first screen |
| `web/e2e/duoNarrow.spec.ts` | tablet | windows of 561 to 599 pt |
| `web/e2e/duoFit.spec.ts` | tablet | the screens that fit their frame |

### Tests by requirement

| Requirement | Test |
|---|---|
| FRAME-DET-01, 02, 03 | `web/test/appFrame.test.ts`; `web/e2e/duo.spec.ts` (every pose; "the frame comes and goes with the window"; "the strip changes sides with no change of the window" and "a window of a phone's width is framed only while the system keeps its strip there", where only the insets change) |
| FRAME-DET-04 | `web/test/appFrame.test.ts` ("reads the insets from a hidden probe") |
| FRAME-DET-05 | `web/test/appFrame.test.ts` ("the mark of the compact pane": the two queries, the inner display standing, a standing framed window at 644, 645, 737 and 738 pt, a framed window on its side and beside the strip, iPhone Duo unfolded and turned, the Mac's window at 599, 600, 701 and 702 pt, stopping, no `matchMedia`); `web/test/nativeApp.test.ts` ("marks the pane beside the guide by the window's width on the Mac"); `duoPanes.spec.ts` ("in the compact pane the tool is laid out as on a phone", "a pane of 438 pt and more keeps the wide layout"), where the styles and the mark are read at the same widths; `duo.spec.ts` ("the Mac app has no frame mark and no rail, and the pane's mark is its only one") |
| FRAME-FRM-01…05, FRAME-RAIL-01…08 | `web/e2e/duo.spec.ts`: ten poses, left to right and Arabic: the outer display standing and on either side, the inner display on either side and standing, half of the inner display, an iPad standing and on its side, a phone on its side. Each pose carries the places of its frame and rail as numbers worked out by hand from this spec |
| FRAME-FRM-06, 07 | `duo.spec.ts` ("the frame keeps its place and size"); `duoKeyboard.spec.ts` ("\"Page not found\" stands in the same frame") |
| FRAME-RAIL-06 (order) | `duo.spec.ts` ("the rail's order follows the language") |
| FRAME-RAIL-09, 10 | `duo.spec.ts` ("the rail takes you to the tools", "the capsules are glass", light and dark) |
| FRAME-PANE-01…05 | `duo.spec.ts` ("the guide and the tool", "the step guide shows", "a screen taller than the frame": the QR code among the ways to share on a phone on its side, "the first screen fits"); `duoPanes.spec.ts` ("the guide stands only where it has 240 pt beside the tool's pane": beside the strip on either side at 600, 785 and 786 pt, beside the rail's gutter at 651, 777 and 778 pt, standing at 600, 644 and 645 pt); `duoFoot.spec.ts` ("on the outer display on its side one line holds the name, \"Have a code?\" and \"Shared\" while they fit, and the first screen fits its frame then", left to right and Arabic: FRAME-PANE-04 with something shared, with a short name and the widest names the server gives) |
| FRAME-PANE-06 | `duoPanes.spec.ts` ("the guide takes the width the tool's pane leaves": eighteen windows of the three apps, each with its guide and its pane worked out by hand; "on the website the guide stands beside the tool from 768 px, and takes the width the tool's pane leaves, from 254 to 340 pt"; "on the website a window of 600 to 767 px has the guide under the tool, and the tool has the card's whole width" (at 600, 669, 710 and 767 px, the first screen and a tool, left to right and Arabic); "on the website in a window of 600 to 767 px a chat stands in one column"; "on the inner display standing the guide is 264 pt wide at the start of the frame, and its steps read in short lines"; "an app's guide keeps 20 pt beside its words up to 264 pt of width", with the Mac's Settings row on the line of the steps; both of these left to right and Arabic; "the words of a tile, of "Receive" and of a step do not end in a lone word") |
| FRAME-PANE-07 | `duoPanes.spec.ts` ("beside the guide nothing in the compact pane leaves it or is cut, on every screen that opens there", left to right and Arabic; "in the compact pane the tool is laid out as on a phone"; "a pane of 438 pt and more keeps the wide layout"; "in the compact pane the ways to share are a phone's"; "in the compact pane a chat's topic runs under its name and its buttons"; "in the compact pane a file to open has "Download" under its words"), in the inner display standing, an iPad's standing windows and the Mac's window; `duoKeyboard.spec.ts` ("the ways to share stay inside the frame right after a bridge is made"); the foot's two links: `docs/specs/shared.md`, SHARED-LINE-03 |
| FRAME-FIT-01 | `web/test/frameFit.test.tsx` (the hook: nothing given up where the screen fits, the first step that fits and no more, the last step kept where even that does not fit, nothing off the frame, worked out again when the content changes, after a draw, when the pane or the window changes its size, stopping, an engine with no observers); `duoFit.spec.ts` ("the first screen fits its frame in every language", with something shared and with nothing: every pose of iPhone Duo and of an iPad and an iPad's window of 600 x 560 pt, ten languages each, with the step taken shown to be the least that fits and each step to give up what it says; "a phone on its side: the first screen fits where its words are short, and gives up all it can where they are not"; "the screen is fitted again when the frame changes") |
| FRAME-FIT-02 | `duoFit.spec.ts` ("the screen that takes a code fits its frame in every language": the same frames and a phone on its side, ten languages; the lead's break drawn or not, the words on its two sides apart, the cells' size); `web/test/i18n.test.ts` ("a line break written into a message has a space before it in a language written with spaces, and none in one that is not", ten catalogues); `duoPanes.spec.ts` ("a pane of 438 pt and more keeps the wide layout": the cells of a phone on its side) |
| FRAME-SHEET-01…04, 06 | `duoSheets.spec.ts` ("Settings and Share are sheets"); `duoMap.spec.ts` ("the expiry options come up as a sheet": the outer display in three turns and the iPhone app's windows of 561, 580 and 599 pt beside the strip; "the language list"); `web/test/sharePopover.test.tsx` (modal as a sheet, not as a dropdown); `duoSheets.spec.ts` ("on the website Share stays a dropdown") |
| FRAME-SHEET-05 | `duoMap.spec.ts` ("the expiry options open under their button inside the frame where there is room"; "where the expiry button has a line of its own the options span the form inside the tool's pane, every choice whole": an iPad's windows of 561 and 599 pt, the Mac's windows of 561, 580 and 599 pt, the inner display standing, an iPad's standing windows of 645 and 737 pt, the Mac's windows of 600 and 701 pt; "where the expiry button stands beside Create the options open from it and lie whole inside the tool's pane": beside the strip at 600, 640, 669 and 786 pt and in six iPad windows from 600 to 778 pt; both left to right and Arabic) |
| FRAME-SHEET-07 | `duoKeyboard.spec.ts` ("a notice shows inside the frame, 14 pt from its edges, and above the keyboard"), the outer and the inner display and an iPad, left to right and Arabic |
| FRAME-SHEET-08 | `web/test/tipPlacement.test.tsx` (the slide, the room above, what lies over the place, the place of rest); `web/test/sharePopover.test.tsx` ("the greyed Share places its card"); `duoMap.spec.ts` ("the \"i\" hint stands centred over its button where there is room, on the website and in the frame"); `duoSheets.spec.ts` ("the greyed Share says why in a card that lies whole inside the tool's pane", "the greyed Share at the head of a chat opens its card under the button", "on the website on a phone the greyed Share's card is never under the site's header", a chat and a secret, left to right and Arabic), with a second device that uses the only view |
| FRAME-SHEET-09 | `duoMap.spec.ts` ("the map over the whole window keeps its head, the map and the zoom between the side insets"): the outer display in three turns and a phone on its side |
| FRAME-SHEET-10 | `web/test/popoverPlacement.test.tsx` (the hook: a dropdown that fits is left alone, its start edge on the button's start edge, slid back inside, the edge the reading starts from never out, mirrored, a box that clips it, a sheet and an engine with no layout left alone, after every draw, from where it is drawn, nothing written while nothing moves, the window's size, closed); `duoSheets.spec.ts` ("the Share dropdown lies whole inside the window under its button, wherever the button stands on its line": the website at nine widths from 1280 to 600 px and the Mac app at nine from 1100 to 600 pt, left to right and Arabic; "the Share dropdown follows its window"; "a Share sheet that its window turns into a dropdown is placed too"; "the Share dropdown follows its button: the line wraps behind the open dropdown"; "the Share dropdown is in its place from the first frame it is drawn in", with and without reduced motion); `duoNarrow.spec.ts` ("the website up to 599 px has the phone's layout, and the wide one from 600 px: Share is a sheet, then a dropdown") |
| FRAME-FOCUS-01…05 | `web/test/modalFocus.test.tsx` (the hook: the chosen control, the window itself, the page behind, the round both ways, what Tab passes by with and without the engine's own answer, giving back and when not, two windows, the keys left alone, a window mounted twice); `web/test/windowFocusOnce.test.tsx` (a confirmation, the map, "Get the Bridge app" and the request, each drawn again with a new callback: the focus stays where it was put, Escape calls the newest callback, a confirmation that opens again and a new step of the request put the focus anew); `web/e2e/modalFocus.spec.ts` (desktop project, which sets every size and shell itself: "Get the Bridge app", "How Bridge works" on the website and from the rail, a confirmation, Settings in the Mac app, on an iPad on its side and on a phone, Share as a sheet in the framed app and on the website on a phone, Share as a dropdown, the map over the whole window; in a confirmation and on the map the focus is also put on another control and must still be there two seconds later, with the bridge's countdown running behind); `web/e2e/bridge.spec.ts` ("send a secret to a device nearby": the request) |
| FRAME-KBD-01 | `duoKeyboard.spec.ts` ("while the keyboard is open", iPhone Duo and an iPad), with the keyboard's marks set by hand; `web/test/nativeApp.test.ts` ("follows the keyboard on iPhone and iPad") |
| FRAME-KBD-02 | `web/e2e/appScroll.spec.ts`: the iPhone app, the iPad app in a window as narrow as a phone (mobile project) and the iPad app in its frame (tablet project) |
| FRAME-KBD-03 | `web/e2e/chatNative.spec.ts` ("composer is pinned to the bottom and rests on the keyboard", the iPhone app and the iPad app in a window as narrow as a phone, light and dark), with the keyboard's marks set by hand |
| FRAME-OFF-01…03 | `duoNarrow.spec.ts` (tablet project: "a window of 561 to 599 pt has the phone's first screen: the bar at its foot, no guide, nothing scrolls" and "a window of 561 to 599 pt has the phone's sheets: Settings and Share come up from the bottom, the expiry options span the form", an iPad's and the Mac's window at 561, 580 and 599 pt; "the website up to 599 px has the phone's layout, and the wide one from 600 px"; each left to right and Arabic; "a window of 561 to 599 pt keeps the bar on the Shared page, with Shared marked and the page's card above it", in the same six windows, with SHARED-TAB-02 of `docs/specs/shared.md`); `web/test/dots.test.ts` (the page's dots change at the same width); `web/test/app.test.tsx` (the Mac's bar holds no Scan); `duoFoot.spec.ts` (the website at 599 px); `duo.spec.ts` ("a phone keeps its own layout"; "the Mac app has no frame mark and no rail, and the pane's mark is its only one"; "the website has no mark at any width", at four widths, two of them widths where the apps mark a compact pane); `appPhoneHome.spec.ts`; `web/test/nativeApp.test.ts` (the Mac's window is asked the one query of its pane and gets no other mark) |
| FRAME-OFF-04 | `duoKeyboard.spec.ts` ("\"Page not found\" keeps its place off the frame") |

## 12. Not verified

- The inner display of iPhone Duo was not run in the simulator: its sizes and insets come from screenshots of the device (951 × 669 pt on its side with a strip of 84 pt; 669 × 951 pt standing with a status bar of 82 pt and no strip). The bottom inset of the inner display (34 pt) and the left inset of the inner display turned over are taken to be the outer display's.
- The fold: when iPhone Duo is partly folded the system reports a division across the screen. The app does not read it, so the frame can lie across the fold.
- The keyboard on the device: FRAME-KBD-01 and the notice above the keyboard (FRAME-SHEET-07) are tested with the marks set by hand, not with a real keyboard. On an iPad nobody has run it at all: that its keyboard (docked, floating, or none with a hardware keyboard) shortens the visual viewport of the app's web view the way the iPhone's does is taken from the iPhone.
- Whether WebKit reports the safe-area insets before the first paint. The marks are read before the first paint; if the engine reported the insets later, iPhone Duo would show the phone's layout for a moment before the frame.
- Split View sizes of iPhone Duo other than half of the inner display. The rules hold at any width (windows of 561 to 820 pt beside a strip are tested with emulated insets), but which sizes the system offers is not known.
- Scan from the rail on an iPad and on iPhone Duo with the device's camera.
- The geometry is tested in Chromium with emulated insets. The first release of this layout (0.32.54) was run in WebKit in the simulator: iPhone Duo's outer display only (standing and on either side, the first screen and the password tool, both themes) and an iPad Pro of 11 inches standing; it was then seen on the device in three screenshots. The guide's width and margins, the compact pane and the foot's line (FRAME-PANE-02, 06, 07, FRAME-DET-05, SHARED-LINE-03) were made after those screenshots and have not been run in WebKit, in the simulator or on the device.
- How WebKit breaks the lines that FRAME-PANE-06 asks for: `text-wrap: balance` and `text-wrap: pretty` were seen in Chromium only. An engine that does not know a value keeps its old line breaks; the widths and the margins do not depend on it.
- The words' widths in the languages the app's own font does not cover (Arabic, Hindi, Japanese, Korean, Chinese): the tests and the pictures were made with the test machine's fonts for them, and the device's are different. Where the room is small the result can differ there: for the two links of the foot on one line German has 2 pt to spare on the outer display standing and 9 pt on the inner display standing, and Japanese 1 pt on the inner display standing (neither is asserted to stand on one line).
- How wide the device draws the app's own font. The tests were run in two renderings of Chromium: the letters with their own widths (a machine whose fonts are not hinted, as a Mac and a phone draw them; the pipeline runs as `07` "Themes and layout" says) and every letter rounded to a whole number of pixels (full hinting, as the pipeline's image draws when it is left to itself: a line of words is up to 5% wider). The second is run by hand, as `07` "Themes and layout" says (`web/playwright.config.ts`); the pipeline ran it last on 6c9d494, the commit that rewrote these tests. The assertions hold in both, so a line that fits by a few points is asserted for neither arrangement: the foot's one line on the outer display on its side with the widest names, the two lines of the "Secure chat" tile and of a chat's topic in the compact pane, German's two links on one line (section 10). Which arrangement WebKit gives them on the device was not seen. Nor was it measured that the pipeline's image, told to keep the letters' own widths, draws a line as wide as a cloud sandbox does: a test that passes prints no widths.
- The half of the inner display away from the strip in Split View (which insets it reports).
- The focus of windows (FRAME-FOCUS-01…05) was run in Chromium only. In WebKit a press on a button may leave the focus on the page, not on the button: a window opened by a press then has nothing to give the focus back to (the edge case above), and only a window opened from the keyboard returns it. Whether Settings still opens with no jump in WebKit with the hook in place (FRAME-FOCUS-05) rests on the hook moving no focus there, which `settingsOpen.spec.ts` checks in Chromium. The round through the map's window was run with a stand-in for the provider's frame, not with the real map.
- A hint's hit test (FRAME-SHEET-08, "something else lies over that place") was run in Chromium only.
- The iPad app as a fixed page (FRAME-KBD-02, FRAME-KBD-03): that the shell keeps the web view still on an iPad is read from `WebController.swift` (one block for iOS and iPadOS), not seen on a device, and an iPad's keyboard was never run (above).
- A screen that fits its frame (FRAME-FIT-01, FRAME-FIT-02) was run in Chromium only. In the app's web view the fit rests on `ResizeObserver`, `MutationObserver` and the `loadingdone` event of `document.fonts`: when each of them fires there was not seen, and if one came late the first screen would be fitted a moment after it is drawn. Which step a language takes follows from the width of its words: the steps of section 10 are Chromium's, in two renderings, with the test machine's fonts for the languages the app's own font does not cover. The device may take a step more or a step less.
- A phone lower than 393 pt on its side is not a pose of the tests. Measured in Chromium with the letters' own widths, at sizes and insets that are assumed and not taken from a device: at 844 x 390 pt (insets of 47 pt at the sides and 21 pt at the foot) "Enter the code" fits with nothing to spare, and the first screen with something shared fits at the last step in English, Arabic, Hindi, Korean and Chinese and scrolls 3 to 47 pt in the other five; at 667 x 375 pt with no insets the first screen scrolls at the last step in every language (1 pt in English, Arabic, Hindi and Chinese, 46 pt in Japanese and Korean, 62 pt in German, Spanish, French and Portuguese) and "Enter the code" scrolls 15 pt (36 pt in German).
- The place of the Share dropdown (FRAME-SHEET-10) was run in Chromium only. It rests on the `translate` property and on its computed value, which the hook reads to know where the dropdown is drawn; neither was looked at in WebKit, in Safari or in the Mac app's web view.
- The website's window of 600 to 767 px with the guide under the tool (FRAME-PANE-06) was seen in Chromium only.
- Windows of 561 to 599 pt (FRAME-OFF-01) were run in Chromium with the iPad's and the Mac's shell stood in for (`window.bridgeApp`), not in the apps. Which widths iPadOS gives a window beside another app, and whether one of them lies between 561 and 599 pt, was not looked up: the rule holds at every width.
