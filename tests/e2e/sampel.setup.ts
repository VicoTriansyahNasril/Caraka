import { mkdirSync, writeFileSync } from 'node:fs'
import { type Page, test as setup } from '@playwright/test'
import { PDFDocument, StandardFonts, degrees, rgb } from '@cantoo/pdf-lib'
import { DIR } from './bantu'

const lorem = 'Kegiatan penyaluran bantuan pendidikan di Kabupaten Banyumas berjalan sesuai rencana yang telah disusun oleh panitia bersama perangkat desa. Seluruh penerima manfaat telah diverifikasi melalui kunjungan rumah, wawancara singkat, serta pencocokan data dengan sekolah masing-masing sehingga penyalurannya tepat sasaran.'
const save = (name: string, data: Uint8Array | string) => writeFileSync(`${DIR}/${name}`, data)

const css = `<style>
  body { font: 11pt/1.45 Arial; margin: 0; color: #111 } h1 { font-size: 20pt; text-align: center; margin: 0 0 14pt } h2 { font-size: 14pt; margin: 14pt 0 6pt }
  p { margin: 0 0 8pt } table { border-collapse: collapse; width: 100%; margin: 8pt 0 } td, th { border: 1px solid #333; padding: 4pt 6pt; vertical-align: top }
</style>`

async function html(page: Page, name: string, body: string, numbered = false, preferCSSPageSize = false) {
  await page.setContent(css + body)
  save(name, await page.pdf({
    preferCSSPageSize, format: 'A4', margin: { top: '25mm', bottom: '25mm', left: '25mm', right: '25mm' }, displayHeaderFooter: numbered, headerTemplate: '<span></span>',
    footerTemplate: '<div style="font:9pt Arial;width:100%;text-align:center">Halaman <span class="pageNumber"></span></div>',
  }))
}

/** Gambar dibuat di kanvas: "foto" punya gradasi dan derau supaya sulit dikompres seperti foto asli. */
const image = (page: Page, w: number, h: number, type: string, kind: 'photo' | 'badge' | 'corner' | 'scan') =>
  page.evaluate(([w, h, type, kind]) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
    const ctx = canvas.getContext('2d')!
    if (kind === 'photo') {
      const px = ctx.createImageData(w, h)
      let seed = 7
      for (let i = 0; i < px.data.length; i += 4) {
        const [x, y] = [(i / 4) % w, Math.floor(i / 4 / w)]
        seed = (seed * 1103515245 + 12345) & 0x7fffffff
        const noise = (seed >> 16) % 24
        px.data.set([90 + 80 * Math.sin((x / w) * 9) + noise, 110 + 70 * Math.cos((y / h) * 7) + noise, 120 + 60 * Math.sin(((x + y) / w) * 5) + noise, 255], i)
      }
      ctx.putImageData(px, 0, 0)
    } else if (kind === 'badge') {
      ctx.fillStyle = '#d01030'
      ctx.beginPath()
      ctx.arc(w / 2, h / 2, w / 2 - 4, 0, 7)
      ctx.fill()
    } else if (kind === 'corner') {
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#e00000'
      ctx.fillRect(0, 0, w / 4, h / 4)
    } else {
      ctx.fillStyle = '#f4f2ec'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#222'
      ctx.font = `${w / 40}px Arial`
      for (let y = 0; y < 30; y++) ctx.fillText('Surat keterangan hasil pemindaian dokumen lama', w * 0.1, h * 0.1 + (y * h) / 38)
    }
    return canvas.toDataURL(type, 0.95).split(',')[1]
  }, [w, h, type, kind] as const).then((b) => Buffer.from(b, 'base64'))

/** Menyisipkan segmen APP1 berisi satu tag orientasi. */
function withExif(jpg: Buffer, orientation: number) {
  const tiff = Buffer.from([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0])
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff])
  return Buffer.concat([jpg.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, body.length + 2]), body, jpg.subarray(2)])
}

setup('buat sampel', async ({ page }) => {
  setup.setTimeout(120_000)
  mkdirSync(DIR, { recursive: true })

  const [photo, badge, corner, scan] = [
    await image(page, 1600, 1000, 'image/jpeg', 'photo'), await image(page, 300, 300, 'image/png', 'badge'),
    await image(page, 400, 200, 'image/jpeg', 'corner'), await image(page, 1240, 1754, 'image/jpeg', 'scan'),
  ]
  save('foto.jpg', photo)
  save('foto-12mp.jpg', await image(page, 4000, 3000, 'image/jpeg', 'photo'))
  save('foto.webp', await image(page, 1600, 1000, 'image/webp', 'photo'))
  save('foto.png', await image(page, 1000, 700, 'image/png', 'photo'))
  save('lencana.png', badge)
  save('exif.jpg', withExif(corner, 6))
  save('kosong.pdf', '')
  save('teks.pdf', 'Ini hanya teks biasa yang diberi nama PDF.')

  await html(page, 'laporan.pdf', `
    <h1>Laporan Kegiatan Bantuan Pendidikan</h1><h2>1. Latar Belakang</h2>
    <p style="text-align:justify">${lorem}</p><p style="text-align:justify">${lorem}</p>
    <h2>Rincian Pelaksanaan</h2>
    <p>Panitia mencatat <b>tiga kendala utama</b> selama kegiatan, yaitu <i>keterlambatan data sekolah</i>, <u>akses jalan rusak</u>, dan cuaca.</p>
    <ul><li>Verifikasi data calon penerima bersama perangkat desa setempat dan wali kelas agar tidak ada nama yang tercatat dua kali dalam daftar</li><li>Penyaluran bantuan</li><li>Evaluasi akhir</li></ul>
    <p>Langkah berikutnya:</p>
    <ol><li>Menyusun laporan keuangan</li><li>Mengirim tembusan kepada dinas</li><li>Mengarsipkan berkas</li></ol>
    ${`<p style="text-align:justify">${lorem}</p>`.repeat(6)}
    <h2>Penutup</h2><p style="text-align:justify">${lorem}</p><p style="text-align:right">Purwokerto, 12 Mei 2026</p>`, true)

  await html(page, 'tabel.pdf', `
    <p>Rekap penyaluran per kecamatan disajikan pada tabel berikut.</p>
    <table><tr><th rowspan="2">Kecamatan</th><th colspan="2">Penerima</th><th rowspan="2">Keterangan</th></tr><tr><th>Putra</th><th>Putri</th></tr>
    <tr><td>Baturraden</td><td>120</td><td>134</td><td>Selesai seluruhnya pada tahap pertama bulan Maret</td></tr><tr><td>Sumbang</td><td>98</td><td>101</td><td>Selesai</td></tr>
    <tr><td colspan="3"><b>Jumlah kecamatan</b></td><td>2</td></tr></table>
    <p>Data di atas sudah diverifikasi.</p>`)

  await html(page, 'gambar.pdf', `
    <p>Dokumentasi kegiatan di balai desa:</p><p style="text-align:center"><img src="data:image/jpeg;base64,${photo.toString('base64')}" style="width:300pt"></p>
    <p>${lorem}</p><p><img src="data:image/png;base64,${badge.toString('base64')}" style="width:80pt"></p><p>Lencana di atas dipakai seluruh relawan.</p>`)

  await html(page, 'dua-kolom.pdf', `
    <h1>Buletin Desa</h1><div style="column-count:2;column-gap:24pt"><p>Awal kolom kiri. ${lorem}</p><p>${lorem}</p><p>${lorem}</p><p>${lorem} Akhir kolom kanan.</p></div>`)

  await html(page, 'surat.pdf', `
    <p style="text-align:right">Purwokerto, 12 Mei 2026</p>
    ${[['Nomor', '012/PAN/V/2026'], ['Lampiran', '1 (satu) berkas'], ['Perihal', 'Undangan rapat koordinasi']].map(([a, b]) => `<div style="display:flex"><span style="width:80pt">${a}</span><span>: ${b}</span></div>`).join('')}
    <p style="margin-top:16pt">Yth. Bapak/Ibu Kepala Desa<br>di tempat</p><p>Dengan hormat,</p><p style="text-align:justify;text-indent:30pt">${lorem}</p>
    <div style="margin-left:240pt;margin-top:30pt">Hormat kami,<br><br><br>Siti Rahmawati</div>`)

  await html(page, 'seratus.pdf', Array.from({ length: 100 }, (_, i) =>
    `<div style="${i ? 'break-before:page' : ''}"><h2>Bagian ${i + 1}</h2>${`<p style="text-align:justify">${lorem}</p>`.repeat(7)}</div>`).join(''), true)

  await html(page, 'warna.pdf', `<style>* { print-color-adjust: exact } .band { background: #12305c; color: #fff; padding: 8pt } thead th { background: #1f2fb8; color: #fff } tbody tr:nth-child(even) td { background: #eef1ff }</style>
    <h2 style="color:#1f2fb8">Judul Berwarna</h2><p>Status kegiatan saat ini <span style="color:#c01020">terlambat dua minggu</span> dari jadwal semula.</p>
    <p style="color:#ffffcc">Teks kuning pucat ini hampir tidak terlihat.</p><p>Batas akhir <span style="background:#ffe45c">tanggal 30 Mei</span> tidak berubah.</p>
    <p class="band">Pengumuman penting di atas pita gelap</p>
    <table><thead><tr><th>No</th><th>Kegiatan</th><th>Status</th></tr></thead><tbody>
    ${['Pendataan', 'Verifikasi', 'Penyaluran', 'Evaluasi'].map((k, i) => `<tr><td>${i + 1}</td><td>${k}</td><td>${i < 2 ? 'Selesai' : ''}</td></tr>`).join('')}</tbody></table><p>${lorem}</p>`)

  const bars = [120, 80, 150, 95]
  const chart = `<svg width="420" height="230" font-family="Arial" font-size="9" style="display:block">${[0, 50, 100, 150].map((v) => `<line x1="40" x2="410" y1="${190 - v}" y2="${190 - v}" stroke="#bbb"/><text x="34" y="${193 - v}" text-anchor="end">${v}</text>`).join('')}
    ${bars.map((v, i) => `<rect x="${65 + i * 88}" y="${190 - v}" width="40" height="${v}" fill="#1f2fb8"/><text x="${85 + i * 88}" y="204" text-anchor="middle">Triwulan ${i + 1}</text>`).join('')}</svg>`
  const slice = (a: number, b: number, color: string) => `<path d="M80 80 L${80 + 70 * Math.cos(a)} ${80 + 70 * Math.sin(a)} A70 70 0 ${b - a > Math.PI ? 1 : 0} 1 ${80 + 70 * Math.cos(b)} ${80 + 70 * Math.sin(b)} Z" fill="${color}"/>`
  const pie = `<svg width="280" height="160" font-family="Arial" font-size="9">${slice(0, 2.2, '#1f2fb8')}${slice(2.2, 4.4, '#d01030')}${slice(4.4, 6.283, '#e0a020')}
    ${['Putra', 'Putri', 'Lainnya'].map((s, i) => `<rect x="175" y="${40 + i * 20}" width="9" height="9" fill="${['#1f2fb8', '#d01030', '#e0a020'][i]}"/><text x="190" y="${48 + i * 20}">${s}</text>`).join('')}</svg>`
  const node = (x: number, y: number, s: string) => `<rect x="${x}" y="${y}" width="100" height="30" fill="none" stroke="#333"/><text x="${x + 50}" y="${y + 18}" text-anchor="middle">${s}</text>`
  const org = `<svg width="420" height="120" font-family="Arial" font-size="11">${node(160, 5, 'Ketua')}${node(20, 80, 'Sekretaris')}${node(160, 80, 'Bendahara')}${node(300, 80, 'Lapangan')}<path d="M210 35 V80 M70 58 H350 M70 58 V80 M350 58 V80" stroke="#333" fill="none"/></svg>`
  await html(page, 'diagram.pdf', `<div style="display:flex;gap:10pt;align-items:center"><svg width="44" height="44"><circle cx="22" cy="22" r="20" fill="#1f2fb8"/><path d="M12 30 L22 8 L32 30 Z" fill="#fff"/></svg><div><b>YAYASAN CARAKA</b><br>Jalan Merdeka 10, Purwokerto</div></div>
    <p style="margin-top:12pt">${lorem}</p>${chart}<p>Gambar 1. Penerima bantuan tiap triwulan</p><p>${lorem}</p>${pie}<p>Susunan panitia digambarkan pada bagan berikut.</p>${org}
    <div style="border:1px solid #1f2fb8;border-radius:10px;padding:8pt;margin:8pt 0">Catatan: ${lorem}</div>`)

  await html(page, 'kop.pdf', `<div style="position:relative;text-align:center;height:60pt"><img src="data:image/png;base64,${badge.toString('base64')}" style="position:absolute;left:0;top:0;width:50pt"><b style="font-size:14pt">PEMERINTAH KABUPATEN BANYUMAS</b><br>DINAS SOSIAL<br>Jalan Merdeka 10, Purwokerto</div><hr><p>${lorem}</p>
    <svg width="400" height="200" font-family="Arial" font-size="9" style="display:block"><rect x="40" y="10" width="340" height="150" fill="none" stroke="#333"/>
    ${[40, 70, 100, 130].map((y) => `<line x1="40" x2="380" y1="${y}" y2="${y}" stroke="#ccc"/><text x="34" y="${y + 3}" text-anchor="end">${160 - y}</text>`).join('')}${[125, 210, 295].map((x) => `<line y1="10" y2="160" x1="${x}" x2="${x}" stroke="#ccc"/><text x="${x}" y="174" text-anchor="middle">${x}</text>`).join('')}
    <polyline points="40,140 125,90 210,110 295,40 380,60" fill="none" stroke="#d01030" stroke-width="2"/></svg><p>Kalimat setelah grafik garis.</p>`)

  await html(page, 'campuran.pdf', `<style>@page { size: A4; margin: 25mm } @page lebar { size: A4 landscape; margin: 25mm } .lebar { page: lebar }</style>
    <h2>Bagian Tegak</h2><p>${lorem}</p><p>${lorem}</p>
    <div class="lebar"><h2>Lampiran Mendatar</h2><table><tr>${Array.from({ length: 9 }, (_, i) => `<th>Kolom ${i + 1}</th>`).join('')}</tr><tr>${Array.from({ length: 9 }, (_, i) => `<td>${i * 11}</td>`).join('')}</tr></table></div>
    <h2>Kembali Tegak</h2><p>${lorem}</p>`, true, true)

  const plain = (rows: string[][], style = '') => `<table class="polos" style="${style}">${rows.map((r) => `<tr>${r.map((c, i) => `<td style="${i > 1 ? 'text-align:right' : ''}">${c}</td>`).join('')}</tr>`).join('')}</table>`
  const goods = [['No', 'Uraian barang', 'Jumlah', 'Harga'], ['1', 'Buku tulis isi 38 lembar untuk siswa kelas satu sampai enam', '1.200', '4.500.000'], ['2', 'Pensil', '600', '900.000'], ['3', 'Tas sekolah', '85', '12.750.000']]
  await html(page, 'sejajar.pdf', `<style>.polos td { border: 0; padding: 3pt 10pt } .garis tr { border-top: 1px solid #333; border-bottom: 1px solid #333 }</style>
    <p>${lorem}</p>${plain(goods)}<p>${lorem}</p><div class="garis">${plain(goods.map((r) => r.map((c) => c.replace('Tas sekolah', 'Sepatu'))))}</div>
    ${[['Nama', 'Siti Rahmawati'], ['Jabatan', 'Ketua panitia'], ['Alamat', 'Purwokerto'], ['Telepon', '0281 123']].map(([a, b]) => `<div style="display:flex"><span style="width:80pt">${a}</span><span style="width:26pt">:</span><span>${b}</span></div>`).join('')}`)

  const make = async (name: string, build: (doc: PDFDocument) => Promise<unknown>) => {
    const doc = await PDFDocument.create()
    await build(doc)
    save(name, await doc.save())
  }
  await make('scan.pdf', async (doc) => {
    const img = await doc.embedJpg(scan)
    for (let i = 0; i < 2; i++) doc.addPage([595, 842]).drawImage(img, { x: 0, y: 0, width: 595, height: 842 })
  })
  await make('terkunci.pdf', async (doc) => {
    doc.addPage().drawText('Rahasia')
    doc.encrypt({ userPassword: 'rahasia', ownerPassword: 'pemilik' })
  })
  await make('dibatasi.pdf', async (doc) => {
    doc.addPage().drawText('Boleh dibaca siapa saja')
    doc.encrypt({ userPassword: '', ownerPassword: 'pemilik' })
  })
  await make('putar.pdf', async (doc) => {
    const font = await doc.embedFont(StandardFonts.Helvetica)
    for (const turn of [0, 90, 180, 270]) {
      const p = doc.addPage([400, 600])
      p.setRotation(degrees(turn))
      p.drawText(`Putaran ${turn}`, { x: 150, y: 300, size: 14, font })
    }
    // CropBox tidak mulai dari nol, dengan dan tanpa putaran.
    for (const turn of [0, 90]) {
      const p = doc.addPage([600, 800])
      p.setCropBox(100, 150, 300, 400)
      p.setRotation(degrees(turn))
      p.drawText('Dipotong', { x: 200, y: 340, size: 14, font })
    }
  })
  // Banyak pembuat PDF menggambar tiap sel sebagai persegi sendiri, bukan sebagai garis.
  await make('sel-persegi.pdf', async (doc) => {
    const p = doc.addPage([595, 842])
    for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) {
      p.drawRectangle({ x: 60 + c * 110, y: 700 - r * 24, width: 110, height: 24, borderWidth: 0.7, borderColor: rgb(0, 0, 0), color: r ? undefined : rgb(0.1, 0.3, 0.2) })
      p.drawText(`Sel ${r + 1}.${c + 1}`, { x: 66 + c * 110, y: 708 - r * 24, size: 10, color: r ? rgb(0, 0, 0) : rgb(1, 1, 1) })
    }
  })
  await make('gambar-putar.pdf', async (doc) => {
    const img = await doc.embedJpg(corner)
    const p = doc.addPage([600, 800])
    p.drawText('Gambar tegak lalu gambar diputar seperempat putaran.', { x: 50, y: 740, size: 12 })
    p.drawImage(img, { x: 50, y: 500, width: 200, height: 100 })
    p.drawImage(img, { x: 300, y: 200, width: 200, height: 100, rotate: degrees(90) })
  })
  await make('besar.pdf', async (doc) => {
    const p = doc.addPage([595, 842])
    p.drawText('Teks harus tetap teks setelah dikompres', { x: 50, y: 780, size: 14, color: rgb(0, 0, 0) })
    p.drawImage(await doc.embedJpg(await image(page, 3000, 2000, 'image/jpeg', 'photo')), { x: 50, y: 420, width: 495, height: 330 })
    p.drawImage(await doc.embedPng(await image(page, 1200, 800, 'image/png', 'photo')), { x: 50, y: 150, width: 300, height: 200 })
    p.drawImage(await doc.embedPng(badge), { x: 400, y: 200, width: 100, height: 100 })
    // EXIF di dalam PDF diabaikan pembaca PDF, jadi kompresi juga tidak boleh memutarnya.
    p.drawImage(await doc.embedJpg(withExif(await image(page, 1600, 800, 'image/jpeg', 'corner'), 6)), { x: 380, y: 40, width: 200, height: 100 })
  })
  const whole = await (await PDFDocument.load((await import('node:fs')).readFileSync(`${DIR}/laporan.pdf`))).save()
  save('rusak.pdf', Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.from(whole.subarray(whole.length / 2, whole.length / 2 + 3000)).map((b) => b ^ 0x5a)]))
})
