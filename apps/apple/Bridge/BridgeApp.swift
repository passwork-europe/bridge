// SPDX-License-Identifier: AGPL-3.0-only
import SwiftUI

/// Bridge for iPhone, iPad and Mac: one window with the web client inside (WebController). Links to a bridge that
/// the system hands the app — a universal link from a message, a QR code read by the camera — open in that window.
@main
struct BridgeApp: App {
    // notifications: the permission, the device token (Notifications.swift)
    #if os(macOS)
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    #else
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    #endif
    @StateObject private var controller = WebController()

    var body: some Scene {
        #if os(macOS)
        Window("Bridge", id: "main") {
            // as narrow as a phone (the page lays itself out as on one); no lower than the first screen's own height,
            // where the sidebar's foot lines up with the tool's (web/src/pages/pages.module.css)
            screen
                .frame(minWidth: 380, minHeight: 499)
                // the red button hides the window instead of closing it: the shortcut and the Share menu keep working
                .background(WindowKeeper())
        }
        // no title bar: the page's sidebar runs up under the window's buttons, as in Mac apps of today
        .windowStyle(.hiddenTitleBar)
        .defaultSize(width: 1180, height: 800)
        .windowResizability(.contentMinSize)
        .commands {
            // the settings live in the page (the gear in the window's corner); the menu item opens the same sheet
            CommandGroup(replacing: .appSettings) {
                Button("Settings…") {
                    controller.openSettings()
                }
                .keyboardShortcut(",", modifiers: .command)
            }
            #if DIRECT_DISTRIBUTION
            CommandGroup(after: .appInfo) {
                Button("Check for Updates…") {
                    SoftwareUpdate.shared.check()
                }
            }
            #endif
            // the same as the global shortcut, from the menu: what was copied last (the shortcut itself is set in Settings)
            CommandGroup(after: .newItem) {
                Button("Send Clipboard to Bridge") {
                    controller.quickSend?.press(copySelection: false)
                }
                Button("Create Secret Chat") {
                    controller.quickSend?.pressChat()
                }
                Button("Open Last Chat") {
                    controller.quickSend?.openLastChat()
                }
            }
        }
        #else
        WindowGroup {
            // an opaque cover while the app is not in front or the screen is recorded: the app switcher keeps a picture of the window
            ScreenGuard(controller: controller) { screen }
        }
        #endif
    }

    private var screen: some View {
        WebScreen(controller: controller)
            .ignoresSafeArea()
            .onOpenURL { url in
                if url.scheme == ShareStaging.urlScheme {
                    controller.open(shared: url)
                } else {
                    controller.open(link: url)
                }
            }
            .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                if let url = activity.webpageURL {
                    controller.open(link: url)
                }
            }
    }
}
