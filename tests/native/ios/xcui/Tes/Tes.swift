import XCTest

final class Tes: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "id.caraka.app")
    let out = "/tmp/caraka-ios/shots/"
    override func setUp() { continueAfterFailure = true; XCUIDevice.shared.orientation = .portrait; app.launch(); XCTAssert(app.webViews.staticTexts["Atau mulai dari alatnya"].waitForExistence(timeout: 60)) }
    func shot(_ n: String) { try? FileManager.default.createDirectory(atPath: out, withIntermediateDirectories: true); try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: out + n + ".png")) }
    func label(_ s: String) -> XCUIElement { app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", s)).firstMatch }
    func open(_ t: String) { let b = app.webViews.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", t)).firstMatch; let l = b.exists ? b : label(t); for _ in 0..<8 where !l.isHittable { app.swipeUp() }; l.tap(); sleep(2) }

    func test1Orientasi() { sleep(1); shot("tegak"); XCUIDevice.shared.orientation = .landscapeLeft; sleep(3); shot("mendatar-kiri"); XCUIDevice.shared.orientation = .landscapeRight; sleep(3); shot("mendatar-kanan"); 
        for i in 1...4 { // putar layar lalu ketuk: ketukan harus selalu sampai
            XCUIDevice.shared.orientation = .landscapeLeft; sleep(3); XCUIDevice.shared.orientation = .portrait; sleep(3)
            let g = gelap(); label("Ganti tema").tap(); sleep(2); XCTAssertNotEqual(g, gelap(), "ketukan ke-\(i) setelah diputar tidak sampai") }
    }
    /// Rata-rata terang di tepi kiri layar, di bawah status bar.
    func gelap() -> Bool {
        let im = XCUIScreen.main.screenshot().image.cgImage!, px = im.cropping(to: CGRect(x: 6, y: im.height / 3, width: 4, height: 4))!
        var b = [UInt8](repeating: 0, count: 4)
        CGContext(data: &b, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!.draw(px, in: CGRect(x: 0, y: 0, width: 1, height: 1))
        return b[0] < 128
    }
    func setel(gelap g: Bool) { if gelap() != g { label("Ganti tema").tap(); sleep(2) }; XCTAssertEqual(gelap(), g) }
    func test6Tema() {
        XCUIDevice.shared.appearance = .light; sleep(2); setel(gelap: true); shot("sistem-terang-aplikasi-gelap")
        app.terminate(); app.launch(); XCTAssert(label("Ganti tema").waitForExistence(timeout: 60)); sleep(2); XCTAssert(gelap(), "pilihan tema tidak tersimpan"); shot("tema-tersimpan")
        open("Kompres"); pilihFoto(); label("Target ukuran").tap(); sleep(1); app.swipeUp(); sleep(1); app.webViews.textFields.firstMatch.tap(); XCTAssert(app.keyboards.firstMatch.waitForExistence(timeout: 8)); sleep(2); shot("keyboard-gelap")
        app.terminate(); app.launch(); XCTAssert(label("Ganti tema").waitForExistence(timeout: 60)); sleep(2)
        setel(gelap: false); XCUIDevice.shared.appearance = .dark; sleep(3); XCTAssertFalse(gelap()); shot("sistem-gelap-aplikasi-terang")
        XCUIDevice.shared.appearance = .light
    }

    func dump(_ n: String) { print("TREE \(n)\n", app.debugDescription) }
    func tapSystem(_ names: [String], _ t: Double = 10) -> Bool {
        let p = NSPredicate(format: "label IN %@ OR identifier IN %@", names, names)
        let sb = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let end = Date().addingTimeInterval(t)
        while Date() < end { for a in [app, sb] { let b = a.buttons.matching(p).firstMatch; if b.exists && b.isHittable { b.tap(); return true }; let c = a.cells.matching(p).firstMatch; if c.exists && c.isHittable { c.tap(); return true } }; usleep(300_000) }
        return false
    }
    func pilihFoto() {
        label("Pilih file").tap(); XCTAssert(tapSystem(["Perpustakaan Foto"]))
        // Pemilih foto iOS bisa lama menampilkan "Memuat…" saat pertama dibuka.
        XCTAssert(app.buttons.matching(NSPredicate(format: "label IN {'Photos', 'Foto'}")).firstMatch.waitForExistence(timeout: 90), "galeri tidak terbuka"); sleep(4)
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.16, dy: 0.42)).tap(); sleep(3); shot("galeri")
        _ = tapSystem(["Done", "Tambah", "Add", "Selesai"], 8)
        // Di simulator baru, iOS bisa butuh belasan detik untuk menyerahkan foto pertama.
        XCTAssert(label("Pilih file").waitForNonExistence(timeout: 30), "foto tidak masuk ke aplikasi"); sleep(1); shot("terpilih")
    }
    func selesai() { XCTAssert(app.webViews.staticTexts["Selesai"].waitForExistence(timeout: 60)) }
    func proses(_ t: String) { app.webViews.buttons.matching(NSPredicate(format: "label == %@", t)).allElementsBoundByIndex.last?.tap() }

    func test2FotoSampaiSimpan() {
        open("Kompres"); pilihFoto()
        proses("Kompres"); selesai()
        // Ketukan di luar lembar, tepat di atas panah kembali, tidak boleh tembus ke halaman. iOS kadang baru menutup lembar pada ketukan berikutnya.
        let luar = label("Kembali").frame; XCTAssertGreaterThan(luar.width, 0)
        for i in 1...4 {
            label("Simpan hasil").tap(); lembar(); shot("berbagi")
            for _ in 0..<3 where simpanGambar.exists {
                app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: luar.midX, dy: luar.midY)).tap()
                _ = simpanGambar.waitForNonExistence(timeout: 5)
            }
            shot("berbagi-ditutup"); XCTAssertFalse(simpanGambar.exists, "lembar ke-\(i) tidak tertutup")
            XCTAssert(app.webViews.staticTexts["Selesai"].waitForExistence(timeout: 5), "halaman hasil hilang pada putaran ke-\(i)")
            XCTAssertFalse(label("Menu berbagi gagal").exists); XCTAssertFalse(label("Hasil gagal").exists)
            XCTAssert(label("Simpan hasil").isEnabled)
        }
        label("Simpan hasil").tap(); lembar(); simpanGambar.tap(); sleep(4); shot("izin-foto")
        XCTAssert(tapSystem(["Izinkan", "Allow", "OKE", "OK", "Boleh"], 15)); sleep(4); shot("setelah-simpan-gambar"); XCTAssertEqual(app.state, .runningForeground)
        XCTAssertFalse(label("Menu berbagi gagal").exists)
    }
    var simpanGambar: XCUIElement { app.descendants(matching: .any).matching(NSPredicate(format: "label IN {'Simpan Gambar', 'Save Image'}")).firstMatch }
    func lembar() { XCTAssert(simpanGambar.waitForExistence(timeout: 60), "lembar berbagi tidak terbuka"); sleep(3) }

    // Rana kamera mati di simulator (FigCaptureSessionSimulator err=-12782), jadi yang diuji hanya membuka dan menutup.
    func test3Kamera() {
        open("Scan dokumen"); label("Ambil foto").tap(); sleep(4)
        XCTAssert(app.buttons["PhotoCapture"].waitForExistence(timeout: 30)); shot("kamera"); app.buttons["DismissButton"].tap()
        XCTAssert(app.buttons["PhotoCapture"].waitForNonExistence(timeout: 20)); sleep(1); shot("kamera-ditutup")
        XCTAssertEqual(app.state, .runningForeground); XCTAssert(label("Ambil foto").exists)
    }
    func test4Keyboard() {
        open("Kompres"); pilihFoto()
        label("Target ukuran").tap(); sleep(1); app.swipeUp(); sleep(1)
        let f = app.webViews.textFields.firstMatch.exists ? app.webViews.textFields.firstMatch : app.webViews.descendants(matching: .any).matching(NSPredicate(format: "elementType IN {49, 52, 50}")).firstMatch
        f.tap(); XCTAssert(app.keyboards.firstMatch.waitForExistence(timeout: 8)); sleep(2); shot("keyboard")
        XCTAssertLessThan(f.frame.maxY, app.keyboards.firstMatch.frame.minY); XCTAssertGreaterThan(f.frame.minY, 62)
    }
    func test7Pembuat() {
        let nama = app.webViews.links.matching(NSPredicate(format: "label BEGINSWITH 'Vico Triansyah Nasril'")).firstMatch
        for _ in 0..<12 where !nama.isHittable { app.swipeUp() }
        shot("hak-cipta"); nama.tap()
        XCTAssert(XCUIApplication(bundleIdentifier: "com.apple.mobilesafari").wait(for: .runningForeground, timeout: 30), "LinkedIn tidak terbuka di browser"); shot("linkedin")
        app.activate(); XCTAssert(app.webViews.staticTexts["Atau mulai dari alatnya"].waitForExistence(timeout: 30))
    }
    func test8Sensor() {
        open("Sensor data"); pilihFoto()
        XCTAssert(label("Ketuk tulisan untuk menutupnya").waitForExistence(timeout: 120), "tulisan tidak terbaca")
        let g = label("Halaman 1"), hapus = app.webViews.buttons["Hapus semua tanda"], urung = app.webViews.buttons["Urungkan"]
        for _ in 0..<4 where !g.isHittable { app.swipeUp() }
        let nik = CGVector(dx: 0.35, dy: 0.215)
        XCTAssertFalse(hapus.isEnabled); g.coordinate(withNormalizedOffset: nik).tap(); sleep(1); shot("sensor-ketuk"); XCTAssert(hapus.isEnabled, "ketukan tidak menutup kata")
        XCTAssert(urung.isHittable); urung.tap(); sleep(1); XCTAssertFalse(hapus.isEnabled, "urungkan tidak bekerja")
        // Tekan lama lalu geser, seperti memilih teks.
        g.coordinate(withNormalizedOffset: CGVector(dx: 0.08, dy: 0.215)).press(forDuration: 1, thenDragTo: g.coordinate(withNormalizedOffset: CGVector(dx: 0.45, dy: 0.215))); sleep(1); shot("sensor-geser"); XCTAssert(hapus.isEnabled, "tekan lama tidak memilih")
        urung.tap(); sleep(1)
        let lebar = g.frame.width; g.pinch(withScale: 2.5, velocity: 2); sleep(2); shot("sensor-cubit")
        XCTAssertGreaterThan(g.frame.width, lebar * 1.5, "cubitan tidak memperbesar"); XCTAssertFalse(hapus.isEnabled, "cubitan meninggalkan kotak")
    }
    func test5Gulir() { app.swipeUp(); sleep(1); shot("digulir") }
}
