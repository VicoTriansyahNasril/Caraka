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

async function html(page: Page, name: string, body: string, numbered = false) {
  await page.setContent(css + body)
  save(name, await page.pdf({
    format: 'A4', margin: { top: '25mm', bottom: '25mm', left: '25mm', right: '25mm' }, displayHeaderFooter: numbered, headerTemplate: '<span></span>',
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
