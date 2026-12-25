# Arsitektur

## Alur

```
Tampilan (src/pages, src/ui)
   -> runJob()  src/lib/run.ts       satu Web Worker per pekerjaan
   -> worker.ts                      memeriksa isi file, memilih mesin
   -> mesin (image, pdf, docx, ...)  dimuat hanya saat dibutuhkan
   -> saveOutputs()  src/lib/save.ts unduh di web, folder Download di Android, menu berbagi di iOS
```

Membatalkan pekerjaan berarti menghentikan worker-nya, sehingga memori langsung dilepas. Pengecualian: Word ke PDF berjalan di halaman karena membutuhkan browser untuk menata teks.

## Peta kode

| File | Tugas |
|---|---|
| `src/tools.ts` | Daftar alat dan syarat sebelum dijalankan. Mulai dari sini untuk menambah alat |
| `src/guide.ts` | Penjelasan, langkah, dan contoh kegunaan tiap alat |
| `src/lib/worker.ts` | Tipe `Job` dan pemilihan mesin |
| `src/lib/watermark.ts` | Satu fungsi gambar untuk pratinjau dan hasil, supaya selalu sama |
| `src/lib/image.ts` | Baca, tulis, dan kompres gambar |
| `src/lib/pdf.ts` | Watermark, gabung, pisah, kompres PDF |
| `src/lib/extra.ts` | Atur halaman, nomor, tanda tangan, sensor, metadata, password |
| `src/lib/enhance.ts` | Perbaiki foto: noise, cahaya, dan ketajaman, dikerjakan per petak |
| `src/lib/metadata.ts` | Hapus metadata gambar dan video tanpa mengolah ulang isinya |
| `src/lib/pdfRead.ts`, `layout.ts`, `docx.ts` | PDF ke Word: baca posisi, susun struktur, tulis DOCX |
| `src/lib/ocr.ts`, `scan.ts` | OCR dan pelurusan foto dokumen |
| `src/lib/wordToPdf.ts` | Word ke PDF |
| `src/lib/errors.ts` | Pesan kesalahan: apa yang terjadi dan apa yang bisa dilakukan |
| `public/tema.js` | Memasang tema sebelum halaman digambar, supaya tidak ada kilatan terang |
| `src/sw.js` | Mode offline. Versi dan daftar file diisi saat build |

## Keputusan

- **PDF ke Word mengutamakan mudah diedit**, bukan kemiripan piksel: paragraf, daftar, dan tabel Word asli.
- **Kompres PDF hanya menulis ulang gambarnya.** Teks tetap teks. MuPDF dan Ghostscript tidak dipakai karena lisensi AGPL.
- **Sensor PDF mengubah semua halaman menjadi gambar.** Menutup teks dengan kotak saja masih menyisakan data aslinya di dalam file.
- **Service worker ditulis sendiri**, karena `vite-plugin-pwa` membawa dependensi dengan celah keamanan.
- **Data OCR dan pembaca HEIC** (besar) disimpan offline setelah pemakaian pertama di web. Di aplikasi HP selalu tersedia.

## Keamanan dan privasi

- Content Security Policy `connect-src 'self'` membuat browser menolak pengiriman data ke server lain. Tes juga gagal bila ada permintaan ke luar.
- Semua font, WASM, dan data bahasa disajikan dari aplikasi sendiri, tanpa CDN.
- Jenis file diperiksa dari isinya, bukan dari ekstensinya.
- Yang disimpan di perangkat hanya pilihan tema dan template watermark (`localStorage`).

## Batasan

- PDF ke Word: dua kolom menjadi satu alur. Sebagian tabel yang hanya punya garis pemisah tetap menjadi teks. Garis lepas, bingkai kotak teks, dan gradasi tidak terbawa. Header dan footer bagian pertama dipakai di seluruh dokumen. Nomor halaman Romawi tetap berada di isi.
- Word ke PDF: font diganti Helvetica, Times, atau Courier. Karakter di luar huruf Latin menjadi tanda tanya. Header dan footer belum diuji menyeluruh.
- Hapus metadata tidak menghilangkan watermark tak terlihat seperti SynthID, karena menyatu dengan piksel. Video dibatasi 300 MB di HP dan 1 GB di komputer.
- OCR bisa salah baca, terutama pada angka, tulisan tangan, dan foto buram.
- Kompres PDF melewati gambar CMYK, warna berindeks, dan 1-bit.
- Tanda tangan berupa gambar, bukan tanda tangan elektronik tersertifikasi.
- File yang sangat besar dibatasi oleh memori perangkat, terutama di iPhone.

## Lisensi pihak ketiga

Semua dependensi berlisensi MIT, Apache-2.0, BSD, atau ISC, kecuali `heic-to` (LGPL-3.0), yang dimuat sebagai file terpisah. Tinjau kewajiban LGPL sebelum merilis ke toko aplikasi.
