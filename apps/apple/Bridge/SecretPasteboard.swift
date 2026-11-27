// SPDX-License-Identifier: AGPL-3.0-only
import Foundation
import WebKit
#if os(macOS)
import AppKit
#else
import UIKit
import UniformTypeIdentifiers
#endif

/// The clipboard, for what is secret: a copied password, a note, a link that holds a key. Whatever Bridge puts there
/// is marked so that clipboard managers and other devices leave it alone, and it does not stay: after `lifetime` the
/// clipboard is emptied, unless something else has been copied since.
@MainActor
enum SecretPasteboard {
    /// How long a secret may stay on the clipboard, in seconds.
    nonisolated static let lifetime: TimeInterval = 90

    #if os(macOS)
    private static var pending: DispatchWorkItem?

    /// `org.nspasteboard.ConcealedType` and `TransientType`: the convention that password managers use, honoured by
    /// clipboard managers (they do not keep, show or sync what carries them).
    static let concealed = NSPasteboard.PasteboardType("org.nspasteboard.ConcealedType")
    static let transient = NSPasteboard.PasteboardType("org.nspasteboard.TransientType")

    static func copy(_ text: String, lifetime: TimeInterval = SecretPasteboard.lifetime, board: NSPasteboard = .general) {
        board.declareTypes([.string, concealed, transient], owner: nil)
        board.setString(text, forType: .string)
        board.setString("", forType: concealed)
        board.setString("", forType: transient)
        // the clipboard is cleared only if it still holds this copy: a count that moved means the person copied something else
        let count = board.changeCount
        pending?.cancel()
        let clear = DispatchWorkItem { [board] in
            if board.changeCount == count { board.clearContents() }
        }
        pending = clear
        DispatchQueue.main.asyncAfter(deadline: .now() + lifetime, execute: clear)
    }
    #else
    /// iPhone and iPad: kept on this device (not offered to Universal Clipboard, so no other device of the person's gets
    /// it) and gone from the clipboard by itself after `lifetime`.
    static func copy(_ text: String, lifetime: TimeInterval = SecretPasteboard.lifetime) {
        UIPasteboard.general.setItems(
            [[UTType.plainText.identifier: text]],
            options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(lifetime)]
        )
    }
    #endif
}

/// The page's way to that clipboard: one message handler (`window.webkit.messageHandlers.bridgeCopy`) that answers the
/// bundled client and nobody else. The page calls it, in the app, instead of the browser's own clipboard.
@MainActor
final class CopyMessages: NSObject, WKScriptMessageHandlerWithReply {
    static let name = "bridgeCopy"
    /// What the page may ask to be copied: more than any text or link Bridge makes.
    private static let longest = 1_000_000

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == AppSchemeHandler.scheme, origin.host == AppSchemeHandler.host,
              let body = message.body as? [String: Any], let text = body["text"] as? String,
              !text.isEmpty, text.utf8.count <= Self.longest else {
            replyHandler(nil, "refused")
            return
        }
        SecretPasteboard.copy(text)
        replyHandler(true, nil)
    }
}
