// SPDX-License-Identifier: AGPL-3.0-only
import Foundation
import WebKit
#if os(iOS)
import AVFoundation
import UIKit

/// Reads a QR code with the camera, for the Scan tab (web/src/lib/qrScan.ts): one message handler
/// (`window.webkit.messageHandlers.bridgeScan`) that answers the bundled client and nobody else. The page's own camera
/// access does not work on the app's `app://` origin, so in the app the shell opens the camera in a sheet over the page,
/// returns the first QR code's text and closes. Nothing is recorded or kept; the page decides what the text may open.
/// Replies: the text; `cancelled` (the person closed the sheet); `denied` (no camera permission); `unavailable`.
@MainActor
final class ScanMessages: NSObject, WKScriptMessageHandlerWithReply {
    static let name = "bridgeScan"

    private var busy = false

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == AppSchemeHandler.scheme, origin.host == AppSchemeHandler.host,
              let web = message.webView, let top = Platform.presenter(for: web), !busy else {
            replyHandler(nil, "unavailable")
            return
        }
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            present(over: top, reply: replyHandler)
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { granted in
                DispatchQueue.main.async {
                    if granted { self.present(over: top, reply: replyHandler) } else { replyHandler(nil, "denied") }
                }
            }
        default:
            replyHandler(nil, "denied")
        }
    }

    private func present(over top: UIViewController, reply: @escaping (Any?, String?) -> Void) {
        busy = true
        let scanner = ScanViewController { [weak self] text, error in
            self?.busy = false
            reply(text, error)
        }
        scanner.modalPresentationStyle = .pageSheet
        top.present(scanner, animated: true)
    }
}

/// The camera sheet: the live picture, a Close button, and the first QR code found.
final class ScanViewController: UIViewController, AVCaptureMetadataOutputObjectsDelegate, UIAdaptivePresentationControllerDelegate {
    private let session = AVCaptureSession()
    private let queue = DispatchQueue(label: "bridge.scan")
    private var preview: AVCaptureVideoPreviewLayer?
    private var finish: ((Any?, String?) -> Void)?

    init(finish: @escaping (Any?, String?) -> Void) {
        self.finish = finish
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { nil }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        presentationController?.delegate = self
        guard let device = AVCaptureDevice.default(for: .video), let input = try? AVCaptureDeviceInput(device: device),
              session.canAddInput(input) else {
            done(nil, "unavailable")
            return
        }
        session.addInput(input)
        let output = AVCaptureMetadataOutput()
        guard session.canAddOutput(output) else {
            done(nil, "unavailable")
            return
        }
        session.addOutput(output)
        output.setMetadataObjectsDelegate(self, queue: .main)
        output.metadataObjectTypes = [.qr]
        let layer = AVCaptureVideoPreviewLayer(session: session)
        layer.videoGravity = .resizeAspectFill
        view.layer.addSublayer(layer)
        preview = layer
        let close = UIButton(type: .system)
        close.setImage(UIImage(systemName: "xmark.circle.fill", withConfiguration: UIImage.SymbolConfiguration(pointSize: 30)), for: .normal)
        close.accessibilityLabel = NSLocalizedString("Close", comment: "closes the camera sheet")
        close.tintColor = .white
        close.translatesAutoresizingMaskIntoConstraints = false
        close.addTarget(self, action: #selector(closeTapped), for: .touchUpInside)
        view.addSubview(close)
        NSLayoutConstraint.activate([
            close.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 12),
            close.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -16),
            close.heightAnchor.constraint(greaterThanOrEqualToConstant: 44),
            close.widthAnchor.constraint(greaterThanOrEqualToConstant: 44),
        ])
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        preview?.frame = view.bounds
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        let session = self.session
        queue.async { if !session.isRunning { session.startRunning() } }
    }

    private func stop() {
        let session = self.session
        queue.async { if session.isRunning { session.stopRunning() } }
    }

    private func done(_ text: Any?, _ error: String?) {
        guard let finish else { return }
        self.finish = nil
        stop()
        dismiss(animated: true) { finish(text, error) }
    }

    @objc private func closeTapped() { done(nil, "cancelled") }

    /// A swipe down closes the sheet too.
    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        guard let finish else { return }
        self.finish = nil
        stop()
        finish(nil, "cancelled")
    }

    func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput metadataObjects: [AVMetadataObject], from connection: AVCaptureConnection) {
        guard let code = metadataObjects.compactMap({ $0 as? AVMetadataMachineReadableCodeObject }).first(where: { $0.type == .qr }),
              let text = code.stringValue else { return }
        done(text, nil)
    }
}
#endif
