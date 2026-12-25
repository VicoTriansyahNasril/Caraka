import { inflateSync } from 'node:zlib'
import { PDFDocument, PDFRawStream } from '@cantoo/pdf-lib'
import { type Page, expect, test } from '@playwright/test'
import { open, pdfFile, photo, run, save, watch } from './helpers'

watch(test)

const drag = async (page: Page, target: ReturnType<Page['locator']>, a: [number, number], b: [number, number]) => {
  await target.scrollIntoViewIfNeeded()
  const box = (await target.boundingBox())!
  await page.mouse.move(box.x + box.width * a[0], box.y + box.height * a[1])
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * b[0], box.y + box.height * b[1], { steps: 8 })
  await page.mouse.up()
}
/** Seluruh isi PDF yang sudah dibuka kompresinya, untuk memastikan data benar-benar hilang. */
const plain = async (data: Buffer) => {
  const doc = await PDFDocument.load(data, { updateMetadata: false })
  return doc.context.enumerateIndirectObjects().map(([, o]) => {
    if (!(o instanceof PDFRawStream)) return o.toString()
    const raw = Buffer.from(o.getContents())
    // Byte JPG bersifat acak dan bukan teks PDF.
    if (raw[0] === 0xff && raw[1] === 0xd8) return '[jpg]'
    try { return inflateSync(raw).toString('latin1') } catch { return raw.toString('latin1') }
  }).join('\n')
}

test('atur halaman: hapus, putar, pindah', async ({ page }) => {
  await open(page, 'atur-halaman')
  await page.getByTestId('file').setInputFiles(await pdfFile('buku.pdf', 4))
  await page.getByRole('button', { name: 'Hapus halaman 2' }).click()
  await page.getByRole('button', { name: 'Putar halaman 3' }).click()
  await page.getByRole('button', { name: 'Majukan halaman 4' }).click()
  await expect(page.getByText('3 dari 4 halaman')).toBeVisible()
  await run(page, /^Simpan susunan/)
  const doc = await PDFDocument.load((await save(page)).data)
  expect(doc.getPages().map((p) => p.getRotation().angle)).toEqual([0, 0, 90])
})

test('nomor halaman melewati sampul', async ({ page }) => {
  await open(page, 'nomor-halaman')
  await page.getByTestId('file').setInputFiles(await pdfFile('skripsi.pdf', 3))
  await page.getByLabel(/^Lewati halaman pertama/).check()
  await page.getByLabel(/^Tampilkan jumlah/).check()
  await run(page, /^Beri nomor/)
  const text = await plain((await save(page)).data)
  // "1 / 2" dan "2 / 2" dalam penulisan heksadesimal PDF.
  for (const s of ['1 / 2', '2 / 2']) expect(text).toContain(`<${Buffer.from(s).toString('hex').toUpperCase()}>`)
  expect(text).not.toContain(`<${Buffer.from('3 / 3').toString('hex').toUpperCase()}>`)
})

test('tanda tangan ditempel di halaman yang dipilih', async ({ page }) => {
  await open(page, 'tanda-tangan')
  await page.getByTestId('file').setInputFiles(await pdfFile('kontrak.pdf', 2))
  await page.getByRole('button', { name: /^Tempelkan/ }).click()
  await expect(page.getByRole('alert')).toContainText('Buat tanda tangan dulu.')
  await expect(page.getByRole('img', { name: 'Halaman 1' })).toBeVisible()
  await drag(page, page.getByRole('img', { name: 'Papan tanda tangan' }), [0.2, 0.3], [0.8, 0.7])
  await expect(page.getByAltText('Tanda tangan')).toBeVisible()
  await page.getByRole('button', { name: 'Halaman berikutnya' }).click()
  await page.getByRole('button', { name: 'Taruh di sini' }).click()
  await run(page, /^Tempelkan/)
  const doc = await PDFDocument.load((await save(page)).data)
  const images = doc.getPages().map((p) => /\/XObject <<\s*\/\w/.test(p.node.Resources()!.toString()))
  expect(images).toEqual([false, true])
})

test('sensor PDF benar-benar menghapus teks', async ({ page }) => {
  const input = await pdfFile('nik.pdf', 2)
  const secret = Buffer.from('Isi halaman 1').toString('hex').toUpperCase()
  expect(await plain(input.buffer)).toContain(secret)
  await open(page, 'sensor')
  await page.getByTestId('file').setInputFiles(input)
  await expect(page.getByRole('img', { name: 'Halaman 1' })).toBeVisible()
  await drag(page, page.getByTestId('stage'), [0.05, 0.08], [0.6, 0.16])
  await run(page, /^Sensor permanen/)
  const { data } = await save(page)
  const text = await plain(data)
  expect(text).not.toContain(secret)
  expect(text).not.toMatch(/\bT[jJ]\b|\/Type \/Font\b|\/FontDescriptor\b/)
  expect(text.match(/\[jpg\]/g)).toHaveLength(2)
  expect((await PDFDocument.load(data)).getPageCount()).toBe(2)
})

test('sensor gambar menghitamkan area yang ditandai saja', async ({ page }) => {
  await open(page, 'sensor')
  await page.getByTestId('file').setInputFiles(await photo(page, 'ktp.png', 'image/png'))
  await expect(page.getByRole('img', { name: 'Halaman 1' })).toBeVisible()
  await drag(page, page.getByTestId('stage'), [0.2, 0.2], [0.5, 0.5])
  await run(page, /^Sensor permanen/)
  const { data } = await save(page)
  const [inside, outside] = await page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob())
    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height })
    const g = c.getContext('2d')!
    g.drawImage(img, 0, 0)
    const sum = (x: number, y: number) => g.getImageData(img.width * x, img.height * y, 60, 60).data.reduce((n, v, i) => (i % 4 === 3 ? n : n + v), 0)
    return [sum(0.3, 0.3), sum(0.7, 0.7)]
  }, data.toString('base64'))
  expect(inside).toBe(0)
  expect(outside).toBeGreaterThan(0)
})

test('PDF ke gambar dan hapus metadata', async ({ page }) => {
  await open(page, 'pdf-ke-gambar')
  await page.getByTestId('file').setInputFiles(await pdfFile('slide.pdf', 3))
  await page.getByPlaceholder('Semua halaman').fill('2-3')
  await run(page, /^Ubah ke gambar/)
  await expect(page.getByText('slide-hal-3.jpg')).toBeVisible()
  await expect(page.getByText('slide-hal-1.jpg')).toHaveCount(0)

  const doc = await PDFDocument.create()
  doc.addPage()
  doc.setAuthor('Penulis Rahasia')
  await open(page, 'hapus-metadata')
  await page.getByTestId('file').setInputFiles({ name: 'meta.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) })
  await run(page, /^Hapus metadata/)
  const clean = await PDFDocument.load((await save(page)).data, { updateMetadata: false })
  expect(clean.getAuthor()).toBeUndefined()
})

test('edit gambar: potong, putar, ubah ukuran', async ({ page }) => {
  await open(page, 'edit-gambar')
  await page.getByTestId('file').setInputFiles(await photo(page, 'foto.jpg'))
  await expect(page.getByRole('img', { name: 'Halaman 1' })).toBeVisible()
  await drag(page, page.getByTestId('stage'), [0.25, 0.25], [0.75, 0.75])
  await expect(page.getByRole('button', { name: 'Batalkan potongan' })).toBeVisible()
  await page.getByRole('button', { name: 'Putar' }).click()
  await page.getByLabel('Atau tulis sendiri (piksel)').fill('300')
  await run(page, /^Terapkan/)
  await expect(page.getByText(/^22\d x 300 piksel\.$/)).toBeVisible()
})

test('hapus metadata video: tetap bisa diputar, temuannya dilaporkan', async ({ page }) => {
  await open(page, 'hapus-metadata')
  await page.getByTestId('file').setInputFiles(['mp4', 'webm'].map((e) => new URL(`../sampel/asal.${e}`, import.meta.url).pathname))
  await run(page, /^Hapus metadata/)
  await expect(page.getByText('Ditemukan dan dihapus: tanda asal konten (C2PA), data pembuatan AI, lokasi GPS.')).toBeVisible()
  const { name, data } = await save(page, /^Simpan asal-tanpa-metadata.mp4/)
  expect(name).toBe('asal-tanpa-metadata.mp4')
  expect(data.toString('latin1')).not.toMatch(/kucing|c2pa/)
})

test('video hanya ditawari alat yang cocok', async ({ page }) => {
  await page.goto('./')
  await page.getByTestId('file').setInputFiles(new URL('../sampel/asal.mov', import.meta.url).pathname)
  await expect(page.getByRole('button', { name: /^Hapus metadata/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Kompres/ })).toHaveCount(0)
})

test('cari alat: kata sehari-hari, Enter membuka, tidak ketemu ada jalan kembali', async ({ page }) => {
  await page.goto('./')
  const box = page.getByRole('searchbox', { name: 'Cari alat' })
  await box.fill('xyz')
  await expect(page.getByText('Tidak ada alat untuk "xyz".')).toBeVisible()
  await page.getByRole('button', { name: 'Tampilkan semua alat' }).click()
  await expect(page.getByRole('button', { name: /^Watermark/ })).toBeVisible()
  await box.fill('kecilkan foto')
  await expect(page.getByRole('button', { name: /^Watermark/ })).toHaveCount(0)
  await box.press('Enter')
  await expect(page.getByRole('heading', { name: 'Kompres' })).toBeVisible()
})

test('perbaiki foto: noise berkurang, foto gelap lebih terang', async ({ page }) => {
  const make = () => page.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 700, height: 600 })
    const g = c.getContext('2d')!
    const px = g.createImageData(700, 600)
    let seed = 7
    for (let i = 0; i < px.data.length; i += 4) {
      const base = (i / 4) % 700 < 350 ? 30 : 90
      for (let k = 0; k < 3; k++) { seed = (seed * 16807) % 2147483647; px.data[i + k] = base + (seed % 41) - 20 }
      px.data[i + 3] = 255
    }
    g.putImageData(px, 0, 0)
    return c.toDataURL('image/png').split(',')[1]
  })
  const stats = (data: string) => page.evaluate(async (data) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
    const g = new OffscreenCanvas(700, 600).getContext('2d')!
    g.drawImage(img, 0, 0)
    const read = (x: number) => { const v = g.getImageData(x, 100, 200, 400).data.filter((_, i) => i % 4 === 1); const mean = v.reduce((a, b) => a + b, 0) / v.length; return { mean, noise: Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length) } }
    return [read(50), read(450)]
  }, data)
  await open(page, 'perbaiki-foto')
  const source = await make()
  await page.getByTestId('file').setInputFiles({ name: 'gelap.png', mimeType: 'image/png', buffer: Buffer.from(source, 'base64') })
  await expect(page.getByRole('img', { name: 'Sesudah diperbaiki' })).toBeVisible()
  await page.getByText('Pertajam', { exact: true }).click()
  await run(page, /^Perbaiki/)
  const { name, data } = await save(page)
  expect(name).toBe('gelap-diperbaiki.png')
  const [before, after] = [await stats(source), await stats(data.toString('base64'))]
  for (const i of [0, 1]) {
    expect(after[i].mean).toBeGreaterThan(before[i].mean)
    // Dibandingkan terhadap terangnya, karena mencerahkan juga membesarkan noise.
    expect(after[i].noise / after[i].mean).toBeLessThan((before[i].noise / before[i].mean) * 0.5)
  }
  expect(after[1].mean - after[0].mean).toBeGreaterThan(60)
})

test('penjelasan alat tampil sebelum dan sesudah file dipilih', async ({ page }) => {
  await open(page, 'sensor')
  await expect(page.getByText('Menutup bagian rahasia dengan kotak warna yang tidak bisa dibuka lagi.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Berguna untuk' })).toBeVisible()
  await page.getByTestId('file').setInputFiles(await pdfFile('surat.pdf', 1))
  await expect(page.getByRole('heading', { name: 'Cara pakai' })).toBeHidden()
  await page.getByText('Cara pakai dan penjelasan').click()
  await expect(page.getByRole('heading', { name: 'Cara pakai' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sensor permanen' })).toBeInViewport()
})
