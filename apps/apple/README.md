# Bridge for iPhone, iPad and Mac

One Xcode project, one target, three destinations. The app is a thin native shell around the same web client the
site runs — the client is built from this repository and copied into the app, where it is served from the bundle
on its own origin (`app://bridge`) and talks to a Bridge server over HTTPS. Nothing is duplicated: a change to the
client is a change to the apps.

What the shell adds, in `Bridge/`:

| File | What it does |
|---|---|
| `BridgeApp.swift` | The window on each platform; opens Bridge links the system hands the app (universal links) |
| `WebScreen.swift` | The web view as a SwiftUI view, on UIKit and AppKit |
| `WebController.swift` | The web view and its delegates: the client's origin, the note that tells the client it runs in the app and which server it ships with, links that leave the app, downloads, the file picker on the Mac |
| `AppSchemeHandler.swift`, `WebFiles.swift` | Serves the bundled client on `app://bridge/…`, with the page for every client route |
| `WindowKeeper.swift` | The red button hides the window and the app keeps running |
| `QuickSend.swift`, `QuickSendCapture.swift`, `QuickSendHUD.swift`, `QuickSendRules.swift`, `HotKey.swift` | The Mac's send shortcut and the Share menu's way in: take the selection, the clipboard or a file, have the page seal it, put the link on the clipboard, say so in a small notice (see below) |
| `ShareInbox.swift`, `Shared/ShareStaging.swift` | The Mac's Share menu: what the extension staged in the app group, handed to the page and deleted (see below) |
| `Notifications.swift` | Push notifications: asks once, registers with Apple, hands the device token to the page; quiet while the app is in front |
| `FileSaver.swift` | A received file: the Save panel on the Mac; the share sheet (Files, AirDrop, other apps) on iPhone and iPad |
| `Platform.swift` | The server the app ships with (`BridgeConfig.defaultServer`) and the small platform differences |
| `Bridge.entitlements` | The Mac sandbox: network client, files the person picks |
| `PrivacyInfo.xcprivacy` | The privacy manifest: no tracking, no data collected |
| `Assets.xcassets` | The icon (`web/tools/apple-icon` renders it), the accent, the page colour behind the client |

The client knows it is in the app from `window.bridgeApp` (`web/src/lib/app.ts`): the API goes to the server, shared
links carry the server's address, the layout keeps out of the phone's safe areas, and the footer shows the server
with a way to change it — Bridge is open source, so a company can point the app at its own server.

## Build

Requirements: macOS with Xcode 15 or later, Node 22 (for the client), an Apple Developer account for a device or
the stores.

```sh
npm ci
npm run build:apple        # builds the client into apps/apple/Bridge/web and writes Config/Version.xcconfig
open apps/apple/Bridge.xcodeproj
```

In Xcode pick the destination — an iPhone, an iPad, a simulator, or **My Mac** — and run. The client's files are a
folder reference: run `npm run build:apple` again after a client change and build again.

Before the first signed build, set the team: Xcode → the Bridge target → Signing & Capabilities → Team (or put the
team id in `Config/Bridge.xcconfig`). The bundle identifier lives in the same file (`com.passwork.bridge`); it is
the same on all three platforms and is registered once in App Store Connect.

From the command line, with the team set:

```sh
cd apps/apple
xcodebuild -scheme Bridge -destination 'generic/platform=iOS' -configuration Release build
xcodebuild -scheme Bridge -destination 'generic/platform=macOS' -configuration Release build
```

## Versions

`Config/Version.xcconfig` is written by `npm run build:apple` from the repository's `package.json`. The marketing
version is that file's `version`. The build number is `major * 10000 + minor * 100 + patch`, written by
`apps/apple/sync-web.mjs`, as App Store Connect requires a build number that grows from upload to upload. Bump the
version in the repository, not in Xcode.

## Share menu (Mac)

`ShareExtension/` is a Share extension (macOS only; the iPhone and iPad apps do not embed it). Selected text, one link or
one file, shared from any app, is copied to a folder of the app group (`$(TeamIdentifierPrefix)com.passwork.bridge`,
`APP_GROUP_IDENTIFIER` in `Config/Bridge.xcconfig`) and the extension opens the app with `bridge-share://open?id=<uuid>`.
The app reads the folder and hands the text and the file to the page the same way the send shortcut does (below): the page seals them with the Create button's defaults, the app puts the link on the clipboard, and no window opens. The file is served to the page once at `app://bridge/_share/<id>/file`; then the folder is deleted (stale ones after an hour). Both targets need the App
Groups capability in signing. Limits: a file is at most 100 MiB and text is at most 50 KB, the same caps as the page. Not yet tried on a signed build: which apps show Bridge in their Share menu (Finder, Photos, Preview, Safari), because the extension's activation rule is a dictionary.

## Send shortcut (Mac)

Closing the window hides it instead (`WindowKeeper.swift`: the window's delegate refuses the close and orders the window out; `applicationShouldTerminateAfterLastWindowClosed` is false; a Dock click or opening Bridge again shows it): the web view and the shortcut stay alive, and ⌘Q quits.

`QuickSend.swift` registers two global hot keys (Carbon `RegisterEventHotKey`, told apart by id: no permission, works in the sandbox; ⌘⌥C to send and ⌘⌥S for a secret chat to begin with, an old ⌃⌥B send key moving to ⌘⌥C, the person's to change in Settings, kept in `UserDefaults`). In the Mac App Store build (`xcodebuild … BRIDGE_MAC_DISTRIBUTION=`, as `ci_scripts/runner_release.sh mas` does) a press reads only the clipboard, or the file or text given by the Share menu: the code that presses ⌘C and asks for Accessibility is compiled out. The build for the website (the default: `Config/Bridge.xcconfig` gives every Mac build `-DDIRECT_DISTRIBUTION`) reads the selection of the app in front by pressing ⌘C there — only when the person has allowed Bridge under Privacy & Security → Accessibility; otherwise it reads the clipboard (never a Bridge link, which would be the last send's own; and with Finder in front it does not fall back to the clipboard at all: the notice asks for Accessibility, and the system prompt shows once per launch) — or the file picked in Finder, and leaves a note on `window.bridgeApp.quickSend` (a file is staged in the app group and served to the page once, as for the Share menu). The page (`web/src/components/QuickSendHost.tsx`) seals it on this device, creates a one-day, one-view bridge, and answers through the message handler `bridgeQuickSend` with the link; the app puts it on the clipboard and shows a small panel (`QuickSendHUD.swift`: needs no notification permission). The chat key makes the page create an empty chat bridge (one day, two devices) and answer the same way; the app copies the link and shows a notice that can be clicked to open the chat (the link is kept in memory only, for that and for Open Last Chat). The same handler carries the settings (switches, shortcuts, Accessibility, open at login). The secret travels only from the front app through memory into the page; it is never logged, and the panel never shows the link, whose key is the secret of the bridge.

## What the apps keep off the screen and the clipboard (0.30.2)

- **App switcher (iPhone, iPad).** `ScreenGuard` (`PrivacyCover.swift`) puts an opaque cover with the page's background over the web view as soon as the scene is no longer `.active`, and takes it away when it is again. The page is told before it (`bridge:hide`), so a secret it is showing goes back to dots. iOS keeps a picture of the window for the switcher; with the cover, that picture shows no secret. System dialogs (the notification permission, say) make the scene inactive for a moment and so show the cover for a moment too.
- **Screen recording and mirroring (iPhone, iPad).** The same cover while `isCaptured` is true on any screen of the app's scenes (recording, mirroring, AirPlay), and the page is told.
- **Screen recording and sharing (Mac).** `NSWindow.sharingType = .none` by default (`WindowPrivacy.swift`): recordings, screen sharing and screenshots show nothing in the window's place. That also stops the person's own screenshots of Bridge, so Settings has a switch ("Hide this window from recording"); the choice is kept in `UserDefaults`.
- **Clipboard.** What the page copies goes through `bridgeCopy` (`SecretPasteboard.swift`): on iPhone and iPad as plain text with `localOnly` (no Universal Clipboard) and a 90-second expiration; on the Mac with the concealed and transient types and emptied after 90 seconds if nothing has been copied since. The link the Mac's send shortcut makes goes the same way. The browser's own clipboard is not used in the apps.

`Checks/secret-pasteboard.sh` runs the Mac clipboard logic against private pasteboards.

## Notifications

On first launch the app asks to send notifications. If the person allows it, the device token goes to the server with
every bridge the app opens and with its nearby presence, and the server notifies the device when a secret is opened,
someone joins a chat, a message arrives or a device nearby offers a bridge — the fact only, never the content
(server/src/push.ts, docs/api.md). With notifications on, a closed app stays visible to the devices on its network for the asleep time in
[docs/api.md](../../docs/api.md) under "Nearby (devices on the same network)", so an offer can reach it.

Signing: the target carries the Push Notifications entitlement (`Bridge-iOS.entitlements`, `Bridge.entitlements` on the
Mac), so a build needs the team set (Signing & Capabilities → Team). Builds from Xcode use Apple's development
service, App Store builds production; the app tells the server which. The server needs the APNs key
(docs/self-hosting.md); without it nothing is sent.

## Server

The app ships pointing at `https://bridge.passwork.pro` (`BRIDGE_SERVER_HOST` in `Config/Bridge.xcconfig`, exposed as `BridgeServer` in Info.plist and `BridgeConfig.defaultServer`).
The server lets the app's origin call its API out of the box (`APP_ORIGIN` in `server/src/config.ts`); nothing to
configure on a self-hosted server either. A person changes the server from the footer of the app; the choice is kept
on the device.

A server that should open its links in the app — a message with `https://server/b/…` lands in Bridge, not in the
browser — publishes the association file: set `BRIDGE_APPLE_APP_IDS=TEAMID.com.passwork.bridge` on the server
(docs/self-hosting.md), and in Xcode add the Associated Domains capability with `applinks:server-host` to the target.
Without either, links open in the browser as before; the app still takes a link pasted into it.

## Build your own

A fork that ships its own apps needs at least:

1. An Apple Developer team id in `Config/Bridge.xcconfig` (`DEVELOPMENT_TEAM`), and a bundle id of your own (`PRODUCT_BUNDLE_IDENTIFIER`).
2. `BRIDGE_SERVER_HOST` set to your server's host (or `Config/Local.xcconfig` for a personal override; that file is gitignored).
3. On the server, `BRIDGE_APPLE_APP_IDS=TEAMID.your.bundle.id` so universal links open in your app.
4. Your own signing, notarization and App Store Connect records. Passwork's Xcode Cloud and runner scripts are private.

## App Store

Archive from Xcode (Product → Archive, once for iOS — it covers iPhone and iPad — and once for My Mac) and
distribute to App Store Connect from the Organizer; or use `xcodebuild -scheme Bridge archive` with an export
options plist for your team. Both platforms share one app record and one bundle identifier. A Mac archive is the
direct (notarized) build unless `BRIDGE_MAC_DISTRIBUTION=` is given for the Mac App Store build.

What the listing needs, from this repository:

- Name: **Bridge by Passwork**. Subtitle: *Secure one-time sharing*. Category: Utilities.
- Description: `README.md` and the site's own words — passwords, secrets and files, encrypted on the device before
  they leave it, gone after use; free and open source; no signup.
- Privacy: the app collects no data and does not track (`PrivacyInfo.xcprivacy`; the server keeps ciphertext only —
  `docs/api.md`, “Trust”). The privacy policy link is the server's `/privacy` page (`docs/legal/privacy.md`).
- Encryption: App Store Connect asks whether the app uses encryption. Bridge encrypts with AES-256-GCM and ECDH
  P-256 through Web Crypto, which the operating system provides, and with ML-KEM-768 from an open-source library inside the web
  build (`@noble/post-quantum`), which the operating system does not provide. Every algorithm is a published standard
  (AES-256-GCM, ECDH P-256, HKDF, SHA-256, ML-KEM-768); there are no proprietary ones. The source is public, so the export-compliance
  answer is: encryption is used, standard algorithms only, public source. `ITSAppUsesNonExemptEncryption` is `false` in
  `Bridge/Info.plist`, so TestFlight and App Store Connect do not ask on every upload; no
  App Encryption Declaration exists for the app. If compliance decides the answer must be different, change that key.
- Review notes: the app needs no account; a reviewer can send a text to themselves and open the link in a browser.
  Nearby works between two devices on one network.
- Screenshots: iPhone 6.7″, iPad 13″ and Mac; the site in both themes is the source.

## Checks

The Swift part has no Apple-independent tests beyond `WebFiles` (its path and content-type logic compiles with the
open-source Swift toolchain on Linux and is checked that way); the rest is the system's web view. Before a release,
run the app on each platform and go through the site's flows: send a text, a file and a chat; receive a file (the
Save panel on the Mac, the share sheet on iPhone and iPad); open a link from a message; change the server in the
footer and back. Also: on iPhone or iPad, open a secret and swipe up to the app switcher (the card shows the cover, not the secret), then start a screen recording (the cover shows); on the Mac, start a screen share and see the window blank, and switch it off in Settings; copy a secret and a link, see the clipboard empty after 90 seconds, and on iPhone check that a second device on the same Apple Account does not receive it.

`Checks/secret-pasteboard.sh` checks the Mac clipboard logic.
`Checks/bundle-name.sh` keeps the iOS bundle name `Passwork Bridge` (a taken name is rejected by App Store Connect, ITMS-90129).
