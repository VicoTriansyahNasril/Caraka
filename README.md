# Caraka

**Dokumenmu diolah, tetap di perangkatmu.**

Caraka adalah aplikasi web, Android, dan iOS untuk mengolah gambar, PDF, dan Word: memberi watermark, mengompres, mengubah PDF ke Word, dan lainnya. Gratis, tanpa iklan, dan tanpa akun.

## Kenapa Caraka dibuat

KTP, ijazah, kontrak, dan slip gaji berisi data pribadi. Banyak alat dokumen online meminta file seperti itu diunggah ke server mereka. Setelah terunggah, pemiliknya tidak bisa memastikan siapa yang menyimpan, melihat, atau memakainya.

Caraka dibuat supaya data pribadi tetap di tangan pemiliknya:

- **File tidak dikirim ke mana pun.** Semua proses berjalan di perangkat. Tidak ada server pengolah maupun database, jadi pembuat aplikasi juga tidak bisa melihat file pengguna.
- **Tanpa iklan dan pelacak.** Tidak ada pihak ketiga yang ikut memantau.
- **Tidak berbayar.** Tidak ada langganan dan tidak perlu mendaftar.
- **File asli tidak diubah.** Hasil selalu berupa file baru.

Caraka juga membantu melindungi dokumen yang memang harus dibagikan, dengan watermark tujuan pada KTP, sensor permanen, penghapusan metadata, dan password PDF.

Perlindungan ini berlaku selama file diolah di Caraka. Setelah hasilnya dibagikan ke orang lain, penggunaannya di luar kendali aplikasi.

## Fitur

| Kelompok | Alat |
|---|---|
| Watermark | Teks atau gambar, satuan, penuh kecil atau besar, pojok, stempel, khusus KTP, template |
| Ukuran dan format | Kompres (tingkat atau target KB), ubah format, edit gambar, perbaiki foto (kurangi noise, cahaya, ketajaman) |
| Dokumen | PDF ke Word, Word ke PDF, baca teks (OCR), scan dokumen, tanda tangan |
| PDF | Gabung, pisah, atur halaman, nomor halaman, gambar ke PDF, PDF ke gambar |
| Privasi | Sensor permanen, hapus metadata gambar, video, dan PDF (termasuk prompt dan tanda C2PA dari AI), password (AES-256) |

File yang diterima: PDF, JPG, PNG, WebP, HEIC, dan DOCX. Hapus metadata juga menerima video MP4, MOV, WebM, dan MKV. Batasan tiap alat ada di [docs/ARSITEKTUR.md](docs/ARSITEKTUR.md#batasan).

## Menjalankan web

Butuh Node 24.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # hasil siap pasang di dist/
npm run preview    # mencoba hasil build
```

`dist/` bisa ditaruh di hosting statis mana pun. Mode offline memerlukan HTTPS atau localhost.

## Menjalankan Android dan iOS

Kode web yang sama dibungkus dengan Capacitor. Android butuh JDK 21 dan Android SDK 37, iOS butuh Xcode 27.

```bash
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
export ANDROID_HOME=~/Library/Android/sdk

npm run android    # build, pasang, dan buka di HP atau emulator
npm run ios        # sama, di simulator iPhone
```

Untuk membuat APK saja:

```bash
npm run sync
cd android && ./gradlew assembleDebug
```

Hasilnya ada di `android/app/build/outputs/apk/debug/app-debug.apk`. Cara merilis ke toko aplikasi ada di [docs/MOBILE.md](docs/MOBILE.md).

## Menguji

```bash
npm test                             # logika
npm run test:e2e                     # mesin pengolah file, Chromium dan WebKit
npm run build && npm run test:ui     # seluruh alur lewat tampilan
npm run sync                         # sebelum dua tes di bawah
zsh tests/native/android.sh          # aplikasi Android di emulator sementara
zsh tests/native/ios/run.sh          # aplikasi iOS di simulator sementara
```

## Teknologi

React, TypeScript, Vite, Tailwind, dan Capacitor. PDF dibaca dengan pdf.js dan ditulis dengan pdf-lib, file Word dibuat dengan docx, dan OCR memakai Tesseract. Semuanya berjalan di perangkat dan disertakan dalam aplikasi, tanpa CDN.

## Dokumentasi

- [docs/ARSITEKTUR.md](docs/ARSITEKTUR.md): susunan kode, keputusan teknis, keamanan, dan batasan
- [docs/MOBILE.md](docs/MOBILE.md): build, rilis, dan tes Android serta iOS
- [docs/PROGRES.md](docs/PROGRES.md): yang sudah selesai dan yang belum teruji
