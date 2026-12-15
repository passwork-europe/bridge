// SPDX-License-Identifier: AGPL-3.0-only
import Foundation
import UserNotifications
#if os(macOS)
import AppKit
#else
import UIKit
#endif

/// Push notifications: the app asks once, registers with Apple and hands its device token to the page, which gives
/// it to the server with the bridges it follows and with its nearby presence (server/src/push.ts). The server only
/// ever says that something happened — a secret opened, someone joined, a new message, an offer nearby — never what.
///
/// While the app is in front the page already shows all of it, so a notification that arrives then stays silent.
final class Notifications: NSObject, UNUserNotificationCenterDelegate {
    static let shared = Notifications()

    /// The device token in hex and the APNs service it belongs to, once Apple has issued it.
    private(set) var token: (hex: String, env: String)?
    /// Told when the token arrives (the page may already be open).
    var onToken: ((String, String) -> Void)?

    /// Builds from Xcode get their tokens from Apple's development service, App Store builds from production.
    static var environment: String {
        #if DEBUG
        return "sandbox"
        #else
        return "production"
        #endif
    }

    /// Asks the person once (the system remembers the answer) and registers for remote notifications if allowed.
    func start() {
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
            guard granted else { return }
            DispatchQueue.main.async {
                #if os(macOS)
                NSApplication.shared.registerForRemoteNotifications()
                #else
                UIApplication.shared.registerForRemoteNotifications()
                #endif
            }
        }
    }

    func registered(deviceToken: Data) {
        let hex = deviceToken.map { String(format: "%02x", $0) }.joined()
        token = (hex, Self.environment)
        onToken?(hex, Self.environment)
    }

    // the app is in front: the page shows what happened, the notification stays quiet
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([])
    }

    // a tap brings the app forward; the page it shows reconnects and catches up by itself
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void) {
        completionHandler()
    }
}

#if os(macOS)
final class AppDelegate: NSObject, NSApplicationDelegate {
    /// Takes a `bridge-share://` link from the Share menu's extension; set by the WebController.
    static var openShare: ((URL) -> Void)?

    /// No Dock icon when the person turned it off (Settings); QuickSend keeps the menu bar icon on in that case.
    func applicationWillFinishLaunching(_ notification: Notification) {
        if !QuickSend.storedDockShown { QuickSend.applyDock(false) }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        Notifications.shared.start()
    }

    /// The send shortcut lives in the app: without a window it goes on (⌘Q quits).
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }

    /// A click on the Dock icon, or opening Bridge again, brings the hidden window back.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        guard !flag, Self.showWindow() else { return true }
        return false
    }

    /// Brings Bridge's window to the front, hidden or not; false when there is none yet.
    @discardableResult
    static func showWindow() -> Bool {
        guard let window = NSApp.windows.first(where: { $0.delegate is HideOnClose }) else { return false }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        return true
    }

    /// The Share menu's link, heard here as well as by the window's `onOpenURL`, which a hidden window may not run;
    /// the inbox takes a share once, so the second hearing does nothing.
    func application(_ application: NSApplication, open urls: [URL]) {
        for url in urls where url.scheme == ShareStaging.urlScheme { Self.openShare?(url) }
    }

    func application(_ application: NSApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Notifications.shared.registered(deviceToken: deviceToken)
    }
}
#else
final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        Notifications.shared.start()
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Notifications.shared.registered(deviceToken: deviceToken)
    }
}
#endif
