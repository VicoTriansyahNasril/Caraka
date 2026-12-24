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
  await page.getByLabel('Halaman', { exact: false }).last().fill('2-3')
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
