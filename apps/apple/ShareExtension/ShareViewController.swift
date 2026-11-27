// SPDX-License-Identifier: AGPL-3.0-only
import AppKit
import os
import UniformTypeIdentifiers

/// Bridge in the Mac's Share menu. Takes what the person shares — selected text, a link, one file — stages it in the
/// app group (Shared/ShareStaging.swift) and opens the app on it; the app seals it and puts the link on the clipboard
/// at once, with no window. The extension itself encrypts nothing and sends nothing: the sealing is the same code as
/// everywhere else, in the app.
final class ShareViewController: NSViewController {
    /// Steps of a share, never its content: `log show --predicate 'subsystem == "com.passwork.bridge"'`.
    private static let log = Logger(subsystem: "com.passwork.bridge", category: "share-extension")
    private let label = NSTextField(labelWithString: String(localized: "Opening Bridge…", comment: "Share menu sheet: shown while the shared item is handed to the Bridge app."))
    private let close = NSButton(title: String(localized: "Close", comment: "Share menu sheet button: closes the sheet after an error."), target: nil, action: nil)

    override func loadView() {
        label.alignment = .center
        label.lineBreakMode = .byWordWrapping
        label.maximumNumberOfLines = 3
        close.target = self
        close.action = #selector(cancel)
        close.isHidden = true
        let stack = NSStackView(views: [label, close])
        stack.orientation = .vertical
        stack.spacing = 12
        stack.edgeInsets = NSEdgeInsets(top: 20, left: 20, bottom: 20, right: 20)
        stack.frame = NSRect(x: 0, y: 0, width: 280, height: 110)
        label.preferredMaxLayoutWidth = 240
        view = stack
    }

    private var started = false

    override func viewDidAppear() {
        super.viewDidAppear()
        guard !started else { return }
        started = true
        Task { @MainActor in
            do {
                let id = try await stage()
                Self.log.info("staged, opening the app")
                try await openApp(id: id)
                Self.log.info("app opened")
                extensionContext?.completeRequest(returningItems: nil)
            } catch {
                Self.log.error("share failed: \(String(describing: error), privacy: .public)")
                show(error)
            }
        }
    }

    @objc private func cancel() {
        extensionContext?.cancelRequest(withError: CocoaError(.userCancelled))
    }

    private func show(_ error: Error) {
        label.stringValue = Self.message(for: error)
        close.isHidden = false
    }

    private static func message(for error: Error) -> String {
        switch error as? ShareStaging.Failure {
        case .textTooLarge: return String(localized: "This text is too large to share: Bridge takes up to 50 KB of text.", comment: "Share menu error.")
        case .fileTooLarge: return String(localized: "This file is over 100 MB, the most Bridge can share.", comment: "Share menu error.")
        case .notAFile: return String(localized: "Bridge shares files, not folders. Compress the folder first.", comment: "Share menu error. Compress is the Finder command that makes a .zip file.")
        case .nothingReadable: return String(localized: "Bridge could not read anything to share here.", comment: "Share menu error.")
        case .noContainer: return String(localized: "Bridge could not prepare the share. Open Bridge once and try again.", comment: "Share menu error: the shared folder of the app group is missing.")
        case .cannotOpenApp: return String(localized: "Bridge could not be opened. Open Bridge yourself and share again.", comment: "Share menu error.")
        case nil: return String(localized: "Bridge could not read this item. Try saving it as a file first.", comment: "Share menu error.")
        }
    }

    /// Reads the shared items. One file, or text and links (several are joined by line breaks). A file arrives as a
    /// file URL (Finder), or as the file's own data (Photos, Preview, browsers): the data is copied to a temporary
    /// folder first, which is removed once the share is staged.
    private func stage() async throws -> String {
        let providers = (extensionContext?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
        Self.log.info("share started: \(providers.map { $0.registeredTypeIdentifiers.joined(separator: ",") }.joined(separator: " | "), privacy: .public)")
        let scratch = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        defer { try? FileManager.default.removeItem(at: scratch) }
        var lines: [String] = []
        var file: URL?
        var fileType: String?
        for provider in providers {
            if provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
                guard file == nil, let url = try await Self.fileURL(of: provider) else { continue }
                file = url
                fileType = UTType(filenameExtension: url.pathExtension)?.preferredMIMEType
            } else if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
                if let url = try await Self.url(of: provider) { lines.append(url.absoluteString) }
            } else if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
                let item = try await provider.loadItem(forTypeIdentifier: UTType.plainText.identifier)
                if let text = item as? String ?? (item as? Data).flatMap({ String(data: $0, encoding: .utf8) }) ?? (item as? NSAttributedString)?.string {
                    lines.append(text)
                }
            } else if file == nil, let type = Self.dataType(of: provider) {
                file = try await Self.copyData(of: provider, type: type, into: scratch)
                fileType = type.preferredMIMEType
            }
        }
        let text = lines.isEmpty ? nil : lines.joined(separator: "\n")
        guard text != nil || file != nil else { throw ShareStaging.Failure.nothingReadable }
        let access = file?.startAccessingSecurityScopedResource() ?? false
        defer { if access { file?.stopAccessingSecurityScopedResource() } }
        return try ShareStaging.stage(text: text, file: file, fileType: fileType)
    }

    /// The first type the provider offers that is a file's content: an image, a movie, a PDF, any other data.
    private static func dataType(of provider: NSItemProvider) -> UTType? {
        provider.registeredTypeIdentifiers.compactMap { UTType($0) }.first { $0.conforms(to: .data) && !$0.conforms(to: .directory) }
    }

    /// Copies what the provider holds as data into `folder`, under a name that keeps the type's extension.
    private static func copyData(of provider: NSItemProvider, type: UTType, into folder: URL) async throws -> URL {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let base = provider.suggestedName.map { URL(fileURLWithPath: $0).deletingPathExtension().lastPathComponent } ?? ""
        let name = (base.isEmpty ? String(localized: "Shared item", comment: "File name (without extension) for a shared image or document that came without a name.") : base) + (type.preferredFilenameExtension.map { "." + $0 } ?? "")
        let copy = folder.appendingPathComponent(name)
        return try await withCheckedThrowingContinuation { continuation in
            // the provider's own file lives only until this handler returns
            _ = provider.loadFileRepresentation(forTypeIdentifier: type.identifier) { url, error in
                guard let url else { return continuation.resume(throwing: error ?? ShareStaging.Failure.nothingReadable) }
                do {
                    try FileManager.default.copyItem(at: url, to: copy)
                    continuation.resume(returning: copy)
                } catch {
                    continuation.resume(throwing: error)
                }
            }
        }
    }

    private static func fileURL(of provider: NSItemProvider) async throws -> URL? {
        let item = try await provider.loadItem(forTypeIdentifier: UTType.fileURL.identifier)
        if let url = item as? URL { return url }
        if let data = item as? Data { return URL(dataRepresentation: data, relativeTo: nil) }
        return nil
    }

    private static func url(of provider: NSItemProvider) async throws -> URL? {
        let item = try await provider.loadItem(forTypeIdentifier: UTType.url.identifier)
        if let url = item as? URL { return url }
        if let data = item as? Data { return URL(dataRepresentation: data, relativeTo: nil) }
        if let text = item as? String { return URL(string: text) }
        return nil
    }

    /// Opens the app that holds this extension (not whichever app claims the scheme) on the staged share; if that
    /// fails, the scheme's own handler. When neither opens, the staged folder is removed and the person is told.
    private func openApp(id: String) async throws {
        // Bridge.app/Contents/PlugIns/BridgeShare.appex → Bridge.app
        let app = Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        guard let link = ShareStaging.link(for: id) else { throw ShareStaging.Failure.noContainer }
        do {
            _ = try await NSWorkspace.shared.open([link], withApplicationAt: app, configuration: NSWorkspace.OpenConfiguration())
        } catch {
            guard NSWorkspace.shared.open(link) else {
                ShareStaging.remove(id: id)
                throw ShareStaging.Failure.cannotOpenApp
            }
        }
    }
}
