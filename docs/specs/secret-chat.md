# Secret chat

A secret chat is a private room for two devices (or a few more, up to the owner's choice): text and files both ways, end-to-end encrypted, gone when it expires or the owner deletes it. This spec says how a chat is made, joined, used and ended on the web, in the Mac app and in the iPhone and iPad apps, and what the server sees.

- Status: first written against 0.31.10 from the code, the tests and the CHANGELOG, and changed with every release since (the location card, the offline copy). Statements about the signed Mac app and the iPhone and iPad apps that nobody has run are in [Not verified](#12-not-verified-and-open-questions).
- Requirement numbers are `CHAT-<AREA>-<NN>` (see [the specs README](README.md)).
- Related: [the format](../format.md) (envelopes, order, deletion marks, key hand-over), [the API reference](../api.md), [the threat model](../threat-model.md), [the design notes](../design.md).

On this page: [Purpose and scope](#1-purpose-and-scope) · [Surfaces](#2-surfaces) · [Wire facts](#3-wire-facts-the-chat-relies-on) · [Flows](#4-flows) · [States](#5-states) · [Mac app details](#6-mac-app-details) · [iPhone and iPad details](#7-iphone-and-ipad-details) · [Security and privacy](#8-security-and-privacy) · [Layout and motion](#9-layout-and-motion) · [Edge cases](#10-edge-cases) · [Tests](#11-tests) · [Offline copy](#11a-offline-copy-chat-of) · [Not verified and open questions](#12-not-verified-and-open-questions)

## 1. Purpose and scope

A secret chat is a private room for two devices (or a few more, up to the owner's choice): text and files both ways, end-to-end encrypted, gone when it expires or the owner deletes it. It is a *bridge* whose `mode` is `chat`; the other mode, `secret`, is read-only for the recipient.

- **CHAT-SC-01.** A chat is a bridge with `mode: "chat"`. Both sides may post; in `secret` mode only the owner may (the server answers `403 forbidden` to a guest's post there).
- **CHAT-SC-02.** The AES-256-GCM key is made in the browser (or the app's page) and lives only in the link fragment (`/b/<id>#<key>`). The server holds ciphertext and never sees the key, a message, a file name or a file size.
- **CHAT-SC-03.** There are no accounts. The *owner* is whoever holds the owner token (kept in `localStorage` of the creating browser or app). A *guest* is a device that has spent a view and holds a claim token (kept in `sessionStorage`).
- **CHAT-SC-04.** Not in scope: more than a flat conversation (no threads, no edits, no reactions, no read receipts, no typing indicator, no history beyond the bridge's life, no search). Nothing is stored after expiry.

Terms used in this spec:

| Term | Meaning |
|---|---|
| *owner* | created the chat |
| *guest* | joined by link, QR, code or Nearby |
| *host* | how the guest's screen names the owner |
| *views* | the number of devices that may join (the owner does not use one) |
| *receive channel* | the same bridge opened with purpose `receive` ("Receive here") |

## 2. Surfaces

| Surface | What it is | Differs |
|---|---|---|
| Web (`https://bridge.passwork.pro`) | the React client | the reference behaviour; owner token in `localStorage`, key kept for the tab in `sessionStorage` once opened |
| Mac app (`apps/apple`) | the same client in a `WKWebView` from the bundled copy, plus the shell | global shortcut ⌘⌥S, menu items, window handling, clipboard rules, push |
| iPhone and iPad apps | the same client, no Mac shell | no global shortcut; native clipboard rules; push; privacy cover |
| Server (`server/src`) | Fastify; in-memory store (ADR 0001) | one instance; everything vanishes on restart |
| CLI (`cli/`) | Python client | makes and opens bridges; whether it speaks chat was not checked here |

The Mac app's DMG bundles its own copy of the web client, so it shows whatever version it was built with, not the live site's.

## 3. Wire facts the chat relies on

- **CHAT-WF-01.** Create: `POST /api/bridges` with `{ttlSeconds, maxViews, mode:"chat"}`; `ttlSeconds` 60…259200 and `maxViews` 1…10 by server defaults (`config.ts`); the owner token is returned once.
- **CHAT-WF-02.** The interface offers expiry 10 min, 1 hour, 1 day, 3 days and 1, 2, 3, 5 or 10 devices (`lib/format.ts`: `TTL_OPTIONS`, `VIEW_OPTIONS`). The first screen starts at 1 day and 1 device (`HomePage.tsx`); the Mac shortcut uses 1 day and 2 devices (`CHAT_TTL_SECONDS`, `CHAT_VIEWS` in `lib/quickSend.ts`).
- **CHAT-WF-03.** Opening the link spends nothing. `GET /api/bridges/:id/preview` (no token) returns `mode`, expiry, views and whether there is text or a file. Only `POST /api/bridges/:id/claims` spends a view and returns the sealed content, and the page sends it only after the person presses **Open chat**.
- **CHAT-WF-04.** A device that joins by connect code or Nearby gets its claim when the owner hands over the key (the view is spent then), not when the code is typed.
- **CHAT-WF-05.** Post: `POST /api/bridges/:id/messages` with a sender-chosen 22-character id, `kind` `text` or `file`. A text is a base64url body (non-empty, at most `maxBodyBytes`, default 256 KiB); a file is a header (at most 5 519 characters) naming a finished upload. A duplicate id answers `409 conflict`.
- **CHAT-WF-06.** Limits: a text of at most 50 KB (`MAX_TEXT_BYTES`), a file of at most 100 MB in 4 MiB chunks (`MAX_FILE_BYTES`), at most 1 000 messages per bridge (deletion marks count; further posts answer `storage_full`), server storage 2 GiB by default (then `storage_full`).
- **CHAT-WF-07.** Delete a message: owner only (`DELETE /api/bridges/:id/messages/:messageId`); delete the bridge: owner only. A guest cannot delete either.
- **CHAT-WF-08.** Live updates: `GET /api/bridges/:id/events` (server-sent events, `Authorization: Bearer`, query `device` for the device label). Events: `message`, `message-deleted`, `views`, `connect-request`, `presence`, `deleted`. At most 16 streams per bridge and 64 per address (`rate_limited`).
- **CHAT-WF-09.** Presence: a side is *online* while it has at least one open event stream. The server keeps, per side, the device label last reported and when the side last came or went; all of it goes with the bridge (`presence.ts`).
- **CHAT-WF-10.** Push (apps only, `POST /api/bridges/:id/push`): the owner is told "Someone joined your chat" ("Your secure chat is open on another device") when a guest joins, and each side is told "New message" or "New file" ("In your secure chat") when the other posts. A notification carries the bridge id and the event, never a message, a file name or a key. At most eight devices per bridge.
- **CHAT-WF-11.** Expiry: a bridge past its time answers `expired` until the sweep removes it, then `not_found`; both are shown as "Bridge expired". Deleting or expiring publishes `deleted` to open pages.

## 4. Flows

The diagram shows a chat made from the Secure chat tile (4.1) and joined by its link (4.4). A device that joins by code or Nearby gets its claim when the owner hands over the key instead (CHAT-WF-04).

```mermaid
sequenceDiagram
    participant Owner as Owner's page
    participant Server
    participant Guest as Guest's page
    Owner->>Owner: generate the key
    Owner->>Server: POST /api/bridges, mode chat
    Server-->>Owner: the owner token, returned once
    Owner-->>Guest: the link with the key in its fragment (Link or QR code)
    Guest->>Server: GET /api/bridges/:id/preview, spends nothing
    Note over Guest: the locked chat until Open chat is pressed
    Guest->>Server: POST /api/bridges/:id/claims, spends a view
    Server-->>Guest: the sealed content
    Note over Guest: claim token in sessionStorage, the chat opens
    Note over Owner: the share screen closes 1.4 s after the guest arrives
```

### 4.1 Owner creates a chat on the web or in an app (the Secure chat tile)

1. First screen (`/`, or `/?do=chat`): the tile **Secure chat**, "A private room for two devices: text and files both ways, live". The panel offers Expires in and Devices and a button **Open secure chat**.
2. **CHAT-FL-01.** Pressing it generates the key, creates the bridge (`mode: chat`), stores the owner token and the purpose `chat` (`localStorage`), and steps the guide to 2 ("Open an encrypted room"). Nothing secret passes: the chat starts empty.
3. **CHAT-FL-02.** While the link is being made the share screen shows as a placeholder (`SharePending`): title "Invite the other person", lead "Send this link to the other person", the field "Creating a secure link…", the warning, and the waiting line "Waiting for the other person. The chat opens as soon as they join."
4. **CHAT-FL-03.** The share screen (`ShareOverlay`) offers four ways: **Link**, **QR code**, **Code** (six letters, valid 60 s) and **Nearby**. Its button reads **Open the chat** (with Nearby after the emoji check: **Match · Open chat**). The warning says the link contains the decryption key and that anyone with it can join the chat.
5. **CHAT-FL-04.** Closing the share screen goes to the chat; it also closes by itself 1.4 s after the guest arrives (a view used or a guest message), and 1.5 s after a device is connected by code or Nearby.
6. **CHAT-FL-05.** If creation fails, a calm banner replaces the red line ("Can't reach the bridge" for no answer) and the half-made bridge is deleted; the form comes back as it was.

### 4.2 Owner creates a chat with the Mac shortcut ⌘⌥S

The shell never sees the key or a message; the page makes the chat.

```mermaid
sequenceDiagram
    participant Shell as Mac app shell
    participant Page as Page (QuickSendHost)
    participant Server
    Shell->>Page: the note, request kind chat (bridge:quicksend)
    Page->>Server: make the chat as in 4.1, 1 day and 2 devices
    Page-->>Shell: link or problem (bridgeQuickSend)
    Note over Shell: QuickSendRules.bridgeLink checks the link
    Note over Shell: SecretPasteboard.copy puts it on the clipboard
    Shell->>Page: window to the front, load the link with ?copied=1
```

1. **CHAT-FL-10.** Pressing the shortcut (default ⌘⌥S, changeable in Settings) from any app, or choosing **Create Secret Chat** in the File menu, leaves the note `{request, kind:"chat"}` on `window.bridgeApp.quickSend` and fires `bridge:quicksend`. Nothing is read from the screen, the selection or the clipboard (so Accessibility is not needed).
2. **CHAT-FL-11.** `QuickSendHost` takes the note once, makes the chat as in 4.1 with `immediate` (no pauses between steps), 1 day and 2 devices, and reports `{link}` or `{problem}` to the shell through the `bridgeQuickSend` handler. Requests are served one at a time.
3. **CHAT-FL-12.** The shell accepts the link only if `QuickSendRules.bridgeLink` allows it: at most 2 048 characters, `https` (plain `http` only for `localhost`, `127.0.0.1` or `*.local`), no user or password, a path starting `/b/`, and a non-empty fragment.
4. **CHAT-FL-13.** The link goes to the clipboard through `SecretPasteboard.copy`: types `org.nspasteboard.ConcealedType` and `TransientType` are set, and the clipboard is emptied after 90 s unless the person copied something else meanwhile.
5. **CHAT-FL-14.** `lastChat` keeps the link in memory only (never on disk, never in a log) so **File → Open Last Chat** can bring the chat up again; with none made yet the notice says "No chat yet" for 2.6 s.
6. **CHAT-FL-15.** The window comes to the front (the app activates, the hidden window is ordered in) and loads the chat link with `?copied=1` added. No floating notice is shown on success.
7. **CHAT-FL-16.** If the shell is busy ("a request in flight") a second press shows the problem notice "Still sending the last one" and does nothing else.
8. **CHAT-FL-17.** After 0.8 s without an answer the shell shows a working notice "Opening a chat…". After 25 s without an answer it gives up with "Bridge did not answer. Try again." If the page cannot be handed the note: "Bridge could not start the send. Try again." If the page reloads meanwhile: "Bridge reloaded. Try again." A refused link: "Bridge could not make the link."
9. **CHAT-FL-18.** While the Settings sheet is recording a new shortcut, neither shortcut fires.
10. **CHAT-FL-19.** The app stays out of App Nap while a request is in flight.

### 4.3 The owner's chat right after ⌘⌥S (the copied-link card and the waiting state)

- **CHAT-CP-01.** The page reads `?copied=1` once at load into memory and removes it from the address at once (`history.replaceState`, the rest of the address and the fragment kept). A reload therefore does not show the card again.
- **CHAT-CP-02.** The card shows only while the mark was present **and** `views === 0` (nobody has joined) **and** it has not been closed. The moment a guest joins (`views` ≥ 1) it goes away on its own.
- **CHAT-CP-03.** The card (`ChatCopiedNotice`, `role="status"`, `data-testid="chat-copied-notice"`) sits under the chat's head and holds: a copy icon, the title **The chat link is copied**, the line **Send it to the other person to start the secret chat.**, and a close button (label and title "Dismiss"; 36 px, 44 px on a phone).
- **CHAT-CP-04.** The card holds no link and no key, anywhere in its text, attributes or accessible names.
- **CHAT-CP-05.** Colours are the notice tokens (`--notice-bg`, `--notice-fill`, `--notice-ink`, `--notice-strong`, `--notice-dot`): yellow in the light theme, a muted amber in the dark theme. Radius 8 px. The icon is two sheets (a copy icon) from the first frame to the last; no check mark.
- **CHAT-CP-06.** Motion (only without `prefers-reduced-motion`): the card fades in over 260 ms moving 6 px; the front sheet slides out of the one behind (480 ms after 60 ms); a ring spreads and fades (460 ms after 340 ms); title and line rise (after 200 ms and 300 ms). Under reduced motion nothing moves.
- **CHAT-CP-07.** The empty list (no messages) is not scrolled to its foot, so the card is never scrolled out of sight.
- **CHAT-CP-08.** The empty chat shows a lock icon, **No messages yet** and, for the owner, the line **Everything you send is encrypted on this device.** While waiting (the same condition as the card but not affected by closing the card) it also shows, centred under "No messages yet", **Waiting for the other person…** (`role="status"`, `data-testid="chat-waiting"`) with a blue dot that beats slowly and words that breathe. These two animations also run under reduced motion (the dot holds still).
- **CHAT-CP-09.** Closing the card does not remove the waiting line; it stays until the guest joins.
- **CHAT-CP-10.** There is no "Copy again" button. The Share button in the head gives the link again, through the same concealed copy.
- **CHAT-CP-11.** The card's icon stands in the column of the ← and its words exactly under the chat's name, at every width and in the app window (measured by tests).

### 4.4 The guest opens the link

1. **CHAT-GU-01.** The page loads. If the key in the fragment is missing or malformed the page shows "Invalid bridge link" ("The link is malformed or the encryption key is missing."). In another site's frame (`isEmbedded`) only a link is shown and nothing is opened.
2. **CHAT-GU-02.** With a valid key and no token yet, the page asks `GET /preview`. While waiting it shows a skeleton ("Opening the bridge…"). If the preview fails (expired, view limit, deleted, not found) the status card shows the matching text and **Create a new bridge**.
3. **CHAT-GU-03.** For a chat the page shows **the locked chat** (`OpenGate`, `data-testid="open-gate"`): the app window with the guide "When you open it" (One view is used, "Counted when you press Open chat"; Decrypted on this device, "The key comes from the link and never reaches the server"; The chat opens, "Text and files both ways") and, on the right, the opened chat drawn locked and empty.
4. **CHAT-GU-04.** The locked chat holds: the head with ← and the title "Someone shared / a secure chat with you" (a line break on a phone), the guest topic **Text and files both ways, encrypted end to end. Nothing is kept in the clear.**, an eye button shown disabled and faded (label "Hide messages, locked"), outlines of two message rows (no content), the button **Open chat** with the plain muted text **Locked until opened** beside it, and a faded disabled composer: placeholder **Open the chat to write**, a disabled clip ("Attach a file, locked") and a disabled send arrow ("Send, locked"), no keyboard hint.
5. **CHAT-GU-05.** The locked chat and the opened chat share one frame: card, title, list and composer have the same rectangles at 1440, 820 and 390 px, so nothing moves when it opens.
6. **CHAT-GU-06.** Nothing is spent and nothing is read until **Open chat** is pressed (`data-testid="open-bridge"`). A link preview, a mail scanner or a chat app that runs the page's script finds only the locked chat.
7. **CHAT-GU-07.** Pressing it makes one claim (a second effect run joins the claim already on its way), stores the claim token in `sessionStorage`, loads the bridge as guest and opens the chat. The guest's title is "Someone opened / a secure chat with you" and the topic is the guest topic.
8. **CHAT-GU-08.** A reload in the same tab reuses the claim token and spends nothing more. A stale claim (`forbidden`, e.g. the server restarted) is dropped and claimed again. A new tab is a new reader and needs its own view.
9. **CHAT-GU-09.** If the owner's views are used up before the guest presses (`view_limit`), the status card says "View limit reached: All available views for this bridge have been used."
10. **CHAT-GU-10.** In the guest's chat the other side is named **Host**; own messages **You**. In a receive channel the owner's screen names the other device **Other device**.

### 4.5 Talking

#### Writing and sending

- **CHAT-TK-01.** The composer is one growing box (height up to about 200 px, eight lines) with a clip and a send arrow inside it. Placeholder: `Message Guest`, `Message Host` or `Message your other device`; with a file attached **Add a message, or just send the file**.
- **CHAT-TK-02.** Sending: **Enter** sends on a device with a real keyboard (`(hover: hover) and (pointer: fine)`); **Shift+Enter** is a new line; ⌘ or Ctrl + Enter always sends; during IME composition Enter does nothing. On touch screens Enter is a new line and the arrow sends. The hint "Enter to send · Shift + Enter for a new line" is shown (hidden from assistive technology).
- **CHAT-TK-03.** The send arrow is disabled while the draft is blank and there is no file, while sending, and while the draft or file is too large. During sending it shows a spinner.
- **CHAT-TK-04.** A text and a file may go together: the words first, then the file, as two messages in turn. Each step is sealed, posted, and only then the next begins (`inTurn`).
- **CHAT-TK-05.** Errors: a text over 50 KB shows **Text is too large. Maximum size is 50 KB.**; a file over 100 MB **File is too large. Maximum size is 100 MB.** (`role="alert"`). A failed send shows the banner under the field with **Could not send. Try again.** (or the matching specific text) and keeps the draft and the file.
- **CHAT-TK-06.** A file chip above the field shows the name and size; while sending it shows `Sending… N%` with a progress bar (`role="progressbar"`), and the remove button is hidden. Before sending, the × removes the file.
- **CHAT-TK-07.** After a successful send the field keeps focus without scrolling the page.

#### Reading messages

- **CHAT-TK-08.** Messages arrive live through the event stream, appended once (a message id already listed is ignored). The list scrolls to its foot when the number of messages changes and there is at least one.
- **CHAT-TK-09.** Messages of one side within 5 minutes read as one block: the avatar, name and time show once; the later ones show a small time in the gutter (without AM/PM).
- **CHAT-TK-10.** Each message has a face (a drawn character; the two sides never share a colour: the owner is Charcoal, the guest Passwork Blue) and the other side's face carries the presence dot (9 px, green online, grey away). Your own face has no dot.
- **CHAT-TK-11.** Every message is shown, yours and theirs. The eye in the head masks all of them at once (aria-pressed; labels "Hide messages" / "Show messages") with a mask of twelve dots whatever the length. Each message also has its own show/hide, which holds only while the head's switch stays where it was.
- **CHAT-TK-12.** Message tools (show/hide, copy, delete) float on hover, on keyboard focus, or after a tap on the message (touch); the tools are a toolbar labelled "Message actions". Copy turns its icon into a green check for 1.6 s and announces "Copied"; if the copy fails a toast says "Could not copy this message." Only the owner sees Delete.
- **CHAT-TK-13.** A file message shows a file card (name, `size · encrypted`) and a download button; while decrypting it shows `Decrypting… N%` and the button is disabled.
- **CHAT-TK-14.** A message that cannot be opened shows **Could not decrypt this message.**; one made with a different version or altered on the way shows **This message was made with a different version of Bridge, or was altered on the way. Update Bridge to read it.** While opening it shows **Decrypting…**.
- **CHAT-TK-15.** Decrypted text is dropped from the page's state on leaving the page.

### 4.6 Order and deletion of messages

- **CHAT-OR-01.** Each writing device numbers its messages 0, 1, 2… (docs/format.md §5). The reader opens every message, uses the *authenticated* place, and reports a missing, repeated or out-of-order message. Nothing is reported until every message has been tried.
- **CHAT-OR-02.** Notices (`role="alert"`, `data-testid="order-notice"`): a hole — **A message may be missing: the server could have removed it. Check that nothing you expected is gone.**; an unreadable one — **A message could not be read: it may have been changed on the way, and others may be missing.**; a repeat or reorder — **Some messages are repeated or out of order: the server could have moved them.**
- **CHAT-OR-03.** The owner deletes a message by first posting a deletion mark and then deleting the message on the server (a full bridge does it the other way round). The mark itself is never shown. A failure shows the toast **Could not delete the message. Try again.**
- **CHAT-OR-04.** A message listed twice under one id shows once.

### 4.7 The chat's panel

- **CHAT-PN-01.** Beside the chat is the guide ("Your progress": Create keys on this device; Open an encrypted room; Invite the other person; They join; Talk securely). When the other side has written (`guestMessages > 0`) all steps turn green and 1.6 s later (not while the share screen is open) the panel becomes **About this chat** (**About this channel** in a receive channel). A chat already under way when the page opens starts with the details.
- **CHAT-PN-02.** About this chat shows: **End-to-end encrypted** ("AES-256-GCM. The key is only on the two devices; the server sees ciphertext."); **The other side** (**Your other device** in a receive channel) with their face, device label (for example "iPhone · Safari") or "Host/Guest" when unknown, and `Online now` (green) / `Away · left <ago>` (grey) / `Not here yet`; **Closes in** with a countdown, a bar and the date; **Joined** `N of M devices` with "The link no longer lets anyone in." or "K more devices can still join."; and at the foot a link to make a new bridge ("Create another bridge", or "Create your own bridge" for a guest).
- **CHAT-PN-03.** On phones, tablets and narrow windows the panel folds to its title under the chat (a toggle with `aria-expanded`), and the guide folds to one row of dots.

### 4.8 The head and the owner's actions

- **CHAT-HD-01.** The head holds ←, the title, the topic and buttons. Owner title: **Secure chat** (**Receiving on this device** for a receive channel). Owner topic: **Text and files both ways, encrypted here and decrypted there. Delete the chat to end it.** (receive: **Whatever the other device sends appears here, decrypted on this device only.**).
- **CHAT-HD-02.** ← goes to the first screen (label "Back to the start"), or to the owner's own view when the guest view was previewed with `?as=guest` ("Back to your bridge").
- **CHAT-HD-03.** The owner has **Share** (title "Share this chat" / "Share this channel") and **Delete bridge** (trash). Share is greyed out with a card saying why (**The other device has joined. The link lets no one else in.**) once `views >= maxViews`; the card lies whole inside the window or the pane that clips it and opens under the button when there is no room above it, as at the head of the chat in the apps, or when something else lies over that place, as the site's header does on a phone (`docs/specs/app-frame.md`, FRAME-SHEET-08); a Share panel open when the last view goes stays until closed. The guest has neither.
- **CHAT-HD-04.** Delete bridge opens a confirmation, **Delete this bridge permanently?** — "The ciphertext is removed from the server at once. Nobody will be able to open the link again." — with **Delete bridge** (danger, first) and Cancel; focus starts on Cancel. Confirming deletes on the server, forgets the owner token, shows the toast "Bridge deleted" and goes to the first screen. A failure shows "Could not delete the bridge. Try again."
- **CHAT-HD-05.** On a phone the title breaks as "Someone opened / a secure chat with you" and the ← and the eye sit on the title's first line; the ← is 15 px from the card's top as from its left edge.

### 4.9 Ending and failure states

- **CHAT-EN-01.** When the other side or expiry deletes the bridge while a page is open, the page shows the status card (**Bridge deleted**: "This bridge was removed. Nothing is left on the server."; **Bridge expired**: "This bridge has passed its time-to-live. The ciphertext was destroyed.") and stops the stream. The expiry is also checked on the page every second against the bridge's `expiresAt`.
- **CHAT-EN-02.** An old link lands on "Bridge expired: This bridge has expired or was already removed. Nothing is left on the server." (the server cannot tell an expired bridge from one that never was) with the three small flies on the title.
- **CHAT-EN-03.** A gone bridge leaves no owner token, claim token or purpose in storage.
- **CHAT-EN-04.** Losing live updates shows **Live updates are unavailable. Your messages are still here — we will keep trying.**; the stream reconnects.
- **CHAT-EN-05.** A request that gets no answer shows the calm banner "Can't reach the bridge — Check your connection and press \<the button> again."

### 4.10 Sharing a place

#### Choosing a place

- **CHAT-LOC-01.** The composer has a pin button beside the clip ("Share my location"). Pressing it opens a panel above the field with a segmented choice, **My location** (default) or **Coordinates**; pressing the pin again, or Escape in the coordinates field, closes it. **Use my location** asks the device for its position (the browser's or system's own prompt); nothing asks before that button. A refusal shows **Location is off for Bridge. Allow it in your browser or system settings.**; any other failure **Could not find your location.**
- **CHAT-LOC-09.** **Coordinates** is one field (placeholder `51.5007, -0.1246`, left to right in every language) with **Add** (Enter does the same and does not send the message). It reads latitude then longitude separated by a comma, a semicolon or a space, with an optional degree sign, N/S/E/W (S and W flip the sign) and a decimal comma when a space separates the numbers; six decimals are kept. Anything else (one number, words, out of range, a link, three numbers) shows **Enter latitude and longitude, like 51.5007, -0.1246.** (`role="alert"`) and adds nothing. A typed place never asks the device and has no accuracy.
- **CHAT-LOC-02.** A found place shows as a chip above the field (pin, "Location", the coordinates, a × to remove it), like a file chip. Send posts it as one message; it may go with words and a file, in that order (words, place, file), each in turn.

#### On the wire

- **CHAT-LOC-03.** On the wire a place is an ordinary sealed text message holding an RFC 5870 address, `geo:<lat>,<lon>[;u=<metres>]`, six decimals. No new message kind and no format change: an older client shows the address as text. A message is a place only when the whole text matches and is in range.

#### The card

- **CHAT-LOC-04.** A received place is a card in the message: a drawn tile (never fetched), "Location", the coordinates (five decimals) and "within N m", and two icon buttons, 44 px, at the end of the title row, their words kept as the accessible name and tooltip: **Show map** (opens Google's embed inside the card, 220 px high, in a sandboxed frame with no referrer; pressing again hides it) and **Open in Google Maps** (Google's page in a new tab with `rel="noopener noreferrer"`). While the chat is masked (the eye), the message shows the mask, not the card.
- **CHAT-LOC-10.** The card is compact on every device: at most 360 px wide, the tile 88 px high, the inline map 220 px high, and Show/Hide map and Open in Google Maps as 44 px icon buttons at the end of the title row. There is no separate layout for computers.
- **CHAT-LOC-05a.** The tile above the text is a button (named Expand map): one press opens the map over the whole window (CHAT-LOC-11) with no inline step. The Show map icon still opens the 220 px inline map, which has its own expand button.
- **CHAT-LOC-11.** A button on the map (**Expand map**, 44 px) opens the map over the whole window (`LocationMap.tsx`, a modal dialog in a portal, which holds the focus as every window does and returns it to the tile: `docs/specs/app-frame.md`, FRAME-FOCUS-01…03): a fixed head (title, coordinates, Open in Google Maps, Close; Escape also closes) and Google's map filling the rest, which moves and zooms by touch, mouse and keys. **+** and **−** (44 px, at the start edge, mirrored in Arabic) change the zoom between 3 and 19 and centre the map on the place again; the card's own frame is removed while the large one is open. The Apple apps' page policy allows Google Maps' frame (`frame-src` in `AppSchemeHandler.swift`). In the framed app (iPhone Duo, an iPad, a phone on its side) the head's words and buttons, the map and the zoom keep between the screen's side insets, so nothing lies in the system's strip (`docs/specs/app-frame.md`, FRAME-SHEET-09).

#### What Google and the device learn

- **CHAT-LOC-05.** Until a button is pressed the card loads no image, frame or script. Google learns the point only when the person presses Show map or Open in Google Maps; the CSP's `frame-src` lists only `www.google.com`. The sender's device asks Google nothing.
- **CHAT-LOC-06.** The website and the apps open Google Maps. There is no other map and no build switch for one.
- **CHAT-LOC-07.** The server's `Permissions-Policy` allows geolocation for the page itself only (`geolocation=(self)`); camera and microphone stay off.
- **CHAT-LOC-08.** The Apple apps carry the usage text (`NSLocationWhenInUseUsageDescription`, and `NSLocationUsageDescription` for the Mac) and, on the Mac, the sandbox's location entitlement. The page's own `navigator.geolocation` does not serve the `app://` origin, so in the apps the page asks the shell (`bridgeLocation`, `apps/apple/Bridge/LocationMessages.swift`): the system asks the person the first time (the app then appears in Location Services), the position is read once on the press and never kept. A refusal is **Location is off for Bridge…**.

## 5. States

| # | State | Who | Trigger | Shows | Enabled | Leaves by |
|---|---|---|---|---|---|---|
| S1 | Creating | owner | Open secure chat / ⌘⌥S | share placeholder (web), nothing (shortcut) | nothing | link ready, or failure → form + banner |
| S2 | Share screen | owner | creation done | Link, QR, Code, Nearby; guide at step 3 | copy, tabs, Open the chat | close; guest arrives (+1.4 s) |
| S3 | Empty and waiting | owner | `views = 0`, no messages | "No messages yet"; with `?copied=1` the card and "Waiting for the other person…" | composer, Share, Delete | a guest joins; a message |
| S4 | Locked | guest | link opened, no token | locked chat, **Open chat** | Open chat only | pressing it |
| S5 | Claiming | guest | Open chat | skeleton ("Opening the bridge…") | nothing | chat, or error card |
| S6 | Talking | both | joined | messages, composer, panel | all allowed | expiry, delete |
| S7 | Full | owner | `views ≥ maxViews` | Share greyed with reason | all but Share | expiry, delete |
| S8 | Away | other side | no open stream | grey dot, "Away · left …" | — | stream opens |
| S9 | Gone | both | deleted/expired | status card | **Create a new bridge** | — |
| S10 | Offline | both | stream down | offline note | composer | reconnect |

## 6. Mac app details

- **CHAT-MA-01.** Settings (the gear in the window, or Settings… ⌘,) has **Secret chat shortcut** ("Start a private chat.") with its own switch and recorder, beside the send shortcut. Default ⌘⌥S; the send shortcut is ⌘⌥C (⌃⌥B before 0.31.0, moved to the new default if left as it was).
- **CHAT-MA-02.** A shortcut must have a known key (code ≤ 126), only the four modifier bits, a non-empty label of at most 10 characters, and ⌘, ⌃ or ⌥ among the modifiers unless it is F1–F12. The two shortcuts may not be the same key: the second is refused with "\<label> is used by the other shortcut. Choose another."; an invalid one "That shortcut cannot be used."; one the system refuses "Bridge could not register \<label>. Choose another shortcut." and the earlier one stays. At start, a saved chat shortcut that clashes with the send one gives way to ⌘⌥S, and the chat shortcut is turned off if even that clashes.
- **CHAT-MA-03.** Turning the chat shortcut off or changing it does not touch the send shortcut, and the reverse.
- **CHAT-MA-04.** The File menu has **Send Clipboard to Bridge**, **Create Secret Chat** and **Open Last Chat**.
- **CHAT-MA-05.** The app keeps running with its window hidden; closing the window does not quit, and the shortcut works then.
- **CHAT-MA-06.** The App Store build has no ⌘C injection and no Accessibility (the send shortcut reads the clipboard only); the chat shortcut is unaffected as it reads nothing. The notarized file is built with `-DDIRECT_DISTRIBUTION`, which turns those on; neither build has been run with the shortcut on a signed app (section 12).
- **CHAT-MA-07.** Logs record steps ("request armed", "request finished, link: true/false"), never a link, a key or a message.
- **CHAT-MA-08.** Problem notices (floating HUD) are used only for failures; the success path has none.

## 7. iPhone and iPad details

- **CHAT-IO-01.** The apps run the same client as the web; the chat looks and behaves as in section 4. There is no global shortcut and no menu item for it.
- **CHAT-IO-02.** A link the person copies from the share screen goes to the clipboard through `SecretPasteboard.copy`: local only (no Universal Clipboard) and expiring after 90 s.
- **CHAT-IO-03.** The app asks for notification permission on first launch; with it, the chat's push (CHAT-WF-10) arrives while the app is closed. While the app is in front it stays quiet because the page shows the change.
- **CHAT-IO-04.** The app is covered (opaque cover) when it is not in front or the screen is recorded, so the app switcher keeps no picture of the chat.
- **CHAT-IO-05.** On a phone the head, the share sheet (a bottom sheet in iOS style) and the panel follow the phone layout (section 9).

## 8. Security and privacy

- **CHAT-SE-01.** The key is never sent to the server, a log, an analytics call, or any URL except the fragment. Cryptography lives only in `web/src/crypto/` (ESLint enforces it).
- **CHAT-SE-02.** Message and file envelopes are bound to the bridge id, message id and sender, so a message the server moves, replays or relabels does not open (format.md §2, §5).
- **CHAT-SE-03.** The server learns, per message, the writing device's name and counter and the deletion flag; it never learns text, file name or size (padded to size classes, format.md §3).
- **CHAT-SE-04.** A guest who holds the key can write as anyone on the bridge, and can write a deletion mark; only the owner can delete on the server (docs/threat-model.md).
- **CHAT-SE-05.** The server can drop the newest messages of a run or a whole bridge undetected (docs/threat-model.md).
- **CHAT-SE-06.** The copied-link card, the waiting line, the Mac notices and push notifications show no link, key, message text or file name.
- **CHAT-SE-07.** The `?copied=1` mark is not a secret and grants nothing; it only tells the page to draw the card.
- **CHAT-SE-08.** Joining by code or Nearby needs the owner's "Match" press after the emoji check; a server cannot complete a hand-over alone (docs/format.md §7, docs/threat-model.md).

## 9. Layout and motion

- **CHAT-LY-01.** Three widths are checked: desktop (1440), tablet (820), phone (390); and the narrowest, 375. Narrower windows scale down instead of scrolling sideways. Both themes. Axe clean.
- **CHAT-LY-02.** The chat fills the window's height beside its panel: the list takes the room, the composer rests at the bottom. In the iPhone app, and in the iPad app in a window narrower than 600 pt, the chat fills the screen the same way: the composer stands above the home indicator, and on the keyboard while it is open (`docs/specs/app-frame.md`, FRAME-KBD-03; `web/e2e/chatNative.spec.ts`).
- **CHAT-LY-03.** The divider under the head and the list rows take their reach from the pane's padding (`--pane-x`: 32 px, 14 px on a phone, 36 px in the app window, 16 px in the narrow app) so the line meets the guide panel and the card's edge (tests allow 2 px at the right edge).
- **CHAT-LY-04.** Messages are 15 px (the field is 16 px on phones so iOS does not zoom). Controls in one row have one height; corner radii 8 px for fields and plates.
- **CHAT-LY-05.** Under `prefers-reduced-motion` entrances and the copy animation stand still; transitions are smooth otherwise with no squeezing of the window.
- **CHAT-LY-06.** A message's tools are always reachable on touch (tap), and 44 px targets are used for the card's close on a phone.

## 10. Edge cases

| Case | Behaviour |
|---|---|
| Link without a key, or a damaged key | "Invalid bridge link"; nothing is requested |
| Guest presses Open chat twice | one claim, one view |
| Guest reloads | same view, no new claim |
| Owner reloads | the chat reloads; the `?copied=1` card is not shown again |
| Owner opens the chat in a second tab | an owner may; no view is used (the owner token) |
| Owner clears browser data | the owner token is gone; the chat cannot be managed from there |
| Server restarts | every bridge is gone ("Bridge expired" for old links); a guest's stale claim is dropped |
| Two people open the link at once with one view left | one wins, the other sees "View limit reached" |
| Two shortcuts pressed quickly | the second shows "Still sending the last one" |
| Shortcut with no network | "Can't reach the bridge" style problem notice; nothing is left on the server |
| Send fails mid-file | the bridge may hold an unfinished upload that is discarded; the number in the writer's run is given back; the draft and file stay |
| Message count reaches 1 000 | further posts fail with `storage_full` and the banner says so |
| Server storage full | `storage_full`, "The server is holding as many files as it can right now. Try again later or send a smaller file." |
| Another site frames the link | only a link is shown |

## 11. Tests

| Requirement | Test |
|---|---|
| layout, avatars, grouping, tools | `web/test/chat.test.tsx` |
| locked chat | `web/test/openGate.test.tsx` |
| copied-link card | `web/test/chatCopiedNotice.test.tsx` |
| card, waiting line, dividers, reduced motion, in the app window | `web/e2e/chatWindow.spec.ts` |
| order, marks, holes | `web/test/messageOrder.test.tsx`, `web/test/conformance.test.ts` |
| both sides talking, invite with Nearby | `web/e2e/bridge.spec.ts` (secure chat; a chat invite) |
| shortcut request, link, settings, switches | `web/test/quickSend.test.tsx` |
| server posting, limits, events | `server/test/*` |
| place text, card, pin flow (CHAT-LOC) | `web/test/location.test.tsx`, `web/e2e/location.spec.ts` (CHAT-LOC-10, 11 included; three widths, both themes, English and Arabic, axe), `server/test/page.test.ts` |
| clipboard marking and expiry (CHAT-FL-13) | `apps/apple/Checks/SecretPasteboardCheck.swift` |
| Mac shell rules (shortcut validity and clash, link check, `?copied=1` mark) | **no committed test**: `QuickSendRules` was checked with a throwaway Swift program (CHANGELOG 0.31.0) |

**No test yet**: CHAT-FL-17 timeouts in the shell, CHAT-MA-02 clash handling on a real keyboard, CHAT-IO-03/04 on a device, CHAT-PN-03 fold on every width, the message-count cap in the UI.

## 11a. Offline copy (CHAT-OF)

The creator of a chat may ask for a copy that this device keeps, so the chat opens without a connection until it expires.

> **Important:** Built in stages; the feature is switched on by the build (`VITE_OFFLINE_CHAT=1`, `offlineChatEnabled()`) and no public build has it until CHAT-OF-13 is met. Security review: accept with conditions (the conditions below).

- **CHAT-OF-01.** The chat form's options panel holds a checkbox **Available offline** (chat only; never a secret, a receive channel or the embed), off by default, with the hint "Devices that agree keep an encrypted copy and its key until the chat expires. Deleting the chat can't reach a device that is offline." When ticked the pill reads "1 day · 1 device · Offline". The option is hidden when the build does not offer it.
- **CHAT-OF-02.** A device keeps, per chat and only after it agreed: the link key as a key that cannot be exported (never its base64 text), the messages exactly as the server holds them (ciphertext), the token (owner or claim), the expiry, the newest time the device was online (by its own clock; moved on every minute while online), the view counts. Never plaintext, never the raw key. Stage 1 (built): the creator's own device, IndexedDB `bridge-offline`. A device that refuses the copy (blocked storage, a private window) still gets the chat, without a copy, and the line of CHAT-OF-09 is then absent. Reads and writes of a copy are single steps, so a wipe is never undone by a refresh, and a copy past its time is wiped by the refresh instead of renewed.
- **CHAT-OF-03.** With no connection (`network`; never in a guest preview `?as=guest`) the page opens the copy: read only history, no live stream, no push, and nothing is sent or deleted (a send or a deletion fails as it would offline); `fromCopy` is set. It asks the server again when the browser says it is online and every 30 seconds. The line **Offline. Showing the copy on this device.** replaces the "Live updates are unavailable" note. When the connection returns the page loads from the server again. A device with no key in the link or the tab takes the key from the copy.
- **CHAT-OF-04.** A joining device is offered the copy only when the link says the creator allows it (`#k=<key>&o=1`, written by the owner's Share link and QR while the owner keeps a copy; an unauthenticated hint that never reaches the server; read once before the address loses the fragment) and must press **Keep** on "Keep an offline copy on this device? Anyone who can unlock this device can read this chat until it expires. Don't use on a shared device." (**Not now** is the other button; nothing is pre-selected). Without the hint nothing is offered (a device that joined by connect code or Nearby gets no hint, so no offer). The dialog is the shared confirm dialog: Keep first, focus on Not now. "Not now" is not asked again in that page's life. A refusal by the device shows "Could not keep the offline copy. The chat still works."
- **CHAT-OF-05.** One wipe removes the key, messages and token together: at expiry (checked when a copy is asked for and by a sweep at launch, before anything renders), when the server says the chat is gone (`deleted`, `not_found`, `expired`), and by **Remove from this device**. A device that is offline when the owner deletes keeps its copy until it reconnects or the time passes; the owner's delete dialog says so ("Devices that are offline keep their copy until they reconnect or the chat expires.").
- **CHAT-OF-06.** The clock guard: a copy is over when the larger of the device clock and the newest time the device was online reaches the expiry. A device clock set back after a later online time does not keep a copy alive. Limit: the time is the device's own clock, not the server's.
- **CHAT-OF-07.** Writing offline (texts and places; a file cannot wait): while the copy is on the screen a text is kept as a draft (docs/format.md §10: sealed under its own key, never readable at rest, its message id chosen then), at most 100 per chat (past that: the storage-full message), and the line **N messages waiting to send** shows in the line under the head that says the copy is on screen. When the server answers again the page posts the drafts oldest first, one at a time and in turn with everything else it posts: each is sealed as a real message with a fresh position at that moment (the device's run has no hole), under its kept message id (a retry after a conflict for a draft this page already tried takes a fresh position); a `conflict` means delivered; any other failure stops the run and the rest keep waiting. The outbox goes with the copy (CHAT-OF-05).
- **CHAT-OF-08.** The claim token of a guest who pressed Keep is kept in the copy beyond the tab, so a new tab opens the chat again with no gate and no second view; a claim the server refuses (`forbidden`) wipes the copy and claims anew.
- **CHAT-OF-09.** While a copy is kept the chat head holds a square icon button (a download arrow, left of the eye, the same size as its neighbours) named **Offline copy on this device**; it opens a small card with that line and the button **Remove from this device** (44 px high). A dot on the button shows when the copy is what is on screen or messages wait. Pressing Remove wipes the copy and shows the toast "Offline copy removed". Remove never ends the chat for anyone else.
- **CHAT-OF-10.** The owner who opens a chat from the copy in a new tab cannot share its link again (the key cannot be exported); the person shares before closing.
- **CHAT-OF-11.** (planned) Website: a same-origin service worker serves only a fixed allowlist of hashed shell files, never `/api`, event streams, files or a fragment; registered on the first copy, removed with caches when the last copy goes; `updateViaCache: 'none'`; CSP `worker-src 'self'`; a kill switch. Apps: the bundled client (`app://bridge`) needs no worker.
- **CHAT-OF-12.** Apple apps: the link key is kept in the Keychain (`KeychainMessages.swift`, handler `bridgeKeychain`, service `com.passwork.bridge.offline-copy`, `WhenUnlockedThisDeviceOnly`, not synchronisable) and none of it in the page's storage (`StoredCopy.key` is null); the chat's ciphertext stays in the web view's storage, which is of no use without the key. A device with the handler keeps the key there or keeps no copy at all; a vault that says there is no key wipes the copy on load, while a vault error (a locked Keychain) leaves the copy and its drafts untouched and the page retries. The handler answers only the bundled client (main frame, `app://bridge`) and accepts only bridge ids of letters, digits, `-` and `_`.
- **CHAT-OF-13.** The feature is offered only where it is switched on: a build made with `VITE_OFFLINE_CHAT=1`, or an app installed from TestFlight (iOS only: the shell's note carries `testFlight: true` when `Bundle.main.appStoreReceiptURL` is `sandboxReceipt`, and the `bridgeKeychain` handler exists). The App Store builds, the notarized Mac file and the website never offer it until the website's service worker (-11) is built and the threat model entry is current.

#### Tests of the offline copy

| Requirement | Test |
|---|---|
| CHAT-OF-07 | `web/test/offlineOutbox.test.ts` |
| CHAT-OF-02, -05, -06, -12 | `web/test/offlineStore.test.ts` |
| CHAT-OF-12 | `web/test/offlineVault.test.ts` |
| CHAT-OF-01, -03, -04, -05, -08, -09 | `web/test/offlineChat.test.tsx` |

Not yet tested: the checkbox layout on three widths, RTL and both themes (needs a build with the switch on), the dump of storage for plaintext markers, the Keychain.

## 12. Not verified and open questions

The items keep their numbers.

- **0.** Sharing a place (CHAT-LOC): in the apps the pin was not run on a device; `LocationMessages.swift` was written without Xcode and is the first thing to try on a build (0.32.35 asked for no permission, so the app was missing from Location Services). The embed is Google's public one without a key (`maps?output=embed`): it was not loaded in a real browser here and Google may change or limit it. Real GPS accuracy was faked in tests.
- **1.** The Mac shortcut flow has been built and unit-checked but not run on a signed build: the window coming to the front, the registration of ⌘⌥S on a real keyboard, and the system's behaviour with the hidden window.
- **2.** The Mac app carries the web client of the release it was built from, so it can be behind the website until its next build.
- **3.** iPhone and iPad: the push, the clipboard rules and the privacy cover are from code and docs; the apps were compiled for the Simulator, not run on a device. Whether the apps register universal links for `/b/…` was not checked.
- **4.** The Python CLI's chat support was not checked.
- **5.** Colour and spacing figures are in `chat.module.css` and `ChatCopiedNotice.module.css`; a change there should be measured, not read from this spec.
- **6.** Open: whether a chat link's "2 devices" for the shortcut should count the owner's second device (today the owner uses no view, so two *joining* devices may enter).
- **7.** Offline copy (CHAT-OF): `KeychainMessages.swift` was written without a compiler or a device (no Swift in the cloud) and is the first thing Xcode Cloud will check; the Keychain's accessibility on macOS (file keychain) was not checked; that the web view's IndexedDB under `app://bridge` survives restarts was not checked. Stage 1 was run in desktop Chromium only (create with the box ticked, key stored non-extractable in IndexedDB, reopen from the copy with the API blocked, remove). Not run in the apps' web view (`app://bridge`), where IndexedDB behaviour is not checked; not run on Safari. The online/back-online reload path and the wipe on `deleted` are covered by unit tests only.
