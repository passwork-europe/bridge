// SPDX-License-Identifier: AGPL-3.0-only
#if os(macOS)
import AppKit
import SwiftUI

/// Closing Bridge's window (the red button, ⌘W) hides it: the app, its web view and the send shortcut go on in the
/// background, and a click on the Dock icon or opening Bridge again shows the same window. ⌘Q quits.
final class HideOnClose: NSObject, NSWindowDelegate {
    /// What SwiftUI had set as the window's delegate; it still gets everything but the close.
    weak var original: NSWindowDelegate?

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        sender.orderOut(nil)
        return false
    }

    override func responds(to selector: Selector!) -> Bool {
        super.responds(to: selector) || original?.responds(to: selector) == true
    }

    override func forwardingTarget(for selector: Selector!) -> Any? {
        original?.responds(to: selector) == true ? original : super.forwardingTarget(for: selector)
    }
}

/// Put in the window's content: finds the window it sits in and gives it the close behaviour above.
struct WindowKeeper: NSViewRepresentable {
    func makeCoordinator() -> HideOnClose { HideOnClose() }

    func makeNSView(context: Context) -> NSView {
        let view = NSView()
        DispatchQueue.main.async { [weak view] in
            guard let window = view?.window, !(window.delegate is HideOnClose) else { return }
            context.coordinator.original = window.delegate
            window.delegate = context.coordinator
        }
        return view
    }

    func updateNSView(_ view: NSView, context: Context) {}
}
#endif
