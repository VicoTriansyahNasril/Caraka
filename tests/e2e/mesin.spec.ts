import { type Page, expect, test } from '@playwright/test'
import { defaultWatermark } from '../../src/lib/watermark'
import type { Job } from '../../src/lib/worker'
import { bytes, keep, openHarness, run, sample, unzip } from './bantu'

const RED: [number[], number[]] = [[190, 0, 0], [255, 70, 70]]
const mark = { ...defaultWatermark, text: 'TANDA', color: '#ff0000', opacity: 1, rotate: 0, size: 10, x: 0.3, y: 0.2 }
const b64 = (name: string) => sample(name).toString('base64')

/** Menjalankan satu file dan memastikan berhasil. */
async function one(page: Page, job: Job, name: string, logo?: string) {
  const ran = await run(page, job, [name], logo)
  expect(ran.results).toHaveLength(1)
  const [result] = ran.results
  expect(result.error).toBeUndefined()
  expect(result.outputs[0].base64.length).toBeGreaterThan(0)
  expect(ran.progress.every((p, i) => p >= 0 && p <= 1 && (!i || p >= ran.progress[i - 1])), 'progres tidak boleh mundur').toBe(true)
  return { ...result, out: result.outputs[0], ms: ran.ms }
}
const pdfInfo = (page: Page, base64: string) => page.evaluate((b) => window.caraka.pdfInfo(b), base64)
const pagePng = (page: Page, base64: string, n = 1) => page.evaluate(([b, n]) => window.caraka.pdfPng(b, n), [base64, n] as const)
const find = (page: Page, base64: string, type = 'image/png', color = RED) => page.evaluate(([b, t, c]) => window.caraka.findColor(b, t, c), [base64, type, color] as const)

/** Hasil disimpan berdampingan dengan PDF aslinya untuk dinilai mata. */
async function word(page: Page, name: string) {
  const { out } = await one(page, { op: 'word' }, `${name}.pdf`)
  const engine = test.info().project.name
  keep(`${engine}-${name}.docx`, bytes(out))
  keep(`${name}-pdf.png`, Buffer.from(await pagePng(page, b64(`${name}.pdf`)), 'base64'))
  await page.evaluate((b) => window.caraka.showDocx(b), out.base64)
  keep(`${engine}-${name}-docx.png`, await page.locator('#out').screenshot())
  return { ...unzip(out), note: out.note }
}

test.beforeEach(({ page }) => openHarness(page))

test.describe('PDF ke Word', () => {
  test('laporan: judul, paragraf, daftar, gaya huruf, footer', async ({ page }) => {
    const d = await word(page, 'laporan')
    expect(d.paras.map((p) => p.text.slice(0, 22)).slice(0, 14)).toEqual([
      'Laporan Kegiatan Bantu', '1. Latar Belakang', 'Kegiatan penyaluran ba', 'Kegiatan penyaluran ba', 'Rincian Pelaksanaan', 'Panitia mencatat tiga ',
      'Verifikasi data calon ', 'Penyaluran bantuan', 'Evaluasi akhir', 'Langkah berikutnya:', 'Menyusun laporan keuan', 'Mengirim tembusan kepa', 'Mengarsipkan berkas', 'Kegiatan penyaluran ba'])
    // 9 paragraf isi, termasuk satu yang terpotong pergantian halaman, masing-masing tetap satu paragraf.
    const body = d.paras.filter((p) => p.text.startsWith('Kegiatan penyaluran'))
    expect(body).toHaveLength(9)
    for (const p of body) {
      expect(p.text).toMatch(/perangkat desa\. Seluruh penerima manfaat telah diverifikasi melalui .* sasaran\.$/)
      expect(p.xml).toContain('<w:jc w:val="both"/>')
    }
    expect(d.find('Laporan Kegiatan')!.xml).toMatch(/Heading1.*<w:jc w:val="center"\/>/)
    expect(d.find('Latar Belakang')!.xml).toContain('Heading2')
    expect(d.find('Latar Belakang')!.xml).not.toContain('numPr')
    const styled = (tag: string) => [...d.find('Panitia mencatat')!.xml.matchAll(/<w:r>.*?<\/w:r>/g)].filter(([r]) => new RegExp(tag).test(r)).map(([r]) => /<w:t[^>]*>([^<]*)/.exec(r)![1].trim())
    expect(styled('<w:b/>')).toEqual(['tiga kendala utama'])
    expect(styled('<w:i/>')).toEqual(['keterlambatan data sekolah'])
    expect(styled('<w:u ')).toEqual(['akses jalan rusak'])
    const id = (s: string) => /<w:numId w:val="(\d+)"/.exec(d.find(s)!.xml)?.[1]
    expect(id('Verifikasi data')).toBeTruthy()
    expect(id('Verifikasi data')).toBe(id('Evaluasi akhir'))
    expect(id('Menyusun laporan')).toBe(id('Mengarsipkan'))
    expect(id('Menyusun laporan')).not.toBe(id('Evaluasi akhir'))
    expect(d.find('Purwokerto')!.xml).toContain('<w:jc w:val="right"/>')
    expect(d.find('Halaman')).toBeUndefined()
    const footer = new TextDecoder().decode(d.files['word/footer1.xml'])
    expect(footer).toContain('Halaman ')
    expect(footer).toContain('PAGE')
  })

  test('tabel: sel gabungan dan isi sel', async ({ page }) => {
    const { xml, find } = await word(page, 'tabel')
    expect(xml.match(/<w:tbl>/g)).toHaveLength(1)
    const rows = [...xml.matchAll(/<w:tr>.*?<\/w:tr>/gs)].map(([r]) => [...r.matchAll(/<w:tc>.*?<\/w:tc>/gs)].map(([c]) => [...c.matchAll(/<w:t [^>]*>([^<]*)/g)].map((m) => m[1]).join('')))
    expect(rows).toEqual([['Kecamatan', 'Penerima', 'Keterangan'], ['', 'Putra', 'Putri', ''], ['Baturraden', '120', '134', 'Selesai seluruhnya pada tahap pertama bulan Maret'], ['Sumbang', '98', '101', 'Selesai'], ['Jumlah kecamatan', '2']])
    expect(xml.match(/<w:gridSpan w:val="2"\/>/g)).toHaveLength(1)
    expect(xml.match(/<w:gridSpan w:val="3"\/>/g)).toHaveLength(1)
    expect(xml.match(/<w:vMerge w:val="restart"\/>/g)).toHaveLength(2)
    expect(xml.match(/<w:vMerge w:val="continue"\/>|<w:vMerge\/>/g)).toHaveLength(2)
    expect(xml.indexOf('Rekap penyaluran')).toBeLessThan(xml.indexOf('<w:tbl>'))
    expect(xml.indexOf('</w:tbl>')).toBeLessThan(xml.indexOf(find('Data di atas')!.text))
  })

  test('gambar di antara teks, PNG tetap transparan', async ({ page }) => {
    const { xml, files, media } = await word(page, 'gambar')
    expect(media.map((m) => m.split('.').at(-1)).sort()).toEqual(['jpg', 'png'])
    const order = ['Dokumentasi', '<w:drawing>', 'Kegiatan penyaluran', 'Lencana'].map((s) => xml.indexOf(s))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(xml.lastIndexOf('<w:drawing>')).toBeGreaterThan(order[2])
    expect(xml.lastIndexOf('<w:drawing>')).toBeLessThan(order[3])
    const png = await find(page, Buffer.from(files[media.find((m) => m.endsWith('png'))!]).toString('base64'), 'image/png', [[190, 0, 30], [220, 40, 60]])
    // Lingkaran mengisi pi/4 kotaknya; sudutnya tetap tembus pandang.
    expect(png.count / (png.width * png.height)).toBeCloseTo(0.76, 1)
  })

  test('gambar tegak dan diputar tampil seperti di PDF', async ({ page }) => {
    const { files, media } = await word(page, 'gambar-putar')
    expect(media).toHaveLength(2)
    const spots = await Promise.all(media.map((m) => find(page, Buffer.from(files[m]).toString('base64'), `image/${m.split('.').at(-1)}`)))
    const upright = spots.find((s) => s.width > s.height)!
    const turned = spots.find((s) => s.width < s.height)!
    expect(upright.x).toBeCloseTo(0.125, 1)
    expect(upright.y).toBeCloseTo(0.125, 1)
    // Diputar seperempat berlawanan jarum jam: sudut kiri atas pindah ke kiri bawah.
    expect(turned.x).toBeCloseTo(0.125, 1)
    expect(turned.y).toBeCloseTo(0.875, 1)
  })

  test('dua kolom dibaca kiri dulu, tanpa baris tercampur', async ({ page }) => {
    const { paras } = await word(page, 'dua-kolom')
    const texts = paras.map((p) => p.text).filter(Boolean)
    expect(texts).toHaveLength(5)
    expect(texts[1]).toMatch(/^Awal kolom kiri\. Kegiatan penyaluran .* sasaran\.$/)
    expect(texts[4]).toMatch(/sasaran\. Akhir kolom kanan\.$/)
  })

  test('surat: label dan nilai sejajar lewat tab', async ({ page }) => {
    const { paras, find: get } = await word(page, 'surat')
    expect(paras.map((p) => p.text).slice(1, 6)).toEqual(['Nomor\t: 012/PAN/V/2026', 'Lampiran\t: 1 (satu) berkas', 'Perihal\t: Undangan rapat koordinasi', 'Yth. Bapak/Ibu Kepala Desa', 'di tempat'])
    const stops = ['Nomor', 'Lampiran', 'Perihal'].map((s) => /<w:tab w:val="left" w:pos="(\d+)"/.exec(get(s)!.xml)?.[1])
    expect(new Set(stops).size).toBe(1)
    expect(stops[0]).toBeTruthy()
    expect(get('Kegiatan penyaluran')!.xml).toMatch(/w:firstLine="[56]\d\d"/)
  })

  const runsOf = (xml: string) => [...xml.matchAll(/<w:r>.*?<\/w:r>/gs)].map(([r]) => ({ xml: r, text: /<w:t[^>]*>([^<]*)/.exec(r)?.[1] ?? '', color: /<w:color w:val="(\w+)"/.exec(r)?.[1], bg: /<w:shd [^>]*w:fill="(\w+)"/.exec(r)?.[1] })).filter((r) => r.text)
  const cellsOf = (xml: string) => [...xml.matchAll(/<w:tr>.*?<\/w:tr>/gs)].map(([r]) => [...r.matchAll(/<w:tc>.*?<\/w:tc>/gs)].map(([c]) => ({
    text: runsOf(c).map((r) => r.text).join(''), color: runsOf(c)[0]?.color, shade: /<w:tcPr>.*?<w:shd [^>]*w:fill="(\w+)".*?<\/w:tcPr>/s.exec(c)?.[1]?.toLowerCase() })))

  test('warna teks, sorotan, dan latar sel', async ({ page }) => {
    const { xml, find: get, media } = await word(page, 'warna')
    expect(media).toEqual([])
    expect(runsOf(get('Judul Berwarna')!.xml)[0].color?.toLowerCase()).toBe('1f2fb8')
    expect(runsOf(get('Status kegiatan')!.xml).map((r) => [r.text.trim(), r.color?.toLowerCase()])).toEqual([['Status kegiatan saat ini', 'auto'], ['terlambat dua minggu', 'c01020'], ['dari jadwal semula.', 'auto']])
    expect(runsOf(get('kuning pucat')!.xml)[0].color).toBe('auto')
    expect(runsOf(get('Batas akhir')!.xml).map((r) => [r.text, r.bg?.toLowerCase()])).toEqual([['Batas akhir ', undefined], ['tanggal 30 Mei', 'ffe45c'], [' tidak berubah.', undefined]])
    expect(runsOf(get('pita gelap')!.xml)[0]).toMatchObject({ color: expect.stringMatching(/^ffffff$/i), bg: expect.stringMatching(/^12305c$/i) })
    const rows = cellsOf(xml)
    expect(rows.map((r) => r.map((c) => c.text))).toEqual([['No', 'Kegiatan', 'Status'], ['1', 'Pendataan', 'Selesai'], ['2', 'Verifikasi', 'Selesai'], ['3', 'Penyaluran', ''], ['4', 'Evaluasi', '']])
    expect(rows[0].every((c) => c.shade === '1f2fb8' && c.color?.toLowerCase() === 'ffffff')).toBe(true)
    // Sel kosong pun membawa latarnya.
    expect(rows.slice(1).map((r) => r.map((c) => c.shade))).toEqual([1, 2, 3, 4].map((n) => Array(3).fill(n % 2 ? undefined : 'eef1ff')))
  })

  test('diagram vektor menjadi gambar beserta labelnya, teks lain tetap teks', async ({ page }) => {
    const { paras, media, files, xml } = await word(page, 'diagram')
    expect(media).toHaveLength(4)
    const texts = paras.map((p) => p.text).filter(Boolean)
    expect(texts.map((t) => t.slice(0, 20))).toEqual(['YAYASAN CARAKA', 'Jalan Merdeka 10, Pu', 'Kegiatan penyaluran ', 'Gambar 1. Penerima b', 'Kegiatan penyaluran ', 'Susunan panitia diga', 'Catatan: Kegiatan pe'])
    const blue: [number[], number[]] = [[20, 35, 170], [45, 60, 200]]
    const shots = await Promise.all(media.map((m) => find(page, Buffer.from(files[m]).toString('base64'), `image/${m.endsWith('png') ? 'png' : 'jpeg'}`, blue)))
    // Logo, diagram batang, dan diagram lingkaran memuat biru; bagan organisasi tidak.
    expect(shots.filter((s) => s.count > 500)).toHaveLength(3)
    expect(shots.every((s) => s.width >= 80 && s.height >= 80)).toBe(true)
    const order = ['YAYASAN', 'Gambar 1.', 'Susunan panitia', 'Catatan'].map((s) => xml.indexOf(s))
    const drawings = [...xml.matchAll(/<w:drawing>/g)].map((m) => m.index)
    expect(drawings.map((d) => order.filter((o) => o < d).length)).toEqual([0, 1, 2, 3])
  })

  test('kop surat: logo di samping teks tengah, grafik garis dalam bingkai bukan tabel', async ({ page }) => {
    const { xml, paras, media, find: get } = await word(page, 'kop')
    expect(media).toHaveLength(2)
    expect(cellsOf(xml)).toHaveLength(1)
    expect(paras.map((p) => p.text)).toEqual(expect.arrayContaining(['PEMERINTAH KABUPATEN BANYUMAS', 'DINAS SOSIAL\nJalan Merdeka 10, Purwokerto', 'Kalimat setelah grafik garis.']))
    expect(get('DINAS SOSIAL')!.xml).toContain('<w:jc w:val="center"/>')
    expect(paras.filter((p) => /^\d+$/.test(p.text))).toEqual([])
  })

  test('tabel dari persegi per sel tetap tabel', async ({ page }) => {
    const { xml, media } = await word(page, 'sel-persegi')
    expect(media).toEqual([])
    const rows = cellsOf(xml)
    expect(rows.map((r) => r.map((c) => c.text))).toEqual([1, 2, 3, 4, 5].map((r) => [1, 2, 3, 4].map((c) => `Sel ${r}.${c}`)))
    expect(rows.map((r) => !!r[0].shade)).toEqual([true, false, false, false, false])
  })

  test('halaman tegak dan mendatar menjadi bagian Word tersendiri', async ({ page }) => {
    const { xml, files } = await word(page, 'campuran')
    const sections = [...xml.matchAll(/<w:sectPr.*?<\/w:sectPr>/gs)].map(([s]) => s)
    const sizes = sections.map((s) => /<w:pgSz[^>]*w:w="(\d+)"[^>]*w:h="(\d+)"[^>]*w:orient="(\w+)"/.exec(s)!.slice(1))
    expect(sizes.map(([w, h, o]) => [+w > +h, o])).toEqual([[false, 'portrait'], [true, 'landscape'], [false, 'portrait']])
    expect(sections.map((s) => /w:start="1"/.test(s))).toEqual([true, false, false])
    expect(xml).not.toContain('pageBreakBefore')
    const cuts = [...xml.matchAll(/<w:sectPr/g)].map((m) => m.index)
    expect(xml.indexOf('Lampiran Mendatar')).toBeGreaterThan(cuts[0])
    expect(xml.indexOf('Kolom 9')).toBeLessThan(cuts[1])
    expect(xml.indexOf('Kembali Tegak')).toBeGreaterThan(cuts[1])
    expect(xml).not.toContain('Halaman ')
    expect(Object.keys(files).filter((f) => /^word\/footer\d/.test(f)).length).toBeGreaterThan(0)
  })

  test('kolom sejajar tanpa garis menjadi tabel, label dan nilai tidak', async ({ page }) => {
    const { xml, paras } = await word(page, 'sejajar')
    const tables = [...xml.matchAll(/<w:tbl>.*?<\/w:tbl>/gs)].map(([t]) => t)
    expect(tables).toHaveLength(2)
    for (const [i, last] of ['Tas sekolah', 'Sepatu'].entries()) {
      expect(cellsOf(tables[i]).map((r) => r.map((c) => c.text))).toEqual([['No', 'Uraian barang', 'Jumlah', 'Harga'], ['1', 'Buku tulis isi 38 lembar untuk siswa kelas satu sampai enam', '1.200', '4.500.000'], ['2', 'Pensil', '600', '900.000'], ['3', last, '85', '12.750.000']])
      expect(tables[i].match(/<w:jc w:val="right"\/>/g)).toHaveLength(8)
    }
    expect(tables.map((t) => /<w:insideH w:val="(\w+)"/.exec(t)?.[1])).toEqual(['none', 'single'])
    expect(paras.map((p) => p.text)).toEqual(expect.arrayContaining(['Nama\t:\tSiti Rahmawati', 'Telepon\t:\t0281 123']))
  })
})

test.describe('watermark', () => {
  test('letaknya sama di halaman yang diputar dan dipotong', async ({ page }) => {
    const { out } = await one(page, { op: 'watermark', mark, pages: '' }, 'putar.pdf')
    const info = await pdfInfo(page, out.base64)
    expect(info).toHaveLength(6)
    for (const [i, p] of info.entries()) {
      expect(p.text).toContain(i < 4 ? `Putaran ${i * 90}` : 'Dipotong')
      const png = await pagePng(page, out.base64, i + 1)
      if (i % 2) keep(`${test.info().project.name}-putar-${i + 1}.png`, Buffer.from(png, 'base64'))
      const spot = await find(page, png)
      expect(Math.abs(spot.x - mark.x), `halaman ${i + 1}, x`).toBeLessThan(0.03)
      expect(Math.abs(spot.y - mark.y), `halaman ${i + 1}, y`).toBeLessThan(0.03)
      const [x1, y1, x2, y2] = spot.box
      expect((x2 - x1) * spot.width, 'teks tampil mendatar').toBeGreaterThan((y2 - y1) * spot.height * 2)
    }
  })

  test('hanya halaman yang dipilih, dan huruf sesuai pilihan', async ({ page }) => {
    const jakarta = await one(page, { op: 'watermark', mark, pages: '2-3' }, 'putar.pdf')
    const counts = []
    for (let n = 1; n <= 4; n++) counts.push((await find(page, await pagePng(page, jakarta.out.base64, n))).count > 0)
    expect(counts).toEqual([false, true, true, false])
    const unbounded = await one(page, { op: 'watermark', mark: { ...mark, font: 'Unbounded Variable' }, pages: '3' }, 'putar.pdf')
    const width = async (b: string) => { const { box } = await find(page, await pagePng(page, b, 3)); return box[2] - box[0] }
    expect(await width(unbounded.out.base64)).toBeGreaterThan((await width(jakarta.out.base64)) * 1.1)
  })

  test('logo pada foto dan PDF', async ({ page }) => {
    const job: Job = { op: 'watermark', mark: { ...mark, kind: 'logo', x: 0.7, y: 0.75 }, pages: '' }
    const badge: [number[], number[]] = [[185, 0, 20], [230, 45, 75]]
    const photo = await one(page, job, 'exif.jpg', 'lencana.png')
    const pdf = await one(page, job, 'surat.pdf', 'lencana.png')
    for (const [b, type] of [[photo.out.base64, 'image/jpeg'], [await pagePng(page, pdf.out.base64), 'image/png']]) {
      const spot = await find(page, b, type, badge)
      expect(spot.count).toBeGreaterThan(100)
      expect(spot.x).toBeCloseTo(0.7, 1)
      expect(spot.y).toBeCloseTo(0.75, 1)
    }
  })

  test('foto miring dari kamera diluruskan, format mengikuti isi', async ({ page }) => {
    const exif = await one(page, { op: 'watermark', mark: { ...mark, color: '#0000ff' }, pages: '' }, 'exif.jpg')
    const spot = await find(page, exif.out.base64, 'image/jpeg')
    expect([spot.width, spot.height]).toEqual([200, 400])
    expect(spot.x).toBeGreaterThan(0.7)
    expect(spot.y).toBeLessThan(0.3)
    const renamed = await one(page, { op: 'watermark', mark, pages: '' }, 'foto.png=foto.jpg')
    expect(renamed.out).toMatchObject({ name: 'foto-watermark.png', type: 'image/png' })
    expect((await find(page, renamed.out.base64)).count).toBeGreaterThan(100)
  })
})

test.describe('kompres', () => {
  test('gambar mengecil di setiap format dan tingkat', async ({ page }) => {
    for (const name of ['foto.jpg', 'foto.webp', 'foto.png']) {
      const sizes = []
      for (const level of ['light', 'strong'] as const) {
        const { out, size } = await one(page, { op: 'compress', options: { level } }, name)
        const { width, height } = await find(page, out.base64, out.type)
        expect(width / height).toBeCloseTo(name === 'foto.png' ? 1000 / 700 : 1.6, 2)
        expect(bytes(out).length).toBeLessThanOrEqual(size)
        sizes.push(bytes(out).length)
      }
      expect(sizes[1]).toBeLessThanOrEqual(sizes[0])
      if (name !== 'foto.png') expect(sizes[1]).toBeLessThan(sample(name).length * 0.6)
    }
  })

  test('target KB dipatuhi dan dimanfaatkan', async ({ page }) => {
    for (const [name, targetKB, format] of [['foto.jpg', 200], ['foto.jpg', 30], ['foto.webp', 100], ['foto.png', 300], ['foto.png', 150, 'jpg']] as const) {
      const { out } = await one(page, { op: 'compress', options: { level: 'medium', targetKB, format } }, name)
      const kb = bytes(out).length / 1000
      expect(kb, `${name} ${targetKB}`).toBeLessThanOrEqual(targetKB)
      expect(kb, `${name} ${targetKB}`).toBeGreaterThan(targetKB * 0.4)
      expect((await find(page, out.base64, out.type)).width).toBeGreaterThan(100)
    }
  })

  test('PDF mengecil, teks tetap teks, gambar tidak terputar', async ({ page }) => {
    const { out, size } = await one(page, { op: 'compress', options: { level: 'medium' } }, 'besar.pdf')
    expect(bytes(out).length).toBeLessThan(size * 0.3)
    expect((await pdfInfo(page, out.base64))[0].text).toContain('Teks harus tetap teks')
    const [before, after] = await Promise.all([b64('besar.pdf'), out.base64].map((b) => pagePng(page, b)))
    keep(`${test.info().project.name}-besar.png`, Buffer.from(after, 'base64'))
    // Persegi merah dari JPG ber-EXIF: letaknya harus persis sama sebelum dan sesudah.
    const [a, b] = [await find(page, before), await find(page, after)]
    expect(a.count).toBeGreaterThan(500)
    expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBeLessThan(0.01)
    expect(Math.abs(b.count / a.count - 1)).toBeLessThan(0.05)
    const small = await one(page, { op: 'compress', options: { level: 'light', targetKB: 300 } }, 'besar.pdf')
    expect(bytes(small.out).length).toBeLessThanOrEqual(300_000)
  })

  test('yang sudah kecil dikembalikan apa adanya, yang mustahil dijelaskan', async ({ page }) => {
    const { out } = await one(page, { op: 'compress', options: { level: 'light', targetKB: 5000 } }, 'foto.jpg')
    expect(bytes(out).equals(sample('foto.jpg'))).toBe(true)
    expect(out.note).toContain('Sudah di bawah target')
    const { results } = await run(page, { op: 'compress', options: { level: 'light', targetKB: 5 } }, ['laporan.pdf'])
    expect(results[0].error!.message).toMatch(/Target 5 KB tidak tercapai\. Ukuran terkecil yang bisa dibuat: \d+/)
    expect(results[0].error!.hint).toContain('Naikkan target')
  })
})

test('gabung, pisah, dan gambar ke PDF', async ({ page }) => {
  const merged = await run(page, { op: 'merge' }, ['surat.pdf', 'putar.pdf', 'tabel.pdf'])
  const info = await pdfInfo(page, merged.results[0].outputs[0].base64)
  expect(info).toHaveLength(8)
  expect(info[0].text).toContain('Siti Rahmawati')
  expect(info[2]).toMatchObject({ width: 600, height: 400 })
  expect(info[7].text).toContain('Baturraden')

  const split = async (mode: 'each' | 'ranges' | 'extract', ranges = '') => {
    const { results } = await run(page, { op: 'split', mode, ranges }, ['putar.pdf'])
    return Promise.all(results[0].outputs.map(async (o) => [o.name, (await pdfInfo(page, o.base64)).map((p) => p.text).join(',')]))
  }
  expect(await split('each')).toHaveLength(6)
  expect(await split('ranges', '1-2, 4')).toEqual([['putar-hal-1-2.pdf', 'Putaran 0,Putaran 90'], ['putar-hal-4.pdf', 'Putaran 270']])
  expect(await split('extract', '4, 1')).toEqual([['putar-pilihan.pdf', 'Putaran 270,Putaran 0']])

  for (const size of ['a4', 'fit'] as const) {
    const { results } = await run(page, { op: 'toPdf', page: size }, ['exif.jpg', 'foto.webp', 'lencana.png'])
    const [out] = results[0].outputs
    const pages = await pdfInfo(page, out.base64)
    expect(pages).toHaveLength(3)
    expect(pages[0].height).toBeGreaterThan(pages[0].width)
    const spot = await find(page, await pagePng(page, out.base64))
    expect(spot.x).toBeGreaterThan(0.65)
    expect(spot.y).toBeLessThan(0.35)
  }
})

test('setiap file bermasalah punya pesan dan saran yang jelas', async ({ page }) => {
  const wm: Job = { op: 'watermark', mark, pages: '' }
  const strong: Job = { op: 'compress', options: { level: 'strong' } }
  const cases: [Job, string, RegExp][] = [
    [wm, 'kosong.pdf', /kosong \(0 byte\)/], [strong, 'kosong.pdf', /kosong \(0 byte\)/],
    [wm, 'teks.pdf', /bukan PDF, JPG, PNG, atau WebP/], [{ op: 'word' }, 'foto.jpg', /bukan PDF/],
    [wm, 'terkunci.pdf', /dikunci dengan password/], [{ op: 'word' }, 'terkunci.pdf', /dikunci dengan password/],
    [strong, 'terkunci.pdf', /dikunci dengan password/], [{ op: 'split', mode: 'each', ranges: '' }, 'terkunci.pdf', /dikunci dengan password/],
    [wm, 'rusak.pdf', /tidak bisa dibaca, kemungkinan rusak/], [{ op: 'word' }, 'rusak.pdf', /tidak bisa dibaca, kemungkinan rusak/],
    [strong, 'rusak.pdf', /tidak bisa dibaca, kemungkinan rusak/], [{ op: 'split', mode: 'each', ranges: '' }, 'rusak.pdf', /tidak bisa dibaca, kemungkinan rusak/],
    [{ op: 'merge' }, 'rusak.pdf', /"rusak.pdf" tidak bisa dibaca/], [{ op: 'merge' }, 'terkunci.pdf', /"terkunci.pdf" dikunci dengan password/],
    [{ op: 'toPdf', page: 'a4' }, 'laporan.pdf', /"laporan.pdf": Isi file ini bukan JPG, PNG, atau WebP/],
    [{ op: 'word' }, 'scan.pdf', /hasil scan/],
    [wm, 'dibatasi.pdf', /^Pemilik PDF ini membatasi perubahan\.$/], [strong, 'dibatasi.pdf', /^Pemilik PDF ini membatasi perubahan\.$/],
    [{ op: 'watermark', mark, pages: '9' }, 'putar.pdf', /Halaman "9" di luar jangkauan/],
  ]
  for (const [job, name, message] of cases) {
    const { results } = await run(page, job, [name])
    expect(results[0].outputs, name).toEqual([])
    expect(results[0].error?.message, `${job.op} ${name}`).toMatch(message)
    expect(results[0].error!.hint.length, `${job.op} ${name}`).toBeGreaterThan(15)
  }
  // Membaca isinya tetap boleh.
  expect((await run(page, { op: 'word' }, ['dibatasi.pdf'])).results[0].error).toBeUndefined()
  // Satu file gagal tidak menghentikan file lain.
  const { results } = await run(page, { op: 'word' }, ['rusak.pdf', 'surat.pdf'])
  expect(results.map((r) => [r.source, !!r.error, r.outputs.length])).toEqual([['rusak.pdf', true, 0], ['surat.pdf', false, 1]])
})

test('membatalkan langsung menghentikan pekerjaan', async ({ page }) => {
  const cancel = (ms: number) => page.evaluate((ms) => window.caraka.cancel({ op: 'compress', options: { level: 'light' } }, [{ name: 'a.jpg', path: 'foto-12mp.jpg' }], ms), ms)
  for (const ms of [-1, 0, 150]) {
    const done = await cancel(ms)
    expect(done.name).toBe('AbortError')
    expect(done.ms).toBeLessThan(ms + 1000)
  }
})

test('file besar: waktu dan ukuran', async ({ page }) => {
  const jobs: [string, Job, string][] = [
    ['kompres foto 12 MP', { op: 'compress', options: { level: 'medium' } }, 'foto-12mp.jpg'],
    ['kompres foto 12 MP ke 500 KB', { op: 'compress', options: { level: 'medium', targetKB: 500 } }, 'foto-12mp.jpg'],
    ['watermark foto 12 MP', { op: 'watermark', mark, pages: '' }, 'foto-12mp.jpg'],
    ['watermark PDF 100 halaman', { op: 'watermark', mark: { ...mark, tile: true }, pages: '' }, 'seratus.pdf'],
    ['PDF 100 halaman ke Word', { op: 'word' }, 'seratus.pdf'],
  ]
  for (const [label, job, name] of jobs) {
    const { out, ms, size } = await one(page, job, name)
    console.log(`${test.info().project.name} | ${label} | ${ms} ms | ${Math.round(size / 1000)} KB -> ${Math.round(bytes(out).length / 1000)} KB`)
    expect(ms, label).toBeLessThan(20_000)
    if (name !== 'seratus.pdf') continue
    if (job.op === 'watermark') expect(await pdfInfo(page, out.base64)).toHaveLength(100)
    else expect(unzip(out).paras.filter((p) => /^Bagian \d+$/.test(p.text))).toHaveLength(100)
  }
})
