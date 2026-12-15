// SPDX-License-Identifier: AGPL-3.0-only
#if os(macOS)
import AppKit
import ApplicationServices
import os
import ServiceManagement
import WebKit

/// Send to Bridge from anywhere on the Mac. A global shortcut (⌘⌥C to begin with, the person's to change in Settings)
/// takes what is selected in the app in front, else what was copied last, or the file picked in Finder, and has the
/// page seal it here on this device with the Create button's defaults (one day, one view). The link comes back to the
/// shell, which puts it on the clipboard and says so in a small notice.
///
/// Where the secret goes: from the app in front through the clipboard into memory, then into the page's note
/// (`window.bridgeApp.quickSend`, once; a file is copied to the app group's folder and served to the page once, as the
/// Share menu's is). It is not logged, not written anywhere else and shown in the notice only as a file name or a length (QuickSendRules.summary). The clipboard ends up
/// holding the link, and the link, whose fragment is the key, is the one thing the notice never shows.
///
/// A second global shortcut (⌘⌥S to begin with) opens a private chat the same way: the page makes the chat bridge
/// (one day, two devices), the link goes to the clipboard, the window comes up on that chat and the notice says so. The notice, and the
/// menu's Open Last Chat, bring the chat up in the window again; the link is kept in memory for that and nowhere else.
@MainActor
final class QuickSend {
    /// How the page hears of a request: the note to leave on `window.bridgeApp.quickSend` (WebController).
    var deliver: (([String: String]) -> Void)?
    /// Brings the window up on a link (WebController): the notice of a new chat and the menu's Open Last Chat.
    var openChat: ((URL) -> Void)?

    private let inbox: ShareInbox
    private let notice = QuickSendHUD()
    /// Steps of a request, never its content: what to read with `log show --predicate 'subsystem == "com.passwork.bridge"'`
    /// when a send does not end.
    private static let log = Logger(subsystem: "com.passwork.bridge", category: "quicksend")
    /// Keeps the app out of App Nap, and its hidden window's page running, while a request is in flight.
    private var activity: NSObjectProtocol?
    private var hotKey: HotKey?
    private var chatHotKey: HotKey?
    private var enabled: Bool
    private var shortcut: QuickSendRules.Shortcut
    private var chatEnabled: Bool
    private var chatShortcut: QuickSendRules.Shortcut
    /// Which shortcut the problem is about.
    private var problemTarget = Target.send
    /// The link of the chat made last, in memory only (it holds the key); Open Last Chat uses it.
    private var lastChat: URL?
    private var problem: String?
    private var active: Active?
    // the settings sheet is recording a new shortcut: the old one does nothing meanwhile
    private var recording = false
    /// The icon in the menu bar: on unless the person turned it off (Settings → Show icon in the menu bar).
    /// With no Dock icon the menu bar icon is the only way in, so it is on whatever it was set to.
    private(set) var menuBarShown = (UserDefaults.standard.object(forKey: "menuBar.shown") as? Bool ?? true) || !QuickSend.storedDockShown
    /// Puts the icon in the bar or takes it out (WebController).
    var applyMenuBar: ((Bool) -> Void)?
    /// Bridge's icon in the Dock: on unless the person turned it off (Settings → Show Bridge in the Dock).
    private(set) var dockShown = QuickSend.storedDockShown
    /// What the person chose for the Dock, read before the app has finished launching (AppDelegate).
    static var storedDockShown: Bool { UserDefaults.standard.object(forKey: "dock.shown") as? Bool ?? true }
    /// Puts the icon in the Dock or takes it out (the app's activation policy: without it Bridge is a menu bar app).
    static func applyDock(_ on: Bool) {
        NSApp.setActivationPolicy(on ? .regular : .accessory)
    }

    private enum Target: String {
        case send, chat
    }

    private struct Active {
        var chat = false
        var request: String?
        var fileID: String?
        var source: QuickSendCapture.Source
        var summary = QuickSendRules.Summary(detail: "", meta: "")
        var progress: DispatchWorkItem?
        var timeout: DispatchWorkItem?
    }

    private enum Key {
        static let enabled = "quickSend.enabled"
        static let shortcut = "quickSend.shortcut"
        static let chatEnabled = "quickSend.chat.enabled"
        static let chatShortcut = "quickSend.chat.shortcut"
    }

    /// A request the page never answers (the upload hung) is given up after this long: a text is sealed in well under a
    /// second, a file of up to 100 MB may take minutes.
    private static let giveUpAfterText: TimeInterval = 25
    private static let giveUpAfterFile: TimeInterval = 300

    init(inbox: ShareInbox) {
        self.inbox = inbox
        let defaults = UserDefaults.standard
        enabled = defaults.object(forKey: Key.enabled) as? Bool ?? true
        // the old default (⌃⌥B) moves to the new one; a shortcut the person chose stays
        let send = QuickSendRules.sendShortcut(saved: Self.saved(Key.shortcut))
        shortcut = send
        chatEnabled = defaults.object(forKey: Key.chatEnabled) as? Bool ?? true
        let savedChat = Self.saved(Key.chatShortcut)
        // a chat shortcut that clashes with the send one (the person chose ⌘⌥S for it) gives way to the default
        chatShortcut = savedChat.flatMap { QuickSendRules.isValid($0) && !QuickSendRules.clash($0, send) ? $0 : nil } ?? QuickSendRules.standardChat
        if QuickSendRules.clash(chatShortcut, send) { chatEnabled = false }
    }

    private static func saved(_ key: String) -> QuickSendRules.Shortcut? {
        UserDefaults.standard.data(forKey: key).flatMap { try? JSONDecoder().decode(QuickSendRules.Shortcut.self, from: $0) }
    }

    /// Registers the shortcut, if it is on. Called once the app is up.
    func start() {
        hotKey = HotKey(id: 1) { [weak self] in self?.press(copySelection: true) }
        chatHotKey = HotKey(id: 2) { [weak self] in self?.pressChat() }
        if enabled, !(hotKey?.register(shortcut) ?? false) {
            problem = String(localized: "Bridge could not register \(shortcut.label). Choose another shortcut.", comment: "Quick send settings error. The placeholder is a Mac keyboard shortcut such as ⌘⌥C.")
            problemTarget = .send
        }
        if chatEnabled, !(chatHotKey?.register(chatShortcut) ?? false) {
            problem = String(localized: "Bridge could not register \(chatShortcut.label). Choose another shortcut.", comment: "Quick send settings error. The placeholder is a Mac keyboard shortcut such as ⌘⌥C.")
            problemTarget = .chat
        }
    }

    // MARK: secret chat

    /// The chat shortcut, or the menu item: the page makes a chat bridge and hands back its link.
    func pressChat() {
        guard !recording else { return }
        guard active == nil else {
            notice.show(.problem, title: String(localized: "Still sending the last one", comment: "Notice: a shortcut was pressed while the previous quick send is still in progress. Shown under the title Couldn't send."))
            return
        }
        let request = UUID().uuidString.lowercased()
        arm(request: request, note: ["request": request, "kind": "chat"], fileID: nil, source: .clipboard,
            summary: QuickSendRules.Summary(detail: "", meta: ""), chat: true)
    }

    /// Opens the chat made last in the window; says so when there is none yet.
    func openLastChat() {
        guard let lastChat else {
            notice.show(.problem, title: String(localized: "No chat yet", comment: "Notice: Open Last Chat was chosen, but no secret chat was made since the app started."), seconds: 2.6)
            return
        }
        openChat?(lastChat)
    }

    // MARK: sending

    /// The shortcut, or the menu item (`copySelection` false: Bridge is in front then, so only the clipboard is read).
    func press(copySelection: Bool) {
        guard !recording else { return }
        guard active == nil else {
            notice.show(.problem, title: String(localized: "Still sending the last one", comment: "Notice: a shortcut was pressed while the previous quick send is still in progress. Shown under the title Couldn't send."))
            return
        }
        // the slot is taken from here, so a second press during the read does nothing
        active = Active(request: nil, fileID: nil, source: .clipboard)
        Task { @MainActor in
            switch await QuickSendCapture.read(copySelection: copySelection) {
            case .failure(let failure):
                active = nil
                notice.show(.problem, title: failure.message, seconds: 3.6)
            case .success(let captured):
                begin(captured)
            }
        }
    }

    /// A file dropped on the menu bar icon: the same path as the shortcut with a file picked in Finder.
    func send(dropped urls: [URL]) {
        guard !recording else { return }
        guard active == nil else {
            notice.show(.problem, title: String(localized: "Still sending the last one", comment: "Notice: a shortcut was pressed while the previous quick send is still in progress. Shown under the title Couldn't send."))
            return
        }
        switch QuickSendCapture.file(in: urls, source: .drop) {
        case .failure(let failure):
            notice.show(.problem, title: failure.message, seconds: 3.6)
        case .success(let captured):
            active = Active(request: nil, fileID: nil, source: .drop)
            begin(captured)
        }
    }

    /// The Share menu's way in: what the extension staged and the app accepted (`id`, `manifest` from ShareInbox). The
    /// same path as the shortcut from here — sealed with the defaults, the link on the clipboard, no window opens.
    func send(shared manifest: ShareStaging.Manifest, id: String) {
        guard active == nil else {
            if manifest.fileName != nil { inbox.served(id: id) }
            notice.show(.problem, title: String(localized: "Still sending the last one", comment: "Notice: a shortcut was pressed while the previous quick send is still in progress. Shown under the title Couldn't send."))
            return
        }
        let request = UUID().uuidString.lowercased()
        var note = ["request": request]
        if let text = manifest.text { note["text"] = text }
        if let name = manifest.fileName {
            note["id"] = id
            note["name"] = name
            note["type"] = manifest.fileType ?? ""
        }
        arm(request: request, note: note, fileID: manifest.fileName == nil ? nil : id, source: .share,
            summary: QuickSendRules.summary(text: manifest.text, fileName: manifest.fileName, bytes: nil))
    }

    private func begin(_ captured: QuickSendCapture.Captured) {
        let request = UUID().uuidString.lowercased()
        var note = ["request": request]
        var fileID: String?
        if let text = captured.text {
            note["text"] = text
        } else if let file = captured.file {
            do {
                let id = try ShareStaging.stage(text: nil, file: file, fileType: captured.fileType)
                guard let manifest = inbox.accept(id: id), let name = manifest.fileName else {
                    ShareStaging.remove(id: id)
                    throw ShareStaging.Failure.nothingReadable
                }
                fileID = id
                note["id"] = id
                note["name"] = name
                note["type"] = manifest.fileType ?? ""
            } catch {
                active = nil
                notice.show(.problem, title: String(localized: "Bridge could not read that file.", comment: "Notice: the file picked for a quick send could not be read."), seconds: 3.6)
                return
            }
        }
        let bytes = captured.file.flatMap { try? $0.resourceValues(forKeys: [.fileSizeKey]).fileSize }
        arm(request: request, note: note, fileID: fileID, source: captured.source,
            summary: QuickSendRules.summary(text: captured.text, fileName: note["name"], bytes: bytes))
    }

    /// Starts the clock on a request and hands it to the page.
    private func arm(request: String, note: [String: String], fileID: String?, source: QuickSendCapture.Source, summary: QuickSendRules.Summary, chat: Bool = false) {
        var current = Active(chat: chat, request: request, fileID: fileID, source: source, summary: summary)
        // a seal that takes a moment (a big file) says so; a quick one goes straight to its result
        let progress = DispatchWorkItem { [weak self] in
            self?.notice.show(.working, title: chat ? String(localized: "Opening a chat…", comment: "Notice title while a secret chat is being created.") : String(localized: "Sending to Bridge…", comment: "Notice title while a quick send is being encrypted and uploaded."), detail: chat ? nil : String(localized: "Sealing on this Mac", comment: "Notice detail under Sending to Bridge…: the secret is being encrypted on this Mac."))
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8, execute: progress)
        let timeout = DispatchWorkItem { [weak self] in
            Self.log.error("request timed out")
            self?.finish(request: request, link: nil, problem: String(localized: "Bridge did not answer. Try again.", comment: "Notice: the quick send timed out."))
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + (fileID == nil ? Self.giveUpAfterText : Self.giveUpAfterFile), execute: timeout)
        current.progress = progress
        current.timeout = timeout
        active = current
        activity = ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .idleSystemSleepDisabled], reason: chat ? "Opening a secret chat" : "Sealing a quick send")
        Self.log.info("request armed, file: \(fileID != nil, privacy: .public), source: \(String(describing: source), privacy: .public)")
        // handed over on the next turn of the main loop, not inside the caller: a drop arrives in the middle of the drag
        // session, whose event-tracking loop the web view's reply to a script does not wait on
        DispatchQueue.main.async { [weak self] in self?.deliver?(note) }
    }

    /// The page could not be handed the request (its script failed): say so now instead of at the timeout.
    func handoffFailed(_ reason: String) {
        guard let request = active?.request else { return }
        Self.log.error("handoff to the page failed: \(reason, privacy: .public)")
        finish(request: request, link: nil, problem: String(localized: "Bridge could not start the send. Try again.", comment: "Notice: the request could not be handed to the app's page."))
    }

    /// The page went away (it reloaded or failed to load) with a request in flight: say so now instead of at the timeout.
    func pageLost() {
        recording = false
        guard let request = active?.request else { return }
        finish(request: request, link: nil, problem: String(localized: "Bridge reloaded. Try again.", comment: "Notice: the app's page reloaded while a quick send was in flight."))
    }

    /// The page's answer: the link to put on the clipboard, or why there is none.
    private func finish(request: String, link: String?, problem message: String?) {
        guard let current = active, current.request == request else { return }
        Self.log.info("request finished, link: \(link != nil, privacy: .public), problem: \(message ?? "none", privacy: .public)")
        current.progress?.cancel()
        current.timeout?.cancel()
        if let activity { ProcessInfo.processInfo.endActivity(activity) }
        activity = nil
        if let id = current.fileID { inbox.served(id: id) }
        active = nil
        guard let link, QuickSendRules.bridgeLink(link) != nil else {
            notice.show(.problem, title: message ?? String(localized: "Bridge could not make the link.", comment: "Notice: the quick send ended without a link."), seconds: 3.6)
            return
        }
        if current.chat, let url = QuickSendRules.bridgeLink(link) {
            lastChat = url
            SecretPasteboard.copy(link)
            // the window comes up on the new chat at once and says so itself, inside the chat (?copied=1: the page shows
            // "Chat link copied · opens for 2 devices · expires in 1 day" and takes the mark off the address); no notice
            // floats over the screen, and the page never holds the link in it; the "Opening a chat…" notice, if the
            // seal took long enough to show it, goes at once
            notice.dismiss()
            openChat?(QuickSendRules.withCopiedMark(url))
            return
        }
        // the link holds the key: marked so that clipboard managers that honour the convention do not keep it, and gone
        // from the clipboard after a while (SecretPasteboard.swift)
        SecretPasteboard.copy(link)
        let label: String
        switch (current.fileID != nil, current.source) {
        case (true, _): label = String(localized: "File", comment: "Notice note: what was sent was a file.")
        case (_, .clipboard): label = String(localized: "Clipboard", comment: "Notice note: what was sent came from the clipboard.")
        case (_, .selection): label = String(localized: "Selection", comment: "Notice note: what was sent was the text selected in the app in front.")
        default: label = String(localized: "Text", comment: "Notice note: what was sent was a text (from the Share menu).")
        }
        let meta = current.summary.meta
        let note = meta.isEmpty
            ? String(localized: "\(label) · opens once, expires in 1 day", comment: "Notice note after a quick send. The placeholder is File, Clipboard, Selection or Text. The link can be opened once and expires in one day.")
            : String(localized: "\(label) · \(meta) · opens once, expires in 1 day", comment: "Notice note after a quick send of a file. First placeholder: File; second: the file size, such as 2.4 MB. The link can be opened once and expires in one day.")
        notice.show(.success, title: String(localized: "Link copied", comment: "Notice title: the new Bridge link is on the clipboard."), detail: current.summary.detail, note: note)
    }

    // MARK: settings

    /// How things stand, as the settings sheet reads it (web/src/lib/quickSend.ts).
    private func state() -> [String: Any] {
        var answer: [String: Any] = [
            "enabled": enabled,
            "keyCode": shortcut.keyCode,
            "modifiers": shortcut.modifiers,
            "label": shortcut.label,
            "chat": ["enabled": chatEnabled, "keyCode": chatShortcut.keyCode, "modifiers": chatShortcut.modifiers, "label": chatShortcut.label],
            "accessibility": Self.accessibilityAllowed(),
            "copiesSelection": QuickSendCapture.canCopySelection,
            "login": Self.loginState(),
            "menuBar": menuBarShown,
            "dock": dockShown,
        ]
        if let problem {
            answer["problem"] = problem
            answer["problemTarget"] = problemTarget.rawValue
        }
        return answer
    }

    private static func loginState() -> String {
        switch SMAppService.mainApp.status {
        case .enabled: return "on"
        case .requiresApproval: return "approval"
        default: return "off"
        }
    }

    private func apply(_ target: Target, enabled: Bool, shortcut candidate: QuickSendRules.Shortcut) {
        problem = nil
        problemTarget = target
        let isChat = target == .chat
        let key = isChat ? chatHotKey : hotKey
        let other = isChat ? shortcut : chatShortcut
        let otherOn = isChat ? isOn(.send) : isOn(.chat)
        let current = isChat ? chatShortcut : shortcut
        guard QuickSendRules.isValid(candidate) else {
            problem = String(localized: "That shortcut cannot be used.", comment: "Quick send settings error: the keys chosen cannot be a global shortcut.")
            return
        }
        guard enabled else {
            key?.unregister()
            set(target, enabled: false, shortcut: current)
            return
        }
        // two shortcuts on one key would leave one of them dead
        if otherOn, QuickSendRules.clash(candidate, other) {
            problem = String(localized: "\(candidate.label) is used by the other shortcut. Choose another.", comment: "Quick send settings error. The placeholder is a Mac keyboard shortcut such as ⌘⌥S; the other shortcut is the send or the secret chat one.")
            return
        }
        if key?.register(candidate) == true {
            set(target, enabled: true, shortcut: candidate)
        } else {
            // the earlier shortcut stays as it was
            problem = String(localized: "Bridge could not register \(candidate.label). Choose another shortcut.", comment: "Quick send settings error. The placeholder is a Mac keyboard shortcut such as ⌘⌥C.")
            if isOn(target) { _ = key?.register(current) }
        }
    }

    private func isOn(_ target: Target) -> Bool { target == .chat ? chatEnabled : self.enabled }

    private func set(_ target: Target, enabled on: Bool, shortcut candidate: QuickSendRules.Shortcut) {
        if target == .chat {
            chatEnabled = on
            chatShortcut = candidate
        } else {
            enabled = on
            shortcut = candidate
        }
        save()
    }

    private func save() {
        let defaults = UserDefaults.standard
        defaults.set(enabled, forKey: Key.enabled)
        defaults.set(chatEnabled, forKey: Key.chatEnabled)
        if let data = try? JSONEncoder().encode(shortcut) { defaults.set(data, forKey: Key.shortcut) }
        if let data = try? JSONEncoder().encode(chatShortcut) { defaults.set(data, forKey: Key.chatShortcut) }
    }

    private static func accessibilityAllowed() -> Bool {
        #if DIRECT_DISTRIBUTION
        return AXIsProcessTrusted()
        #else
        return false
        #endif
    }

    private func askForAccessibility() {
        #if DIRECT_DISTRIBUTION
        // the system's own prompt, once; later it only sends the person to the right pane
        let options = ["AXTrustedCheckOptionPrompt": true] as CFDictionary
        if !AXIsProcessTrustedWithOptions(options), let pane = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility") {
            NSWorkspace.shared.open(pane)
        }
        #endif
    }

    private func setLogin(_ on: Bool) {
        do {
            if on { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() }
        } catch {
            problem = on ? String(localized: "Bridge could not be added to the login items.", comment: "Quick send settings error: Open at login could not be switched on (macOS Login Items).") : nil
        }
    }

    /// One message from the page. Answers with the settings' state, or nil.
    fileprivate func handle(_ body: [String: Any]) -> [String: Any]? {
        switch body["action"] as? String {
        case "state":
            return state()
        case "set":
            if let enabled = body["enabled"] as? Bool, let key = body["keyCode"] as? Int, let modifiers = body["modifiers"] as? Int, let label = body["label"] as? String, (0...126).contains(key), (0...15).contains(modifiers) {
                let target = Target(rawValue: body["target"] as? String ?? "send") ?? .send
                apply(target, enabled: enabled, shortcut: QuickSendRules.Shortcut(keyCode: UInt32(key), modifiers: UInt32(modifiers), label: label))
            }
            return state()
        case "accessibility":
            askForAccessibility()
            return state()
        case "recording":
            recording = body["on"] as? Bool ?? false
            return state()
        case "login":
            if let on = body["on"] as? Bool { setLogin(on) }
            return state()
        case "menuBar":
            // without a Dock icon the menu bar icon stays: it is the only way to reach the window
            if let on = body["on"] as? Bool, on || dockShown {
                menuBarShown = on
                UserDefaults.standard.set(on, forKey: "menuBar.shown")
                applyMenuBar?(on)
            }
            return state()
        case "dock":
            if let on = body["on"] as? Bool {
                dockShown = on
                UserDefaults.standard.set(on, forKey: "dock.shown")
                if !on, !menuBarShown {
                    menuBarShown = true
                    UserDefaults.standard.set(true, forKey: "menuBar.shown")
                    applyMenuBar?(true)
                }
                Self.applyDock(on)
                // the policy change takes the focus away from the window the person is in
                NSApp.activate(ignoringOtherApps: true)
            }
            return state()
        case "finished":
            if let request = body["request"] as? String {
                finish(request: request, link: body["link"] as? String, problem: body["problem"] as? String)
            }
            return nil
        default:
            return nil
        }
    }
}

/// The page's way to the shortcut: one message handler (`window.webkit.messageHandlers.bridgeQuickSend`) that answers
/// the bundled client and nobody else.
@MainActor
final class QuickSendMessages: NSObject, WKScriptMessageHandlerWithReply {
    static let name = "bridgeQuickSend"
    weak var quickSend: QuickSend?

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == AppSchemeHandler.scheme, origin.host == AppSchemeHandler.host,
              let body = message.body as? [String: Any] else {
            replyHandler(nil, "refused")
            return
        }
        replyHandler(quickSend?.handle(body), nil)
    }
}
#endif
