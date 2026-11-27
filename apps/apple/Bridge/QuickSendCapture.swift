// SPDX-License-Identifier: AGPL-3.0-only
#if os(macOS)
import AppKit
import Carbon.HIToolbox
import UniformTypeIdentifiers

/// What the quick-send shortcut takes: the selection of the app in front, else what was copied last. The selection is
/// had by pressing ⌘C there, which the system allows only after the person has switched Accessibility on for Bridge;
/// without it Bridge reads the clipboard. The Mac App Store build (the default) never presses ⌘C and never asks for
/// Accessibility; the build for the website adds `-DDIRECT_DISTRIBUTION` (apps/apple/README.md). The text is held in memory and the file is copied by the caller; nothing is
/// written to the log.
enum QuickSendCapture {
    enum Source {
        case selection
        case clipboard
        /// The Share menu's extension (QuickSend.send(shared:id:)).
        case share
        /// A file dropped on the menu bar icon (QuickSend.send(dropped:)).
        case drop
    }

    struct Captured {
        var text: String?
        var file: URL?
        var fileType: String?
        var source: Source
    }

    enum Failure: Error {
        case nothing
        case textTooLong
        case severalFiles
        case folder
        case fileTooLarge
        /// Finder is in front and Bridge may not press ⌘C there: the clipboard would be an older thing, not the file picked.
        case needsAccessibility
        /// Finder is in front, Bridge may press ⌘C, and nothing was copied.
        case nothingSelected

        var message: String {
            switch self {
            case .nothing: return String(localized: "Select or copy some text or a file first.", comment: "Notice: the quick send shortcut found nothing to send.")
            case .textTooLong: return String(localized: "That text is longer than \(ShareStaging.maxTextBytes / 1024) KB.", comment: "Notice: the text is over the size limit. The placeholder is a number of kilobytes (50).")
            case .severalFiles: return String(localized: "Quick send takes one file at a time.", comment: "Notice: several files were copied or selected.")
            case .folder: return String(localized: "A folder cannot be sent. Pick a file.", comment: "Notice: a folder was copied or selected.")
            case .fileTooLarge: return String(localized: "That file is larger than \(ShareStaging.maxFileBytes / 1024 / 1024) MB.", comment: "Notice: the file is over the size limit. The placeholder is a number of megabytes (100).")
            case .needsAccessibility: return String(localized: "Allow Accessibility to send the selection", comment: "Notice in Finder: Bridge needs the macOS Accessibility permission (System Settings → Privacy & Security → Accessibility) to copy the selected file.")
            case .nothingSelected: return String(localized: "Nothing selected", comment: "Notice in Finder: no file was selected when the shortcut was pressed.")
            }
        }
    }

    static let finder = "com.apple.finder"

    /// Whether this build may press ⌘C in the app in front (the website build only).
    static let canCopySelection: Bool = {
        #if DIRECT_DISTRIBUTION
        true
        #else
        false
        #endif
    }()
    #if DIRECT_DISTRIBUTION
    /// The system's Accessibility prompt is shown once per launch; after that the notice alone says what to do.
    private static var askedForAccessibility = false
    #endif

    /// Reads what to send. `copySelection` presses ⌘C in the app in front first (the shortcut); the menu item passes false,
    /// since Bridge itself is in front then. In Finder the clipboard is never a stand-in for the selection: it holds
    /// whatever was copied last, often the link of the last send.
    @MainActor
    static func read(copySelection: Bool) async -> Result<Captured, Failure> {
        let board = NSPasteboard.general
        var source = Source.clipboard
        #if DIRECT_DISTRIBUTION
        if copySelection {
            let inFinder = NSWorkspace.shared.frontmostApplication?.bundleIdentifier == finder
            if AXIsProcessTrusted() {
                let before = board.changeCount
                await waitForModifiersReleased()
                pressCommandC()
                if await waitForChange(of: board, since: before) {
                    source = .selection
                } else if inFinder {
                    return .failure(.nothingSelected)
                }
            } else if inFinder {
                if !askedForAccessibility {
                    askedForAccessibility = true
                    _ = AXIsProcessTrustedWithOptions(["AXTrustedCheckOptionPrompt": true] as CFDictionary)
                }
                return .failure(.needsAccessibility)
            }
        }
        #endif
        return contents(of: board, source: source)
    }

    /// One regular file within the size limit, from what was copied or dropped.
    static func file(in urls: [URL], source: Source) -> Result<Captured, Failure> {
        guard urls.count == 1, let url = urls.first else { return .failure(.severalFiles) }
        let values = try? url.resourceValues(forKeys: [.isRegularFileKey, .isDirectoryKey, .fileSizeKey])
        if values?.isDirectory == true { return .failure(.folder) }
        guard values?.isRegularFile == true else { return .failure(.nothing) }
        if (values?.fileSize ?? 0) > ShareStaging.maxFileBytes { return .failure(.fileTooLarge) }
        let type = UTType(filenameExtension: url.pathExtension)?.preferredMIMEType
        return .success(Captured(text: nil, file: url, fileType: type, source: source))
    }

    static func contents(of board: NSPasteboard, source: Source) -> Result<Captured, Failure> {
        let urls = board.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL] ?? []
        if !urls.isEmpty { return file(in: urls, source: source) }
        guard let text = board.string(forType: .string), !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            return .failure(.nothing)
        }
        // the last thing Bridge copied is its own link: sending it again as a text is never what a press meant
        if source == .clipboard, QuickSendRules.bridgeLink(text.trimmingCharacters(in: .whitespacesAndNewlines)) != nil { return .failure(.nothing) }
        if text.utf8.count > ShareStaging.maxTextBytes { return .failure(.textTooLong) }
        return .success(Captured(text: text, file: nil, fileType: nil, source: source))
    }

    #if DIRECT_DISTRIBUTION
    /// The shortcut's own keys must be up before ⌘C goes out, or the app in front would read ⌃⌥⌘C.
    private static func waitForModifiersReleased() async {
        let deadline = Date().addingTimeInterval(0.8)
        let held: NSEvent.ModifierFlags = [.command, .option, .control, .shift]
        while !NSEvent.modifierFlags.intersection(held).isEmpty, Date() < deadline {
            try? await Task.sleep(nanoseconds: 20_000_000)
        }
    }

    /// The key that types "c" on the current layout (Dvorak, Colemak…); the ANSI position 8 when the layout has no data.
    private static func keyCodeForC() -> CGKeyCode {
        guard let source = TISCopyCurrentKeyboardLayoutInputSource()?.takeRetainedValue(),
              let raw = TISGetInputSourceProperty(source, kTISPropertyUnicodeKeyLayoutData) else { return 8 }
        let data = unsafeBitCast(raw, to: CFData.self)
        guard let bytes = CFDataGetBytePtr(data) else { return 8 }
        let layout = UnsafeRawPointer(bytes).assumingMemoryBound(to: UCKeyboardLayout.self)
        for code in 0..<128 {
            var dead: UInt32 = 0
            var length = 0
            var chars = [UniChar](repeating: 0, count: 4)
            let status = UCKeyTranslate(layout, UInt16(code), UInt16(kUCKeyActionDown), 0, UInt32(LMGetKbdType()),
                                        OptionBits(kUCKeyTranslateNoDeadKeysBit), &dead, 4, &length, &chars)
            if status == noErr, length == 1, chars[0] == 0x63 { return CGKeyCode(code) }
        }
        return 8
    }

    private static func pressCommandC() {
        // a private source: the keys the person still holds are not mixed into this press
        let source = CGEventSource(stateID: .privateState)
        let c = keyCodeForC()
        for down in [true, false] {
            let event = CGEvent(keyboardEventSource: source, virtualKey: c, keyDown: down)
            event?.flags = .maskCommand
            event?.post(tap: .cghidEventTap)
        }
    }

    /// True once the clipboard has changed (the app copied its selection), false after 0.6 s of nothing: no selection.
    private static func waitForChange(of board: NSPasteboard, since count: Int) async -> Bool {
        let deadline = Date().addingTimeInterval(0.6)
        while board.changeCount == count, Date() < deadline {
            try? await Task.sleep(nanoseconds: 20_000_000)
        }
        guard board.changeCount != count else { return false }
        // an app may write its types one after another
        try? await Task.sleep(nanoseconds: 80_000_000)
        return true
    }
    #endif
}
#endif
