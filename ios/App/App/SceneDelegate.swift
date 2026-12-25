import UIKit

/// Jendela dibuat di sini, bukan lewat SwiftUI, karena SwiftUI mengabaikan warna status bar yang diatur tema aplikasi.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        window = UIWindow(windowScene: scene)
        window?.backgroundColor = UIColor(named: "Latar")
        window?.rootViewController = CarakaViewController()
        window?.makeKeyAndVisible()
    }
}
