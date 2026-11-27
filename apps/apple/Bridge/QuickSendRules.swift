// SPDX-License-Identifier: AGPL-3.0-only
import Foundation

/// The plain rules of the Mac's quick-send shortcut, with nothing of AppKit in them: what makes a shortcut fit to
/// register, and which link the page may hand back for the clipboard.
enum QuickSendRules {
    /// Modifier bits, as the page writes them (web/src/lib/macKeys.ts).
    static let command: UInt32 = 1
    static let option: UInt32 = 2
    static let control: UInt32 = 4
    static let shift: UInt32 = 8

    struct Shortcut: Codable, Equatable {
        var keyCode: UInt32
        var modifiers: UInt32
        /// What the person reads: `⌃⌥B`.
        var label: String
    }

    /// Send a secret: ⌘⌥C.
    static let standard = Shortcut(keyCode: 8, modifiers: command | option, label: "⌘⌥C")
    /// Start a secret chat: ⌘⌥S.
    static let standardChat = Shortcut(keyCode: 1, modifiers: command | option, label: "⌘⌥S")
    /// What the send shortcut was before 0.31.0: ⌃⌥B.
    static let legacy = Shortcut(keyCode: 11, modifiers: control | option, label: "⌃⌥B")

    /// The send shortcut to use, given what was saved: none saved, or the old default left as it was, means the new
    /// default; a shortcut the person chose themselves stays.
    static func sendShortcut(saved: Shortcut?) -> Shortcut {
        guard let saved, isValid(saved), !clash(saved, legacy) else { return standard }
        return saved
    }

    /// True when two shortcuts press the same key, so they cannot both be registered.
    static func clash(_ a: Shortcut, _ b: Shortcut) -> Bool {
        a.keyCode == b.keyCode && a.modifiers == b.modifiers
    }

    /// The virtual key codes of F1…F12 (HIToolbox `kVK_F1`…): the only keys that may stand without ⌘, ⌃ or ⌥.
    private static let functionKeys: Set<UInt32> = [122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111]

    /// A shortcut the system can hold and typing never fires: a known key, only the four modifier bits, and ⌘, ⌃ or ⌥
    /// among them unless it is an F-key.
    static func isValid(_ shortcut: Shortcut) -> Bool {
        guard shortcut.keyCode <= 126, shortcut.modifiers & ~(command | option | control | shift) == 0 else { return false }
        guard !shortcut.label.isEmpty, shortcut.label.count <= 10 else { return false }
        return shortcut.modifiers & (command | option | control) != 0 || functionKeys.contains(shortcut.keyCode)
    }

    /// The link a page hands back, if it is a Bridge link: `https://server/b/<id>#<key>` (plain `http:` only for a server
    /// on this machine). Anything else is not put on the clipboard.
    static func bridgeLink(_ text: String) -> URL? {
        guard text.count <= 2048, let url = URL(string: text), let host = url.host, !host.isEmpty,
              url.user == nil, url.password == nil, url.path.hasPrefix("/b/"), url.path.count > 3,
              let fragment = url.fragment, !fragment.isEmpty else { return nil }
        switch url.scheme {
        case "https": return url
        case "http": return host == "localhost" || host == "127.0.0.1" || host.hasSuffix(".local") ? url : nil
        default: return nil
        }
    }

    /// The link to open a chat the shortcut has just made: the same link with `?copied=1`, which has the page say, inside
    /// the chat, that the link was copied. The key stays in the fragment.
    static func withCopiedMark(_ url: URL) -> URL {
        guard var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return url }
        parts.queryItems = (parts.queryItems ?? []).filter { $0.name != "copied" } + [URLQueryItem(name: "copied", value: "1")]
        return parts.url ?? url
    }

    /// What the success notice says was sent: never any part of a text (a short secret or a passphrase would show on a
    /// shared screen), only its length; for a file its name, cut in the middle if long, and its size.
    struct Summary: Equatable {
        var detail: String
        var meta: String
    }

    static func summary(text: String?, fileName: String?, bytes: Int?) -> Summary {
        if let fileName {
            let name = fileName.count > 32 ? fileName.prefix(18) + "…" + fileName.suffix(11) : Substring(fileName)
            let size = bytes.map { ByteCountFormatter.string(fromByteCount: Int64($0), countStyle: .file) } ?? String(localized: "File", comment: "Notice note: what was sent was a file.")
            return Summary(detail: String(name), meta: size)
        }
        let count = text?.count ?? 0
        return Summary(detail: String(localized: "Text · \(count) characters", comment: "Notice detail after a quick send of a text: only its length is shown, never the text. The placeholder is the number of characters."), meta: "")
    }
}
