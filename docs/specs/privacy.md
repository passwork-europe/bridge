# Privacy (the policy page)

## Scope

This file owns this feature's behaviour and its requirement numbers. Cross-cutting facts are owned by the numbered specs. The ownership sentence is in `AGENTS.md` under "Ownership".


This spec covers the privacy policy page of the Bridge service and apps: what it must say, in which languages, and where it exists. The page lives at `/privacy` on Passwork's official instance, and its English text is in the repository.

## 1. Purpose and scope

The privacy policy of the Bridge service and apps: who is responsible, what is not collected, what happens to what is sent, what the server sees, who else receives data, why and how long, the rights of a person, what the apps ask for. Apple requires its address in the App Store listing.

## 2. Surfaces

| Place | What |
|---|---|
| Website | route `/privacy` (`web/src/pages/PrivacyPage.tsx`), sharing the look of the responsible-use page. Not linked from the footer (the footer stays one line); the address is given to the stores. The Apple apps have no link to it by rule. |
| Repository | `docs/legal/privacy.md`, the English text |
| Ten languages | keys `privacy.*` in every catalogue (`responsible.back` and `responsible.updated` are reused) |

## 3. Requirements

### What the page says

- **PRIV-01.** The page is reachable at `/privacy`, with one `h1` and thirteen `h2` sections in this order: who is responsible, what we do not collect, what happens to what you send, what the server sees, who else receives data, why we process it and on what basis, how long we keep it, on your device, permissions in the apps, your own server, children, your rights, contact (GDPR Art. 13, LSSI-CE Art. 10, Apple 5.1.1).
- **PRIV-02.** The text states only what the product does (`docs/api.md` "Trust", `docs/threat-model.md`, `PrivacyInfo.xcprivacy`): no account, no analytics or tracking, content encrypted on the device with the key in the fragment, the server holds ciphertext, sizes, times and token hashes, the network address and device label, the push token if allowed. A change to what the server sees is a change to this page.
- **PRIV-07.** Time and erasure are stated as the code does them: the longest life of a bridge is `BRIDGE_MAX_TTL_SECONDS` (`01` "Limits"); nothing is erased on the last view, the ciphertext stays until expiry or deletion; what a restart keeps is `09` "Engines"; a network address is not written to logs.
- **PRIV-08.** The controller (Passwork Europe S.L., Spain), the legal bases, the recipients (Apple's push service, Google Maps on a press, the hosting providers), the rights and the Spanish Data Protection Agency are named. The registered office and tax number (given by the owner 2026-11-17) are in `privacy.whoP1`; the commercial-registry data are not (LSSI-CE Art. 10 may want them).

### Languages and the repository copy

- **PRIV-03.** The page exists in all ten languages with the same keys and placeholders (`web/test/privacy.test.tsx`, `web/test/i18n.test.ts`); Arabic mirrors (logical properties only).
- **PRIV-04.** `docs/legal/privacy.md` contains every English message of the page.

### Date and layout

- **PRIV-05.** The "Last updated" date is the constant `UPDATED` in the page; it changes with the text.
- **PRIV-06.** The page fits at every width without sideways scroll, in both themes and both directions (`layout.spec.ts`, `rtl.spec.ts`).

### Where the page exists

- **PRIV-09.** The page and its route exist only on Passwork's official instance (`BRIDGE_OFFICIAL_INSTANCE=1`, meta `bridge-instance=official`). A self-hosted copy has no `/privacy` route.

## 4. Not verified

- Reviewed once for wording and legal shape (0.32.62); not a formal legal opinion.
- WebKit and the live hosting facts (provider, country, whether the DNS record is proxied) were not seen; the text names no provider for that reason.
- The Share extension has no privacy manifest of its own (the project file is not edited from the cloud).
