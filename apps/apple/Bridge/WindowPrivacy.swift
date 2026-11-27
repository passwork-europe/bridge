// SPDX-License-Identifier: AGPL-3.0-only
import Foundation
import WebKit
#if os(macOS)
import AppKit

/// Whether the Mac window may be seen by screen recording, screen sharing and screenshots. It is hidden by default:
/// `NSWindow.sharingType = .none` makes those show nothing in its place, which also covers a screenshot the person takes
/// of Bridge themselves, so the Settings sheet has a switch.
@MainActor
enum WindowPrivacy {
    private static let key = "hideWindowFromCapture"

    static var hidden: Bool {
        get { UserDefaults.standard.object(forKey: key) as? Bool ?? true }
        set {
            UserDefaults.standard.set(newValue, forKey: key)
            for window in NSApp.windows { apply(to: window) }
        }
    }

    static func apply(to window: NSWindow?) {
        window?.sharingType = hidden ? .none : .readOnly
    }
}

/// The settings sheet's way to it: one message handler (`window.webkit.messageHandlers.bridgeWindow`) that answers the
/// bundled client and nobody else. `{ action: 'state' }` and `{ action: 'set', hide: Bool }` both answer `{ hide: Bool }`.
@MainActor
final class WindowMessages: NSObject, WKScriptMessageHandlerWithReply {
    static let name = "bridgeWindow"

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == AppSchemeHandler.scheme, origin.host == AppSchemeHandler.host,
              let body = message.body as? [String: Any], let action = body["action"] as? String else {
            replyHandler(nil, "refused")
            return
        }
        switch action {
        case "state":
            break
        case "set":
            guard let hide = body["hide"] as? Bool else {
                replyHandler(nil, "refused")
                return
            }
            WindowPrivacy.hidden = hide
        default:
            replyHandler(nil, "refused")
            return
        }
        replyHandler(["hide": WindowPrivacy.hidden], nil)
    }
}
#endif
