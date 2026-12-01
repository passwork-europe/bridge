// SPDX-License-Identifier: AGPL-3.0-only
import Foundation
import Security
import WebKit

/// Where the bundled client keeps the key of an offline chat copy (web/src/offline/vault.ts, docs/specs/secret-chat.md CHAT-OF-12):
/// one message handler (`window.webkit.messageHandlers.bridgeKeychain`) that answers the bundled client and nobody else. The key
/// goes in the Keychain, readable only while the device is unlocked, never synchronised and never in a backup that moves to
/// another device; the page keeps the chat's ciphertext in its own storage, which is useless without this key.
@MainActor
final class KeychainMessages: NSObject, WKScriptMessageHandlerWithReply {
    static let name = "bridgeKeychain"
    private static let service = "com.passwork.bridge.offline-copy"

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == AppSchemeHandler.scheme, origin.host == AppSchemeHandler.host else {
            replyHandler(nil, "refused")
            return
        }
        guard let body = message.body as? [String: Any], let operation = body["op"] as? String, let id = body["id"] as? String, Self.isValid(id: id) else {
            replyHandler(nil, "invalid")
            return
        }
        switch operation {
        case "put":
            guard let value = body["value"] as? String, !value.isEmpty, value.utf8.count <= 256 else {
                replyHandler(nil, "invalid")
                return
            }
            if Self.put(id: id, value: value) {
                replyHandler(true, nil)
            } else {
                replyHandler(nil, "failed")
            }
        case "get":
            // "no key" is an answer (nil); any other failure is an error, so a locked Keychain never reads as a missing key
            let result = Self.get(id: id)
            if result.ok {
                replyHandler(result.value, nil)
            } else {
                replyHandler(nil, "failed")
            }
        case "delete":
            Self.delete(id: id)
            replyHandler(true, nil)
        default:
            replyHandler(nil, "invalid")
        }
    }

    /// A bridge id as the server makes them: letters, digits, `-` and `_`, never long.
    static func isValid(id: String) -> Bool {
        guard !id.isEmpty, id.utf8.count <= 64 else { return false }
        return id.unicodeScalars.allSatisfy { ($0.value >= 48 && $0.value <= 57) || ($0.value >= 65 && $0.value <= 90) || ($0.value >= 97 && $0.value <= 122) || $0 == "-" || $0 == "_" }
    }

    private static func query(id: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: id,
            kSecAttrSynchronizable as String: false,
        ]
    }

    @discardableResult
    private static func delete(id: String) -> Bool {
        let status = SecItemDelete(query(id: id) as CFDictionary)
        return status == errSecSuccess || status == errSecItemNotFound
    }

    private static func put(id: String, value: String) -> Bool {
        delete(id: id)
        var item = query(id: id)
        item[kSecValueData as String] = Data(value.utf8)
        item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
    }

    private static func get(id: String) -> (value: String?, ok: Bool) {
        var item = query(id: id)
        item[kSecReturnData as String] = true
        item[kSecMatchLimit as String] = kSecMatchLimitOne
        var found: CFTypeRef?
        let status = SecItemCopyMatching(item as CFDictionary, &found)
        if status == errSecItemNotFound { return (nil, true) }
        guard status == errSecSuccess, let data = found as? Data else { return (nil, false) }
        return (String(data: data, encoding: .utf8), true)
    }
}
