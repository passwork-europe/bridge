# German (`de`): style and glossary

This page sets the rules for Bridge's German interface text and its glossary of agreed terms, for anyone who translates or reviews it.

Catalogue: `web/src/i18n/messages/de.json`. Source: `en.json`. Standard German for Germany, Austria and Switzerland (ß is used; Swiss readers accept it in software UI, as Apple ships one German).

## Address form: du

One decision for the whole product: **du** (lowercase in UI text, as Apple writes it), never Sie.

Why: the products Bridge's users know in this place all say du in German.

- Apple moved its German UI and site to du (iOS/macOS: „„App“ möchte dir Mitteilungen senden“, „Versuche es erneut.“, apple.com/de: „Entdecke …“, „Hol dir …“).
- Slack's German UI says du („Du hast …“, „Gib deine E-Mail-Adresse ein“). Telegram, WhatsApp and Notion in German say du as well.
- Sie is still common in banking and enterprise software (Microsoft, SAP, Google Workspace), but Bridge is a free open-source tool with a light, direct tone; Sie would read stiff next to Apple's own system dialogs on the Mac and iPhone apps.

> **Note:** `docs/i18n/README.md` lists German as „Sie“. That line predates this decision and should be changed to „du“ by the owner (this file does not touch the README).

Forms: imperative du („Prüfe“, „Versuche es erneut“, „Gib den Code ein“), possessives „dein/deine“, „dir/dich“. „Sie“ capitalised never appears as address; where English uses „they“ for the other person, write „die andere Person“ to avoid any Sie/sie confusion.

## Tone

Short, plain, friendly, exact. No marketing superlatives that the English does not have. Security statements are exact: „Ende-zu-Ende-verschlüsselt“, „Zero-Knowledge“, „nur auf diesem Gerät entschlüsselt“, „niemand kann den Link danach noch öffnen“ — never stronger or weaker than the source.

Errors follow Apple's German: what happened, then what to do. „… konnte nicht … werden. Versuche es erneut.“ The polite „bitte“ only where English has „please“.

„Ask for the link / a new code“ is „Frag nach dem Link“ / „Frag nach einem neuen Code“, never the imperative „Bitte um …“: at the start of a sentence „Bitte“ reads as „please“ and the sentence looks broken.

## Capitalisation

- German grammar decides: nouns capitalised, everything else lowercase. No English title case.
- Buttons and menu items: infinitive, noun first („Link kopieren“, „Bridge löschen“, „Datei herunterladen“, „Chat öffnen“) — the Apple/Microsoft convention.
- Titles and headings: a sentence or noun phrase, no final full stop („Bridge abgelaufen“, „Seite nicht gefunden“).
- Small status lines that are lowercase in English stay lowercase when the German word is not a noun („verbunden“, „entschlüsselt“, „gerade eben“).

## Punctuation and spacing

- Quotation marks: „…“ (German low-high). Names of buttons and settings inside a sentence are quoted: wähle „Stimmt überein“, „Systemeinstellungen“ → „Allgemein“ → „Anmeldeobjekte“.
- Dash: spaced en dash „ – “ where English has an em dash „—“. Screen-reader suffixes keep a leading dash: „– erledigt“.
- Ellipsis: one glyph „…“, with a space before it after a whole word („Wird verbunden …“, „Tasten drücken …“), as Apple's German menus write „Sichern unter …“.
- Apostrophe: typographic ’ („So funktioniert’s“, „Hab’s“).
- Arrows in menu paths: non-breaking spaces around „→“ („Teilen → Code“, „Teilen → In der Nähe“).
- Colon followed by a full sentence starts with a capital letter („Achtung: Der Link enthält …“), per Duden.
- Compounds with English words and abbreviations take a hyphen: „Bridge-Link“, „Bridge-App“, „QR-Code“, „REST-API“, „SSH-Schlüssel“, „CI-Jobs“, „Team-Chat“, „Android-Handy“.

## Numbers and units

- Numbers, dates, times, sizes and percentages come from `Intl` with `de` (1.234,5; 45 %; 2,4 MB). Never write them in the strings.
- Units stay as English writes them where German does the same: KB, MB, MiB, Bytes.
- Short time units with a full stop: „Min.“, „Std.“ („vor 5 Min.“, „1 Std.“). Days are written out: „1 Tag“, „3 Tage“.
- Plural forms (CLDR `de`): `one`, `other`. „von {max} Geräten“ takes the dative plural.

## Glossary

| English | German | Rejected | Why / source |
|---|---|---|---|
| bridge (the one-time object) | die Bridge, Pl. die Bridges | Brücke; Link | „Brücke löschen“ reads literal and odd; the object carries the product's name, as „Snap“ or „Tweet“ stay English in German UI. Not every bridge is a link (chats, channels), so „Link“ is wrong. Gender after „Brücke“. |
| Bridge (the product) | Bridge (no article: „Öffne Bridge“) | – | Brand, not translated. The article tells the object („die Bridge“) from the app („Bridge“). |
| secret | Geheimnis | Secret; Geheimtext | Plain German word; „Secret“ is developer jargon. „Geheimtext“ is cryptographic ciphertext. |
| view / views (one opening of a link) | Aufruf / Aufrufe | Ansicht; Abruf | „Aufrufe“ is the German count of openings (YouTube, Microsoft, Google). „Ansicht“ is a view mode (Apple: Ansicht-Menü). |
| expires in / expiry | Läuft ab in / Ablauf | Verfällt in | Apple and Microsoft German: „läuft ab“, „Ablaufdatum“. |
| time-to-live | Lebensdauer | TTL | Microsoft Terminology: „Gültigkeitsdauer/Lebensdauer (TTL)“; „Lebensdauer“ is shorter and clear. |
| link | der Link | Verknüpfung | „Verknüpfung“ is a shortcut/alias in Windows. Slack, Apple, Google: „Link“. |
| QR code | QR-Code | QR Code | Duden spelling with hyphen; Apple German „QR-Code“. |
| connect code / code | Verbindungscode / Code | Kopplungscode; Kode | Apple German uses „Code“ (Bestätigungscode). „Verbindungscode“ matches the button „Verbinden“. |
| connect (button) | Verbinden | Koppeln | Apple „Verbinden“. „koppeln“ is used for the act of pairing a device in prose („ein Gerät koppeln“), as in Bluetooth on Apple devices. |
| Nearby | In der Nähe | Nearby; Umgebung | Apple German: „Geräte in der Nähe“ (AirDrop, Bluetooth). Quoted as a feature name in prose: „In der Nähe“ zeigt vier Emojis. |
| device | Gerät | – | Apple/Microsoft. |
| chat / secure chat / secret chat | Chat / sicherer Chat / geheimer Chat | Unterhaltung | Telegram German: „Geheimer Chat“; Slack/WhatsApp: „Chat“. |
| room (chat for two) | Raum | Zimmer | Slack/Matrix German „Raum“. |
| channel (receive) | Kanal | Channel | Slack German: „Channel“ is kept by Slack, but here it is a technical channel, not a Slack channel; „Kanal“ is the plain word (Telegram German „Kanal“). |
| recipient | Empfänger | Empfänger:in | Apple Mail/Messages „Empfänger“. Gender colon avoided, as Apple does. |
| guest / host | Gast / Gastgeber | Host | Microsoft Teams/Apple SharePlay German „Gastgeber“; „Host“ would equal English. |
| owner | Eigentümer | Besitzer; Ersteller | Google Drive German „Eigentümer“. |
| you (sender label) | Du | Ich | Follows the du address; English „You“ is second person too. |
| encrypt / decrypt | verschlüsseln / entschlüsseln | chiffrieren | Apple, Microsoft. |
| encrypted data / ciphertext | verschlüsselte Daten (UI); Chiffretext avoided | Chiffrat; Geheimtext | Users understand „verschlüsselte Daten“; the developer page keeps English field names only in code. |
| plaintext / in the clear | Klartext / im Klartext | – | Microsoft Terminology „Klartext“. |
| key | Schlüssel | Key | Apple Schlüsselbund, Microsoft. |
| wrap (a key) | verpacken | wrappen; umhüllen | BSI texts use „Schlüssel verpacken (Key Wrapping)“. |
| zero-knowledge | Zero-Knowledge | Null-Wissen | German security marketing keeps the term (e.g. „Zero-Knowledge-Verschlüsselung“). |
| end-to-end encrypted | Ende-zu-Ende-verschlüsselt | durchgehend verschlüsselt | WhatsApp, Signal, Apple German. |
| post-quantum | Post-Quanten-Verfahren | quantensicher | BSI „Post-Quanten-Kryptografie“; „quantensicher“ would be stronger than the source. |
| download (verb / button) | herunterladen / Herunterladen | Laden; Download | Apple and Google German buttons „Herunterladen“. Diagram arrow keeps the noun „Download“, the app button „App laden“ (App Store idiom). |
| upload | hochladen; noun „Upload“ | raufladen | Microsoft/Google German. |
| share | teilen / Teilen | freigeben | Apple's share sheet is „Teilen“. „Freigabe“ is Microsoft's word for file sharing permissions. |
| copy / copied | kopieren / Kopiert | – | Apple. |
| show / hide | einblenden / ausblenden | zeigen / verstecken | Apple German for revealing and masking content (e.g. „Passwort einblenden“). |
| accept / decline | Annehmen / Ablehnen | Akzeptieren | Apple FaceTime/AirDrop German „Annehmen“, „Ablehnen“. |
| match (emoji compare) | Stimmt überein / Stimmen überein | Passt; Gleich | Apple German for verification codes: „stimmen überein“. |
| open source | Open Source | quelloffen | German tech press and the OSI German pages keep „Open Source“ (noun, capitalised). |
| free | kostenlos | gratis; frei | Apple App Store „Kostenlos“. |
| no signup | ohne Registrierung | ohne Anmeldung | „Anmeldung“ is signing in; signup is „Registrierung“. |
| settings | Einstellungen | – | Apple. |
| appearance | Erscheinungsbild | Darstellung | macOS German „Erscheinungsbild“: Hell, Dunkel, Automatisch. |
| system (theme) | Automatisch | System | macOS German theme choice „Automatisch“; „System“ would equal English. |
| keyboard shortcut | Tastaturkurzbefehl / Kurzbefehl | Tastenkürzel; Shortcut | macOS German „Tastaturkurzbefehle“. |
| System Settings, General, Login Items, Accessibility | Systemeinstellungen, Allgemein, Anmeldeobjekte, Bedienungshilfen | – | macOS 13+ German names. |
| iCloud Private Relay | iCloud Privat-Relay | – | Apple German product name. |
| screen recording / screenshots | Bildschirmaufnahme / Bildschirmfotos | Screenshots | macOS German. |
| Wi-Fi | WLAN | Wi-Fi | Apple German „WLAN“. |
| phone (generic) | Handy | Smartphone; Telefon | Everyday German; Apple's German site says iPhone, so „Handy“ is used only for the generic case. |
| press (a button, in prose) | wählen („wähle „…““) | drücken; tippen; klicken | Neutral across touch and mouse; Apple writes „Tippe“ on iOS and „Klicke“ on macOS, Bridge runs on both. In Mac-only settings text „Klicke“ is used. |
| endpoint | Endpunkt | Endpoint | Microsoft Terminology. |
| token (owner/claim/poll) | Token (das), Eigentümer-/Claim-/Poll-Token | – | API names stay; „Claim“ and „Poll“ match the field names. |
| chunk (file part) | Teil | Chunk; Block | Plain word; field name `chunkBytes` stays in code. |

## Kept identical to English on purpose

`brand.full`, `nav.byPassworkShort` (brand lock-up), `developers.groupBridges` („Bridges“ is the German plural too), `settings.server` („Server“), `shareWording.tabCode` („Code“), `shareWording.tabLink` („Link“), `nearby.deviceOther` („Computer“), and the placeholder-only messages `http.unreachableDetail`, `nearby.deviceBrowser`, `shortcutBlock.chipLabel`.
