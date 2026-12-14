# Apple apps: native strings

This page is for translators and developers of the iPhone, iPad and Mac apps. It lists the app's own native strings and where they live, the rules for writing them in Swift, their wording in each language, how to add a language, and what has not been verified.

Almost everything a person reads in the iPhone, iPad and Mac apps is the web client, translated in `web/src/i18n/messages/<code>.json`. The app itself has a short list of native strings; they live in String Catalogs (Xcode 15+, `LOCALIZATION_PREFERS_STRING_CATALOGS = YES`), in the same ten languages as the web client.

| File | Target | What is in it |
|---|---|---|
| `apps/apple/Bridge/Localizable.xcstrings` | Bridge | Mac menu items (`BridgeApp.swift`: Settings…, Check for Updates…, Send Clipboard to Bridge, Create Secret Chat, Open Last Chat; the menu bar icon's menu, `MenuBarItem.swift`, adds Open Bridge and Quit Bridge), the quick-send notice and its problems (`QuickSend.swift`, `QuickSendHUD.swift`, `QuickSendCapture.swift`, `QuickSendRules.swift`), and the shortcut problems the settings sheet shows as they come from the app |
| `apps/apple/Bridge/InfoPlist.xcstrings` | Bridge | `CFBundleDisplayName` "Bridge by Passwork" (brand, the same in every language) |
| `apps/apple/ShareExtension/Localizable.xcstrings` | BridgeShare | the Share menu sheet: "Opening Bridge…", "Close", its error messages, the "Shared item" file name |
| `apps/apple/ShareExtension/InfoPlist.xcstrings` | BridgeShare | `CFBundleDisplayName` "Bridge" (brand) |

- The project lists all ten languages in `knownRegions`.
- The apps ask for no permission with a usage description (`NS…UsageDescription`); a new one goes into `InfoPlist.xcstrings` of its target.
- The App Store listing is not in the repository.
- Push notification text comes from the server, not from Swift.

## Rules in Swift

- SwiftUI `Text`, `Button` and `Window` literals are localized by themselves (`LocalizedStringKey`).
- A `String` for AppKit or a notice is `String(localized: "…", comment: "…")`, with a comment that says where the text appears and what each placeholder is. One key, one comment: the same English in two places carries the same comment.
- A sentence is one key with placeholders (`"%@ · %@ · opens once, expires in 1 day"`), never glued from pieces. A count is a plural variation in the catalogue (`"Text · %lld characters"`), never `count == 1 ? … : …`.
- English output stays exactly as it was: the English value is the key.
- Brand names (Bridge, Bridge by Passwork, Passwork) and keyboard glyphs (⌘⌥C) are not translated.

## Wording

The same concept reads the same as in the web client of that language (secret chat: 安全聊天, セキュアチャット, 보안 채팅, discussion secrète, chat secreto, सीक्रेट चैट, الدردشة السرية, chat secreto, geheimer Chat; link copied, clipboard, keyboard shortcut and the macOS pane names as in `docs/i18n/<code>.md`). Mac menu items use the system's own words and casing in that language: "Einstellungen …" with the German space before the ellipsis, Apple's Title Case in Brazilian Portuguese menus ("Verificar Atualizações…", "Criar Chat Secreto"), "सेटिंग्ज़…" as macOS Hindi names Settings (the web client writes "सेटिंग").

## Adding a language

1. Add the code to `knownRegions` in `apps/apple/Bridge.xcodeproj/project.pbxproj`.
2. Add a `localizations` entry with `"state" : "translated"` for every key of the four catalogues; a plural key needs every CLDR form of the language.
3. Open the project in Xcode once and build: Xcode checks the catalogues and marks stale or new keys.

## Not verified

- Not compiled and not opened in Xcode (written on Linux). The catalogues are hand-written JSON in Xcode's format and the project file was edited by hand; its structure was checked by a script (it parses, IDs are unique, every reference resolves), not by Xcode.
- Translations were not seen on a device: menu widths, the notice's truncation in German and French, Arabic right-to-left in the notice and the Share sheet.
- Xcode may rewrite the catalogues on the first build (key order, `extractionState`); that is expected.
