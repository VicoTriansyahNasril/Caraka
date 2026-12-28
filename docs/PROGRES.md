# Progres

Diperbarui 25 Desember 2026. Riwayat lengkap ada di `git log`.

## Selesai dan lolos tes otomatis
- V1: watermark, kompres, PDF ke Word, gabung, pisah, gambar ke PDF, ZIP, tema, offline
- V2: atur halaman, nomor halaman, PDF ke gambar, tanda tangan, sensor, metadata, template, edit gambar, ubah format, HEIC
- V3: OCR, scan dokumen, password, Word ke PDF
- PDF ke Word: warna teks, arsiran sel, gambar vektor, campuran halaman tegak dan mendatar
- Dukungan WebView dan Safari lama lewat pdf.js legacy dan polyfill
- Android: 57 tes di emulator (Android 15, WebView 124), termasuk semua alat, kamera, keyboard, dan tombol kembali
- iOS: 24 pemeriksaan alat dan 8 alur layar di simulator iPhone 18 Pro (iOS 27)
- Web: 81 tes unit, 49 tes mesin, dan 101 tes tampilan di Chromium dan WebKit
- Sensor: ketuk kata, tekan lama lalu geser, cubit untuk memperbesar, urungkan di atas gambar, pilihan warna
- Ubah format untuk PDF, Word, Excel, CSV, gambar, SVG, dan video, dengan taksiran ukuran
- Perbaiki video, layar tunggu dengan perkiraan waktu, sensor banyak file dan pencarian data otomatis
- Tampilan utama baru, pencarian alat, animasi logo, perbaiki foto, hapus metadata AI dan video
- Pratinjau semua jenis file sebelum diolah dan sebelum disimpan, dan file yang sedang dikerjakan di layar tunggu

## Belum teruji
- HP fisik, dan memotret di iPhone (kamera simulator tidak berfungsi)
- iOS sebelum 27, Android selain 15, dan WebView 140 ke atas
- Mode offline di Safari
- Microsoft Word asli

## Perlu pemilik
- Uji di HP fisik dan di Microsoft Word
- Akun developer dan penandatanganan aplikasi untuk Play Store dan App Store
- Tinjau lisensi LGPL `heic-to` sebelum rilis
