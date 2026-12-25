import { inflateRawSync } from 'node:zlib'
import { PDFDocument } from '@cantoo/pdf-lib'
import { Document, ImageRun, Packer, Paragraph, Table, TableCell, TableRow, TextRun } from 'docx'
import { type Page, expect, test } from '@playwright/test'
import { findCorners, project } from '../../src/lib/scan'
import { open, pdfFile, photo, run, save, watch } from './helpers'

watch(test)

/** Foto lembar kertas; `tilt` membuatnya miring di atas meja gelap. */
const paper = async (page: Page, name: string, tilt = false) => {
  const data = await page.evaluate((tilt) => {
    const c = Object.assign(document.createElement('canvas'), { width: 1240, height: 1754 })
    const g = c.getContext('2d')!
    g.fillStyle = tilt ? '#3a3026' : '#fff'
    g.fillRect(0, 0, 1240, 1754)
    if (tilt) {
      g.translate(620, 877)
      g.rotate(0.12)
      g.scale(0.72, 0.72)
      g.translate(-620, -877)
      g.fillStyle = '#e9e6df'
      g.fillRect(0, 0, 1240, 1754)
    }
    g.fillStyle = '#111'
    g.font = 'bold 52px Arial'
    g.fillText('Surat Keterangan Usaha', 330, 200)
    g.font = '32px Arial'
    let [line, y] = ['', 340]
    for (const word of 'Yang bertanda tangan di bawah ini menerangkan bahwa usaha tersebut benar berada di wilayah kami dan masih berjalan dengan baik sampai sekarang, serta tidak pernah mendapat teguran dari pihak mana pun selama beroperasi.'.split(' ')) {
      if (g.measureText(`${line} ${word}`).width > 940) {
        g.fillText(line, 150, y)
        ;[line, y] = [word, y + 52]
      } else line = `${line} ${word}`.trim()
    }
    g.fillText(line, 150, y)
    return c.toDataURL('image/png').split(',')[1]
  }, tilt)
  return { name, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') }
}
/** Membaca satu file dari ZIP lewat daftar isinya. */
const unzip = (zip: Buffer, name: string) => {
  for (let i = zip.lastIndexOf(Buffer.from('PK\x05\x06')), at = zip.readUInt32LE(i + 16); at < i; ) {
    const [size, nameLen, extra, comment, local] = [zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32), zip.readUInt32LE(at + 42)]
    if (zip.toString('utf8', at + 46, at + 46 + nameLen) === name) {
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
      const raw = zip.subarray(start, start + size)
      return (zip.readUInt16LE(at + 10) ? inflateRawSync(raw) : raw).toString('utf8')
    }
    at += 46 + nameLen + extra + comment
  }
  throw new Error(`${name} tidak ada`)
}

test('OCR: foto surat menjadi Word yang bisa diedit', async ({ page }) => {
  test.slow()
  await open(page, 'baca-teks')
  await page.getByTestId('file').setInputFiles(await paper(page, 'surat.png'))
  await run(page, /^Baca teks/, 60_000)
  const xml = unzip((await save(page)).data, 'word/document.xml')
  const text = xml.replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')
  expect(text).toContain('Surat Keterangan Usaha')
  // Baris-baris prosa harus menyatu menjadi satu paragraf.
  expect(text).toMatch(/Yang bertanda tangan di bawah ini menerangkan bahwa usaha tersebut benar berada di wilayah kami dan masih berjalan/)
})

test('OCR: PDF hasil scan menjadi PDF yang bisa dicari', async ({ page }) => {
  test.slow()
  const scan = await PDFDocument.create()
  scan.addPage([595, 842]).drawImage(await scan.embedPng((await paper(page, 'x.png')).buffer), { x: 0, y: 0, width: 595, height: 842 })
  await open(page, 'baca-teks')
  await page.getByTestId('file').setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await scan.save()) })
  await page.getByText('Bisa dicari', { exact: true }).click()
  await run(page, /^Baca teks/, 60_000)
  const { data, name } = await save(page)
  expect(name).toBe('scan-ocr.pdf')
  // Dibuktikan dengan alat lain: teksnya terbaca oleh PDF ke Word.
  await open(page, 'pdf-ke-word')
  await page.getByTestId('file').setInputFiles({ name, mimeType: 'application/pdf', buffer: data })
  await run(page, /^Ubah ke Word/)
  expect(unzip((await save(page)).data, 'word/document.xml').replace(/<[^>]+>/g, '')).toContain('Keterangan')
})

test('scan meluruskan kertas miring dan memutihkan latarnya', async ({ page }) => {
  await open(page, 'scan')
  await page.getByTestId('file').setInputFiles(await paper(page, 'meja.png', true))
  await expect(page.getByTestId('corner')).toHaveCount(4)
  await page.getByText('JPG', { exact: true }).click()
  await run(page, /^Buat hasil scan/)
  const { data } = await save(page)
  const { ratio, edges } = await page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob())
    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height })
    const g = c.getContext('2d')!
    g.drawImage(img, 0, 0)
    const bright = (x: number, y: number) => g.getImageData(img.width * x, img.height * y, 1, 1).data[0]
    return { ratio: img.height / img.width, edges: [[0.04, 0.04], [0.96, 0.04], [0.96, 0.96], [0.04, 0.96]].map(([x, y]) => bright(x, y)) }
  }, data.toString('base64'))
  expect(ratio).toBeCloseTo(1754 / 1240, 1)
  for (const v of edges) expect(v).toBeGreaterThan(235)
})

test('password: kunci, tolak password salah, buka dengan yang benar', async ({ page }) => {
  await open(page, 'password-pdf')
  await page.getByTestId('file').setInputFiles(await pdfFile('gaji.pdf', 2))
  await page.getByLabel('Password baru').fill('Rahasia#1')
  await run(page, /^Terapkan password/)
  const locked = await save(page)
  await expect(PDFDocument.load(locked.data)).rejects.toThrow(/encrypt/i)
  const file = { name: 'gaji.pdf', mimeType: 'application/pdf', buffer: locked.data }

  await page.getByRole('button', { name: 'Olah file lain' }).click()
  await page.getByTestId('file').setInputFiles(file)
  await page.getByText('Buka kunci', { exact: true }).click()
  await page.getByLabel('Password PDF ini').fill('salah')
  await page.getByRole('button', { name: /^Terapkan password/ }).click()
  await expect(page.getByText('Password salah.')).toBeVisible()
  await page.getByRole('button', { name: 'Ubah pengaturan' }).click()
  await page.getByLabel('Password PDF ini').fill('Rahasia#1')
  await run(page, /^Terapkan password/)
  expect((await PDFDocument.load((await save(page)).data)).getPageCount()).toBe(2)
})

test('Word ke PDF: teks, tabel, gambar, dan halaman panjang', async ({ page }) => {
  const cell = (t: string) => new TableCell({ children: [new Paragraph(t)] })
  const doc = new Document({
    numbering: { config: [{ reference: 'n', levels: [{ level: 0, format: 'decimal', text: '%1.' }] }] },
    sections: [{ children: [
      new Paragraph({ heading: 'Heading1', children: [new TextRun('Laporan Panjang')] }),
      new Paragraph({ children: [new TextRun({ text: 'Teks tebal', bold: true }), new TextRun(' dan biasa.')] }),
      ...['Pertama', 'Kedua'].map((t) => new Paragraph({ text: t, numbering: { reference: 'n', level: 0 } })),
      new Table({ rows: [new TableRow({ children: [cell('Nama'), cell('Kota')] }), new TableRow({ children: [cell('Sari'), cell('Solo')] })] }),
      new Paragraph({ children: [new ImageRun({ type: 'png', data: (await photo(page, 'p.png', 'image/png')).buffer, transformation: { width: 200, height: 150 } })] }),
      ...Array.from({ length: 70 }, (_, i) => new Paragraph(`Baris nomor ${i + 1}`)),
    ] }],
  })
  await open(page, 'word-ke-pdf')
  await page.getByTestId('file').setInputFiles({ name: 'laporan.docx', mimeType: '', buffer: await Packer.toBuffer(doc) })
  await run(page, /^Ubah ke PDF/)
  const { data, name } = await save(page)
  expect(name).toBe('laporan.pdf')
  const pages = (await PDFDocument.load(data)).getPageCount()
  expect(pages).toBeGreaterThanOrEqual(2)
  expect(pages).toBeLessThanOrEqual(3)
  await open(page, 'pdf-ke-word')
  await page.getByTestId('file').setInputFiles({ name, mimeType: 'application/pdf', buffer: data })
  await run(page, /^Ubah ke Word/)
  const xml = unzip((await save(page)).data, 'word/document.xml')
  const text = xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  for (const t of ['Laporan Panjang', 'Teks tebal', 'Pertama', 'Sari', 'Solo', 'Baris nomor 1 ', 'Baris nomor 70']) expect(text).toContain(t)
  expect(xml).toContain('<w:tbl>')
  expect(xml).toContain('<w:drawing>')
})

test('perhitungan perspektif tepat di keempat sudut', () => {
  const q = [{ x: 10, y: 12 }, { x: 90, y: 5 }, { x: 97, y: 88 }, { x: 3, y: 95 }]
  const at = project(q)
  for (const [i, [u, v]] of [[0, 0], [1, 0], [1, 1], [0, 1]].entries()) {
    expect(at(u, v).x).toBeCloseTo(q[i].x, 6)
    expect(at(u, v).y).toBeCloseTo(q[i].y, 6)
  }
  const blank = { width: 40, height: 40, data: new Uint8ClampedArray(6400).fill(200) } as unknown as ImageData
  expect(findCorners(blank)).toHaveLength(4)
})
