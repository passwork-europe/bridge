# 06 — Definition of Done

## Scope

A change is done when every applicable box is ticked. Applicable is decided by the team lead, not by the implementer. A box that cannot be ticked is named in the pull request. This spec owns the gate. It quotes commands so the gate can be checked; the command list is `05` "Commands".

**Starting work.** See `.cursor/rules/diagnose-before-acting.mdc`.

## Always

- [ ] `npm run check` succeeds. Where that command runs is `13` "What a push does".
- [ ] Interface changes also run `npm run e2e -w web` after `npm run build`.
- [ ] Every acceptance criterion is implemented, or the gap is named in the pull request.
- [ ] The pull request names the specification it implements.
- [ ] Repository language matches `03` "Repository language".
- [ ] No tool attribution in commits. See `.cursor/rules/no-tool-attribution.mdc`.
- [ ] Specs and skills that the change made stale were updated in the same change. See `.cursor/rules/docs-with-code.mdc`.
- [ ] `main` was not modified without an explicit yes. See `.cursor/rules/confirm-main-edits.mdc`.

```bash
npm run check
npm run build
npm run e2e -w web
```

## Architecture

- [ ] The change sits where `02` "Where a change goes" says.
- [ ] No new dependency without an ADR in `docs/decisions/` and the architect's sign-off.

## Interface, API, data, CLI

- [ ] Interface text follows `07` "Interface text".
- [ ] An HTTP change follows `08` "Changing the contract".
- [ ] A storage change follows `09` "Engines" and [docs/specs/storage.md](storage.md).
- [ ] A CLI change follows `10` "Commands".

## Security

- [ ] No new secret in the repository. See `04` "Secrets".
- [ ] A trigger in `04` "Review trigger" was re-read when it applied.

## Tests

A new behaviour has a test in the same change, as the tester skill requires. A bug gets a test that failed on the old code first. When there is nothing to test with, the pull request says so in one line and points at what covers it instead.

## Known defects

Do not close or worsen an item in `docs/specs/known-defects.md` by accident. A fixed item is deleted there.

## Shipping

- [ ] `main` was not pushed unless the user asked. See `.cursor/rules/confirm-main-edits.mdc`.
- [ ] Rollback of the public site is a later `server/` tag, as `13` "What a push does" describes. The company host's rollback is the private runbook, not this spec.
