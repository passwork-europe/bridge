// SPDX-License-Identifier: AGPL-3.0-only
#if os(macOS)
import AppKit

/// Bridge's icon in the Mac's menu bar. A click opens a menu: send the clipboard, make a secret chat, open the last chat,
/// then the window, the settings and Quit. A file dropped on the icon is sealed at once, with the same defaults as the
/// global shortcut (QuickSend.send(dropped:)), and the link lands on the clipboard. The icon is the Bridge mark as a
/// template image, so the system colours it for a light or a dark menu bar. Whether it shows is the person's choice
/// (Settings → Show icon in the menu bar); it is on to begin with.
@MainActor
final class MenuBarItem: NSObject, NSMenuDelegate {
    /// What the menu's items do; set by the WebController.
    var sendClipboard: (() -> Void)?
    var createChat: (() -> Void)?
    var openLastChat: (() -> Void)?
    var openWindow: (() -> Void)?
    var openSettings: (() -> Void)?
    /// A file dropped on the icon.
    var drop: (([URL]) -> Void)?

    private var item: NSStatusItem?

    var isShown: Bool { item != nil }

    /// Puts the icon in the menu bar, or takes it out.
    func setShown(_ on: Bool) {
        if on {
            guard item == nil else { return }
            let created = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
            created.autosaveName = "com.passwork.bridge.statusitem"
            created.menu = makeMenu()
            if let button = created.button {
                button.image = Self.icon()
                button.imagePosition = .imageOnly
                button.setAccessibilityLabel("Bridge")
                let target = DropTarget(frame: button.bounds)
                target.autoresizingMask = [.width, .height]
                target.button = button
                target.onDrop = { [weak self] urls in self?.drop?(urls) }
                button.addSubview(target)
            }
            item = created
        } else if let item {
            NSStatusBar.system.removeStatusItem(item)
            self.item = nil
        }
    }

    private func makeMenu() -> NSMenu {
        let menu = NSMenu()
        menu.autoenablesItems = false
        func add(_ title: String, _ action: Selector, key: String = "") {
            let entry = NSMenuItem(title: title, action: action, keyEquivalent: key)
            entry.target = self
            menu.addItem(entry)
        }
        add(String(localized: "Send Clipboard to Bridge", comment: "Mac menu item: sends what was copied last. Also the first item of the menu bar icon's menu."), #selector(clipboard))
        add(String(localized: "Create Secret Chat", comment: "Mac menu item: makes a private chat and puts its link on the clipboard. Also in the menu bar icon's menu."), #selector(chat))
        add(String(localized: "Open Last Chat", comment: "Mac File menu item: brings the secret chat made last back into the window."), #selector(lastChat))
        menu.addItem(.separator())
        add(String(localized: "Open Bridge", comment: "Mac menu bar icon menu item: brings Bridge's window to the front."), #selector(window))
        add(String(localized: "Settings…", comment: "Mac menu item: opens the settings sheet."), #selector(settings))
        menu.addItem(.separator())
        add(String(localized: "Quit Bridge", comment: "Mac menu bar icon menu item: quits the app."), #selector(quit))
        return menu
    }

    @objc private func clipboard() { sendClipboard?() }
    @objc private func chat() { createChat?() }
    @objc private func lastChat() { openLastChat?() }
    @objc private func window() { openWindow?() }
    @objc private func settings() { openSettings?() }
    @objc private func quit() { NSApp.terminate(nil) }

    /// The mark in the menu bar's size (18 pt), drawn from the same four hooks as the logo (KnotMorph at its first frame).
    /// A template image: only its shape counts, the system fills it.
    static func icon() -> NSImage {
        let side: CGFloat = 18
        // the mark fills about 86% of the box, as the menu bar's own icons do
        let hooks = KnotMorph(scale: side * 0.86 / 13, trackGrey: CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 1)).frame(at: 0).arcs
        let image = NSImage(size: NSSize(width: side, height: side), flipped: false) { rect in
            guard let context = NSGraphicsContext.current?.cgContext else { return false }
            context.translateBy(x: rect.midX, y: rect.midY)
            context.setFillColor(NSColor.black.cgColor)
            for hook in hooks {
                context.addPath(hook)
                context.fillPath()
            }
            return true
        }
        image.isTemplate = true
        return image
    }
}

/// Sits over the icon's button and takes a file dropped on it. A click on it goes on to the button, which opens the menu.
private final class DropTarget: NSView {
    weak var button: NSStatusBarButton?
    var onDrop: (([URL]) -> Void)?

    override init(frame: NSRect) {
        super.init(frame: frame)
        registerForDraggedTypes([.fileURL])
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { nil }

    override func mouseDown(with event: NSEvent) {
        button?.performClick(nil)
    }

    private func files(_ info: NSDraggingInfo) -> [URL] {
        info.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL] ?? []
    }

    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        guard !files(sender).isEmpty else { return [] }
        button?.highlight(true)
        return .copy
    }

    override func draggingExited(_ sender: NSDraggingInfo?) {
        button?.highlight(false)
    }

    override func draggingEnded(_ sender: NSDraggingInfo) {
        button?.highlight(false)
    }

    override func prepareForDragOperation(_ sender: NSDraggingInfo) -> Bool {
        !files(sender).isEmpty
    }

    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        let urls = files(sender)
        button?.highlight(false)
        guard !urls.isEmpty else { return false }
        // the file is copied at once, while the drop still gives this app access to it; the hand-over to the page waits (QuickSend.arm)
        onDrop?(urls)
        return true
    }
}
#endif
