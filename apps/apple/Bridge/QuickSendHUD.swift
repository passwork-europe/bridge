// SPDX-License-Identifier: AGPL-3.0-only
#if os(macOS)
import AppKit

/// The short notice of the quick-send shortcut: a small panel at the top of the screen with the pointer, over every app
/// and every Space, that takes no focus, and no click unless the notice has something to open (a new chat). It says "Sending…" if the seal takes a moment, then "Bridge link copied"
/// or why not, with the Bridge icon, as tall as the words beside it, and a green tick or an orange mark on its corner; while it seals, the icon's knot melts into a round loader on the same tile. It needs no permission, so it shows even when notifications are off; and it never holds the link, only
/// words about it.
@MainActor
final class QuickSendHUD {
    /// The longest a working notice stays when nothing replaces it: past the quick send's own time limits.
    private static let workingLimit: TimeInterval = 330

    /// How fast the notice's animation clock runs; only a test that films it frame by frame sets it below 1.
    static var clockScale = 1.0

    enum Kind {
        case working
        case success
        case problem
    }

    private let panel: NSPanel
    private let brand = BrandIconView()
    private let title = NSTextField(labelWithString: "")
    private let detail = NSTextField(labelWithString: "")
    private let note = NSTextField(labelWithString: "")
    private let badge = BadgeView()
    private var hide: DispatchWorkItem?
    /// What a click on the notice does, if anything: set by the notice that has an action, cleared by the next one.
    private var onClick: (() -> Void)?

    init() {
        panel = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 300, height: 64), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
        panel.isFloatingPanel = true
        panel.level = .statusBar
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .transient, .ignoresCycle]
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.ignoresMouseEvents = true
        panel.hidesOnDeactivate = false

        let background = NSVisualEffectView()
        background.material = .popover
        background.blendingMode = .behindWindow
        background.state = .active
        // rounded by a stretchable mask: a layer's corner radius does not clip the blur behind a borderless panel, and
        // leaves white corners
        let radius: CGFloat = 14
        let mask = NSImage(size: NSSize(width: radius * 2 + 1, height: radius * 2 + 1), flipped: false) { rect in
            NSColor.black.setFill()
            NSBezierPath(roundedRect: rect, xRadius: radius, yRadius: radius).fill()
            return true
        }
        mask.capInsets = NSEdgeInsets(top: radius, left: radius, bottom: radius, right: radius)
        mask.resizingMode = .stretch
        background.maskImage = mask

        title.font = .systemFont(ofSize: 13, weight: .semibold)
        title.textColor = .labelColor
        title.lineBreakMode = .byTruncatingTail
        detail.font = .systemFont(ofSize: 13)
        detail.textColor = .labelColor
        detail.lineBreakMode = .byTruncatingTail
        note.font = .systemFont(ofSize: 11)
        note.textColor = .tertiaryLabelColor
        note.lineBreakMode = .byTruncatingTail

        // the badge sits on the corner of the Bridge icon: green tick, orange mark
        let mark = NSView()
        mark.translatesAutoresizingMaskIntoConstraints = false
        for view in [brand, badge] {
            view.translatesAutoresizingMaskIntoConstraints = false
            mark.addSubview(view)
        }
        let words = NSStackView(views: [title, detail, note])
        words.orientation = .vertical
        words.alignment = .leading
        words.spacing = 1
        words.translatesAutoresizingMaskIntoConstraints = false
        words.setContentHuggingPriority(.required, for: .vertical)
        words.setContentCompressionResistancePriority(.required, for: .vertical)
        background.addSubview(mark)
        background.addSubview(words)
        // the icon is as tall as the words, less the empty line space above the title and under the last line, so its edges
        // meet the letters, but never under 40 pt (a notice of one line); it is square, and the words are centred on it
        let least = brand.heightAnchor.constraint(equalToConstant: 40)
        least.priority = .defaultLow
        NSLayoutConstraint.activate([
            least,
            brand.heightAnchor.constraint(greaterThanOrEqualTo: words.heightAnchor, constant: -5),
            brand.heightAnchor.constraint(greaterThanOrEqualToConstant: 40),
            brand.widthAnchor.constraint(equalTo: brand.heightAnchor),
            brand.leadingAnchor.constraint(equalTo: mark.leadingAnchor),
            brand.topAnchor.constraint(equalTo: mark.topAnchor),
            brand.bottomAnchor.constraint(equalTo: mark.bottomAnchor),
            mark.widthAnchor.constraint(equalTo: brand.widthAnchor),
            // 18 pt of badge and 3 pt of room round it for its shadow
            badge.widthAnchor.constraint(equalToConstant: 24),
            badge.heightAnchor.constraint(equalToConstant: 24),
            badge.trailingAnchor.constraint(equalTo: brand.trailingAnchor, constant: 7),
            badge.bottomAnchor.constraint(equalTo: brand.bottomAnchor, constant: 7),
            mark.leadingAnchor.constraint(equalTo: background.leadingAnchor, constant: 16),
            mark.centerYAnchor.constraint(equalTo: background.centerYAnchor),
            mark.topAnchor.constraint(greaterThanOrEqualTo: background.topAnchor, constant: 12),
            mark.bottomAnchor.constraint(lessThanOrEqualTo: background.bottomAnchor, constant: -12),
            words.leadingAnchor.constraint(equalTo: mark.trailingAnchor, constant: 12),
            words.trailingAnchor.constraint(equalTo: background.trailingAnchor, constant: -18),
            words.centerYAnchor.constraint(equalTo: background.centerYAnchor),
            words.topAnchor.constraint(greaterThanOrEqualTo: background.topAnchor, constant: 12),
            words.bottomAnchor.constraint(lessThanOrEqualTo: background.bottomAnchor, constant: -12),
            background.widthAnchor.constraint(greaterThanOrEqualToConstant: 240),
            background.widthAnchor.constraint(lessThanOrEqualToConstant: 420),
        ])
        brand.image = Self.brandIcon
        brand.tile = Self.brandTile
        brand.markShare = Self.brandMarkShare
        panel.contentView = background
        background.addGestureRecognizer(NSClickGestureRecognizer(target: self, action: #selector(clicked)))
    }

    @objc private func clicked() {
        let action = onClick
        dismiss(animated: false)
        action?()
    }

    /// Shows the notice and takes it away after `seconds` (a `.working` notice is replaced by the next call, or goes after `workingLimit`).
    func show(_ kind: Kind, title text: String, detail line: String? = nil, note extra: String? = nil, seconds: TimeInterval = 2.6, onClick action: (() -> Void)? = nil) {
        hide?.cancel()
        onClick = action
        panel.ignoresMouseEvents = action == nil
        let animate = !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        // a problem reads as a short title and the reason under it
        let heading = kind == .problem && line == nil ? String(localized: "Couldn't send", comment: "Notice title of every quick send problem; the reason is shown under it.") : text
        let reason = kind == .problem && line == nil ? text : line
        title.stringValue = heading
        detail.stringValue = reason ?? ""
        detail.isHidden = reason == nil
        note.stringValue = extra ?? ""
        note.isHidden = extra == nil
        switch kind {
        case .working:
            badge.isHidden = true
            brand.setSweeping(true, animated: animate)
        case .success:
            badge.isHidden = false
            badge.style = .success
            brand.setSweeping(false, animated: false)
        case .problem:
            badge.isHidden = false
            badge.style = .problem
            brand.setSweeping(false, animated: false)
        }
        panel.contentView?.layoutSubtreeIfNeeded()
        if let size = panel.contentView?.fittingSize { panel.setContentSize(size) }
        place()
        if !panel.isVisible {
            panel.alphaValue = animate ? 0 : 1
            panel.orderFrontRegardless()
        }
        panel.invalidateShadow()
        if animate { NSAnimationContext.runAnimationGroup { $0.duration = 0.15; panel.animator().alphaValue = 1 } }
        // VoiceOver says it too: the panel takes no focus
        NSAccessibility.post(element: NSApp as Any, notification: .announcementRequested, userInfo: [.announcement: [heading, reason, extra].compactMap { $0 }.joined(separator: ". "), .priority: NSAccessibilityPriorityLevel.high.rawValue])
        // the next call replaces a working notice; if none ever comes it still goes, after longer than any request is given
        let item = DispatchWorkItem { [weak self] in self?.dismiss(animated: animate) }
        hide = item
        DispatchQueue.main.asyncAfter(deadline: .now() + (kind == .working ? Self.workingLimit : seconds), execute: item)
    }

    func dismiss(animated: Bool = true) {
        hide?.cancel()
        onClick = nil
        brand.setSweeping(false, animated: false)
        guard panel.isVisible else { return }
        if animated {
            NSAnimationContext.runAnimationGroup({ $0.duration = 0.25; panel.animator().alphaValue = 0 }, completionHandler: { [panel] in panel.orderOut(nil) })
        } else {
            panel.orderOut(nil)
        }
    }

    /// The app's own icon without the empty margin around the drawing, so its edges can meet the edges of the words.
    fileprivate static let brandIcon: CGImage? = {
        guard let source = NSApp.applicationIconImage,
              let cg = source.cgImage(forProposedRect: nil, context: nil, hints: nil) else { return nil }
        let w = cg.width, h = cg.height
        var pixels = [UInt8](repeating: 0, count: w * h * 4)
        guard let ctx = CGContext(data: &pixels, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return cg }
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
        var minX = w, maxX = 0, minY = h, maxY = 0
        for y in 0..<h { for x in 0..<w where pixels[(y * w + x) * 4 + 3] > 200 {
            minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y)
        } }
        guard maxX > minX, maxY > minY, let cropped = cg.cropping(to: CGRect(x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1)) else { return cg }
        return cropped
    }()

    /// Top centre of the screen the pointer is on, a little under the menu bar.
    /// The same icon with the link drawing painted out: every opaque pixel takes the colour the tile has above and below the drawing.
    fileprivate static let brandTile: CGImage? = {
        guard let cg = brandIcon else { return nil }
        let w = cg.width, h = cg.height
        var pixels = [UInt8](repeating: 0, count: w * h * 4)
        guard let ctx = CGContext(data: &pixels, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return cg }
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
        func rgb(_ y: Int) -> [Double] { (0..<3).map { Double(pixels[(y * w + w / 2) * 4 + $0]) } }
        let top = rgb(Int(Double(h) * 0.06)), bottom = rgb(Int(Double(h) * 0.94))
        for y in 0..<h {
            let t = Double(y) / Double(h - 1)
            for x in 0..<w {
                let i = (y * w + x) * 4
                let alpha = Double(pixels[i + 3]) / 255
                for c in 0..<3 { pixels[i + c] = UInt8(max(0, min(255, (top[c] + (bottom[c] - top[c]) * t) * alpha))) }
            }
        }
        return ctx.makeImage()
    }()

    /// How wide the link drawing is, as a share of the icon: how far each pixel of the icon is lighter than the tile under it,
    /// and the width of what is lighter. The morph is drawn at this size, so it starts exactly on the mark.
    fileprivate static let brandMarkShare: CGFloat = {
        guard let icon = brandIcon, let tile = brandTile else { return 0.54 }
        let w = icon.width, h = icon.height
        func pixels(_ image: CGImage) -> [UInt8]? {
            var data = [UInt8](repeating: 0, count: w * h * 4)
            guard let ctx = CGContext(data: &data, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
            ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
            return data
        }
        guard let top = pixels(icon), let under = pixels(tile) else { return 0.54 }
        var minX = w, maxX = 0
        for y in 0..<h { for x in 0..<w {
            let i = (y * w + x) * 4
            guard top[i + 3] > 200 else { continue }
            let lift = (0..<3).map { Int(top[i + $0]) - Int(under[i + $0]) }.reduce(0, +) / 3
            if lift > 60 { minX = min(minX, x); maxX = max(maxX, x) }
        } }
        return maxX > minX ? CGFloat(maxX - minX + 1) / CGFloat(w) : 0.54
    }()

    private func place() {
        let pointer = NSEvent.mouseLocation
        let screen = NSScreen.screens.first { NSMouseInRect(pointer, $0.frame, false) } ?? NSScreen.main
        guard let area = screen?.visibleFrame else { return }
        let size = panel.frame.size
        panel.setFrameOrigin(NSPoint(x: area.midX - size.width / 2, y: area.maxY - size.height - 14))
    }
}

/// The Bridge icon. While `setSweeping(true)` the four hooks of the mark wind into the four quarters of the loading ring on
/// the same tile (`KnotMorph`, 0.9 s), and the whole icon turns from the first frame at a speed that grows into the loader's,
/// so the mark is already spinning while it changes and never stops. One quarter stays white and grows into the loader's arc;
/// the other three join the track. A frame is drawn from the time since it started, each tick of the display. Under Reduce
/// Motion the mark and a still ring cross-fade.
private final class BrandIconView: NSView {
    var image: CGImage? { didSet { base.contents = image } }
    var tile: CGImage?
    /// How wide the mark is, as a share of the icon: the width of the link drawing itself, so the morph starts exactly on the mark.
    var markShare: CGFloat = 0.54
    /// How long the mark stays as it is before it starts to change, in seconds of the notice's clock.
    private static let hold = 0.5
    private let base = CALayer()
    private let mark = CALayer()
    private let spin = CALayer()
    private let track = CAShapeLayer()
    private let quarters = (0..<4).map { _ in CAShapeLayer() }
    private var morph: KnotMorph?
    private var sweeping = false
    private var animated = true
    private var began = CACurrentMediaTime()
    private var ticker: AnyObject?
    /// The shade the ring's track has on the tile: white at 28%, as the loader always had it.
    private let trackGrey = CGColor(srgbRed: 0.365, green: 0.37, blue: 0.38, alpha: 1)

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        base.contentsGravity = .resizeAspect
        layer?.addSublayer(base)
        layer?.addSublayer(spin)
        track.fillColor = nil
        track.isHidden = true
        spin.addSublayer(track)
        for quarter in quarters {
            quarter.isHidden = true
            spin.addSublayer(quarter)
        }
        mark.contentsGravity = .resizeAspect
        mark.isHidden = true
        layer?.addSublayer(mark)
    }

    required init?(coder: NSCoder) { fatalError() }

    override func layout() {
        super.layout()
        base.frame = bounds
        mark.frame = bounds
        // the sub-layers draw around their own centre, which sits on the centre of the icon
        let around = CGRect(x: -bounds.width / 2, y: -bounds.height / 2, width: bounds.width, height: bounds.height)
        spin.bounds = around
        spin.position = CGPoint(x: bounds.midX, y: bounds.midY)
        for shape in [track] + quarters {
            shape.bounds = around
            shape.position = .zero
        }
        morph = KnotMorph(scale: bounds.width * markShare / 13, trackGrey: trackGrey)
        if sweeping { drawNow() }
    }

    func setSweeping(_ on: Bool, animated: Bool) {
        guard on != sweeping else { return }
        sweeping = on
        self.animated = animated
        stopTicking()
        mark.removeAllAnimations()
        spin.removeAllAnimations()
        spin.opacity = 1
        mark.opacity = 1
        mark.isHidden = true
        for shape in [track] + quarters { shape.isHidden = !on }
        guard on else {
            spin.transform = CATransform3DIdentity
            base.contents = image
            return
        }
        base.contents = tile ?? image
        began = CACurrentMediaTime()
        if morph == nil, bounds.width > 0 { morph = KnotMorph(scale: bounds.width * markShare / 13, trackGrey: trackGrey) }
        guard animated else {
            // Reduce Motion: the mark and a still ring cross-fade
            draw(at: KnotMorph.duration * 4, turn: false)
            mark.contents = image
            mark.isHidden = false
            mark.opacity = 0
            mark.add(fade(from: 1, to: 0), forKey: "out")
            spin.add(fade(from: 0, to: 1), forKey: "in")
            return
        }
        draw(at: 0)
        startTicking()
    }

    /// Draws the icon as it is `t` seconds into the morph.
    private func draw(at t: Double, turn: Bool = true) {
        guard let morph, tile != nil else { return }
        let frame = morph.frame(at: t)
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        track.path = frame.track
        track.lineWidth = frame.trackWidth
        track.strokeColor = frame.trackColor
        track.opacity = Float(frame.trackAlpha)
        // the quarters are listed bottom first: the last hook first, the first on top
        for (index, quarter) in quarters.enumerated() {
            quarter.path = frame.arcs[index]
            quarter.fillColor = frame.colors[index]
        }
        spin.transform = turn ? CATransform3DMakeRotation(-CGFloat(frame.angle), 0, 0, 1) : CATransform3DIdentity
        CATransaction.commit()
    }

    private func tick() { drawNow() }

    /// The mark holds still for `hold` seconds so it is noticed, then winds into the ring and starts to turn.
    private func drawNow() {
        guard animated else { return draw(at: KnotMorph.duration * 4, turn: false) }
        let t = (CACurrentMediaTime() - began) * QuickSendHUD.clockScale - Self.hold
        draw(at: max(t, 0), turn: t > 0)
    }

    private func startTicking() {
        if #available(macOS 14.0, *) {
            let link = displayLink(target: self, selector: #selector(linkFired))
            link.add(to: .main, forMode: .common)
            ticker = link
        } else {
            let timer = Timer(timeInterval: 1.0 / 120, repeats: true) { [weak self] _ in self?.tick() }
            RunLoop.main.add(timer, forMode: .common)
            ticker = timer
        }
    }

    private func stopTicking() {
        if #available(macOS 14.0, *), let link = ticker as? CADisplayLink { link.invalidate() }
        if let timer = ticker as? Timer { timer.invalidate() }
        ticker = nil
    }

    @objc private func linkFired() { tick() }

    private func fade(from: Float, to: Float) -> CABasicAnimation {
        let animation = CABasicAnimation(keyPath: "opacity")
        animation.fromValue = from
        animation.toValue = to
        animation.duration = 0.25
        animation.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
        return animation
    }

    deinit { stopTicking() }
}

/// A solid round badge: the glyph is opaque, white in the light appearance and dark grey in the dark one.
private final class BadgeView: NSView {
    enum Style { case success, problem }
    var style: Style = .success { didSet { needsDisplay = true } }

    override func draw(_ dirtyRect: NSRect) {
        let dark = effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
        let glyph = dark ? NSColor(srgbRed: 0.20, green: 0.20, blue: 0.22, alpha: 1) : NSColor.white
        let disc = bounds.insetBy(dx: 3, dy: 3)
        // a small soft shadow under the disc, so it lifts off the icon; the disc itself stays crisp
        NSGraphicsContext.saveGraphicsState()
        let shadow = NSShadow()
        shadow.shadowOffset = NSSize(width: 0, height: -1)
        shadow.shadowBlurRadius = 2.5
        shadow.shadowColor = NSColor.black.withAlphaComponent(dark ? 0.4 : 0.25)
        shadow.set()
        (style == .success ? NSColor.systemGreen : NSColor.systemOrange).usingColorSpace(.sRGB)?.withAlphaComponent(1).setFill()
        NSBezierPath(ovalIn: disc).fill()
        NSGraphicsContext.restoreGraphicsState()
        glyph.setStroke()
        glyph.setFill()
        let w = disc.width, h = disc.height, ox = disc.minX, oy = disc.minY
        switch style {
        case .success:
            let tick = NSBezierPath()
            tick.move(to: NSPoint(x: ox + w * 0.27, y: oy + h * 0.52))
            tick.line(to: NSPoint(x: ox + w * 0.44, y: oy + h * 0.35))
            tick.line(to: NSPoint(x: ox + w * 0.74, y: oy + h * 0.67))
            tick.lineWidth = 2
            tick.lineCapStyle = .round
            tick.lineJoinStyle = .round
            tick.stroke()
        case .problem:
            let bar = NSBezierPath(roundedRect: NSRect(x: ox + w / 2 - 1, y: oy + h * 0.40, width: 2, height: h * 0.34), xRadius: 1, yRadius: 1)
            bar.fill()
            NSBezierPath(ovalIn: NSRect(x: ox + w / 2 - 1.1, y: oy + h * 0.22, width: 2.2, height: 2.2)).fill()
        }
    }
}
#endif
