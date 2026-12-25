# Folder share

## Scope

This file owns this feature's behaviour and its requirement numbers. Cross-cutting facts are owned by the numbered specs. The ownership sentence is in `AGENTS.md` under "Ownership".


Folder share would let a person share a whole folder through one link, like a file-sharing service: the recipient browses it and downloads the whole folder or single files, and the server sees only ciphertext, counts and sizes. It would live in the website's File tool, in the Mac app (Finder, the Share menu and the menu bar icon) and on the bridge page that opens the link.

> **Note:** Status: proposal (no code yet).

Requirement ids are `FOLDER-<AREA>-<NN>`.

## 1. Purpose and scope

- **FOLDER-PUR-01.** A person shares a whole folder like a file-sharing service: pick a folder (Mac: select it in Finder and press the shortcut; any desktop browser: drop it or choose it), get a link at once.
- **FOLDER-PUR-02.** The recipient opens the link, sees the shared folder, browses its contents, downloads the whole folder (one zip) or single files.
- **FOLDER-PUR-03.** It is zero-knowledge like every bridge: names, paths and bytes are encrypted in the sender's device; the server sees ciphertext, counts and sizes only.
- **FOLDER-PUR-04.** Not in scope: syncing, live updates, editing, per-person access, uploading into the folder by the recipient (`secret` mode stays read-only).

## 2. Surfaces and the cross-platform route

| Surface | Sends a folder | Opens a folder link |
|---|---|---|
| Web, any desktop browser (Windows, Linux, macOS) | drop a folder or "Choose folder" | yes |
| Mac app | select folder in Finder + the send shortcut; Share button (Finder's Share menu); drop a folder on the menu bar (tray) icon | yes |
| iPhone, iPad app | not sent (no folder picker flow in scope) | yes, download by file or as zip |
| Windows, Linux | via the website now; later a desktop client or CLI (`passwork-bridge send <folder>`) | yes (browser) |

- **FOLDER-SRF-01** (decided 2026-11-17): Windows and Linux are not worked on now. They are served only by the website (it works in Chrome, Edge, Firefox, Safari); a native hotkey or context-menu entry there needs a desktop client or CLI, which is separate work and is not part of this spec.

## 3. Wire format (no new server route)

A folder is one `secret` bridge. Its items are existing messages: one encrypted text item (the manifest) and one file item per file.

- **FOLDER-FMT-01.** The manifest is a text item whose decrypted body is JSON `{"v":1,"type":"folder","name":<string>,"files":[{"path":<string>,"size":<int>,"item":<message id>}]}`; sizes are plaintext bytes.
- **FOLDER-FMT-02.** The folder's name and every path are inside the encrypted manifest; the file items' headers carry the file's base name only, as today.
- **FOLDER-FMT-03.** The manifest is posted last; the page shows the folder view only when it holds a manifest, so a half-sent folder reads as unfinished.
- **FOLDER-FMT-04.** Each file header carries the manifest-independent file id and the manifest lists the item ids, so the client checks that every listed item exists and its size matches; a mismatch shows "This folder is damaged" and downloads nothing.
- **FOLDER-FMT-05.** `BridgePreview` gets no new field; `hasText` and `hasFile` are both true. The gate says "A folder" only after opening (the server cannot know).

## 4. Limits

- **FOLDER-LIM-01.** At most 500 files, 200 MB in total, the file limit in `01` "Limits" per file, paths up to 1024 characters, folders nested up to 16 levels. The message cap and the storage budget are `01` "Limits".
- **FOLDER-LIM-02.** Over a limit the sender is told which one, before anything is uploaded: "That folder has more than 500 files" / "That folder is larger than 200 MB".
- **FOLDER-LIM-03.** Skipped, never sent, and counted in a notice: symbolic links and aliases, hidden system files (`.DS_Store`, `Thumbs.db`, `desktop.ini`), empty folders. The notice says how many were left out.

## 5. File names and paths (security)

- **FOLDER-SEC-01.** The sender normalises every path to `/` separators, Unicode NFC, with no empty, `.` or `..` segment, no leading `/`, no drive letter, no NUL or control characters, no bidirectional override or zero-width characters.
- **FOLDER-SEC-02.** The recipient never trusts the manifest: it applies the same checks again and refuses the whole folder if one path fails ("This folder is damaged").
- **FOLDER-SEC-03.** Case-insensitive duplicate paths are refused, since they overwrite each other on Windows and macOS.
- **FOLDER-SEC-04.** A saved single file gets its base name cleaned for Windows (reserved names `CON`, `NUL`, …, trailing dot or space, `<>:"|?*`) and truncated to 200 characters.
- **FOLDER-SEC-05.** The zip is built in the recipient's browser (stored, no compression, ZIP64 not needed under 4 GB), entry names are the checked paths, so unzipping cannot write outside the target folder.
- **FOLDER-SEC-06.** Names and paths never go to logs, URLs or the notice (the quick-send rule: the notice shows counts and the size, not names).
- **FOLDER-SEC-07.** The link, the views and the time to live are those of every bridge; the default for the shortcut is 1 day and 1 view, like quick send.

## 6. Flows

The proposed flow from the sender to the recipient, as FOLDER-FMT-03 and the flows below describe it:

```mermaid
sequenceDiagram
    participant Sender as Sender's device
    participant Server
    participant Recipient as Recipient's browser
    Sender->>Server: one file item per file, file by file, with one progress
    Sender->>Server: the encrypted manifest, posted last
    Recipient->>Server: open the link and pass the gate, one view counted
    Note over Recipient: the folder view, only when the bridge holds a manifest
    Recipient->>Server: fetch a file when asked, or all of them for the zip
    Note over Recipient: decrypt, then save the file or build the zip
```

- **FOLDER-FLW-01** (Mac): the shortcut with a folder selected in Finder reads it (replaces the "A folder cannot be sent" failure), seals it, copies the link, shows the notice "Folder · 12 files · 4.2 MB".
- **FOLDER-FLW-01a** (Mac): a folder dropped on the menu bar icon, or sent from Finder's Share menu, takes the same path and shows the same notice; several folders or a folder with files at once are refused: "Share one folder at a time."
- **FOLDER-FLW-02** (web): the home screen's "File" tool accepts a dropped or chosen folder; it shows the folder row (name, count, size) with a remove control; Share works as for a file.
- **FOLDER-FLW-03.** Upload runs file by file with one progress for the folder; a failed file is retried; Cancel deletes the bridge.
- **FOLDER-FLW-04** (recipient): after the gate, the folder view: head (folder name, "12 files · 4.2 MB"), a breadcrumb, a list of folders first, then files, each with name and size; a folder row opens it; a file row has Download; the main button is "Download folder" (zip).
- **FOLDER-FLW-05.** Each file is fetched and decrypted only when asked; the zip fetches all, one chunk at a time, and shows progress.
- **FOLDER-FLW-06.** Opening counts one view, as any bridge.

## 7. Layout

- **FOLDER-LAY-01.** The folder view lives in the window of the existing bridge page: same frame, rows of one height, buttons left with the main one first, 8 px fields and plates, logical CSS properties, RTL mirrored, both themes, three widths, no horizontal scroll, long names ellipsised in the middle.
- **FOLDER-LAY-02.** The iPhone app never scrolls as a page; the list is the one scroller.

## 8. Tests (to write with the code)

- Manifest build and validation (hostile paths, duplicates, over limits).
- Zip writer (reads back with a reference unzip).
- Tampered manifest.
- Server unchanged (existing tests).
- e2e on desktop, tablet, phone with axe, RTL.
- Mac: the unit checks of `QuickSendRules` for a folder.

## 9. Not verified / open

- The Mac Finder selection on a signed build (the existing quick send has the same open point).
- Whether 200 MB is the right cap. What a restart keeps is `09` "Engines".
