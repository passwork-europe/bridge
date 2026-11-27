// SPDX-License-Identifier: AGPL-3.0-only
import Foundation
import WebKit
#if os(macOS)
import AppKit
#else
import UIKit
#endif

/// Where a received file goes. The web client decrypts a file on this device and hands it to the browser as a
/// download; here that download is a `WKDownload`, and this is the part that differs by platform:
/// - on the Mac, a Save panel asks where to put it before the bytes are written (as Safari does);
/// - on iPhone and iPad, the file lands in a private temporary folder and the share sheet offers Files, AirDrop and
///   every app that takes it; the copy is removed once the sheet closes.
@MainActor
final class FileSaver {
    private var staged: [ObjectIdentifier: URL] = [:]

    /// The most characters a saved name keeps (the web client's limit as well).
    static let maxNameLength = 255

    /// A file name that stays in its folder and is safe to show: the last path component of what the page suggested
    /// ("../../x" becomes "x"), without control characters (C0, DEL, C1), the line and paragraph separators or any bidirectional
    /// mark, override or isolate (U+061C, U+200E–U+200F, U+202A–U+202E, U+2066–U+2069) that turn a name into a different-looking one, at most 255 characters,
    /// and "file" when nothing usable is left. The name comes out of the encrypted header the sender wrote; the web
    /// client cleans it too (`sanitizeFileName` in `web/src/crypto/messages.ts`), and this is the second line.
    static func safeName(_ suggested: String) -> String {
        let cleaned = String(String.UnicodeScalarView(suggested.unicodeScalars.filter { !isUnsafe($0) }))
        let name = String((cleaned as NSString).lastPathComponent.prefix(maxNameLength))
        return name.isEmpty || name == "." || name == ".." ? "file" : name
    }

    private static func isUnsafe(_ scalar: Unicode.Scalar) -> Bool {
        switch scalar.value {
        case 0x00...0x1F, 0x7F...0x9F, 0x61C, 0x200E...0x200F, 0x2028...0x2029, 0x202A...0x202E, 0x2066...0x2069: return true
        default: return false
        }
    }

    func chooseDestination(for download: WKDownload, suggestedFilename: String, over webView: WKWebView, completion: @escaping (URL?) -> Void) {
        let filename = FileSaver.safeName(suggestedFilename)
        #if os(macOS)
        let panel = NSSavePanel()
        panel.nameFieldStringValue = filename
        panel.canCreateDirectories = true
        let finish: (NSApplication.ModalResponse) -> Void = { response in
            guard response == .OK, let url = panel.url else {
                completion(nil)
                return
            }
            // the panel has already asked about replacing; the download itself refuses to overwrite
            try? FileManager.default.removeItem(at: url)
            completion(url)
        }
        if let window = webView.window {
            panel.beginSheetModal(for: window, completionHandler: finish)
        } else {
            finish(panel.runModal())
        }
        #else
        let folder = FileManager.default.temporaryDirectory
            .appendingPathComponent("Downloads", isDirectory: true)
            .appendingPathComponent(UUID().uuidString, isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        } catch {
            completion(nil)
            return
        }
        let url = folder.appendingPathComponent(filename)
        staged[ObjectIdentifier(download)] = url
        completion(url)
        #endif
    }

    func finished(_ download: WKDownload, over webView: WKWebView) {
        #if os(iOS)
        guard let url = staged.removeValue(forKey: ObjectIdentifier(download)) else { return }
        let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        if let popover = sheet.popoverPresentationController {
            // on the iPad the sheet is a popover; it points at the middle of the window, where the file was
            popover.sourceView = webView
            popover.sourceRect = CGRect(x: webView.bounds.midX, y: webView.bounds.midY, width: 1, height: 1)
            popover.permittedArrowDirections = []
        }
        sheet.completionWithItemsHandler = { _, _, _, _ in
            try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
        }
        Platform.presenter(for: webView)?.present(sheet, animated: true)
        #endif
    }

    func failed(_ download: WKDownload) {
        #if os(iOS)
        if let url = staged.removeValue(forKey: ObjectIdentifier(download)) {
            try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
        }
        #endif
    }
}
