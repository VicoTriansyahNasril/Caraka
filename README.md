# Caraka

Olah gambar, PDF, dan Word langsung di perangkat. Satu kode untuk web, Android, dan iOS. Tidak ada backend, database, akun, atau pelacak, dan file asli tidak pernah diubah.

## Menjalankan

Butuh Node 22 ke atas.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # hasil siap pasang di dist/
npm run preview    # mencoba hasil build
npm run android    # lihat docs/MOBILE.md
npm run ios
```

`dist/` bisa ditaruh di hosting statis mana pun. Mode offline memerlukan HTTPS (atau localhost).

## Alat

| Kelompok | Alat |
|---|---|
| Watermark | Teks atau logo, satuan, penuh kecil/besar, pojok, stempel, khusus KTP, template |
| Ukuran dan format | Kompres (tingkat atau target KB), ubah format, edit gambar |
| Dokumen | PDF ke Word, Word ke PDF, baca teks (OCR), scan dokumen |
| PDF | Gabung, pisah, atur halaman, nomor halaman, gambar ke PDF, PDF ke gambar |
| Privasi | Sensor permanen, hapus metadata, password (AES-256), tanda tangan |

Masukan: PDF, JPG, PNG, WebP, HEIC, dan DOCX.

## Tes

```bash
npm test                                          # logika murni
npx playwright test                               # mesin pemrosesan, Chromium dan WebKit
npm run build && npm run test:ui                  # seluruh alur lewat tampilan
```

## Dokumentasi

- [docs/ARSITEKTUR.md](docs/ARSITEKTUR.md): susunan kode, keputusan teknis, keamanan, dan batasan
- [docs/MOBILE.md](docs/MOBILE.md): Android dan iOS
