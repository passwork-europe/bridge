# Download window

## Scope

This file is the filled example of `docs/templates/feature-spec.md` and the owner of the download window's behaviour. Numbered specs still own cross-cutting facts. Message strings live in the catalogues (`07` "Interface text"); this file names keys only.

| | |
| --- | --- |
| **Ticket** | N/A. Shipped without a ticket key |
| **Author** | N/A. Written from the code |
| **Status** | Shipped |
| **Depends on** | `web/src/components/DownloadDialog.tsx`, `web/src/components/appLinks.ts` |

## 1. Problem

A visitor on the site needs a way to install the Apple apps, and a visitor on another system needs to see that Android, Windows and Linux are not available yet.

## 2. Goal and non-goals

**Goal.** One window tells the visitor how to install Bridge on this device, or that their system is still to come.

**Non-goals.**

- Shipping a disk image from this window.
- A separate row per future system.

## 3. Users and entry points

| Actor | Entry point | Precondition |
| --- | --- | --- |
| Visitor | The Download control in the page header | The page has loaded |

## 4. Scope of change

| Area | Change |
| --- | --- |
| Web client, `02` "Where a change goes" | yes |
| Specs | this file |

## 5. Contract

**N/A.** The window does not call the API. The button is a link.

## 6. Behaviour

### 6.1 Happy path

1. The visitor opens the window (`data-testid="download-dialog"`).
2. On a Mac, iPhone or iPad, `currentPlatform()` in `web/src/components/appLinks.ts` is set, and the main link (`data-testid="download-main"`) uses that platform's `href`.
3. Under the link, one row (`data-testid="download-soon"`) names the other systems and is not a link.

### 6.2 Alternative flows

| # | Condition | Behaviour |
| --- | --- | --- |
| 1 | `currentPlatform()` is null (Windows, Android, Linux, and anything else `deviceOf` calls `other`) | There is no main link. The soon row is still there |

### 6.3 States

| State | Behaviour |
| --- | --- |
| Installable device | Head, main link, caption (`data-testid="download-caption"`), soon row |
| Other device | Head and soon row |

### 6.4 Edge cases

- Empty input: **N/A.** The window has no field.
- Failure after the other side already applied the change: **N/A.** Nothing is submitted.
- A short viewport: the dialog itself does not scroll; the soon row is the scrolling body (`ui.modalBody`). The test is `web/e2e/modals.spec.ts`.

## 7. Interface

The frame is the shared modal in `web/src/components/ui.module.css`. Window measurements are [docs/design.md](../../design.md) under "Windows". The Apple mark is `AppleIcon` in `web/src/components/Icons.tsx`.

## 8. Copy and messages

| Surface | Text |
| --- | --- |
| Title | `downloadDialog.title` |
| Description | `downloadDialog.text` |
| Main button | `appLinks.installStore` |
| Caption | `appLinks.macRequires`, `appLinks.iphoneRequires`, or `appLinks.ipadRequires` |
| Soon name | `appLinks.otherPlatforms` |
| Soon pill | `downloadDialog.soon` |

## 9. Security considerations

- Destructive operation: no.
- User data in a URL: no. The link is the public store page constant in `web/src/components/appLinks.ts`.
- New storage or log: no.
- New secret: no.

## 10. Acceptance criteria

- [ ] AC1 — Given a Mac user agent, when the window is open, then `download-main` points at the Mac constant in `web/src/components/appLinks.ts`.
- [ ] AC2 — Given an iPhone or iPad user agent, when the window is open, then `download-main` points at the iOS constant in the same file.
- [ ] AC3 — Given any other user agent, when the window is open, then `download-main` is absent and `download-soon` is present.

## 11. Out of scope / follow-ups

- The store listing itself. See `11` "The project".

## 12. Open questions

| # | Question | Owner | Answer |
| --- | --- | --- | --- |
| 1 | When Android, Windows or Linux gain a link | The person who ships those apps | Not in the code today |
