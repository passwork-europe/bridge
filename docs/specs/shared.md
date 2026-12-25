# Shared: the links and chats this device made

## Scope

This file owns this feature's behaviour and its requirement numbers. Cross-cutting facts are owned by the numbered specs. The ownership sentence is in `AGENTS.md` under "Ownership".


Shared lists the links (a password, a text or a file) and the chats this device made that still work, and lets the person who made them take the access back at any moment. It lives under the tools on all platforms, in the quiet "Shared · N" line of the first screen in the Mac app, on the website and in the framed app, in the Shared tab of the iPhone app, and on the page `/shared`.

On this page: [Purpose and scope](#1-purpose-and-scope) · [Surfaces](#2-surfaces) · [Data](#3-data) · [The rows](#4-the-rows) · [The line and the tab](#5-the-line-and-the-tab) · [Security and privacy](#6-security-and-privacy) · [Tests](#7-tests) · [Not verified](#8-not-verified)

## 1. Purpose and scope

A person who made a link (a password, a text or a file) or a chat must be able to see which of them still work and to take the access back at any moment. The list answers "what have I given out, and can I stop it?".

It lists what this device made and is alive. It is not a history (opened, expired and deleted ones are not shown) and not an account (the server has no list of a person's links).

## 2. Surfaces

| Place | What |
|---|---|
| Password, text or file tool (all platforms) | under the form, the heading "Active links" and the rows of links; nothing when there are none |
| Secure chat tool (all platforms) | under the button, the heading "Your chats" and the rows of chats; nothing when there are none |
| Mac app, website | a quiet text line "Shared · N" at the foot of the first screen, at the end of the line of "Have a code?" (SHARED-LINE-03); absent when N is 0 |
| iPhone app | the Shared tab in the bar (the list glyph), always there |
| framed app (iPhone Duo, iPad, a phone on its side) | the rail keeps its six buttons (FRAME-RAIL-01); the quiet "Shared · N" line of the first screen stands in the tab's place, where the Mac app has it (SHARED-LINE-03; absent when N is 0) |
| `/shared` | the Shared page: "Links", "Chats", then "Joined on this device" (chats this device keeps offline and did not make); with nothing, a kind empty state |

## 3. Data

- **SHARED-DATA-01.** The device must remember a link it makes as `{bridgeId, kind, expiresAt, maxViews}` in `localStorage` under `bridge.links` (`kind` is `password` or `file`), at most 100, the oldest dropped first; nothing else: no key, no name, no word of the secret (`web/src/lib/linkList.ts`).
- **SHARED-DATA-02.** The chats are the ones of `bridge.chats` (docs/specs/chats-list.md CHATS-DATA-01).
- **SHARED-DATA-03.** An entry must leave the list when its time ends, when the person revokes it or deletes the bridge from its own page, when the server says the bridge is gone (not found, expired; for a link also view limit reached) and when its creation fails.
- **SHARED-DATA-04.** The owner token that lets this device delete a bridge is the one already kept per bridge (`bridge.owner.<id>`); it must be removed when the entry is revoked.
- **SHARED-DATA-05.** There is no list on the server and no request that returns a person's bridges: the server must stay unable to say which bridges belong to one person.

## 4. The rows

- **SHARED-LIST-01.** A row of a link must show its kind ("Password or text", "File"), its views ("N views" before the server answered, "N views left" after) and the time left ("2 h 14 min", "3 days", "less than a minute"), and a "Revoke" button.
- **SHARED-LIST-02.** A row of a chat must show "Secure chat", "Created by you" (with "kept offline" where a copy is kept) and the time left, and an "End" button; where a copy is kept the row opens the chat.
- **SHARED-LIST-03.** "Revoke" and "End" must ask first in a window with the focus on Cancel: "Revoke this link?" / "End this chat?", the consequence in one sentence, "This cannot be undone".
- **SHARED-LIST-04.** Confirming must delete the bridge on the server with the owner token, then drop the row, the entry and the token, and say "Link revoked" or "Chat ended".
- **SHARED-LIST-05.** If the server cannot be reached the row must stay and the person is told ("Couldn't revoke the link. Check the connection and try again."); a server that says the bridge is already gone counts as done.
- **SHARED-LIST-06.** Once, when a list opens, the server is asked about each row (`GET /bridges/:id/preview`, which spends no view): a bridge that is gone leaves the list, and so does a link with no views left; the views left are filled in. A chat whose devices have all joined (the preview answers `view_limit`) is still open and must stay, with its "End" button.
- **SHARED-LIST-07.** The buttons are at least 44 pt high, red text without a frame; a row is at least 68 px; the time ticks as the list draws again each second.
- **SHARED-LIST-08.** Under the Password tool only links are listed, under the Chat tool only chats; the Shared page lists both under their own headings.

## 5. The line and the tab

### The line

- **SHARED-LINE-01.** "Shared · N" must show only when N (live links plus live chats) is more than 0, as grey text with a "›", not a button; it opens `/shared`.
- **SHARED-LINE-02.** It must not show in the iPhone app's own bar layout (it has the tab; the style sheet hides it where `html[data-app]` has no `data-frame`) nor in an embedded frame; it must show in the framed app.
- **SHARED-LINE-03.** The line must stand on the line of "Have a code?", at its end: "Have a code?" where the line starts and "Shared · N" where it ends, each 4 pt inside the edge of the plate above, mirrored in a right-to-left language (`web/src/components/HomeTiles.tsx`; `.receiveFoot` and `.footLinks` in `web/src/pages/pages.module.css`). It is one line of text tall (20 pt), so the foot is no taller with it than without.
  - Where the foot has room for its three, they must stand on one line in reading order: the name this device has nearby, "Have a code?", "Shared · N", the two links together at the line's end (a wide window; the outer display of iPhone Duo on its side, where the three are 12 pt apart).
  - Where the three do not fit, the name must have the line above and the two links the next one, 8 pt under it.
  - In a phone's layout (a window at most 599 pt wide, `docs/specs/app-frame.md`, FRAME-OFF-01: the outer display of iPhone Duo standing, the website on a phone) the name is at the top of the screen, and each of the two links must be 44 pt tall with words of 15 pt, the two 12 pt apart at the least.
  - Where a language's words are too long for one line (on the outer display of iPhone Duo standing: Spanish, French, Portuguese and Japanese; on the website on a phone, whose line is shorter, German too), "Shared · N" must stand under "Have a code?", from the same edge. In a phone's layout the pair is 72 pt tall then (44 pt on one line); elsewhere it is two lines of text, 8 pt apart.
  - In the compact pane (`docs/specs/app-frame.md`, FRAME-PANE-07) the two links are 12 pt apart at the least.

### The tab

- **SHARED-TAB-01.** The tab must always be in the iPhone bar, also with nothing shared (Apple's guidance: a tab does not come and go); its name is "Shared". The rail must not get a seventh button: a phone on its side has 316 pt for the rail and six buttons fill it.
- **SHARED-TAB-02.** On the iPhone the bar must stay on the Shared page (and on `/chats`), with the Shared tab marked `aria-current`; the page's card must end above it. A tool's own screen has no bar. The bar of an iPad's or the Mac's window that has the phone's layout (up to 599 pt, `docs/specs/app-frame.md`, FRAME-OFF-01) is the same bar and stays there too; the Mac's has no Scan (FRAME-OFF-02).

### The Shared page

- **SHARED-PAGE-01.** With nothing shared the page must say "Nothing shared yet" and what appears here.
- **SHARED-PAGE-02.** The page starts at the top of the card and, on the Mac and the site, stands in the window with the guide.

## 6. Security and privacy

- The list proves nothing to anyone: it lives in `localStorage` of this browser or app, so a person who clears site data loses the list (not the links, which then run to their end). Links made on another device are not listed here.
- The list holds ids and times, so it tells whoever can read this device's storage that links were made, not what they hold. Cryptography is untouched: the key is in the link only.
- "Revoke" is the existing `DELETE /api/bridges/:id` with the owner token; no new route.

## 7. Tests

| Requirement | Test |
|---|---|
| SHARED-TAB-01, SHARED-TAB-02, SHARED-LINE-02 | `web/e2e/shared.spec.ts` (mobile project): the phone's bar, three framed poses, the rail at six |
| SHARED-TAB-02 | `web/e2e/duoNarrow.spec.ts` (tablet project): an iPad's and the Mac's window of 561 to 599 pt |
| SHARED-LINE-03 | `web/e2e/duoFoot.spec.ts` (mobile project), the cases listed under this table |
| SHARED-DATA-01, SHARED-DATA-03, SHARED-LIST-01 (partly), SHARED-LIST-03…06, SHARED-LIST-08, SHARED-LINE-01, SHARED-LINE-02, SHARED-TAB-01, SHARED-PAGE-01 | `web/test/shared.test.tsx` |
| i18n (ten languages) | `web/test/i18n.test.ts` |

`web/e2e/duoFoot.spec.ts` checks SHARED-LINE-03 in these cases:

- "Shared" at the end of the line of "Have a code?" on the outer display standing and the inner display standing and on its side, left to right and Arabic;
- the foot on the outer display on its side with something shared, with a short name and the widest names the server gives: one line while the three fit and the first screen in its frame then, the name on the line above only where they do not;
- the two links in the ten languages on the outer and the inner display standing, one line or two;
- the three on one line on an iPad on its side and on the Mac;
- the website on a phone, a tablet and a computer, left to right and Arabic.

## 8. Not verified

- On a device: the tab in the bar and the rail, iPhone Duo poses.
- The line's place (SHARED-LINE-03) is tested in Chromium only; on the device it was seen once, in the release before this requirement, where it stood off its line.
- Which languages keep the two links on one line is measured with the test machine's fonts: Arabic, Hindi, Japanese, Korean and Chinese are drawn with the device's own fonts there, and German fits the outer display of iPhone Duo standing with 2 pt to spare (the inner display standing with 9 pt) where the letters keep their own widths; a browser that rounds every letter to whole pixels (full font hinting) puts "Shared · N" under "Have a code?" in German on both, so German is held to no arrangement.
- The widest name the server gives leaves the one line of the outer display on its side 11.7 pt to spare, and takes the line above where the letters are rounded (`docs/specs/app-frame.md`, section 10).
- No e2e for the layout of the rows on three widths and no axe run; looked at in Chromium: Mac, a phone (light, dark), Arabic and German on a phone, the empty state.
- The translations were written without a second reviewer.
- The count in the line is not re-read when another tab of the same browser revokes a link until the next 15 seconds tick (`storage` event covers it where the browser sends it).

Open, found by the code audit of 0.32.59:

- "Receive on this device" bridges (mode `chat`, made to receive) are in neither list; only chats made as chats are remembered (SHARED-DATA-02).
- Revoke with no owner token on this device (storage lost it) skips the server, drops the row and still says "Link revoked" (SHARED-LIST-04 assumes the token).
- Every mounted list asks the server about every link and chat, whatever its scope (SHARED-LIST-06 says "each row").
- The page's empty state follows the 15-second count, the rows the one-second clock: after the last row ends the page can be blank for up to 15 seconds (SHARED-PAGE-01).
- No requirement yet for the note under the links ("Only what this device made is listed…"), the `storage` listener and the `bridge:shared-changed` event.
