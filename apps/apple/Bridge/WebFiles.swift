// SPDX-License-Identifier: AGPL-3.0-only
import Foundation

/// The web client's files inside the app bundle (`web/`, copied there by `npm run build:apple`), and how a request
/// path maps to them. Foundation only, so the logic can be checked without an Apple SDK.
struct WebFiles {
    let root: URL

    /// The file for a request path: an existing file under the root, else the page itself — the client routes
    /// `/b/…`, `/connect` and the rest on its own. Nothing outside the root is ever reached: `..` steps back
    /// within the path only, never above its start.
    func file(for path: String) -> URL {
        var segments: [String] = []
        for segment in path.split(separator: "/") where segment != "." {
            if segment == ".." {
                _ = segments.popLast()
            } else {
                segments.append(String(segment))
            }
        }
        if !segments.isEmpty {
            let candidate = segments.reduce(root) { $0.appendingPathComponent($1) }
            var isDirectory: ObjCBool = false
            if FileManager.default.fileExists(atPath: candidate.path, isDirectory: &isDirectory), !isDirectory.boolValue {
                return candidate
            }
        }
        return root.appendingPathComponent("index.html")
    }

    /// The content type for a file, by its extension; text types carry their charset.
    static func contentType(for url: URL) -> String {
        switch url.pathExtension.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json", "map", "webmanifest": return "application/json; charset=utf-8"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "webp": return "image/webp"
        case "ico": return "image/x-icon"
        case "woff2": return "font/woff2"
        case "woff": return "font/woff"
        case "txt": return "text/plain; charset=utf-8"
        default: return "application/octet-stream"
        }
    }
}
