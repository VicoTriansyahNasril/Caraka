import UIKit
import Capacitor

final class CarakaViewController: CAPBridgeViewController {
    private var themeObserver: NSKeyValueObservation?

    override func capacitorDidLoad() {
        guard let webView else { return }
        // Selama halaman dimuat, latar WebView sama dengan layar pembuka (terang atau gelap).
        webView.backgroundColor = UIColor(named: "Latar")
        webView.scrollView.backgroundColor = UIColor(named: "Latar")
        // Efek tepi iOS 26 mengikuti tema sistem, sehingga kusam bila tema aplikasi berbeda.
        if #available(iOS 26.0, *) {
            webView.scrollView.topEdgeEffect.isHidden = true
            webView.scrollView.bottomEdgeEffect.isHidden = true
        }
        coverStatusBar(of: webView)
    }

    /// Penutup di belakang jam dan baterai selama keyboard terbuka, karena saat itu elemen `fixed` di halaman ikut tergeser.
    private func coverStatusBar(of webView: WKWebView) {
        let cover = UIView()
        cover.isHidden = true
        cover.isUserInteractionEnabled = false
        cover.translatesAutoresizingMaskIntoConstraints = false
        webView.addSubview(cover)
        NSLayoutConstraint.activate([
            cover.topAnchor.constraint(equalTo: webView.topAnchor),
            cover.leadingAnchor.constraint(equalTo: webView.leadingAnchor),
            cover.trailingAnchor.constraint(equalTo: webView.trailingAnchor),
            cover.bottomAnchor.constraint(equalTo: webView.safeAreaLayoutGuide.topAnchor)
        ])
        // Warnanya dari <meta name="theme-color">, yang diganti halaman saat tema berubah.
        themeObserver = webView.observe(\.themeColor) { webView, _ in
            guard let color = webView.themeColor else { return }
            cover.backgroundColor = color
            webView.scrollView.backgroundColor = color // terlihat di balik keyboard
        }
        for (name, hidden) in [(UIResponder.keyboardWillShowNotification, false), (UIResponder.keyboardDidHideNotification, true)] {
            NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { _ in cover.isHidden = hidden }
        }
    }
}
