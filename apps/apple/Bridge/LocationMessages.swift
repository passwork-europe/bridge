// SPDX-License-Identifier: AGPL-3.0-only
import CoreLocation
import Foundation
import WebKit

/// Where the device is, for the chat's pin (web/src/lib/location.ts): one message handler
/// (`window.webkit.messageHandlers.bridgeLocation`) that answers the bundled client and nobody else. The page's own
/// `navigator.geolocation` does not work on the app's `app://` origin, so in the app the page asks here. The system asks the
/// person for permission the first time; the position is read once, on the press, and never kept.
@MainActor
final class LocationMessages: NSObject, WKScriptMessageHandlerWithReply, CLLocationManagerDelegate {
    static let name = "bridgeLocation"

    private let manager = CLLocationManager()
    private var waiting: [(Any?, String?) -> Void] = []

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBest
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == AppSchemeHandler.scheme, origin.host == AppSchemeHandler.host else {
            replyHandler(nil, "refused")
            return
        }
        waiting.append(replyHandler)
        guard waiting.count == 1 else { return }
        switch manager.authorizationStatus {
        case .notDetermined:
            // the answer comes to locationManagerDidChangeAuthorization
            manager.requestWhenInUseAuthorization()
        case .denied, .restricted:
            finish(nil, "denied")
        default:
            manager.requestLocation()
        }
    }

    private func finish(_ value: Any?, _ error: String?) {
        let handlers = waiting
        waiting = []
        for handler in handlers { handler(value, error) }
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        MainActor.assumeIsolated {
            guard !waiting.isEmpty else { return }
            switch manager.authorizationStatus {
            case .notDetermined: break
            case .denied, .restricted: finish(nil, "denied")
            default: manager.requestLocation()
            }
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        MainActor.assumeIsolated {
            guard let last = locations.last else {
                finish(nil, "unavailable")
                return
            }
            finish(["latitude": last.coordinate.latitude, "longitude": last.coordinate.longitude, "accuracy": last.horizontalAccuracy], nil)
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        MainActor.assumeIsolated {
            let denied = (error as? CLError)?.code == .denied
            finish(nil, denied ? "denied" : "unavailable")
        }
    }
}
