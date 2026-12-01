// SPDX-License-Identifier: AGPL-3.0-only
import Foundation

/// What an appcast says about the newest release. Foundation only, so Checks/update-check.sh runs it on its own.
enum AppcastRules {
    struct Release: Equatable {
        let build: Int
        let version: String
    }

    /// The release with the highest build number in the feed; nil when the feed has none or is not XML.
    static func newest(in feed: Data) -> Release? {
        let reader = Reader()
        let parser = XMLParser(data: feed)
        parser.delegate = reader
        guard parser.parse() else { return nil }
        return reader.releases.max { $0.build < $1.build }
    }

    /// The feed's release is newer than the installed build.
    static func isNewer(_ release: Release, than installed: Int) -> Bool {
        release.build > installed
    }

    private final class Reader: NSObject, XMLParserDelegate {
        var releases: [Release] = []
        private var text = ""
        private var build: Int?
        private var version: String?

        func parser(_ parser: XMLParser, didStartElement name: String, namespaceURI: String?, qualifiedName: String?, attributes: [String: String] = [:]) {
            text = ""
            if name == "item" {
                build = nil
                version = nil
            }
        }

        func parser(_ parser: XMLParser, foundCharacters string: String) {
            text += string
        }

        func parser(_ parser: XMLParser, didEndElement name: String, namespaceURI: String?, qualifiedName: String?) {
            let value = text.trimmingCharacters(in: .whitespacesAndNewlines)
            switch name {
            case "sparkle:version": build = Int(value)
            case "sparkle:shortVersionString": version = value
            case "item":
                if let build, let version { releases.append(Release(build: build, version: version)) }
            default: break
            }
        }
    }
}
// --- end of the rules

#if os(macOS) && DIRECT_DISTRIBUTION
import AppKit

/// Updates of the Mac app from the website. The build for the website carries Sparkle (apps/apple/ci_scripts/sparkle.sh puts it
/// into the exported app); the App Store and iOS builds do not, and this code is compiled out of them. Sparkle is loaded from the
/// app's own Frameworks folder when the app starts, so the project needs no package. It checks once a day, asks before it installs,
/// and replaces the whole app, so a new icon arrives with the update. The feed and the public key are in the app's Info.plist.
final class SoftwareUpdate {
    static let shared = SoftwareUpdate()

    /// Sparkle's `SPUStandardUpdaterController`; nil when this copy of the app has no Sparkle (a build from source).
    private var controller: NSObject?

    /// The website build always offers «Check for Updates…»: Sparkle's own window when Sparkle is in this copy, otherwise a check
    /// against the appcast with a window of ours (a build from source or from Xcode has no Sparkle, and a menu item that
    /// does nothing is worse than none).
    var isAvailable: Bool { true }

    /// Sparkle is in this copy of the app and running.
    private var hasSparkle: Bool { controller != nil }

    private static let feed = URL(string: "\(BridgeConfig.defaultServer)/download/appcast.xml")
    private static let download = URL(string: "\(BridgeConfig.defaultServer)/download/Bridge.dmg")

    private init() {}

    /// Starts the automatic checks; called once at launch.
    func start() {
        guard controller == nil,
              let frameworks = Bundle.main.privateFrameworksURL,
              let sparkle = Bundle(url: frameworks.appendingPathComponent("Sparkle.framework")),
              sparkle.load(),
              let type = NSClassFromString("SPUStandardUpdaterController") as? NSObject.Type else { return }
        // -initWithStartingUpdater:updaterDelegate:userDriverDelegate:
        let selector = NSSelectorFromString("initWithStartingUpdater:updaterDelegate:userDriverDelegate:")
        typealias Initializer = @convention(c) (AnyObject, Selector, Bool, AnyObject?, AnyObject?) -> Unmanaged<AnyObject>
        // `alloc()` is unavailable in Swift: the runtime call returns the new object with one reference that is ours
        let cls: AnyObject = type
        guard let instance = cls.perform(NSSelectorFromString("alloc"))?.takeRetainedValue() as? NSObject else { return }
        // an init method consumes the object it is given; Swift releases `instance` itself, so give the init one more reference
        _ = Unmanaged.passRetained(instance)
        let initialize = unsafeBitCast(instance.method(for: selector), to: Initializer.self)
        controller = initialize(instance, selector, true, nil, nil).takeRetainedValue() as? NSObject
    }

    /// The menu item «Check for Updates…».
    func check() {
        if hasSparkle {
            _ = controller?.perform(NSSelectorFromString("checkForUpdates:"), with: nil)
        } else {
            checkAppcast()
        }
    }

    /// Without Sparkle: read the appcast, compare it with this app's build and say which it is.
    private func checkAppcast() {
        let info = Bundle.main.infoDictionary
        let installed = Int(info?["CFBundleVersion"] as? String ?? "") ?? 0
        let current = info?["CFBundleShortVersionString"] as? String ?? ""
        let configured = (info?["SUFeedURL"] as? String).flatMap(URL.init(string:))
        guard let feed = configured ?? Self.feed else { return }
        var request = URLRequest(url: feed, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.setValue("application/xml", forHTTPHeaderField: "Accept")
        URLSession.shared.dataTask(with: request) { data, response, _ in
            let ok = (response as? HTTPURLResponse)?.statusCode == 200
            let release = ok ? data.flatMap { AppcastRules.newest(in: $0) } : nil
            DispatchQueue.main.async {
                guard let release else { return Self.tell(failed: true, current: current) }
                if AppcastRules.isNewer(release, than: installed) {
                    Self.offer(release.version, current: current)
                } else {
                    Self.tell(failed: false, current: current)
                }
            }
        }.resume()
    }

    private static func tell(failed: Bool, current: String) {
        let alert = NSAlert()
        if failed {
            alert.messageText = String(localized: "Could not check for updates", comment: "Mac app, update check failed. Window title.")
            alert.informativeText = String(localized: "Check your internet connection and try again.", comment: "Mac app, update check failed: the text under the title.")
            alert.alertStyle = .warning
        } else {
            alert.messageText = String(localized: "Bridge is up to date", comment: "Mac app, update check result: this copy is the newest. Window title.")
            alert.informativeText = String(localized: "You have the latest version, \(current).", comment: "Mac app, update check result: the text under the title; %@ is the version number.")
        }
        alert.addButton(withTitle: String(localized: "OK", comment: "Mac app: button that closes a message."))
        NSApp.activate(ignoringOtherApps: true)
        alert.runModal()
    }

    private static func offer(_ version: String, current: String) {
        let alert = NSAlert()
        alert.messageText = String(localized: "A new version of Bridge is available", comment: "Mac app, update check result: a newer version exists. Window title.")
        alert.informativeText = String(localized: "Version \(version) is available. You have version \(current).", comment: "Mac app, update check result: the first %@ is the new version number, the second the installed one.")
        alert.addButton(withTitle: String(localized: "Download", comment: "Mac app, update check result: button that opens the download of the new version."))
        alert.addButton(withTitle: String(localized: "Later", comment: "Mac app, update check result: button that dismisses the offer."))
        NSApp.activate(ignoringOtherApps: true)
        if alert.runModal() == .alertFirstButtonReturn, let url = Self.download { NSWorkspace.shared.open(url) }
    }
}
#endif
