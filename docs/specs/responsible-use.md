# Responsible use (the manifesto page)

## Scope

This file owns this feature's behaviour and its requirement numbers. Cross-cutting facts are owned by the numbered specs. The ownership sentence is in `AGENTS.md` under "Ownership".


This spec covers the responsible-use page: a public statement of what Bridge is for, the project's position against illegal and harmful use, and how to report abuse. The page lives at `/responsible-use` on Passwork's official instance, linked from the footer, and its English text is in the repository.

## 1. Purpose and scope

A public statement, on the site and in the repository, of what Bridge is for, that the project is against illegal and harmful use, who answers for what, what the service can and cannot do, and how to report abuse.

- It is not a privacy notice and not terms of service; it states the project's position and the report route.
- It covers the service and apps run by Passwork; whoever runs their own copy (AGPL-3.0) answers for that copy.

## 2. Surfaces

| Place | What |
|---|---|
| Website | route `/responsible-use` (`web/src/pages/ResponsibleUsePage.tsx`), linked in the footer (`nav.responsible`). The Apple apps have no footer and no link to it by rule. |
| Repository | `docs/legal/responsible-use.md`, the English text |
| Ten languages | keys `responsible.*` in every catalogue |

## 3. Requirements

### Route and structure

- **RU-01.** The page must be reachable at `/responsible-use` and linked from the footer on every page that has a footer.
- **RU-02.** The page must have one `h1` and eight `h2` sections in this order: what Bridge is for, where we stand, every tool can be misused, who is responsible for what, what we can and cannot do, if you see abuse, the law and your rights, who this covers.

### What the text says

- **RU-03.** The text must stay true to the design: it must not claim that the service reads, scans, moderates or can recover content, and it must say that it cannot (zero knowledge). What the service holds that an authority may be given is listed as sizes, times, network addresses and device labels (`docs/threat-model.md`, honest-but-curious operator); a change in what the server keeps changes this text.
- **RU-04.** The responsibility statement must follow the Digital Services Act (Article 6: no liability without knowledge, prompt action once known) and must keep the sentence that consumer rights and any liability the law does not allow to limit (intent, gross negligence, personal injury) are unchanged.
- **RU-05.** A report asks for the bridge address, the reason, the reporter's name and e-mail (not for child abuse material) and a statement of good faith; the page promises receipt, a decision with reasons and, where a crime threatening life or safety is suspected, a notice to law enforcement (Article 16, 18). The report address is `support@passwork.pro` (as in `docs/SECURITY.md`); the page must tell people to send the bridge address only up to `#`. The "Report abuse" button is a `mailto:` link.

### Languages and the repository copy

- **RU-06.** The page must exist in all ten languages with the same keys (`web/test/i18n.test.ts`); Arabic mirrors (logical properties only).
- **RU-07.** `docs/legal/responsible-use.md` must contain every English message of the page (`web/test/responsibleUse.test.tsx`).

### Date and layout

- **RU-08.** The "Last updated" date is the constant `UPDATED` in the page; it changes with the text.
- **RU-09.** The page fits at every width without sideways scroll, in both themes and both directions (`layout.spec.ts`, `rtl.spec.ts`).

### Where the page exists

- **RU-10.** The page, its route and the footer link exist only on Passwork's official instance (`BRIDGE_OFFICIAL_INSTANCE=1`). A self-hosted copy has no `/responsible-use` route and no footer link.

## 4. Not verified

- The translations have not been reviewed by native speakers.
- The wording is not a formal legal opinion against the Digital Services Act.
- The operator still needs a privacy notice and the contact details a hosting service gives under the Digital Services Act; they are outside this page.
