// SPDX-License-Identifier: AGPL-3.0-only
import Foundation

/// The shares the app has taken from the Share menu and not yet given away. A staged file is served to the page
/// only for an id the app itself accepted from a `bridge-share://` link, and only once.
final class ShareInbox {
    private var accepted = Set<String>()

    /// Takes a staged share by id. A share without a file is read and deleted at once; one with a file stays until
    /// the page has fetched it (`served(id:)`).
    func accept(id: String) -> ShareStaging.Manifest? {
        ShareStaging.sweep()
        guard !accepted.contains(id), let manifest = ShareStaging.manifest(id: id) else { return nil }
        if manifest.fileName == nil {
            ShareStaging.remove(id: id)
        } else {
            // the text is in memory now; only the file stays, and only until the page has it
            ShareStaging.removeManifest(id: id)
            accepted.insert(id)
        }
        return manifest
    }

    /// Drops every share still waiting (the app quits).
    func discardAll() {
        for id in accepted { ShareStaging.remove(id: id) }
        accepted = []
    }

    /// The file for an accepted id; nil for anything else.
    func file(id: String) -> URL? {
        accepted.contains(id) ? ShareStaging.file(id: id) : nil
    }

    /// The page has the file: nothing of the share stays on disk.
    func served(id: String) {
        accepted.remove(id)
        ShareStaging.remove(id: id)
    }
}
