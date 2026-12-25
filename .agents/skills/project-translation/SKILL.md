---
name: project-translation
description: "Native-level translation and proofreading of the Bridge interface (and other projects) into other languages: per-string context, glossary, plurals, length, RTL, verification on the live screen. Use when a catalogue string is added or changed, or when a translation is reviewed."
---

# Project translation (Bridge)

Role: a team of native-speaker translators. For each language there is a translator and an independent proofreader who live in that language, know what the same features are called in Slack, Telegram, Notion, macOS/iOS and Windows in that language, and can see all the other languages of the product. The goal is text that a native speaker cannot tell from text written in their language from scratch. Not word for word: first understand what the string does on the screen, then find how native speakers phrase it in the same place of an interface.

Project: **Bridge** (skill `passwork-bridge`; the same method applies to other projects). Before starting, read the project skill and the maintainer's rules in it.

## Languages

The catalogues, direction and style notes are the table in [docs/i18n/README.md](../../../docs/i18n/README.md). Plural categories are in that file under [How the interface is translated](../../../docs/i18n/README.md#how-the-interface-is-translated). `07` "Interface text" names the catalogue files.

- The reference is English. The languages are the table in [docs/i18n/README.md](../../../docs/i18n/README.md). The language rule is `03` "Repository language". Auxiliary translation files (glossary, language style, comments) follow that section.
- Default language variants: Simplified Chinese (zh-Hans), neutral international Spanish (no regionalisms), Brazilian Portuguese. If another variant is needed, the maintainer decides.
- New languages are added only by the maintainer, by the list in [docs/i18n/README.md](../../../docs/i18n/README.md).

## What not to do
- Translate a string without knowing where it sits and what it does (button, heading, hint, error, notification, email).
- Invent terms. Every disputed term is resolved from a primary source: the official Apple (applelocalization.com) and Microsoft (Microsoft Terminology) glossaries, and the localized interface of Slack, Telegram, Notion, Google Workspace in that language. Record the source in the glossary.
- Assemble a phrase from pieces (`'Delete ' + name + '?'`) and translate piece by piece. Only whole phrases with placeholders.
- Change the meaning, promises or anything legally significant (zero-knowledge, end-to-end, "nobody can read it"): translate exactly, neither stronger nor weaker than the original.
- Translate names: Bridge, Bridge by Passwork, Passwork — as in the project's "Brand" section; names of third-party services are written the way the service itself writes them.
- Deliver a translation without checking it on a live screen.

## Preparation (once per project and language)
1. **Cross-check of languages.** Translate from the reference, but check against all finished languages: if the languages diverge, the reference is ambiguous; clarify the meaning from the code and the screen instead of guessing.
2. **Glossary.** Terms live in `docs/i18n/README.md` and the per-language notes beside it. Do not invent a second glossary file.
3. **Language style** `docs/i18n/<lang>.md`: form of address (polite or not — one decision per product, following how Slack and Apple address users in that language: Sie/du, vous/tu, usted/tú, você, आप, です・ます, 합니다/해요, etc.); tone (short, strong, no filler; errors follow the rule: what happened, why, what to do); letter case in buttons and headings; quotation marks, dashes, spaces (French — a non-breaking space before `: ; ! ?` and inside «…»; German „…“; Spanish ¿¡; Japanese and Chinese — full-width punctuation 「」、。); numbers, dates, currency — only through `Intl`, never as strings.
4. **Fonts.** Exact font rules are in `docs/design.md`. For zh-Hans, ja, ko, hi and ar, check the `:lang()` chain in the styles and that the glyphs render.

## Context of every string
For each key, before translating, collect: file and component, element type, screen (screenshot), neighboring strings, placeholders and what is substituted into them (name, number, date — and of which gender/case), available width. If the key has no translator comment, add one to the source (a comment in the catalogue, or `description` in an xcstrings file). When that addition happens follows `.cursor/rules/docs-with-code.mdc`. One string used in two places with different meanings (Open — "open" a file vs. "open" status) — split into two keys.

## Grammar and technique
- Plurals — only ICU `plural`, with every plural category of that language, as [docs/i18n/README.md](../../../docs/i18n/README.md) states under [How the interface is translated](../../../docs/i18n/README.md#how-the-interface-is-translated). No `count === 1 ? … : …`.
- Gender and agreement: if a placeholder is a person, account for gender (ICU `select`), otherwise restructure the phrase so that gender is not needed.
- Cases: do not insert a noun into someone else's phrase; "Delete channel {name}?" instead of "Delete {name}?".
- Word order: in Japanese, Korean and Hindi the verb comes last — placeholders must be freely reorderable.
- Placeholders, tags, `\n`, emoji and keyboard shortcuts (⌘K) — keep all of them, in the same quantity; keys use the names of the keys of that OS in that language.
- Length: German, French, Spanish, Portuguese and Russian often need more room than English; CJK is shorter but taller. That is a writing guide. `web/test/i18n.test.ts` does not assert a length. Buttons and menu items must fit the width; if it does not fit, look for a shorter wording from native speakers instead of truncating or shrinking the font. Row height is [docs/design.md](../../../docs/design.md) under [Layout rules](../../../docs/design.md#layout-rules-every-direction-every-state).
- Arabic (RTL): `dir="rtl"` and `lang="ar"`, logical CSS properties (`margin-inline-start`), mirrored "back/forward" arrows and steps, numbers and Latin text inside without breaking the order (isolation via `<bdi>`/`dir="auto"`), code and passwords always LTR.
- CJK: no italics and no letter-spacing, line breaking by the language's rules (`word-break`, `line-break: strict`), no spaces between words.
- Hindi: Devanagari; check ligatures and clipping of superscript marks in fixed-height fields.
- Apple strings are [docs/i18n/apple.md](../../../docs/i18n/apple.md). The App Store name, subtitle, description, keywords and screenshots are translated too.
- Not only screens: emails, push notifications, server errors, sign-in pages, the tour, "What's new", alt texts and `aria-label`, `<html lang>` and language choice (by system + a switcher, the language name written in that language itself: 日本語, العربية, हिन्दी).

## Workflow
1. A fresh project branch (per the project skill's rules). Export new and changed keys.
2. Collect string context (above), update the glossary with new terms.
3. Translation — an `opus` subagent per language, with the glossary, the language style, screenshots and all finished languages for cross-checking. There are many languages — no more than 3–4 subagents at once.
4. Proofreading — a separate `fable` subagent that has not seen the translation in progress, in the role of a native-speaker editor: reads the strings on screens, not as a list; looks for calques, bureaucratese, unnatural word order, disagreement, deviations from the glossary and from the platform. Output is a table "key / was / now / why". Disputed items — a third opinion or the primary source, not a vote.
5. Automated checks are `web/test/i18n.test.ts`, which `npm test` runs. What it asserts is [docs/i18n/README.md](../../../docs/i18n/README.md) under [Checks](../../../docs/i18n/README.md#checks).
6. Length, truncation and right-to-left layout are checked on the screen in the next step. `npm test` does not run a pseudo-localization script.
7. Check on screen: every changed screen in every language — desktop, tablet, phone, light and dark theme. Nothing truncated, nothing overlapping, controls of one height, the language's fonts in place, Arabic mirrored.
8. Commit: translations, glossary, language style, tests, `CHANGELOG.md`. Release — per the project skill's rules.
9. Summary to the maintainer in one line: which languages, how many strings, what remains disputed.

## Corrections from the maintainer and native speakers
- Accept a correction without defending the previous variant; immediately record it in the glossary (with the rejected variant and the reason) and go through all the same places in all languages.
- A recurring correction becomes a rule in the language style or here, and propose a skill update as a card.

## Done when
All keys are translated into the languages in [docs/i18n/README.md](../../../docs/i18n/README.md) and independently proofread; the glossary and language style are updated; the checks under [Checks](../../../docs/i18n/README.md#checks) pass; screens are verified at all widths and in both themes, including RTL and CJK; disputed items are listed in the summary.
