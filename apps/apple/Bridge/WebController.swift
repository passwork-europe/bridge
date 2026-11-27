// SPDX-License-Identifier: AGPL-3.0-only
import Foundation
import os
import WebKit
#if os(iOS)
import SafariServices
#endif
#if os(macOS)
import AppKit
#else
import UIKit
#endif

/// The one web view of the app and everything around it: the bundled client on its own origin, the note that tells
/// the client it runs in the app, links that leave the app, received files, the file picker on the Mac and links
/// into the app (`https://server/b/…`) when iOS or macOS hands one over.
@MainActor
final class WebController: NSObject, ObservableObject {
    private static let log = Logger(subsystem: "com.passwork.bridge", category: "share")
    let webView: WKWebView
    private let saver = FileSaver()
    // what the Mac's Share menu sent, until the page has fetched it (open(shared:))
    private let inbox = ShareInbox()
    // what the page asks to be copied (SecretPasteboard.swift): marked, kept off other devices, gone after a while
    private let copyMessages = CopyMessages()
    private let locationMessages = LocationMessages()
    // the key of an offline chat copy lives in the Keychain (KeychainMessages.swift)
    private let keychainMessages = KeychainMessages()
    #if os(iOS)
    // the feel of a touch and the colour the person chose inside the app (Haptics.swift)
    private let hapticMessages = HapticMessages()
    private let themeMessages = ThemeMessages()
    // the camera of the Scan tab (ScanMessages.swift)
    private let scanMessages = ScanMessages()
    #endif
    #if os(macOS)
    // the settings sheet's switch for hiding the window from screen recording (WindowPrivacy.swift)
    private let windowMessages = WindowMessages()
    // the Mac's global send shortcut (QuickSend.swift); a request that came while the page was loading waits here
    private let quickMessages = QuickSendMessages()
    private(set) var quickSend: QuickSend?
    private var menuBar: MenuBarItem?
    private var queuedQuickSends: [[String: String]] = []
    #endif

    override init() {
        let configuration = WKWebViewConfiguration()
        let root = Bundle.main.url(forResource: "web", withExtension: nil)
        configuration.setURLSchemeHandler(AppSchemeHandler(files: root.map { WebFiles(root: $0) }, inbox: inbox), forURLScheme: AppSchemeHandler.scheme)
        // the note the client reads before it starts (web/src/lib/app.ts): where it runs and which server it ships with
        configuration.userContentController.addUserScript(WKUserScript(source: Self.shellNote, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        configuration.userContentController.addScriptMessageHandler(copyMessages, contentWorld: .page, name: CopyMessages.name)
        configuration.userContentController.addScriptMessageHandler(locationMessages, contentWorld: .page, name: LocationMessages.name)
        configuration.userContentController.addScriptMessageHandler(keychainMessages, contentWorld: .page, name: KeychainMessages.name)
        #if os(iOS)
        configuration.allowsInlineMediaPlayback = true
        configuration.userContentController.add(hapticMessages, name: HapticMessages.name)
        configuration.userContentController.add(themeMessages, name: ThemeMessages.name)
        configuration.userContentController.addScriptMessageHandler(scanMessages, contentWorld: .page, name: ScanMessages.name)
        #else
        configuration.userContentController.addScriptMessageHandler(quickMessages, contentWorld: .page, name: QuickSendMessages.name)
        configuration.userContentController.addScriptMessageHandler(windowMessages, contentWorld: .page, name: WindowMessages.name)
        #endif
        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init()
        webView.navigationDelegate = self
        webView.uiDelegate = self
        #if os(iOS)
        // the page lays itself out under the status bar and the home indicator (its own safe-area rules)
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        // a screen whose content fits stays still: no rubber band unless there is something to scroll to
        webView.scrollView.alwaysBounceVertical = false
        webView.scrollView.alwaysBounceHorizontal = false
        // the app is never scrolled as a page: the page keeps its own scroll areas (web/src/lib/appViewport.ts), and when the
        // keyboard opens the web view must not pan itself to the field and push the screen under the status bar
        webView.scrollView.isScrollEnabled = false
        webView.scrollView.bounces = false
        webView.scrollView.delegate = self
        // no pinch and no press-and-hold preview: the app is not a page
        webView.scrollView.pinchGestureRecognizer?.isEnabled = false
        webView.allowsLinkPreview = false
        // nothing is shown until the client has drawn its first screen: no empty frame between the launch screen and the page
        webView.alpha = 0
        webView.isOpaque = false
        webView.backgroundColor = UIColor(named: "PageBackground")
        webView.scrollView.backgroundColor = webView.backgroundColor
        #else
        webView.underPageBackgroundColor = NSColor(named: "PageBackground") ?? .windowBackgroundColor
        #endif
        #if DEBUG
        if #available(iOS 16.4, macOS 13.3, *) {
            webView.isInspectable = true
        }
        #endif
        if let home = URL(string: AppSchemeHandler.origin + "/") {
            webView.load(URLRequest(url: home))
        }
        // the device token, when the person allows notifications: now if Apple already issued it, else when it comes
        if let token = Notifications.shared.token {
            give(pushToken: token.hex, env: token.env)
        }
        Notifications.shared.onToken = { [weak self] hex, env in
            self?.give(pushToken: hex, env: env)
        }
        #if os(macOS)
        // a share link reaches the app even when no window is showing (the window is only hidden, not closed)
        AppDelegate.openShare = { [weak self] url in self?.open(shared: url) }
        let quick = QuickSend(inbox: inbox)
        quick.deliver = { [weak self] note in self?.hand(quick: note) }
        quick.openChat = { [weak self] url in self?.show(chat: url) }
        quickMessages.quickSend = quick
        quickSend = quick
        quick.start()
        // the icon in the menu bar, if the person wants it
        let bar = MenuBarItem()
        bar.sendClipboard = { [weak quick] in quick?.press(copySelection: false) }
        bar.createChat = { [weak quick] in quick?.pressChat() }
        bar.openLastChat = { [weak quick] in quick?.openLastChat() }
        bar.openWindow = { AppDelegate.showWindow() }
        bar.openSettings = { [weak self] in
            AppDelegate.showWindow()
            self?.openSettings()
        }
        bar.drop = { [weak quick] urls in quick?.send(dropped: urls) }
        quick.applyMenuBar = { [weak bar] on in bar?.setShown(on) }
        bar.setShown(quick.menuBarShown)
        menuBar = bar
        // a share the page never fetched does not outlive the app
        NotificationCenter.default.addObserver(forName: NSApplication.willTerminateNotification, object: nil, queue: .main) { [weak self] _ in
            self?.inbox.discardAll()
        }
        #endif
    }

    #if os(macOS)
    /// Brings the window up (it may be hidden) on a chat the shortcut made: the link's key stays in the fragment.
    private func show(chat url: URL) {
        NSApp.activate(ignoringOtherApps: true)
        if let window = NSApp.windows.first(where: { $0.delegate is HideOnClose }) { window.makeKeyAndOrderFront(nil) }
        open(link: url)
    }
    #endif

    /// Puts the device token on the page's note — for this page now and for every page loaded later — and tells
    /// the page it is there (web/src/lib/useAppPush.ts).
    private func give(pushToken hex: String, env: String) {
        guard hex.allSatisfy(\.isHexDigit), env == "sandbox" || env == "production" else { return }
        let script = "window.bridgeApp = Object.assign(window.bridgeApp || {}, { push: { token: '\(hex)', env: '\(env)' } });"
        webView.configuration.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        webView.evaluateJavaScript(script + " window.dispatchEvent(new Event('bridge:push'));", completionHandler: nil)
    }

    /// Opens a Bridge link in the app: a universal link (`https://server/b/<id>#<key>`, `/connect`) becomes the same
    /// path on the bundled client. The key stays in the fragment, as on the web.
    func open(link url: URL) {
        var components = URLComponents()
        components.scheme = AppSchemeHandler.scheme
        components.host = AppSchemeHandler.host
        components.path = url.path.isEmpty ? "/" : url.path
        components.query = url.query
        components.fragment = url.fragment
        guard let target = components.url else { return }
        webView.load(URLRequest(url: target))
    }

    /// Takes what the Mac's Share menu sent (`bridge-share://open?id=…`, Shared/ShareStaging.swift) and sends it at once:
    /// sealed on this Mac with the Create button's defaults, the link on the clipboard, a short notice, no window
    /// (QuickSend.send(shared:id:)). The same path as the global shortcut.
    func open(shared url: URL) {
        guard let id = ShareStaging.id(in: url) else {
            Self.log.error("share link without a valid id")
            return
        }
        guard let manifest = inbox.accept(id: id) else {
            // taken already (the link came twice: SwiftUI and the app delegate both hear it), or nothing staged under it
            Self.log.info("share link: nothing to take")
            return
        }
        Self.log.info("share link accepted, file: \(manifest.fileName != nil, privacy: .public)")
        #if os(macOS)
        quickSend?.send(shared: manifest, id: id)
        #else
        if manifest.fileName != nil { inbox.served(id: id) }
        #endif
    }

    #if os(iOS)
    /// The page is there (or never will be): show the web view, with a short fade.
    private func reveal() {
        guard webView.alpha < 1 else { return }
        UIView.animate(withDuration: 0.2) { self.webView.alpha = 1 }
    }
    #endif

    /// Tells the page that the screen is about to be seen by something it should not be shown to (the app switcher, a screen
    /// recording): a secret it is showing goes back to dots (web/src/hooks/useAutoHide.ts).
    func hideSecrets() {
        webView.evaluateJavaScript("window.dispatchEvent(new Event('bridge:hide'))", completionHandler: nil)
    }

    /// Opens the settings sheet in the page (web/src/components/AppSettings.tsx), from the Mac's Settings… menu item.
    func openSettings() {
        webView.evaluateJavaScript("window.dispatchEvent(new Event('bridge:settings'))", completionHandler: nil)
    }

    #if os(macOS)
    /// Gives the page what the send shortcut took (`window.bridgeApp.quickSend`, web/src/lib/quickSend.ts). A page that
    /// is still loading gets it when it has loaded; it reads a note left earlier when it starts.
    private func hand(quick note: [String: String]) {
        guard !webView.isLoading, webView.url != nil else {
            queuedQuickSends.append(note)
            return
        }
        guard let json = try? JSONSerialization.data(withJSONObject: note, options: [.fragmentsAllowed]) else { return }
        // the text goes in as a JSON literal, never spliced into code as a string of its own
        let script = "window.bridgeApp = Object.assign(window.bridgeApp || {}, { quickSend: \(String(decoding: json, as: UTF8.self)) }); window.dispatchEvent(new Event('bridge:quicksend'));"
        webView.evaluateJavaScript(script) { [weak self] _, error in
            if let error { self?.quickSend?.handoffFailed(error.localizedDescription) }
        }
    }
    #endif

    private struct ShellNote: Encodable {
        let platform: String
        let server: String
        let testFlight: Bool
    }

    /// A build installed from TestFlight carries a sandbox receipt; the App Store's builds and a notarized file do not. The offline
    /// chat copy is offered only here for now (docs/specs/secret-chat.md, CHAT-OF-13).
    private static var isTestFlight: Bool {
        #if os(iOS)
        return Bundle.main.appStoreReceiptURL?.lastPathComponent == "sandboxReceipt"
        #else
        // the Mac's Keychain needs an entitlement the app does not have yet (CHAT-OF-12): no offline copy there
        return false
        #endif
    }

    private static var shellNote: String {
        let note = ShellNote(platform: Platform.name, server: BridgeConfig.defaultServer, testFlight: isTestFlight)
        let json = (try? JSONEncoder().encode(note)).map { String(decoding: $0, as: UTF8.self) } ?? "{}"
        return "window.bridgeApp = \(json);"
    }
}

extension WebController: WKNavigationDelegate {
    /// What a failed load was, in the system log (Console.app, process Bridge): the error's domain and code, for a person who
    /// sees “We could not reach the bridge” and a developer who has to say why (an NSURLError code names offline, DNS, TLS, blocked).
    nonisolated static func logFailure(_ step: String, _ error: Error) {
        let ns = error as NSError
        Logger(subsystem: "com.passwork.bridge", category: "web").error("\(step, privacy: .public): \(ns.domain, privacy: .public) \(ns.code, privacy: .public) \(ns.localizedDescription, privacy: .public)")
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        #if os(macOS)
        // a request in flight dies with the page it was handed to, and a note waiting for a page is stale by now
        queuedQuickSends = []
        quickSend?.pageLost()
        #endif
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        Self.logFailure("didFail", error)
        #if os(iOS)
        // a navigation that was replaced by another (a link handed over at launch) is not a failure: the next one reveals
        if (error as NSError).code != NSURLErrorCancelled { reveal() }
        #endif
        #if os(macOS)
        queuedQuickSends = []
        quickSend?.pageLost()
        #endif
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        Self.logFailure("didFailProvisionalNavigation", error)
        #if os(iOS)
        // a navigation that was replaced by another (a link handed over at launch) is not a failure: the next one reveals
        if (error as NSError).code != NSURLErrorCancelled { reveal() }
        #endif
        #if os(macOS)
        queuedQuickSends = []
        quickSend?.pageLost()
        #endif
    }

    #if os(iOS)
    /// The web content process died (memory): load the page again, and never leave the screen invisible.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        reveal()
        webView.reload()
    }
    #endif

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        #if os(iOS)
        reveal()
        #endif
        #if os(macOS)
        let waiting = queuedQuickSends
        queuedQuickSends = []
        for note in waiting { hand(quick: note) }
        #endif
    }

    /// Hosts the page may frame for the shared place's map (exactly the ones `frame-src` names in AppSchemeHandler; nothing nested deeper is let in).
    nonisolated static func isMapFrame(_ url: URL) -> Bool {
        guard url.scheme?.lowercased() == "https", let host = url.host?.lowercased() else { return false }
        return ["www.google.com", "google.com", "yandex.com", "yandex.ru"].contains(host)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, preferences: WKWebpagePreferences, decisionHandler: @escaping (WKNavigationActionPolicy, WKWebpagePreferences) -> Void) {
        // a received file: the client offers it as a download (an anchor with `download`), and the app takes it from here
        if navigationAction.shouldPerformDownload {
            decisionHandler(.download, preferences)
            return
        }
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel, preferences)
            return
        }
        // the shared place's map is an embedded frame of the page: its own loads (the map host, a redirect to its regional host)
        // stay in that frame; only a link from the main frame or a new window leaves the app
        if navigationAction.targetFrame?.isMainFrame == false, Self.isMapFrame(url) {
            decisionHandler(.allow, preferences)
            return
        }
        switch url.scheme ?? "" {
        case AppSchemeHandler.scheme, "about", "blob":
            decisionHandler(.allow, preferences)
        default:
            // the source code, passwork.pro, a mail link: outside the app, in the browser or the app that takes it;
            // on iPhone and iPad a web page opens in a sheet over the app, so the person stays in it
            Platform.open(url, over: webView)
            decisionHandler(.cancel, preferences)
        }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }
}

extension WebController: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        saver.chooseDestination(for: download, suggestedFilename: suggestedFilename, over: webView, completion: completionHandler)
    }

    func downloadDidFinish(_ download: WKDownload) {
        saver.finished(download, over: webView)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        saver.failed(download)
    }
}

extension WebController: WKUIDelegate {
    /// A link that asks for a new window (`target="_blank"`) opens outside the app; the app keeps one window.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            Platform.open(url, over: webView)
        }
        return nil
    }

    #if os(macOS)
    /// The file field on the Mac: the web view has no picker of its own there.
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        let finish: (NSApplication.ModalResponse) -> Void = { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
        if let window = webView.window {
            panel.beginSheetModal(for: window, completionHandler: finish)
        } else {
            finish(panel.runModal())
        }
    }
    #endif
}

#if os(iOS)
extension WebController: UIScrollViewDelegate {
    /// The web view's own scroll position stays at the origin, whatever iOS does to reveal a field.
    func scrollViewDidScroll(_ scrollView: UIScrollView) {
        if scrollView.contentOffset != .zero {
            scrollView.contentOffset = .zero
        }
    }
}
#endif
