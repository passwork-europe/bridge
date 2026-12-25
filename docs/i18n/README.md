# Translations

This page is for translators and for contributors who add or change interface text. It lists Bridge's languages, explains how the interface is translated in code and catalogues, and names the checks that run on every translation.

Bridge speaks ten languages. English is the source; the other nine are translations written to each language's style file and glossary and not yet read by a native speaker: corrections from native speakers are welcome (see the glossary and each language's style file in this folder).

Style files and glossaries: [Arabic](ar.md), [Chinese (Simplified)](zh-Hans.md), [French](fr.md), [German](de.md), [Hindi](hi.md), [Japanese](ja.md), [Korean](ko.md), [Portuguese (Brazil)](pt-BR.md), [Spanish](es.md). The native strings of the Apple apps are described in [Apple apps: native strings](apple.md).

| Language | Code | Direction | Note |
|---|---|---|---|
| English | `en` | LTR | the source |
| Chinese (Simplified) | `zh-Hans` | LTR | system fonts of the language |
| Japanese | `ja` | LTR | polite です・ます |
| Korean | `ko` | LTR | polite 해요/합니다 |
| French | `fr` | LTR | vous |
| Spanish | `es` | LTR | neutral international Spanish, tú as Apple does |
| Hindi | `hi` | LTR | Devanagari, Latin digits |
| Arabic | `ar` | **RTL** | Modern Standard, Latin digits |
| Portuguese (Brazil) | `pt-BR` | LTR | você |
| German | `de` | LTR | du, as Apple and Slack |

New languages are added by the project owner only. Adding one means:

- a row in this table;
- a row in `web/src/i18n/locales.ts`;
- a catalogue in `web/src/i18n/messages/<code>.json`;
- a style file `docs/i18n/<code>.md`;
- the Apple strings (see [Apple apps: native strings](apple.md#adding-a-language)).

## How the interface is translated

- Messages live in `web/src/i18n/messages/<code>.json`, flat `"area.name": "text"`. `en.json` is the source; a key a translation lacks reads in English.
- Code asks for text with `t('area.name', { n })` (`web/src/i18n/index.tsx`). A component that renders text calls `const t = useT();` (or `useT();`) at the top so it renders again when the language changes. `t()` is never called at module load: constants of text are functions or keys resolved at render.
- Syntax is a subset of ICU MessageFormat: `{name}`, `{n, number}`, `{n, plural, one {# file} other {# files}}` (`=0` exact cases, `#` is the number). Every plural form of the language is written (CLDR: Arabic zero/one/two/few/many/other, French and Spanish and Portuguese one/many/other, Russian-like forms none here). Never `count === 1 ? … : …` in code.
- A sentence is one message with placeholders; it is never built from pieces. Links and emphasis inside a sentence are tags: `"Read <link>how it works</link>."` with `tr('key', { link: (children) => <a …>{children}</a> })`.
- A line break written into a message is the tag `<br></br>`. In a language written with spaces the break has a space before it (`"… joins the bridge — <br></br>no long link to retype."`); in Japanese and Chinese, which are written without spaces, it has none. A layout may leave the break undrawn (the wide layout does not draw a phone's break, and a short frame draws the lead of "Enter the code" as one paragraph: `docs/specs/app-frame.md`, FRAME-FIT-02), and the words on its two sides must not run together then.
- Not translated: brand names (Bridge, Bridge by Passwork, Passwork), code samples, API paths, file extensions, keyboard glyphs, test ids. Numbers, dates and sizes go through `Intl` with the current locale, not strings.
- Right-to-left: `<html dir>` follows the language. CSS follows [docs/design.md](../design.md) under [Layout rules](../design.md#layout-rules-every-direction-every-state). A code, a password, a link and a number stay left-to-right (`dir="ltr"` or `<bdi>`).
- The text of a message never holds a bidirectional mark or a zero-width character (`npm run check` refuses them); use `<bdi>` in the markup instead.
- Every message needs a short comment for the translator in `docs/i18n/context.json` (`key` → where it stands and what the placeholders are) when the English alone is ambiguous.
- The picker names each language in itself (日本語, العربية, हिन्दी). The choice is kept in `localStorage` (`bridge.locale`); without a choice the browser's list of languages decides, then English.

## Checks

`web/test/i18n.test.ts` (part of `npm test`) checks that:

- every catalogue has exactly the keys of `en.json`;
- every message parses;
- placeholders, plural arguments and tags match the English;
- every plural carries the forms its language needs;
- a written line break has a space before it in a language written with spaces and none in Japanese and Chinese;
- no message is identical to English unless it is listed in `untranslated.json`.
