# Caraka di Android dan iOS

Aplikasi Android dan iOS memakai kode web yang sama, dibungkus Capacitor 9. Pengolahan file tetap terjadi di perangkat. Yang berbeda hanya cara menyimpan (`src/lib/save.ts`), tombol kembali, dan warna status bar.

## Menjalankan

Kebutuhan: Node 24, JDK 21 (bukan 17 atau 25) dan Android SDK 37 untuk Android, Xcode 27 untuk iOS.

```sh
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
export ANDROID_HOME=~/Library/Android/sdk
npm run android   # build web, salin, pasang ke perangkat atau emulator
npm run ios       # sama, ke simulator
npm run sync      # hanya build web dan salin ke android/ dan ios/
```

Jalankan `npm run sync` setiap kali kode web berubah sebelum build dari Android Studio atau Xcode.

## Rilis

1. Naikkan versi: `versionCode` dan `versionName` di `android/app/build.gradle`, `CURRENT_PROJECT_VERSION` dan `MARKETING_VERSION` di proyek Xcode.
2. `npm run sync`.
3. Android: `cd android && ./gradlew bundleRelease`. Hasilnya di `app/build/outputs/bundle/release/`, belum ditandatangani. Tanda tangani dengan kunci milikmu, dan simpan kunci itu di luar repo.
4. iOS: buka `ios/App/App.xcodeproj`, pilih Team di Signing & Capabilities, lalu Product > Archive.

## Izin

- **Android:** hanya `INTERNET`, yang diwajibkan WebView untuk memuat halaman lokalnya. File tidak dikirim. Kamera dibuka lewat aplikasi kamera bawaan, jadi tidak perlu izin.
- **iOS:** kamera (saat memotret) dan tambah foto (saat memilih Simpan Gambar).

## Perilaku

- **Simpan hasil:** Android 10 ke atas menyimpan ke `Download/Caraka`. iOS dan Android 8 sampai 9 membuka menu berbagi.
- **Tombol kembali Android:** dari alat ke halaman utama, lalu keluar.
- **Versi minimum:** Android 8 dengan WebView 111, iOS 16.4.

## Menguji di Android

```sh
npm run sync
zsh tests/native/android.sh
```

Skrip ini membuat emulator sementara dan menghapusnya setelah selesai. Semua alat dijalankan di dalam aplikasi, lalu diuji juga simpan, berbagi, kamera, keyboard, tema, dan layar mendatar. Skrip menolak berjalan bila ada perangkat Android lain yang terhubung, karena isi `Download/Caraka` dibersihkan.

Untuk memakai emulator atau HP yang sudah menyala, jalankan `PAKAI=1 zsh tests/native/android.sh`. Isi `Download/Caraka` dan pengaturan Caraka di perangkat itu akan terhapus.

## Menguji di iOS

```sh
npm run sync
zsh tests/native/ios/run.sh
```

Skrip ini membuat simulator sementara dan menghapusnya setelah selesai. Semua alat dijalankan di salinan aplikasi, lalu isi file hasilnya diperiksa. Sesudah itu XCUITest menguji aplikasi asli: rotasi, galeri, menu berbagi, Simpan Gambar, kamera, keyboard, dan tema. Memotret tidak bisa diuji di simulator, jadi coba di iPhone.

Untuk memakai simulator yang sudah menyala, jalankan `SIM=<udid> zsh tests/native/ios/run.sh`. UDID terlihat lewat `xcrun simctl list devices booted`. Caraka beserta datanya di simulator itu akan terhapus, dan dua foto contoh ditambahkan ke galerinya.

Jalankan tes Android dan iOS bergantian. Di Mac dengan memori 8 GB, menjalankan keduanya sekaligus membuat tes gagal karena waktunya habis.
