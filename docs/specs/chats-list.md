# The list of chats on this device

## Scope

This file owns this feature's behaviour and its requirement numbers. Cross-cutting facts are owned by the numbered specs. The ownership sentence is in `AGENTS.md` under "Ownership".


The list of chats shows the secret chats this device knows and opens the ones it can, for a person who made or joined several of them or who opens the app with no connection. It lives on the page `/chats`, which opens by its address only: since the Shared tab took its place, no tab or link leads to it.

## 1. Purpose and scope

A person who made or joined several secret chats, or who opens the app with no connection, needs to choose among them. The list shows the chats this device knows and opens the ones it can.

- The page opens by its address, `/chats`; no tab or link leads to it since the Shared tab took its place in the bar ([the Shared spec](shared.md), SHARED-TAB-*).
- The offline copies it lists exist only where the offline copy is offered ([the secret chat spec](secret-chat.md), CHAT-OF-13).
- It is not a history: ended chats leave it, and a chat this device never made or kept is not in it.

## 2. Surfaces

| Place | What |
|---|---|
| iPhone app, first screen | no tab of its own: the bar's fourth tab is Shared and opens `/shared`, which lists the kept chats too |
| framed app (iPhone Duo, iPad, a phone on its side) | no button in the rail |
| website, Mac app | no tab; `/chats` opens and shows what the browser keeps |

## 3. Data

- **CHATS-DATA-01.** The device must remember a chat it makes (kind chat) as `{bridgeId, expiresAt}` in `localStorage` under `bridge.chats`, at most 50, the oldest dropped first; nothing else: no key, token, name or message (`web/src/lib/chatList.ts`).
- **CHATS-DATA-02.** A chat must leave the list when it ends (time), when the owner deletes it, when the server says it is gone, and when its creation fails.
- **CHATS-DATA-03.** The chats kept offline come from the offline store (`OfflineStore.list`: id, role, end, drafts waiting; a copy past its time is wiped, not listed).

## 4. The page

- **CHATS-LIST-01.** `/chats` must show two groups under their own headings: "Kept on this device" (a row is a link to `/b/<id>`, which opens from the copy; a chevron, the "Offline" badge, "Created by you" or "Joined by you", or "N messages waiting to send" when drafts wait) and "Link needed" (a dimmed row, not a link: "Opens from its link"). A chat in both groups shows in the first only.
- **CHATS-LIST-02.** Each row must show the time left (the product's countdown) and tick every second; a chat that ends leaves the list at once.
- **CHATS-LIST-03.** Without a connection (`navigator.onLine` false) only the first group must show, under the note "No connection. Showing chats kept on this device."
- **CHATS-LIST-04.** With no chats the page must say "No chats yet" and what appears here.
- **CHATS-LIST-05.** Rows are 72 pt tall at least, the icon is the chat tile of the first screen, text is the Passwork font at the sizes of the tiles; both themes, three widths and right to left come from the shared tokens and logical properties.
- **CHATS-LIST-06.** The list starts at the top of the card (the app centres a card with no guide; this one overrides it, also in the frame).

## 5. The tab

> **Note:** Superseded by the Shared tab ([the Shared spec](shared.md), SHARED-TAB-*): the phone's tab is always there, is called Shared and opens `/shared` (the rail has no such button: it stays at six, FRAME-RAIL-01), which lists the chats kept offline that this device joined; `/chats` still opens this page.

- ~~**CHATS-TAB-01.** The tab must show only where `offlineChatEnabled()` is true; on the bar only on the first screen as the other tabs; in the rail, on every screen, marked `aria-current` on `/chats`.~~ Removed: superseded by SHARED-TAB-01.
- ~~**CHATS-TAB-02.** Its glyph is a list (three rows) so that it is not mistaken for the chat tool's two bubbles; its accessible name is "Chats".~~ Removed: the glyph went to the Shared tab, whose name is "Shared".

## 6. Security

A list of ids and end times is not secret in the way a key is, but it says that this device made chats. It lives in `localStorage` of the app's web view, which "Remove from this device" does not clear (the id stays until the chat ends).

Open: a way to clear the list.

## 7. Tests

| Requirement | Test |
|---|---|
| CHATS-DATA-01…03, CHATS-LIST-01, -03, -04 | `web/test/chatsList.test.tsx` |

No test yet for CHATS-LIST-02, -05, -06 or the tab (CHATS-TAB-*): the switch is a build switch, and the e2e build does not set it.

## 8. Not verified

- On a device: the tab in the bar and the rail, the push from the first screen, Dynamic Island insets.
- Checked in Chromium with the app's shell emulated: a phone (light, dark, offline), a phone in Arabic, a tablet frame.
- Not checked: iPhone Duo poses, a phone on its side, the Mac.
- Open: rows of two chats look alike (no name, the kept chat's peer is not known); a creation time or a note would tell them apart.
