// SPDX-License-Identifier: AGPL-3.0-only
import Foundation
import WebKit
#if os(iOS)
import UIKit

/// The feel of a touch, from the page (web/src/lib/haptics.ts): the page names a kind, the system plays its own feedback.
/// Only the five kinds below exist; anything else is ignored, so the page cannot ask for more than a tap.
@MainActor
final class HapticMessages: NSObject, WKScriptMessageHandler {
    static let name = "bridgeHaptic"

    private let selection = UISelectionFeedbackGenerator()
    private let light = UIImpactFeedbackGenerator(style: .light)
    private let medium = UIImpactFeedbackGenerator(style: .medium)
    private let notification = UINotificationFeedbackGenerator()

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == AppSchemeHandler.scheme, origin.host == AppSchemeHandler.host,
              let kind = message.body as? String else { return }
        play(kind)
    }

    func play(_ kind: String) {
        switch kind {
        case "selection": selection.selectionChanged()
        case "light": light.impactOccurred()
        case "medium": medium.impactOccurred()
        case "success": notification.notificationOccurred(.success)
        case "error": notification.notificationOccurred(.error)
        default: break
        }
    }
}

/// The colour the page shows (the person may choose light or dark inside the app): the status bar, the keyboard and the
/// system's own sheets follow it instead of the phone's setting (web/src/theme/useTheme.ts).
@MainActor
final class ThemeMessages: NSObject, WKScriptMessageHandler {
    static let name = "bridgeTheme"

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == AppSchemeHandler.scheme, origin.host == AppSchemeHandler.host,
              let value = message.body as? String else { return }
        let style: UIUserInterfaceStyle
        switch value {
        case "dark": style = .dark
        case "light": style = .light
        default: style = .unspecified
        }
        for scene in UIApplication.shared.connectedScenes {
            guard let windowScene = scene as? UIWindowScene else { continue }
            for window in windowScene.windows { window.overrideUserInterfaceStyle = style }
        }
    }
}
#endif
