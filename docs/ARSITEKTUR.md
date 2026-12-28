# Arsitektur

## Alur

```
Tampilan (src/pages, src/ui)
   -> runJob()  src/lib/run.ts       satu Web Worker per pekerjaan
   -> worker.ts                      memeriksa isi file, memilih mesin
   -> mesin (image, pdf, docx, ...)  dimuat hanya saat dibutuhkan
   -> saveOutputs()  src/lib/save.ts unduh di web, folder Download di Android, menu berbagi di iOS
```

Membatalkan pekerjaan berarti menghentikan worker-nya, sehingga memori langsung dilepas. Pengecualian: Word, Excel, dan CSV diolah di halaman karena membutuhkan browser untuk membaca dan menata isinya.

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
| `src/lib/wordToPdf.ts` | Menggambar halaman HTML menjadi PDF. Dipakai Word dan Excel |
| `src/lib/convert.ts` | Ubah format: daftar tujuan tiap jenis file, konversi di worker, dan taksiran ukuran |
| `src/lib/office.ts`, `xlsxRead.ts`, `sheet.ts` | Excel dan CSV: baca isi dan gaya sel, tata halaman, tulis `.xlsx` dan `.csv` |
| `src/lib/video.ts`, `motion.ts` | Perbaiki dan ubah format video; `motion.ts` menghitung goyangan kamera |
| `src/lib/find.ts` | Mencari NIK, NPWP, telepon, email, dan rekening untuk alat Sensor, serta letak tiap kata untuk dipilih dengan ketukan |
| `src/pages/RedactCanvas.tsx` | Kanvas Sensor: ketuk kata, tekan lama lalu geser, kotak bebas, cubit untuk memperbesar |
| `src/pages/Peek.tsx`, `src/ui/Thumb.tsx` | Pratinjau isi file sebelum diolah dan sebelum disimpan, serta gambar kecil di daftar file |
| `src/lib/eta.ts`, `src/ui/Working.tsx` | Layar tunggu dengan perkiraan sisa waktu |
| `src/lib/errors.ts` | Pesan kesalahan: apa yang terjadi dan apa yang bisa dilakukan |
| `public/tema.js` | Memasang tema sebelum halaman digambar, supaya tidak ada kilatan terang |
| `src/sw.js` | Mode offline. Versi dan daftar file diisi saat build |

## Keputusan

- **PDF ke Word mengutamakan mudah diedit**, bukan kemiripan piksel: paragraf, daftar, dan tabel Word asli.
- **Kompres PDF hanya menulis ulang gambarnya.** Teks tetap teks. MuPDF dan Ghostscript tidak dipakai karena lisensi AGPL.
- **Sensor PDF mengubah semua halaman menjadi gambar.** Menutup teks dengan kotak saja masih menyisakan data aslinya di dalam file.
- **Penutup sensor selalu warna penuh.** Buram dan mosaik tidak disediakan karena isinya kadang masih bisa ditebak.
- **File asli tidak pernah ditimpa.** Semua alat menghasilkan file baru; di Android, nama yang sudah ada diberi nomor oleh sistem.
- **Sensor otomatis hanya memberi usulan.** Kotaknya harus diperiksa pengguna, dan file tanpa kotak menahan proses supaya tidak ada yang lolos tanpa disadari.
- **Taksiran ukuran berasal dari percobaan nyata.** Gambar dikodekan sebagian, dokumen kecil dibuat penuh di belakang layar. Bila tidak bisa ditaksir, aplikasi mengatakannya.
- **Perkiraan waktu dihitung dari kecepatan yang terjadi**, dan tidak ditampilkan sebelum datanya cukup.
- **Pratinjau hasil dibuka dari data yang akan disimpan**, bukan digambar terpisah. Word dan Excel ditata oleh browser, dan tabel besar hanya bagian awalnya. Word dan Excel di atas 3 MB menunggu diminta.
- **Pembaca `.xlsx` ditulis sendiri**, karena paket yang umum di npm sudah usang, punya celah keamanan, atau tidak membaca gaya sel.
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
- Excel: rumus menjadi hasil hitungan terakhir yang tersimpan. Grafik, format bersyarat, dan format campuran di dalam satu sel tidak terbawa. Gambar ikut ke PDF, tetapi tidak ke Word. Batasnya 200.000 sel, atau 60.000 sel untuk PDF, Word, dan gambar.
- PDF ke Excel: hanya tabel yang bisa dikenali yang menjadi kolom. Tanggal tetap teks.
- Perbaiki video: maksimal 3 menit dan 1080p. HDR menjadi warna biasa. Ubah format video yang perlu dikodekan ulang maksimal 10 menit.
- SVG garis vektor cocok untuk logo dan ikon, bukan foto.
- Sensor otomatis tidak mengenali wajah, dan bisa terlewat di foto buram.
- OCR bisa salah baca, terutama pada angka, tulisan tangan, dan foto buram.
- Kompres PDF melewati gambar CMYK, warna berindeks, dan 1-bit.
- Tanda tangan berupa gambar, bukan tanda tangan elektronik tersertifikasi.
- File yang sangat besar dibatasi oleh memori perangkat, terutama di iPhone.

## Lisensi pihak ketiga

Semua dependensi berlisensi MIT, Apache-2.0, BSD, atau ISC, kecuali `heic-to` (LGPL-3.0) dan `mediabunny` (MPL-2.0), yang dimuat sebagai file terpisah, serta `imagetracerjs` (domain publik). Tinjau kewajiban LGPL sebelum merilis ke toko aplikasi.
