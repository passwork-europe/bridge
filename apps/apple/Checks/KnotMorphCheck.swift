// SPDX-License-Identifier: AGPL-3.0-only
import CoreGraphics
import Foundation

// The mark the menu bar icon draws (MenuBarItem.icon) comes from KnotMorph's first frame. A grey colour has two
// components, not three: 0.32.26 crashed at launch reading a third. Any colour must give four hooks.
var failures = 0
func expect(_ ok: Bool, _ what: String) {
    if !ok { print("FAIL: \(what)"); failures += 1 }
}

let colours: [(String, CGColor)] = [
    ("grey", CGColor(gray: 0, alpha: 1)),
    ("sRGB", CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 1)),
    ("the notice's grey", CGColor(srgbRed: 0.365, green: 0.37, blue: 0.38, alpha: 1)),
]
for (name, colour) in colours {
    for time in [0.0, 0.2, KnotMorph.duration, KnotMorph.duration * 4] {
        let frame = KnotMorph(scale: 1, trackGrey: colour).frame(at: time)
        expect(frame.arcs.count == 4, "\(name) at \(time): four hooks")
        expect(frame.colors.count == 4, "\(name) at \(time): four colours")
    }
}
if failures == 0 { print("knot morph: ok") }
exit(failures == 0 ? 0 : 1)
