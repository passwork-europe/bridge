// SPDX-License-Identifier: AGPL-3.0-only
import SwiftUI
import WebKit

/// The controller's web view as a SwiftUI view, on both toolkits.
#if os(macOS)
/// On the Mac the window has no title bar of its own (`.hiddenTitleBar`): the page runs up to the top edge, the
/// window's buttons sit over its sidebar, and a thin strip along the top — where the page keeps nothing — moves
/// the window when dragged and zooms it on a double click, as a title bar would. The buttons sit as far from the
/// window's left edge as from its top, as in a Mac window with a toolbar (WindowContainer).
struct WebScreen: NSViewRepresentable {
    let controller: WebController

    func makeNSView(context: Context) -> NSView {
        let container = WindowContainer()
        let web = controller.webView
        web.translatesAutoresizingMaskIntoConstraints = false
        let strip = WindowDragStrip()
        strip.translatesAutoresizingMaskIntoConstraints = false
        container.addSubview(web)
        container.addSubview(strip)
        NSLayoutConstraint.activate([
            web.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            web.topAnchor.constraint(equalTo: container.topAnchor),
            web.bottomAnchor.constraint(equalTo: container.bottomAnchor),
            strip.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            // the corner across from the window's buttons stays the page's: a narrow window keeps its gear there
            strip.trailingAnchor.constraint(equalTo: container.trailingAnchor, constant: -48),
            strip.topAnchor.constraint(equalTo: container.topAnchor),
            strip.heightAnchor.constraint(equalToConstant: 28),
        ])
        return container
    }

    func updateNSView(_ view: NSView, context: Context) {}
}

/// Holds the page and keeps the window's three buttons `inset` points from the window's top and left edges.
/// AppKit puts them back in their own place whenever it lays out the title bar (a resize, leaving full screen), so
/// they are moved again after each of those.
final class WindowContainer: NSView {
    private let inset: CGFloat = 13
    private var observers: [NSObjectProtocol] = []

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        // screen recording and sharing show nothing in this window's place, unless the person has turned that off in Settings
        WindowPrivacy.apply(to: window)
        observers.forEach(NotificationCenter.default.removeObserver)
        observers = []
        guard let window else { return }
        let names: [Notification.Name] = [
            NSWindow.didResizeNotification,
            NSWindow.didEndLiveResizeNotification,
            NSWindow.didExitFullScreenNotification,
            NSWindow.didBecomeKeyNotification,
        ]
        observers = names.map { name in
            NotificationCenter.default.addObserver(forName: name, object: window, queue: .main) { [weak self] _ in
                self?.placeButtons()
                DispatchQueue.main.async { self?.placeButtons() }
            }
        }
        placeButtons()
        DispatchQueue.main.async { [weak self] in self?.placeButtons() }
    }

    override func layout() {
        super.layout()
        placeButtons()
    }

    deinit {
        observers.forEach(NotificationCenter.default.removeObserver)
    }

    private func placeButtons() {
        guard let window, !window.styleMask.contains(.fullScreen) else { return }
        let types: [NSWindow.ButtonType] = [.closeButton, .miniaturizeButton, .zoomButton]
        let buttons = types.compactMap { window.standardWindowButton($0) }
        guard buttons.count == types.count, let bar = buttons[0].superview else { return }
        // the gap AppKit leaves between neighbours, kept as it is
        let step = buttons[1].frame.minX - buttons[0].frame.minX
        guard step > 0 else { return }
        let height = buttons[0].frame.height
        // the bar's own top in its coordinates, wherever the bar sits in the window
        let barTop = bar.convert(NSPoint(x: 0, y: window.frame.height), from: nil).y
        let y = bar.isFlipped ? barTop + inset : barTop - inset - height
        let left = bar.convert(NSPoint(x: inset, y: 0), from: nil).x
        for (index, button) in buttons.enumerated() {
            let origin = NSPoint(x: left + step * CGFloat(index), y: y)
            if button.frame.origin != origin { button.setFrameOrigin(origin) }
        }
    }
}

/// The strip that stands in for the hidden title bar.
final class WindowDragStrip: NSView {
    override var mouseDownCanMoveWindow: Bool { true }

    override func mouseDown(with event: NSEvent) {
        if event.clickCount == 2 {
            window?.performZoom(nil)
        } else {
            window?.performDrag(with: event)
        }
    }
}
#else
struct WebScreen: UIViewRepresentable {
    let controller: WebController

    func makeUIView(context: Context) -> WKWebView {
        controller.webView
    }

    func updateUIView(_ view: WKWebView, context: Context) {}
}
#endif
