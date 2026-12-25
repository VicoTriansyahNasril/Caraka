/** Penjelasan tiap alat untuk pengguna awam. `about` = fungsinya, `uses` = contoh kegunaan, `note` = batas atau hal yang sering ditanyakan. */
export type Guide = { about: string; uses: string[]; steps: string[]; note: string }

export const GUIDES: Record<string, Guide> = {
  watermark: {
    about: 'Menaruh tulisan atau logo di atas gambar dan PDF, supaya jelas milik siapa dan dipakai untuk apa.',
    uses: ['Fotokopi KTP yang hanya boleh dipakai untuk satu keperluan', 'Foto produk atau karya yang dipajang di internet', 'Dokumen berstatus draf atau rahasia'],
    steps: ['Pilih gambar atau PDF.', 'Tulis teks atau pilih logo, lalu atur susunannya. Pilih Penuh kecil supaya sulit dipotong.', 'Tekan Beri watermark, lalu simpan.'],
    note: 'Watermark menyatu dengan gambar. Pada PDF, watermark ditambahkan di atas isi halaman, jadi teksnya tetap bisa disalin.',
  },
  kompres: {
    about: 'Mengecilkan ukuran file supaya mudah dikirim dan diunggah.',
    uses: ['Formulir online yang membatasi ukuran, misalnya maksimal 500 KB', 'Lampiran email yang terlalu besar', 'Menghemat ruang penyimpanan'],
    steps: ['Pilih satu atau beberapa file.', 'Pilih tingkat kompres, atau tulis target ukuran dalam KB.', 'Tekan Kompres, lalu bandingkan ukurannya.'],
    note: 'Makin kecil ukurannya, makin berkurang ketajaman gambarnya. PDF yang isinya hanya teks biasanya sedikit saja mengecil.',
  },
  'pdf-ke-word': {
    about: 'Mengubah PDF menjadi dokumen Word yang teks, tabel, dan gambarnya bisa diedit.',
    uses: ['Memperbaiki surat atau laporan yang file Word-nya hilang', 'Menyalin tabel dari PDF', 'Memakai ulang isi dokumen lama'],
    steps: ['Pilih PDF.', 'Tekan Ubah ke Word.', 'Simpan, lalu buka di Word atau Google Dokumen.'],
    note: 'Tata letak yang rumit bisa bergeser. Untuk PDF hasil scan atau foto, pakai Baca teks (OCR).',
  },
  'gabung-pdf': {
    about: 'Menyatukan beberapa PDF menjadi satu file.',
    uses: ['Berkas lamaran kerja: surat, CV, dan ijazah', 'Menyatukan bab laporan', 'Mengirim beberapa kuitansi sekaligus'],
    steps: ['Pilih minimal dua PDF.', 'Atur urutannya dengan tombol panah.', 'Tekan Gabungkan, lalu simpan.'],
    note: 'PDF yang dikunci harus dibuka dulu lewat alat Password PDF.',
  },
  'word-ke-pdf': {
    about: 'Mengubah file Word menjadi PDF, supaya tampilannya sama di semua perangkat.',
    uses: ['Mengirim CV atau surat resmi', 'Dokumen yang akan dicetak', 'Tugas yang harus dikumpulkan sebagai PDF'],
    steps: ['Pilih file .docx.', 'Tekan Ubah ke PDF.', 'Simpan, lalu periksa hasilnya.'],
    note: 'Font diganti dengan yang paling mirip, jadi letak pergantian halaman bisa berbeda. File .doc lama perlu disimpan ulang sebagai .docx.',
  },
  'baca-teks': {
    about: 'Mengenali tulisan di dalam foto atau hasil scan, lalu mengubahnya menjadi teks yang bisa disalin. Cara ini disebut OCR.',
    uses: ['Menyalin isi surat dari foto', 'Membuat hasil scan bisa dicari', 'Mengetik ulang dokumen cetak tanpa mengetik'],
    steps: ['Pilih foto atau PDF hasil scan.', 'Pilih bentuk hasil dan bahasa dokumennya.', 'Tekan Baca teks, lalu periksa hasilnya.'],
    note: 'Hasilnya bisa salah, terutama pada angka, tulisan tangan, dan foto buram. Selalu cocokkan dengan aslinya.',
  },
  scan: {
    about: 'Mengubah foto kertas menjadi halaman yang lurus dan bersih, seperti hasil mesin scan.',
    uses: ['Mengirim formulir yang sudah diisi', 'Menyimpan kuitansi dan surat', 'Foto dokumen yang miring atau berbayang'],
    steps: ['Ambil foto, atau pilih foto yang sudah ada.', 'Geser keempat titik ke sudut kertas kalau belum pas.', 'Pilih tampilannya, lalu tekan Buat hasil scan.'],
    note: 'Taruh kertas di atas alas yang warnanya berbeda supaya tepinya mudah dikenali.',
  },
  'tanda-tangan': {
    about: 'Menempelkan coretan tanda tanganmu ke PDF atau gambar, tanpa perlu mencetak.',
    uses: ['Surat persetujuan', 'Formulir yang harus dikirim balik', 'Memberi paraf di halaman tertentu'],
    steps: ['Pilih dokumennya.', 'Coret tanda tangan di papan, lalu geser ke tempatnya.', 'Tekan Tempelkan, lalu simpan.'],
    note: 'Ini gambar tanda tangan, bukan tanda tangan elektronik tersertifikasi. Tanyakan dulu ke penerima apakah bentuk ini diterima.',
  },
  'pisah-pdf': {
    about: 'Mengambil halaman tertentu dari PDF, atau memecahnya menjadi beberapa file.',
    uses: ['Mengirim halaman yang dibutuhkan saja', 'Memecah buku per bab', 'Memisahkan hasil scan yang tergabung'],
    steps: ['Pilih PDF.', 'Pilih cara pisah, lalu tulis halamannya. Contoh: 1-3, 5.', 'Tekan Pisahkan, lalu simpan.'],
    note: 'Tulis 8- untuk mengambil halaman 8 sampai akhir.',
  },
  'atur-halaman': {
    about: 'Mengubah urutan, memutar, dan menghapus halaman PDF sambil melihat isinya.',
    uses: ['Halaman scan yang terbalik', 'Membuang halaman kosong', 'Memindahkan lampiran ke belakang'],
    steps: ['Pilih PDF.', 'Pakai tombol di bawah tiap halaman untuk memindah, memutar, atau menghapus.', 'Tekan Simpan susunan.'],
    note: 'Halaman yang dihapus hanya hilang di file hasil. PDF aslimu tetap utuh.',
  },
  'nomor-halaman': {
    about: 'Menambahkan nomor di setiap halaman PDF.',
    uses: ['Laporan atau skripsi hasil gabungan', 'Berkas yang akan dicetak dan dijilid', 'Dokumen rapat supaya mudah dirujuk'],
    steps: ['Pilih PDF.', 'Atur letak, angka awal, dan apakah sampul dilewati.', 'Tekan Beri nomor, lalu simpan.'],
    note: 'Nomor lama yang sudah ada di halaman tidak dihapus.',
  },
  'pdf-ke-gambar': {
    about: 'Mengubah setiap halaman PDF menjadi gambar JPG atau PNG.',
    uses: ['Membagikan isi PDF di WhatsApp atau media sosial', 'Memasukkan halaman ke presentasi', 'Situs yang hanya menerima gambar'],
    steps: ['Pilih PDF.', 'Pilih format, ketajaman, dan halamannya.', 'Tekan Ubah ke gambar, lalu simpan.'],
    note: 'Pilih Cetak untuk hasil paling tajam. Ukuran filenya juga lebih besar.',
  },
  'gambar-ke-pdf': {
    about: 'Menyatukan foto dan gambar menjadi satu PDF.',
    uses: ['Mengumpulkan foto tugas', 'Mengirim foto KTP dan KK dalam satu file', 'Membuat album yang mudah dicetak'],
    steps: ['Pilih satu atau beberapa gambar.', 'Atur urutannya, lalu pilih ukuran halaman.', 'Tekan Buat PDF, lalu simpan.'],
    note: 'Untuk foto kertas yang miring, luruskan dulu lewat Scan dokumen.',
  },
  'edit-gambar': {
    about: 'Memotong, memutar, mencerminkan, dan mengubah ukuran gambar.',
    uses: ['Membuang tepi yang tidak perlu', 'Memutar foto yang posisinya terbalik', 'Menyesuaikan ukuran piksel untuk formulir'],
    steps: ['Pilih gambar.', 'Tarik di gambar untuk memotong, lalu putar atau atur ukurannya.', 'Tekan Terapkan, lalu simpan.'],
    note: 'Gambar hanya bisa diperkecil, karena memperbesar tidak menambah detail.',
  },
  'ubah-format': {
    about: 'Mengubah file ke format lain. Jenis filenya dikenali sendiri, lalu muncul pilihan yang cocok beserta perkiraan ukurannya.',
    uses: ['Excel menjadi PDF yang rapi untuk dikirim', 'Tabel di PDF menjadi Excel', 'Foto HEIC, PNG, atau logo SVG ke format yang diminta'],
    steps: ['Pilih file: PDF, Word, Excel, CSV, gambar, atau video.', 'Pilih format tujuannya, sambil melihat perkiraan ukurannya.', 'Tekan Ubah format, lalu simpan.'],
    note: 'Latar transparan menjadi putih di JPG. Grafik di Excel belum ikut, dan rumus menjadi angka hasilnya. PDF hasil scan perlu dibaca dulu lewat Baca teks (OCR).',
  },
  'perbaiki-foto': {
    about: 'Membuat foto lebih bersih, terang, dan tajam.',
    uses: ['Foto malam yang penuh bintik', 'Foto yang terlalu gelap atau pucat', 'Foto dokumen yang kurang jelas'],
    steps: ['Pilih foto.', 'Atur tingkat noise, lalu geser garis di pratinjau untuk membandingkan.', 'Tekan Perbaiki, lalu simpan.'],
    note: 'Noise adalah bintik halus yang muncul saat cahaya kurang. Foto yang sangat buram tidak bisa pulih sepenuhnya.',
  },
  'perbaiki-video': {
    about: 'Membuat rekaman lebih stabil, bersih, dan terang.',
    uses: ['Rekaman tangan yang bergoyang', 'Video malam yang penuh bintik', 'Rekaman acara yang terlalu gelap'],
    steps: ['Pilih video, maksimal 3 menit.', 'Atur peredam goyangan, noise, dan cahayanya.', 'Tekan Perbaiki video, tunggu sampai selesai, lalu putar hasilnya.'],
    note: 'Meredam goyangan memotong sedikit tepi gambar. Video HDR menjadi warna biasa, dan video di atas 1080p diperkecil. Biarkan halaman tetap terbuka selama proses.',
  },
  sensor: {
    about: 'Menutup bagian rahasia dengan kotak warna yang tidak bisa dibuka lagi. Bisa banyak file sekaligus.',
    uses: ['Menutup NIK di setumpuk foto KTP yang tata letaknya sama', 'Menyembunyikan nomor rekening atau alamat', 'Menutup wajah orang lain di foto'],
    steps: ['Pilih satu atau beberapa gambar atau PDF.', 'Ketuk tulisan yang ingin ditutup, atau tekan lama lalu geser untuk beberapa kata. Untuk wajah atau gambar, tarik membentuk kotak. Bagian kecil bisa dicubit dulu supaya besar, dan Cari dan tandai mencarikan datanya untukmu.', 'Tekan Sensor permanen, lalu simpan dan periksa hasilnya.'],
    note: 'Pencarian otomatis bisa terlewat, terutama di foto buram, jadi selalu periksa. Data di balik kotak benar-benar dihapus. Pada PDF, semua halaman menjadi gambar.',
  },
  'password-pdf': {
    about: 'Mengunci PDF supaya hanya bisa dibuka dengan password, atau membuka kunci yang password-nya kamu tahu.',
    uses: ['Mengirim slip gaji atau hasil pemeriksaan', 'Menyimpan dokumen pribadi di tempat bersama', 'Membuka kunci PDF sebelum digabung atau diedit'],
    steps: ['Pilih PDF.', 'Pilih Kunci PDF atau Buka kunci, lalu tulis password-nya.', 'Tekan Terapkan password, lalu simpan.'],
    note: 'Password tidak disimpan di mana pun. Kalau lupa, file hasil tidak bisa dibuka lagi. Kirim password lewat jalur yang berbeda dari filenya.',
  },
  'hapus-metadata': {
    about: 'Menghapus informasi tersembunyi di dalam file, seperti lokasi, waktu, jenis kamera, nama pembuat, dan prompt AI.',
    uses: ['Membagikan foto rumah tanpa ikut membagikan lokasinya', 'Mengirim dokumen tanpa nama pembuatnya', 'Gambar atau video AI yang menyimpan prompt di dalamnya'],
    steps: ['Pilih gambar, video, atau PDF.', 'Tekan Hapus metadata.', 'Lihat apa yang ditemukan, lalu simpan.'],
    note: 'Yang terlihat tidak berubah. Watermark tak terlihat seperti SynthID tidak ikut hilang, dan kewajiban memberi label konten AI tetap berlaku.',
  },
}
