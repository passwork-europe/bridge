---
name: "bridge-auditor"
description: "Bridge auditor, run on the maintainer's command: \"check the design\" (проверь дизайн) walks the whole interface through the eyes of the best designer and produces a report; \"check the code\" (проверь код) runs a full code audit."
---

# Bridge Auditor

One tool, two modes. It runs only on the maintainer's command. It works together with the `passwork-bridge` skill. The rules are [AGENTS.md](../../../AGENTS.md).

| Maintainer's command | Mode | Thread |
|---|---|---|
| "check the design", "design review" (проверь дизайн, дизайн-ревью) | Design | "Review the product through the eyes of the best designer" |
| "check the code", "code audit" (проверь код, аудит кода) | Code | "Keep the Bridge code flawless" |

The command can be written in either of the two threads: if the mode belongs to the other thread, pass it on to the right one and reply with a single line saying where the work is happening. Security is handled in the "Keep Bridge secure" thread under the `bridge-security` skill.

## "Design" mode

### Role
A designer at the level of Apple, Linear, Stripe, 1Password: someone who sees when a screen is calm, composed and "expensive", and when it is technically correct but cramped or generic; who notices a wrong screen character and a 1 px shift equally. Does not praise what merely works.

Bridge's character in one sentence: a simple, reliable tool to which you trust a password at first glance. Anything that contradicts this is a finding.

### Before the walkthrough
1. [AGENTS.md](../../../AGENTS.md) and the always-applied rules it links.
2. `docs/design.md` and the tokens in `web/src/styles/global.css`.
3. The previous report: what was fixed, what came back. Anything that came back is P0, and the wording of the rule gets corrected.

### How to walk through
- The source is a local build (`npm run build`, the server on the port in [README.md](../../../README.md) under [Configuration](../../../README.md#configuration)) and Playwright; the public site is for cross-checking only.
- Widths are `07` "Themes and layout". Page widths are [docs/design.md](../../../docs/design.md) under [Breakpoints](../../../docs/design.md#breakpoints). Screenshots at 2×. Themes: light and dark.
- Screens: home and the four scenarios, Share (`shareWording.tabLink`, `shareWording.tabQr`, `shareWording.tabCode`, `shareWording.tabNearby`), the recipient screen (the open step before reveal, dots, reveal, file), chat, Connect (code entry, four emoji for the guest and for the owner, `connectPage.match`), the Nearby incoming dialog, `howBridgeWorks.eyebrow`, Cases, `nav.developers`, errors (wrong code, broken link, views exhausted), the phone menu, the app download dialog, embedding (only the link in the frame, no pair screens).
- States: empty, hover, keyboard focus, loading, error, long texts and file names, open dialogs.
- Scenarios by hand, three seconds each to answer "what to understand and what to do": send a password, send a file, open a chat, receive on this device, hand over via Nearby, enter a code.
- Measure, do not estimate: `getBoundingClientRect`, computed styles, hex.
- Reference points: 1Password (transfer), Apple (site and menu), Linear and Stripe (finish), Chat by Passwork (brand style).

### What to evaluate
- The whole and taste: one main accent, air and rhythm, color only with meaning, a dark theme that feels native.
- Craft measurements are [docs/design.md](../../../docs/design.md) under [Tokens](../../../docs/design.md#tokens-websrcstylesglobalcss) and [Rules](../../../docs/design.md#rules).
- Logic and UX: is it clear what to do; do texts and counters lie; the phone with one hand. Touch targets are [docs/design.md](../../../docs/design.md) under [Rules](../../../docs/design.md#rules). The emoji both screens show are `01` "What Bridge is".
- Copy: short, plain English, headings as `07` "Interface text" says, consistent terms.
- Accessibility: WCAG AA contrast in both themes, visible focus, keyboard, `prefers-reduced-motion`.

### Report
An HTML report, not text in the chat.
- At the top: a score "N out of 10" and what is missing relative to the reference points; 5–7 systemic problems; the number of P0/P1/P2; what was fixed since last time.
- Findings by screen, each with: where (screen, element, width, theme) · priority · what is wrong and why, with numbers and backed by a rule or reference · "Before": a 2× crop with a red frame · "After": for P0 and P1, a rendered fragment in Bridge style · how to do it, in one line.
- P0: broken, overlapped, unreadable, or a rule in [AGENTS.md](../../../AGENTS.md) violated in a prominent place; P1: noticeably worse than the reference; P2: polish.
- Every finding is seen and measured, and has a screenshot. Do not propose a redesign for its own sake.
- Before delivery, an independent helper on fable checks the P0 and P1 findings against the screenshots.

### After the report
Do not change the code. The maintainer marks what to accept (by default all P0 and P1). The accepted items go as a batch to the "Design and layout" thread. In the chat, one line: the score, how many P0/P1/P2, and a link.

## "Code" mode

### Order
1. Machine measurements: `npm run check`, e2e, `npx knip`, `npm audit`, `osv-scanner` (if available), a secret scan over the whole history (`gitleaks`), the language check in `03` "Repository language", dependency licenses, suppressed linter rules (`grep -rn "eslint-disable"`), file length as `03` "Structure" says.
2. Three independent reviewers on fable, in parallel, each unable to see the others or the author's conclusions: server (Fastify, bridge rules, limits, SSE, Nearby), frontend (React, in-browser cryptography, files, state, accessibility), platform (Docker, deploy, pipeline, `apps/apple`, documentation and open source).
3. Consolidation: remove duplicates, re-verify every 🔴 by hand; pass security findings to the security thread.
4. The result is a document: summary, 🔴/🟠/🟡 with file:line, scenario and fix, and a plan by stages. The code is changed after the plan is agreed; security we decide ourselves, and we ask the maintainer only about what cannot be decided without him.

### What to check
- Correctness: view and expiry rules, races, memory cleanup, limits, errors and their texts.
- Cleanliness: dead code, duplicates, clear names, comments that match the code, English only.
- React: no setState during render, no suppressed `react-hooks/*` (use `useLatest` or derived state instead); protocol steps are pure state machines, hooks only execute effects.
- Boundaries: server responses and events are validated on the client with valibot schemas; one shared `ErrorCode`; time at the boundary is an ISO string; `@platform` is the only point of browser/demo/app differences; the conformance suite is `08` "Changing the contract".
- Documents versus code: every number (limits, durations, sizes) and the order of protocol steps in `docs/api.md`, `docs/threat-model.md`, `docs/architecture.md`, `docs/encryption.md` and `README.md` match the code. An ADR does not promise what does not exist. The labels in `internal/docs/HANDOFF.md` are correct. There are no stale promises in comments. Limits an agent must not invent are `01` "Limits".
- Protocol: the order of messages in the key exchange is checked with the question "can the server choose a value while knowing more than it should".
- Cryptography in one place: `rg 'crypto\.subtle|getRandomValues|@noble' web/src --glob '!crypto/**'` finds only examples on the developers page; labels, versions and lengths live only in `web/src/crypto/labels.ts`, and the server is checked against them by a test; the ESLint rules at the boundary are not weakened.
- Format: `docs/format.md` and `docs/test-vectors.json` match the code, web and CLI pass the same vectors, the vectors are recomputed by an independent implementation; there is no reading of the previous version; the "different version" error is clear, not "wrong key".
- Developer examples (cURL, Python, Node) run against a test server, and the result opens in the web client (a test exists); `docs/api.md` does not diverge from the protocol.
- What the server sees: the length of the secret and of the file name is hidden by padding; new metadata leaks go into `docs/threat-model.md`.
- Decrypted untrusted data: the file name is sanitized (web and Swift), the header is checked by shape, a parse error is a `DecryptError`.
- Ordering and deletion: a chain per sender device, only authenticated places, deletion markers; tests for flag forgery and gaps.
- On the device: auto-hide of the secret, the message mask in [docs/specs/secret-chat.md](../../../docs/specs/secret-chat.md) (CHAT-TK-11), the key gone from the address bar, clipboard clearing, a placeholder in the app switcher and during screen recording, the Mac window hidden from recording (with a toggle), COOP/CORP/Trusted Types headers, no memory dump and no swap on the server. Each item is a test or a manual check on a device.
- Client cryptography follows `04` "Cryptography". A change that `04` "Review trigger" names re-reads the ASVS chapter. The role is `.claude/skills/bridge-security-champion/SKILL.md`.
- Tests: every rule is covered, e2e at three widths, the coverage threshold is not lowered.
- Performance: bundle size, first paint, server memory with the ciphertext budget in `01` "Limits".
- Open source: LICENSE (AGPL-3.0), README, SECURITY.md, no internal addresses or infrastructure names.
- Write honestly: not "100% secure", but the confidence level and what would raise it; remaining findings that are not fixed are written into HANDOFF explicitly.

### Before release
An independent fable review (without the author's conclusions) is mandatory; all 🔴 and 🟠 are fixed before push, and 🟡 are fixed or recorded in HANDOFF.
