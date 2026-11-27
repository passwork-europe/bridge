// SPDX-License-Identifier: AGPL-3.0-only
import SwiftUI

#if os(iOS)
/// What stands in front of the page whenever the screen could be photographed by the system or watched by someone else:
/// iOS keeps a picture of the app's window for the app switcher the moment the app leaves the front, and a screen
/// recording or a mirrored display shows whatever is on it. The cover is opaque, with the page's own background, so
/// neither sees a secret.
struct PrivacyCover: View {
    var body: some View {
        ZStack {
            Color("PageBackground")
            Image(systemName: "lock.fill")
                .font(.system(size: 34, weight: .regular))
                .foregroundStyle(.secondary)
                .accessibilityHidden(true)
        }
        .ignoresSafeArea()
    }
}

/// Shows `content`, and the cover over it while the app is not in front (`.inactive`, `.background`: the app switcher, the
/// Control Center, a call) and while the screen is being recorded or mirrored. The page is told too, so that a secret it
/// is showing goes back to dots (web/src/hooks/useAutoHide.ts) and is not on the screen when the app returns.
struct ScreenGuard<Content: View>: View {
    @Environment(\.scenePhase) private var phase
    @State private var captured = ScreenGuard.isCaptured()
    let controller: WebController
    let content: Content

    init(controller: WebController, @ViewBuilder content: () -> Content) {
        self.controller = controller
        self.content = content()
    }

    private var covered: Bool { phase != .active || captured }

    var body: some View {
        ZStack {
            content
            if covered { PrivacyCover() }
        }
        .onChange(of: covered) { isCovered in
            if isCovered { controller.hideSecrets() }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIScreen.capturedDidChangeNotification)) { _ in
            captured = Self.isCaptured()
        }
        .onAppear { captured = Self.isCaptured() }
    }

    /// Any screen of this app's scenes is being recorded, mirrored or sent to AirPlay.
    static func isCaptured() -> Bool {
        UIApplication.shared.connectedScenes
            .compactMap { ($0 as? UIWindowScene)?.screen }
            .contains { $0.isCaptured }
    }
}
#endif
