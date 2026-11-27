// SPDX-License-Identifier: AGPL-3.0-only
import Foundation
import WebKit

/// Serves the bundled web client on `app://bridge/…` — the origin the client runs on inside the app. A custom
/// scheme rather than `file://`: the page keeps a real origin (storage, the clipboard and Web Crypto all work as on
/// a site), and the server lets exactly this origin call its API (`APP_ORIGIN` in the server's config).
final class AppSchemeHandler: NSObject, WKURLSchemeHandler {
    static let scheme = "app"
    static let host = "bridge"
    static let origin = "app://bridge"

    private let files: WebFiles?
    private let inbox: ShareInbox

    /// `files` is nil when the bundle has no web client (a build without `npm run build:apple`); the app then
    /// shows what to do instead of a blank window. `inbox` holds what the Mac's Share menu sent.
    init(files: WebFiles?, inbox: ShareInbox) {
        self.files = files
        self.inbox = inbox
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.host == Self.host else {
            task.didFailWithError(URLError(.badURL))
            return
        }
        let body: Data
        let contentType: String
        var sharedID: String?
        if let id = ShareStaging.id(servedAt: url.path) {
            // a file from the Share menu, to the page that was told about it: once, then it is gone from the disk
            guard let file = inbox.file(id: id), let data = try? Data(contentsOf: file) else {
                task.didFailWithError(URLError(.fileDoesNotExist))
                return
            }
            body = data
            contentType = "application/octet-stream"
            sharedID = id
        } else if let files {
            let file = files.file(for: url.path)
            guard let data = FileManager.default.contents(atPath: file.path) else {
                task.didFailWithError(URLError(.fileDoesNotExist))
                return
            }
            body = data
            contentType = WebFiles.contentType(for: file)
        } else {
            body = Data(Self.missingClientPage.utf8)
            contentType = "text/html; charset=utf-8"
        }
        var headers = ["Content-Type": contentType, "Content-Length": String(body.count), "Cache-Control": sharedID == nil ? "no-cache" : "no-store", "X-Content-Type-Options": "nosniff"]
        if contentType.hasPrefix("text/html") {
            headers["Content-Security-Policy"] = files == nil ? Self.missingClientPolicy : Self.contentSecurityPolicy
            headers["Content-Security-Policy-Report-Only"] = Self.trustedTypesReport
            // a link to a bridge is a secret address: nothing it leads to is told where the visitor came from
            headers["Referrer-Policy"] = "no-referrer"
        }
        guard let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers) else {
            task.didFailWithError(URLError(.cannotParseResponse))
            return
        }
        // everything is answered at once, so a task can never be stopped halfway through
        task.didReceive(response)
        task.didReceive(body)
        task.didFinish()
        if let sharedID { inbox.served(id: sharedID) }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    /// The site's own policy (server/src/app.ts), with one difference: the client may talk to any HTTPS server —
    /// the one it ships with or the one the person chose — and to a plain-HTTP one on this machine for development.
    private static let contentSecurityPolicy = [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self'",
        "style-src-attr 'unsafe-inline'",
        "img-src 'self' data: blob:",
        // the map a person shows inside a shared place (web/src/lib/location.ts): only the providers' embeds, only on a press
        "frame-src https://www.google.com https://yandex.com https://yandex.ru",
        "connect-src 'self' https: http://localhost:* http://127.0.0.1:* http://*.local:*",
        "font-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
    ].joined(separator: "; ")

    /// Trusted Types as a report only, as on the site: a violation shows in the web inspector and nothing is blocked.
    private static let trustedTypesReport = "require-trusted-types-for 'script'; trusted-types 'none'"

    /// The page shown when the app holds no web client has a style element of its own and runs no script.
    private static let missingClientPolicy = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

    private static let missingClientPage = """
        <!doctype html>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Bridge</title>
        <style>
          body { margin: 0; display: grid; min-height: 100vh; place-items: center; font: 17px/1.5 -apple-system, system-ui, sans-serif; color: #000000; background: #f2f2f6; }
          @media (prefers-color-scheme: dark) { body { color: #e6e8ee; background: #1a1c1f; } }
          main { max-width: 420px; padding: 32px; }
          code { font-family: ui-monospace, Menlo, monospace; }
        </style>
        <main>
          <h1>The web client is missing</h1>
          <p>Build it and copy it into the app before running: in the repository, run <code>npm run build:apple</code>, then build the app again.</p>
        </main>
        """
}
