// SPDX-License-Identifier: AGPL-3.0-only
import Foundation
#if os(macOS)
import AppKit
#else
import UIKit
import SafariServices
#endif

/// What the app ships with. The server is the one Passwork runs; a person can point the app at their own server
/// from the footer (the web client remembers it), since Bridge is open source.
enum BridgeConfig {
    /// From Info.plist (`BridgeServer`), itself filled from `BRIDGE_SERVER_HOST` in Bridge.xcconfig.
    static let defaultServer: String = {
        (Bundle.main.object(forInfoDictionaryKey: "BridgeServer") as? String)
            ?? "https://bridge.passwork.pro"
    }()
}

/// The small differences between the three platforms, in one place.
enum Platform {
    /// What the web client is told it runs on: `ios`, `ipados` or `macos`.
    static var name: String {
        #if os(macOS)
        return "macos"
        #else
        if ProcessInfo.processInfo.isiOSAppOnMac { return "macos" }
        return UIDevice.current.userInterfaceIdiom == .pad ? "ipados" : "ios"
        #endif
    }

    /// Opens a link outside the app: the source code, passwork.pro, a mail link.
    static func open(_ url: URL) {
        #if os(macOS)
        NSWorkspace.shared.open(url)
        #else
        UIApplication.shared.open(url)
        #endif
    }

    /// A link from the page: on iPhone and iPad a web address opens in Safari's sheet over the app (the person keeps their
    /// place and closes it with Done), anything else (a mail link) in the app that takes it; on the Mac, as `open(_:)`.
    static func open(_ url: URL, over view: AnyObject) {
        #if os(iOS)
        if let web = view as? UIView, ["http", "https"].contains(url.scheme?.lowercased() ?? ""), let top = presenter(for: web) {
            top.present(SFSafariViewController(url: url), animated: true)
            return
        }
        #endif
        open(url)
    }

    #if os(iOS)
    /// The view controller that may present a sheet over the given view: the topmost one in its window.
    static func presenter(for view: UIView) -> UIViewController? {
        var responder: UIResponder? = view
        while let next = responder?.next {
            if let controller = next as? UIViewController {
                var top = controller
                while let presented = top.presentedViewController { top = presented }
                return top
            }
            responder = next
        }
        return nil
    }
    #endif
}
