// SPDX-License-Identifier: AGPL-3.0-only
import Foundation

/// How the Share menu's extension hands what it was given to the app. The extension may not talk to the app's web
/// view, so it leaves the share in a folder of the app group's container — a `manifest.json` and the file, if any —
/// and opens the app with that folder's id (`bridge-share://open?id=<id>`). The app reads the folder, gives the
/// page its text and serves the file to it once; then the folder is deleted. Nothing is sent anywhere here: it is
/// plain text on this Mac for a moment, in a folder only the two apps of this team can open.
///
/// Foundation only: this file is compiled into the app and into the extension.
enum ShareStaging {
    /// What was shared: a text or a link, a file, or both. The file itself sits beside the manifest as `file`.
    struct Manifest: Codable, Equatable {
        var text: String?
        var fileName: String?
        var fileType: String?
    }

    enum Failure: Error, Equatable {
        case noContainer
        case textTooLarge
        case fileTooLarge
        case notAFile
        case nothingReadable
        case cannotOpenApp
    }

    static let urlScheme = "bridge-share"
    /// A text over this is refused: the page allows 50 KB (MAX_TEXT_BYTES in web/src/lib/format.ts).
    static let maxTextBytes = 50 * 1024
    /// As on the site: 100 MB.
    static let maxFileBytes = 100 * 1024 * 1024
    /// A share nobody picked up (the app did not start) is deleted after this many seconds.
    static let staleAfter: TimeInterval = 3600

    private static let manifestName = "manifest.json"
    private static let fileName = "file"

    /// The app group both apps belong to, written into each Info.plist from `APP_GROUP_IDENTIFIER` (Bridge.xcconfig).
    private static var group: String? {
        Bundle.main.object(forInfoDictionaryKey: "BridgeAppGroup") as? String
    }

    private static var root: URL? {
        guard let group, let base = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else { return nil }
        return base.appendingPathComponent("Share", isDirectory: true)
    }

    /// An id is a lower-case UUID, the only thing ever joined to a path here.
    static func isID(_ id: String) -> Bool {
        UUID(uuidString: id) != nil && id == id.lowercased()
    }

    private static func folder(_ id: String) -> URL? {
        guard isID(id) else { return nil }
        return root?.appendingPathComponent(id, isDirectory: true)
    }

    /// The link that opens the app on a staged share.
    static func link(for id: String) -> URL? {
        URL(string: "\(urlScheme)://open?id=\(id)")
    }

    /// The id in a `bridge-share://open?id=…` link; nil for anything else.
    static func id(in url: URL) -> String? {
        guard url.scheme == urlScheme, url.host == "open",
              let id = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "id" })?.value,
              isID(id) else { return nil }
        return id
    }

    /// Stages a share and returns its id. `file` is copied, not moved: it belongs to the person. A failure at any step
    /// removes the folder it began, so nothing half-staged stays behind.
    static func stage(text: String?, file: URL?, fileType: String?) throws -> String {
        if let text, text.utf8.count > maxTextBytes { throw Failure.textTooLarge }
        guard let root else { throw Failure.noContainer }
        sweep()
        let id = UUID().uuidString.lowercased()
        guard let folder = folder(id) else { throw Failure.noContainer }
        let files = FileManager.default
        try files.createDirectory(at: root, withIntermediateDirectories: true)
        // a share is not something to keep: no backup or snapshot of it
        var excluded = URLResourceValues()
        excluded.isExcludedFromBackup = true
        var rootURL = root
        try? rootURL.setResourceValues(excluded)
        try files.createDirectory(at: folder, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
        do {
            var manifest = Manifest(text: text, fileName: nil, fileType: nil)
            if let file {
                let values = try file.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
                guard values.isRegularFile == true else { throw Failure.notAFile }
                guard (values.fileSize ?? 0) <= maxFileBytes else { throw Failure.fileTooLarge }
                let copy = folder.appendingPathComponent(fileName)
                try files.copyItem(at: file, to: copy)
                try files.setAttributes([.posixPermissions: 0o600], ofItemAtPath: copy.path)
                manifest.fileName = file.lastPathComponent
                manifest.fileType = fileType
            }
            let data = try JSONEncoder().encode(manifest)
            try data.write(to: folder.appendingPathComponent(manifestName), options: .atomic)
            try files.setAttributes([.posixPermissions: 0o600], ofItemAtPath: folder.appendingPathComponent(manifestName).path)
        } catch {
            try? files.removeItem(at: folder)
            throw error
        }
        return id
    }

    /// What a staged share holds; nil when there is none by that id.
    static func manifest(id: String) -> Manifest? {
        guard let folder = folder(id), let data = FileManager.default.contents(atPath: folder.appendingPathComponent(manifestName).path) else { return nil }
        return try? JSONDecoder().decode(Manifest.self, from: data)
    }

    /// The staged file, if the share has one.
    static func file(id: String) -> URL? {
        guard let folder = folder(id) else { return nil }
        let url = folder.appendingPathComponent(fileName)
        return FileManager.default.fileExists(atPath: url.path) ? url : nil
    }

    /// Deletes the manifest and keeps the file: the text is in memory by then, and a replayed link finds nothing.
    static func removeManifest(id: String) {
        if let folder = folder(id) { try? FileManager.default.removeItem(at: folder.appendingPathComponent(manifestName)) }
    }

    static func remove(id: String) {
        if let folder = folder(id) { try? FileManager.default.removeItem(at: folder) }
    }

    /// Deletes every staged share older than `staleAfter`.
    static func sweep(now: Date = Date()) {
        guard let root, let entries = try? FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: [.contentModificationDateKey]) else { return }
        for entry in entries {
            let modified = (try? entry.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? .distantPast
            if now.timeIntervalSince(modified) > staleAfter { try? FileManager.default.removeItem(at: entry) }
        }
    }

    /// `/_share/<id>/file` → the id; nil for any other path. The only route that reaches a staged file.
    static func id(servedAt path: String) -> String? {
        let parts = path.split(separator: "/", omittingEmptySubsequences: true).map(String.init)
        guard parts.count == 3, parts[0] == "_share", parts[2] == fileName, isID(parts[1]) else { return nil }
        return parts[1]
    }
}
