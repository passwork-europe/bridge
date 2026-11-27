// SPDX-License-Identifier: AGPL-3.0-only
#if os(macOS)
import AppKit

/// The Bridge mark turning into the loading ring, as a function of time. The mark is four hooks, each a half circle with
/// a short and a long straight tail; they never move point by point. The tails draw back into the arc, the arc's centre
/// walks to the middle and its radius grows to the ring's, its sweep closes from half a circle to a quarter, and the stroke
/// settles: the four hooks become the four quarters of the ring. Everything is a few numbers of `t`, so every frame is a
/// clean outline. Units are the 13-unit logo box around its centre, y down, angles clockwise on screen.
struct KnotMorph {
    /// What the notice draws at one moment.
    struct Frame {
        /// The four hooks, outlines to fill, in the layer's own points around the centre (y up); the first is drawn last.
        var arcs: [CGPath]
        var colors: [CGColor]
        /// The whole ring beneath, as a stroke.
        var track: CGPath
        var trackWidth: CGFloat
        var trackColor: CGColor
        var trackAlpha: CGFloat
        /// How far the icon has turned clockwise, in radians.
        var angle: Double
    }

    /// The morph is drawn for a 900 ms pace and played at 0.65 of that, so it takes 585 ms; the loader turns once in 0.7 s.
    static let pace = 0.65
    static let duration = 0.9 * pace
    static let turn = 0.7

    let scale: CGFloat
    let trackGrey: CGColor

    private static let tailShort = 0.76 * 2.0.squareRoot()
    private static let tailLong = 4.1505 * 2.0.squareRoot()
    private static let lobeCentre = -3.4535
    private static let lobeRadius = 2.285
    private static let ringRadius = 4.9
    private static let logoWidth = 1.524
    private static let ringWidth = 1.2

    /// - Parameters:
    ///   - scale: points per unit of the 13-unit logo box.
    ///   - trackGrey: the shade of the ring's track and of the quarters that join it.
    init(scale: CGFloat, trackGrey: CGColor) {
        self.scale = scale
        self.trackGrey = trackGrey
    }

    /// cubic-bezier(x1, y1, x2, y2) solved for x by bisection.
    static func bezier(_ x: Double, _ x1: Double, _ y1: Double, _ x2: Double, _ y2: Double) -> Double {
        let x = clamp(x)
        func point(_ t: Double, _ a: Double, _ b: Double) -> Double { 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t }
        var low = 0.0, high = 1.0
        for _ in 0..<40 {
            let mid = (low + high) / 2
            if point(mid, x1, x2) < x { low = mid } else { high = mid }
        }
        return point((low + high) / 2, y1, y2)
    }

    private static func clamp(_ x: Double) -> Double { max(0, min(1, x)) }
    private static func lerp(_ a: Double, _ b: Double, _ t: Double) -> Double { a + (b - a) * t }

    /// How far the icon has turned at `t`: it already spins in the first frame and speeds up to the loader's speed.
    static func angle(at t: Double) -> Double {
        let speed = 2 * Double.pi / turn
        func rate(_ time: Double) -> Double { speed * (0.55 + 0.45 * bezier(time / duration, 0.4, 0, 0.2, 1)) }
        let steps = Int(min(t, duration) / 0.0005)
        var angle = 0.0
        for step in 0..<steps { angle += rate((Double(step) + 0.5) * 0.0005) * 0.0005 }
        // the last part of a step, and then the loader's own speed
        angle += rate(min(t, duration)) * (min(t, duration) - Double(steps) * 0.0005)
        if t > duration { angle += speed * (t - duration) }
        return angle
    }

    func frame(at time: Double) -> Frame {
        // every time below is on the 900 ms pace
        let t = time / Self.pace
        let m = Self.bezier(t / 0.9, 0.3, 0.05, 0.55, 1)
        let tails = Self.bezier(Self.clamp(m / 0.62), 0.4, 0, 0.6, 1)
        let arcProgress = Self.bezier(Self.clamp((m - 0.22) / 0.74), 0.5, 0, 0.5, 1)
        let sweepProgress = Self.bezier(Self.clamp((m - 0.1) / 0.45), 0.5, 0, 0.5, 1)
        let lap = 3 * Self.clamp((m - 0.55) / 0.37)
        let extra = 18 * Self.bezier((t - 0.65) / 0.4, 0.4, 0, 0.2, 1)
        let width = Self.lerp(Self.logoWidth, Self.ringWidth, m)
        // 0 is a square end, 1 a round one: the ends round off as the hooks start to move, and square again as they settle
        let cap = Self.clamp(m * 2.5) * (1 - Self.clamp((m - 0.65) / 0.2))
        let fade = Self.bezier((t - 0.56) / 0.28, 0.22, 1, 0.36, 1)
        let white = (r: 1.0, g: 1.0, b: 1.0)
        // a grey colour space has two components (grey, alpha), not three: read it as sRGB, and never index past what is there
        let rgb = trackGrey.converted(to: CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB(), intent: .defaultIntent, options: nil)
        let grey = rgb?.components.flatMap { $0.count >= 3 ? $0 : nil } ?? [0.36, 0.37, 0.38, 1]
        let mixed = CGColor(srgbRed: CGFloat(Self.lerp(white.r, Double(grey[0]), fade)), green: CGFloat(Self.lerp(white.g, Double(grey[1]), fade)),
                            blue: CGFloat(Self.lerp(white.b, Double(grey[2]), fade)), alpha: 1)
        var arcs: [CGPath] = [], colors: [CGColor] = []
        // the last quarter is drawn first, the first one on top
        for hook in (0..<4).reversed() {
            let first = hook == 0
            let from = Self.lerp(135, 180, sweepProgress) - lap
            let to = Self.lerp(315, 270, sweepProgress) + lap + (first ? extra : 0)
            let centre = Self.lerp(Self.lobeCentre, 0, arcProgress)
            let radius = Self.lerp(Self.lobeRadius, Self.ringRadius, arcProgress)
            let ends = first ? max(cap, Self.clamp((t - 0.6) / 0.12)) : cap
            arcs.append(outline(hook: hook, centre: centre, radius: radius, from: from, to: to,
                                short: Self.tailShort * (1 - tails), long: Self.tailLong * (1 - tails), width: width, cap: ends))
            colors.append(first ? CGColor(srgbRed: 1, green: 1, blue: 1, alpha: 1) : mixed)
        }
        let ring = CGMutablePath()
        ring.addArc(center: .zero, radius: CGFloat(Self.ringRadius) * scale, startAngle: 0, endAngle: 2 * .pi, clockwise: false)
        return Frame(arcs: arcs, colors: colors, track: ring, trackWidth: CGFloat(Self.ringWidth) * scale, trackColor: mixed,
                     trackAlpha: CGFloat(Self.clamp((m - 0.9) / 0.05)), angle: Self.angle(at: time))
    }

    /// The filled outline of one hook: its centre line, `width` thick, with semi-elliptical ends whose reach along the line
    /// is `cap` of half the width (0 square, 1 round).
    private func outline(hook: Int, centre: Double, radius: Double, from: Double, to: Double, short: Double, long: Double,
                         width: Double, cap: Double) -> CGPath {
        func at(_ degrees: Double) -> (Double, Double) {
            let a = degrees * Double.pi / 180
            return (centre + radius * cos(a), centre + radius * sin(a))
        }
        func tangent(_ degrees: Double) -> (Double, Double) {
            let a = degrees * Double.pi / 180
            return (-sin(a), cos(a))
        }
        var line: [(Double, Double)] = []
        let start = at(from), first = tangent(from)
        let end = at(to), last = tangent(to)
        if short > 0.0001 { line.append((start.0 - first.0 * short, start.1 - first.1 * short)) }
        let steps = max(8, Int((to - from) / 1.5))
        for step in 0...steps { line.append(at(from + (to - from) * Double(step) / Double(steps))) }
        if long > 0.0001 { line.append((end.0 + last.0 * long, end.1 + last.1 * long)) }
        // every hook is the first one turned a quarter at a time
        line = line.map { point in
            var (x, y) = point
            for _ in 0..<hook { (x, y) = (-y, x) }
            return (x, y)
        }
        let half = width / 2
        func direction(_ i: Int) -> (Double, Double) {
            let a = line[max(0, i - 1)], b = line[min(line.count - 1, i + 1)]
            let dx = b.0 - a.0, dy = b.1 - a.1, length = max(hypot(dx, dy), 1e-9)
            return (dx / length, dy / length)
        }
        var outline: [(Double, Double)] = []
        for i in line.indices {
            let d = direction(i)
            outline.append((line[i].0 - d.1 * half, line[i].1 + d.0 * half))
        }
        // the far end: from the left edge round to the right
        let tailEnd = line.count - 1, endDirection = direction(tailEnd)
        for step in 1..<12 {
            let theta = Double.pi * Double(step) / 12
            let n = (-endDirection.1, endDirection.0)
            outline.append((line[tailEnd].0 - n.0 * half * cos(theta) + endDirection.0 * half * cap * sin(theta),
                            line[tailEnd].1 - n.1 * half * cos(theta) + endDirection.1 * half * cap * sin(theta)))
        }
        for i in line.indices.reversed() {
            let d = direction(i)
            outline.append((line[i].0 + d.1 * half, line[i].1 - d.0 * half))
        }
        let startDirection = direction(0)
        for step in 1..<12 {
            let theta = Double.pi * Double(step) / 12
            let n = (-startDirection.1, startDirection.0)
            outline.append((line[0].0 + n.0 * half * cos(theta) - startDirection.0 * half * cap * sin(theta),
                            line[0].1 + n.1 * half * cos(theta) - startDirection.1 * half * cap * sin(theta)))
        }
        let path = CGMutablePath()
        for (index, point) in outline.enumerated() {
            let place = CGPoint(x: point.0 * Double(scale), y: -point.1 * Double(scale))
            if index == 0 { path.move(to: place) } else { path.addLine(to: place) }
        }
        path.closeSubpath()
        return path
    }
}
#endif
