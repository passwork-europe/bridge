---
name: bridge-chat
description: Work on, review or test the Bridge secret chat (web, Mac app and its ⌘⌥S shortcut, iPhone and iPad, server). Use for any change that touches chat screens, messages, the shortcut, the locked chat, the copied-link card or the waiting state.
---

# Bridge secret chat

The chat is documented down to the smallest detail in `docs/specs/secret-chat.md`. That spec is the source of truth: read the sections your change touches before you edit, and cite requirement numbers (`CHAT-CP-03`) in your commit, review and tests. A behaviour change follows `.cursor/rules/docs-with-code.mdc`.

## Where the chat lives

| Part | Files |
|---|---|
| The chat screen | `web/src/components/ChatView.tsx`, `ChatMessage.tsx`, `ChatDetails.tsx`, `chat.module.css` |
| The locked chat a link opens on | `web/src/components/OpenGate.tsx`, `OpenGate.module.css` |
| The copied-link card | `web/src/components/ChatCopiedNotice.tsx` and its CSS; the `?copied=1` handling is in `web/src/pages/BridgePage.tsx` |
| Page flow, claim, live events, deletion | `web/src/pages/BridgePage.tsx`, `useBridge.ts`; `web/src/hooks/useMessageOrder.ts`, `useMessageContent.ts` |
| Sealing and turn-taking | `web/src/services/outgoing.ts`, `createBridge.ts`, `deletion.ts`, `quickSend.ts` |
| The shortcut, page side | `web/src/lib/quickSend.ts`, `web/src/components/QuickSendHost.tsx`, `QuickSendSettings.tsx` |
| The shortcut, Mac side | `apps/apple/Bridge/QuickSend.swift`, `QuickSendRules.swift`, `QuickSendHUD.swift`, `SecretPasteboard.swift`, `WebController.swift`, `BridgeApp.swift` (menu) |
| Server | `server/src/service/bridges.ts`, `messages.ts`, `files.ts`, `server/src/routes/bridges.ts`, `presence.ts`, `service/pushHub.ts` |
| Format and order | `docs/format.md` §2–§7 |

## Invariants that are easy to break

- CHAT-WF-03, CHAT-GU-06. `web/src/components/OpenGate.tsx`, `web/src/pages/BridgePage.tsx`.
- CHAT-GU-05. `web/src/components/OpenGate.tsx`, `web/src/components/ChatView.tsx`.
- CHAT-CP-01, CHAT-CP-02, CHAT-CP-09. `web/src/pages/BridgePage.tsx`, `web/src/components/ChatCopiedNotice.tsx`.
- CHAT-SE-06. `web/src/components/ChatCopiedNotice.tsx`, `apps/apple/Bridge/QuickSendHUD.swift`, `server/src/service/pushHub.ts`.
- CHAT-TK-04. `web/src/services/outgoing.ts`. A failed post's number is `docs/format.md` §5.
- CHAT-FL-10. `apps/apple/Bridge/QuickSend.swift`, `web/src/lib/quickSend.ts`.
- Client cryptography is `04` "Cryptography".
- Interface text follows [docs/specs/README.md](../../../docs/specs/README.md) under [What a spec holds](../../../docs/specs/README.md#what-a-spec-holds).

## Checking a change

- In `web/`: `npx vitest run test/chat.test.tsx test/openGate.test.tsx test/chatCopiedNotice.test.tsx test/messageOrder.test.tsx test/quickSend.test.tsx`
- In `web/`: `npx playwright test e2e/chatWindow.spec.ts --project=desktop` (and `tablet`, `mobile`); the bridge flows in `e2e/bridge.spec.ts`.
- Screens: look at the locked chat, the empty waiting chat with `?copied=1`, and a chat with messages, on desktop, tablet and phone, light and dark.
- Mac changes: the shell compiles for macOS; the shortcut itself needs a signed build (spec section 12), so say what was and was not run.

## Review checklist

1. Which requirement numbers does the diff touch? Is each still true, and is the spec updated?
2. Every new or changed interface text is short plain English and is in the spec. Headings are `07` "Interface text".
3. Themes, widths, reduced motion and both directions are `07` "Themes and layout". axe is clean.
4. Every state in spec section 5 and every case in section 10 still behaves; failures show the texts in section 4.
5. Tests added or changed for each changed requirement; the tests table in section 11 is up to date.
6. Security: spec section 8 holds; protocol changes also update `docs/architecture.md`, `docs/threat-model.md` or an ADR.
7. Mac and iPhone: say plainly what was not run on a signed build.
