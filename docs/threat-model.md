# Threat model

What Bridge protects, from whom, and where the protection stops. It describes the code as it is, for security reviewers and anyone deciding whether to trust Bridge; the details of each mechanism are in [the API reference](api.md#trust) (“Trust”), [the post-quantum key exchange](post-quantum.md) and [the encryption notice](encryption.md). To report a problem, see [the security policy](SECURITY.md).

On this page:

- **Overview:** [Assets](#assets), [Adversaries](#adversaries), [What is protected](#what-is-protected), [Not protected](#not-protected), [Known gaps](#known-gaps)
- **Messages on a bridge:** [Who wrote a message inside a bridge](#who-wrote-a-message-inside-a-bridge), [Order and deletion](#order-and-deletion), [A stranger's file name](#a-strangers-file-name)
- **Keys and pairing:** [The link key in the address bar](#the-link-key-in-the-address-bar), [An offline copy of a chat](#an-offline-copy-of-a-chat-opt-in-not-in-any-public-build-yet), [Pairing a second device](#pairing-a-second-device)
- **Devices and apps:** [A shown secret](#a-shown-secret), [On the device: the app switcher, recordings and the clipboard](#on-the-device-the-app-switcher-recordings-and-the-clipboard), [The Mac Share menu](#the-mac-share-menu), [The Mac send shortcut](#the-mac-send-shortcut)
- **Server and browser:** [Headers](#headers), [Frames](#frames), [Behind a proxy](#behind-a-proxy)

## Assets

| Asset | What it is |
|---|---|
| The content of a bridge | a secret, a file, chat messages |
| The link key | a random 256-bit key in the share link after `#`. A browser does not send that part. The AES-256-GCM keys for a text and for each file are derived from it. A second device receives that same key only as the plaintext inside the wrapped key. |
| The owner token | manages the bridge |
| The claim token | reads and posts |
| The fact and timing of a transfer | that a bridge exists, how big it is, when it was opened and by what kind of device |

## Adversaries

| Adversary | What it can do | Result |
|---|---|---|
| Someone who guesses or finds a bridge id | Ask the server for it | Can ask for the preview (kind of bridge and of its items, expiry, views; no ciphertext, no name or size) or claim with the id alone, which spends a view and returns ciphertext; the ciphertext is useless without the key in the fragment. Ids are 160 random bits. |
| Someone on the network or with a leaked server log | Read traffic metadata or logs | TLS is the operator's proxy; secrets never go to logs or URLs except the fragment, which is not sent. |
| Honest-but-curious server operator | Read everything the server stores | Sees ciphertext, sizes, times, the public network address and the device label the page reports. Never sees the key or the plaintext. |
| Malicious server (acts against the user) | Change, drop or replay messages, lie to clients | Cannot read a bridge shared by link or QR code. Ciphertext is bound to its place with AES-GCM additional data, so reordering or mixing chunks fails to decrypt; a message that is dropped, repeated or moved inside a writer's run is noticed by a reader (see ["Order and deletion"](#order-and-deletion)). Can deny service. Can try to sit in the middle of a connect code or Nearby exchange (see [Pairing a second device](#pairing-a-second-device) below). Cannot move a message to another bridge, replay it under another id or pass it off as the other side's: the id, the bridge and the sender are part of the additional data. |
| Recorder of traffic with a future quantum computer | Open recorded elliptic-curve exchanges later | The pairing exchange is hybrid with ML-KEM-768; the AES key never travels through an elliptic-curve exchange and the tokens are random, so a recording gives nothing to break. |
| Someone who overhears or guesses a connect code | Type it first | The owner sees the joining device's label, whether it is on the owner's network, and four emoji, and must confirm before the key is wrapped; a refused device costs no view. Wrong codes are rate limited per address and over the whole server. |
| Another device on the same network | See that a device is present, offer or answer | Sees a made-up name and the device type. A hand-over needs the owner's confirmation and the person's comparison of four emoji. |

## What is protected

| What | How |
|---|---|
| Content and key | never reach the server in the clear when a bridge is shared by link or QR code |
| Access tokens | random 256-bit values, stored as hashes, compared in constant time; the one exception is the claim token of a connect session (below) |
| Views | spent exactly once per claim; for connect codes and Nearby, when the owner hands the key over |
| Keys and wrapped keys of the pairing exchange | accepted only in the exact size, canonical form, version and point tag |

**The exception: the claim token of a connect session.** It is kept in the clear in the store (MongoDB, or memory without it) until the joining device collects it (at most about 11 minutes). Anyone who can read MongoDB in that window gets a short-lived pass to the ciphertext of that bridge, not the key. Hashing that copy would make the hand-over impossible: the guest has to receive the token. MongoDB does not log slow commands, so a disk stall does not copy the session document into the container log.

## Not protected

| Not protected | Detail |
|---|---|
| Availability | a server can refuse or drop service; volume attacks are out of scope |
| Metadata | the size class of a text (256 bytes, 1 KiB, 4 KiB, then Padmé rounding, so the server learns whether a secret is a PIN or a passphrase far less exactly than before, but not nothing), the exact size of a file (the upload is announced with it, and the last chunk is not padded), times, network addresses and device labels |
| Compromise | a compromised browser or device, or a link that was already shared with the wrong person |
| What a recipient keeps | a bridge that the recipient has opened can be copied by the recipient; one-time means the server stops serving it, not that a person forgets it |

## Known gaps

- **OWASP ASVS 5.0.** Every requirement is marked in [the ASVS 5.0 review](asvs.md), with the deviations and what is still open; it is the project's own review.
- **No external audit.** Reviews so far are the project's own. `@noble/post-quantum`, which supplies ML-KEM-768, states that it has no independent audit either; the hybrid keeps P-256 as the safety net and the tests use known-answer vectors from other implementations.
- **No read-compatibility with version 2.** A page or app of version 3 reads and writes version 3 only; one of an older version says that the key does not match, and a new one says that the bridge was made by a different version of Bridge. This is deliberate: reading both would leave a way to push a bridge back to the weaker scheme. A bridge lives at most 3 days (`BRIDGE_MAX_TTL_SECONDS`, 259200 seconds), so the cost is a short window at an upgrade ([the self-hosting guide](self-hosting.md)).
- **A push device token acts as an identity** for a sleeping Nearby presence. APNs tokens are not secrets, and the server does not verify them; waking needs the same token.
- **The event stream does not fetch a snapshot after a reconnect**, so an event sent while a page was disconnected can be missed until the page loads the bridge again.
- **Ciphertext outlives the last view.** After the last view the server still holds the sealed messages until the bridge expires (at most 3 days, `BRIDGE_MAX_TTL_SECONDS`, 259200 seconds), because the owner and the recipient reload the page; it answers `view_limit` to every new claim. Someone who reads the server's memory, the MongoDB volume or the blob store in that window finds ciphertext, never a key. The sweep in STORAGE-TTL-02 removes it; the bridge answers `expired` from the second it passes.
- **A bridge id is enough to spend a view.** `POST /api/bridges/:id/claims` needs no token, so anyone who has the id can use up the views, at most 120 requests a minute per address (`BRIDGE_RATE_LIMIT_PER_MINUTE`). The id is in the link and in nothing else the server logs.
- **Ciphertext is at rest.** With MongoDB, a restart no longer wipes anything: sealed texts and metadata (times, sizes, counts, device labels) are in MongoDB, and file chunks are on a disk volume or in a bucket, until the bridge expires or is deleted. The operator and anyone who reads those volumes or that bucket (a backup, a snapshot, a bucket with versioning, a MongoDB reachable from the network) get ciphertext and metadata, never a key. A backup is worse than a leak of ciphertext: restoring it makes a spent view work again and brings a deleted bridge back, so production is not restored from one. A removal deletes the record and the objects; a delete that fails is retried on the sweep in STORAGE-TTL-02. Defences:
  - the volumes are readable by the service user only;
  - MongoDB uses a `readWrite` user and a Docker secret, and sits on an internal network with no public port (TLS beyond one machine);
  - the bucket has no public access;
  - an operator must not let backups or versioning keep ciphertext past a bridge's life.
- **One process.** Event streams, presence and Nearby are in the memory of a single server; a restart closes the streams, and records survive ([ADR 0007](decisions/0007-mongodb-storage.md), [ADR 0002](decisions/0002-in-process-realtime.md)).

## Messages on a bridge

### Who wrote a message inside a bridge

The additional data binds a message to its bridge, its id, the side (`owner` or `guest`) and its kind.

- **It stops the server** from moving a message, replaying it under another id or passing it off as the other side's.
- **It does not stop the other person on the bridge.** Everyone who holds the bridge key can encrypt a message as `owner`, and nothing in the ciphertext tells the sender's device from another's. What limits who may write is the server's rule alone (the owner token, and in a `secret` bridge nobody else).

So inside a bridge Bridge proves "this was written by someone who had the key, for this place", not "this was written by the owner". A recipient who needs to know who wrote a text has to learn it another way (for instance, from how the link reached them). A server that lets a guest write as the owner is a server that has broken its own rule, and the clients cannot see it.

### Order and deletion

Each device that writes to a bridge has a random name of 8 bytes and counts its messages from 0; the name and the number are in the envelope and in the additional data ([the data format, §5](format.md)).

A reader opens every message and uses the place it authenticated, then:

- checks every writer's run for a hole, a repeat or a step backwards;
- drops a message whose id it already has;
- shows a notice when the check fails.

So a server that deletes a message from the middle of a run, shows one twice under another id, or moves one inside a writer's run, is noticed. A message whose envelope the server changed (a number, a flag, a byte) does not open, stays in the list as unreadable, and is reported.

The owner's own removals do not set it off: before a message goes, the owner's page posts a *deletion mark*, a sealed message that names the place of the removed one, and readers count that place as present and hide the mark once it has opened. What a page seals and posts goes one at a time per bridge, and a message that did not reach the server gives its number back.

What this does not catch, said plainly:

- **The order between writers.** Each run is checked alone. A server can put a guest's reply before the owner's question, or a "yes" under another question, and no reader can see it.
- **The newest messages of a run.** Nothing after them shows that they are gone: a server can cut the end of any run, and drop the whole bridge or every message of one device. A reader cannot tell the end from the end.
- **A mark from a person who holds the key.** Anyone with the link key can write a deletion mark, as anyone can write as the owner ([the section above](#who-wrote-a-message-inside-a-bridge)). A guest who is let into a `chat` bridge can therefore cover a hole the server makes, for that guest's own reasons; the owner is the only one who can delete on the server, so the mark does not let a guest delete anything. Likewise a key holder can reuse a file's nonce it has read, so "no key and IV pair repeats" holds against the server, not against the other person on the bridge.
- **A failed send that did arrive.** If a request times out after the server stored the message, the page gives the number back and uses it again, and a reader sees a repeat. It is a notice, not a loss.
- **The names are not identities.** A device chooses its own name, so a name does not say who wrote.
- **A page that is reloaded** is a new device, with a new name and a new run from 0.
- **What the server learns from the order.** Per message it sees the device's name and counter (how many devices wrote, how many messages each wrote, when a page was reloaded) and the deletion flag (which message was a mark). A mark takes a message's place on the bridge (the cap is 1000 messages) and cannot be removed, so a chat that deletes a great deal fills up sooner.
- **A deleted only text.** The mark is a message of kind `text`, so after the owner deletes the one text of a `secret` bridge the preview still says there is a text; a recipient who presses Open spends the view and finds the bridge empty.
- **A view of the bridge before the marks open.** For a moment after a page loads, a message that claims to be a deletion mark is held back and the check is not reported, until the messages have been opened.

### A stranger's file name

In a bridge that receives files (the sender is someone else), the file name and type come from a header the sender wrote.

- The client removes control characters (C0, DEL, C1) and the bidirectional overrides and isolates (U+202A–U+202E, U+2066–U+2069) from the name, keeps at most 255 characters, accepts only a 22-character base64url nonce, and treats a header that is not valid JSON as a failed decryption.
- The Apple apps clean the name again before they save it (`FileSaver.safeName`).
- The name is shown as text and is never used as a path or as markup.
- The type is not trusted for anything; a file is saved, never opened, in Bridge's own origin.

## Keys and pairing

### The link key in the address bar

The key is in the link's fragment, which is never sent to a server. A page that has opened a bridge takes it out of the address bar and the tab's session history (`history.replaceState`) and keeps it for that tab only, in `sessionStorage` under the bridge's id; the owner's page does so when the share screen is closed, since that screen still shows the link. So the address left on the screen, in the shoulder-surfer's photo, in a screen share, in the tab list, in the tab's history and in a bookmark made afterwards has no key; a reload of the tab goes on working.

```mermaid
sequenceDiagram
    participant T as Browser tab
    participant S as Server
    Note over T: the link loads with the key in its fragment
    T->>S: requests, never with the fragment
    Note over T: the page opens the bridge
    Note over T: history.replaceState takes the key out of the address bar and the session history
    Note over T: the key is kept in sessionStorage under the bridge id, for this tab only
    Note over T: a reload of the tab goes on working
```

What this costs, and what it does not do:

- **The first address had the key.** The browser has the link with the key when the page loads, and may record it in its own history database or sync it before the page can change it; this closes the later leaks, not that one. The link that was sent has the key by design: whoever sees the message sees the key.
- **Copying the address afterwards gives no key.** Someone who opens the page and copies the address to pass the bridge on passes a link that opens nothing ("Invalid bridge link"). That is the intent for a one-time link, and the share screen and the Share menu are the way to pass a link; the person who has the original link still has it.
- **A new tab, a closed tab and a private window have no key.** The key is in the tab's session. A second tab opened with "duplicate tab" gets a copy of the session in most browsers, and so the key; a tab restored after the browser was closed usually does not.
- **The key is in the page's storage.** `sessionStorage` is readable by script of the same origin, which is Bridge's own and nothing else (the content policy allows no other script), and by anything that can read the browser's memory or profile, which is outside what Bridge defends. It never reaches `localStorage`, the server, a log or a request.
- **A page in another site's frame keeps nothing** and leaves the address alone.

### An offline copy of a chat (opt-in; not in any public build yet)

The creator of a chat may ask for a copy that a device keeps until the chat expires ([the secret chat spec](specs/secret-chat.md), CHAT-OF). This reverses the rule in [The link key in the address bar](#the-link-key-in-the-address-bar) above that the key stays in the tab's session, for chats whose person agreed, so it is written down here.

- **What is kept:** the link key as a key that cannot be exported, the messages as ciphertext, a token, the expiry and the last time the device was online. No plaintext, no raw key, never the server.
- **At rest.** For up to the chat's life (at most 3 days, `BRIDGE_MAX_TTL_SECONDS`, 259200 seconds) anyone who can use the unlocked device or browser profile, or run script in Bridge's own origin, can read the chat. A key that cannot be exported cannot be copied out, but it can still be used. Bridge does not encrypt the browser profile. The apps are to keep the key in the Keychain (this device only, when unlocked), not in the web view's storage.
- **Deletion and expiry do not reach an offline device.** Its copy lives until it reconnects or its own clock passes the expiry; the clock guard stops a clock put back after the device was online later, not a copied profile or a device that was never online after the end. The owner's delete dialog says so.
- **The offer is a courtesy.** Anyone who holds the key can keep a copy, whatever the link says; the `&o=1` hint is not authenticated.
- **A cached shell may lag a security fix** until the next online load (website, when the service worker exists).
- **Writes made offline may never arrive** (the chat may have ended or filled up), and their order among other devices is the server's.
- **The list of chats (0.32.55) keeps the id and end time of chats this device made** in `localStorage` (`bridge.chats`), no key, token or word; Remove from this device does not clear it, the end of the chat does.
- **The server can infer offline use** from bursts of posts after a quiet time.

### Pairing a second device

- **Connect code.** Same construction as Nearby, with its own labels: the code carries a commitment to the owner's key, the owner shows the key only after a device typed the code, both screens show four emoji, and the key is wrapped only after the owner pressed “Match”. A forging server therefore has one try per owner answer and a 2⁻²⁴ chance. The joining device opens the key only after its person pressed “They match” as well. A stranger who typed an overheard code is stopped by the same comparison (the emoji of a stranger's screen do not match the owner's) and by the code's 60-second life. The owner's page also says when the joining device is not on its network (the server decides that from the two addresses).
- **Nearby.** The owner commits to its key with a hash before the other device answers and shows the key only afterwards, so a server must fix what it shows the guest before it has seen the owner's key. Four emoji from both public keys are compared on both screens; a forging server has one try per answered offer and succeeds with probability 2⁻²⁴ (one in 16 777 216). The clients decline a new offer while a dialog is open, the owner presses “Match” before the key is wrapped, and a device refuses a key that arrives before the person pressed Accept. This works only if the person compares the emoji.
- **Anyone who must not trust the server at all** should pass the link or QR code.

## Devices and apps

### A shown secret

- A secret that is on the screen goes back to dots when the page is hidden (a tab switch, the app going to the background, `pagehide`) and after 60 seconds.
- The mask is always 12 dots, so it does not show the length.
- The decrypted text is kept in the state of the page that shows it and is dropped when the person leaves the bridge.

JavaScript gives no way to overwrite a string, so this shortens the time a secret is readable on the screen and in the page's state; it does not remove copies the engine, the clipboard or a screenshot already made.

### On the device: the app switcher, recordings and the clipboard

Added in 0.30.2 for the Apple apps and the web client:

- **The app switcher.** iOS keeps a picture of the window when the app leaves the front; the app covers the web view the moment its scene is no longer active, so the picture shows the cover. The page is told, and a secret goes back to dots. The cover also shows for a moment when a system dialog takes the front. This is the iPhone and iPad; the Mac keeps no such picture.
- **Screen recording and mirroring.** On iPhone and iPad the cover shows while any screen is captured; on the Mac `sharingType = .none` makes recordings and screen sharing show nothing in the window's place (a switch in Settings turns it off, since it also blanks the person's own screenshots). This does not stop a camera pointed at the screen, a screen reader, or software that reads the window's contents through accessibility; and a captured screen *before* the cover appears (the first frames of a recording) is not recalled.
- **The clipboard.** In the apps a copied secret or link is marked concealed and transient on the Mac, stays on this device on iPhone and iPad (no Universal Clipboard), and is gone after 90 seconds unless something else was copied since. In a browser the page empties the clipboard 60 seconds after its copy, only if its tab is in front and nothing was copied or cut on the page since; it does not know what other programs copied, and it cannot clear a clipboard in a tab that is in the background. A clipboard manager that ignores the markers, or reads the clipboard in those seconds, still sees it.

### The Mac Share menu

- **Where a share waits.** Text or a file shared to Bridge from another Mac app sits unencrypted on that Mac, in a folder of the app group (owner-only permissions, excluded from backups, readable by sandboxed apps only through the app group), from the moment it is shared until the page has read it, and is then deleted.
- **When it leaves the disk.** The text leaves the disk when the app takes the share; a share the app never picked up is swept after an hour, and one still waiting is deleted when the app quits.
- **The link.** The `bridge-share://` link carries only a random id and works once: another app that opens it can make the app load a share that already exists, never add content, and a replay finds nothing.
- **Outside what Bridge defends.** A process of the same user that is not sandboxed can read or write that folder, as it can read the clipboard and the person's files; this is outside what Bridge defends.
- **The staged file** is served to the page only for an id the app accepted from that link, and only once.

### The Mac send shortcut

- **A closed window keeps running.** Closing the window (the red button, ⌘W) only hides it: the app, its page and the shortcut go on until the person quits with ⌘Q. Nothing new is read while it is hidden; the shortcut still acts only on a key press.
- **No screen to confirm.** Since 0.26.9 the shortcut (and the Share menu, which takes the same road) seals what it is given without a screen to confirm it: pressing the keys is the confirmation. A small notice says what was sent so the person can tell it worked: the file's icon, name and size, or only the length of a text. The notice never shows any part of a text, nor the link.
- **How a selection is read.** To read a selection Bridge presses ⌘C in the app in front, which macOS allows only after the person switches Accessibility on for Bridge. Without it Bridge reads only what is already on the clipboard, so a press in another app with nothing selected sends the last thing copied (never a Bridge link, which would be the last send's own), and the notice says “Clipboard”. With Finder in front it does not fall back to the clipboard but asks for Accessibility.
- **Where the content goes.** The text passes from the front app through the clipboard into the app's memory and into the page, and is never written to disk or to a log; a file is copied to the app group folder described [above](#the-mac-share-menu) and deleted when the page has it.
- **The link on the clipboard.** The page seals on the Mac exactly as the Create button does, and the clipboard ends up holding the link, whose fragment is the key: it is as secret as the bridge, and any app that reads the clipboard can read it, as with any copied secret (one view, one day, and the first opener wins). The link is marked concealed and transient, which clipboard managers that honour those types skip; the others keep the selection and the link in their history.
- **What the shell accepts.** The shell puts on the clipboard only a link that has the shape of a Bridge link, and its message handler answers only the bundled page.
- **Outside what Bridge defends.** A process that can post key events or read the clipboard is outside what Bridge defends.

## Server and browser

### Headers

Response headers:

- every response says `Referrer-Policy: no-referrer`;
- the pages say `Cross-Origin-Opener-Policy: same-origin` (not `/embed`), so a window that opened Bridge, or that Bridge opened, keeps no reference to it;
- the API, its chunks and its event streams say `Cross-Origin-Resource-Policy: same-origin`, so no other site loads them as a resource.

The content policy:

- Styles come from the site's own files and only the `style` attribute may be inline, so an injected `<style>` is refused.
- The policy allows no plugin content and no `<base>` element (`object-src 'none'`, `base-uri 'none'`).
- It names a place for the browser to report a violation (`/api/csp-report`, which logs the directive and the kind of thing blocked and nothing else).

Requests from other sites: the API refuses a request a browser marks as coming from another site (`Sec-Fetch-Site`), unless it is the apps' origin or one the operator lists. No page of another site can spend a bridge's views or use the API through a visitor's browser.

Trusted Types are sent as `Content-Security-Policy-Report-Only` (`require-trusted-types-for 'script'; trusted-types 'none'`): a violation shows in the console and in the server's log, and nothing is blocked, and `web/e2e` checks that none fires on the main screens; it moves into the enforcing policy when that holds for every flow. The same in the Apple apps' policy (`AppSchemeHandler.swift`).

The server is one instance with no swap and no core file ([the self-hosting guide](self-hosting.md)): what it holds is ciphertext and token hashes, so this is a small measure.

### Frames

A page inside another site's frame (`/embed`) shows only the link to open the bridge on its own tab. It never shows the pairing screens (connect code, Nearby), so a framing page cannot cover or time the emoji comparison or the “Match” button (clickjacking).

The embed allows any parent by default (`frame-ancestors *`), because the point of the snippet is to be embedded; an operator who wants fewer can restrict it ([the self-hosting guide](self-hosting.md)).

### Behind a proxy

- Rate limits, Nearby rooms and the “other network” warning use the client address.
- The server trusts exactly the number of proxies in `BRIDGE_TRUST_PROXY`.
- Where the platform keeps its own address at the end of `X-Forwarded-For`, `BRIDGE_CLIENT_IP_HEADER` names the header that holds the visitor (`do-connecting-ip` on DigitalOcean App Platform). The header is believed only with `BRIDGE_TRUST_PROXY`, and only where the platform overwrites it on every request.
- The shipped nginx configuration restores the real address from Cloudflare's ranges when a request comes through it and otherwise keeps the socket address, and it logs the path without its query.
- The sample configuration was hardened for both setups; which one is live is the operator's to check.
