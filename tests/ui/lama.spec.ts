import { expect, test } from '@playwright/test'
import { open, pdfFile, photo, run, watch } from './helpers'

/** Fitur yang belum ada di WebView 111 dan Safari 16.4, batas terendah yang didukung aplikasi. */
const strip = `
delete Promise.try; delete Promise.withResolvers; delete Array.fromAsync; delete URL.parse; delete Math.sumPrecise;
for (const k of ['toHex', 'toBase64', 'setFromHex', 'setFromBase64']) delete Uint8Array.prototype[k];
for (const k of ['fromHex', 'fromBase64']) delete Uint8Array[k];
for (const C of [Map, WeakMap]) for (const k of ['getOrInsert', 'getOrInsertComputed']) delete C.prototype[k];
for (const k of ['union', 'intersection', 'difference', 'symmetricDifference', 'isSubsetOf', 'isSupersetOf', 'isDisjointFrom']) delete Set.prototype[k];
for (const k of ['transfer', 'transferToFixedLength']) delete ArrayBuffer.prototype[k];
for (const k of ['map', 'filter', 'take', 'drop', 'flatMap', 'reduce', 'toArray', 'forEach', 'some', 'every', 'find']) if (globalThis.Iterator) delete Iterator.prototype[k];
delete globalThis.Iterator;
`

// pdf.js hanya memberi peringatan bila sebuah fitur tidak ada, padahal sebagian isi PDF bisa hilang.
let missing: string[]
test.beforeEach(async ({ page }) => {
  missing = []
  page.on('console', (m) => /is not a (function|constructor)|is not defined/.test(m.text()) && missing.push(m.text()))
  await page.addInitScript(strip)
  await page.route(/\/assets\/(previewWorker|worker)[^/]*\.js$/, async (route) => {
    try {
      const res = await route.fetch()
      await route.fulfill({ response: res, body: strip + (await res.text()) })
    } catch {
      // Halaman ditutup selagi worker pratinjau dimuat. Bila masih dibutuhkan, abort membuat tesnya gagal.
      await route.abort().catch(() => {})
    }
  })
})
test.afterEach(() => expect(missing).toEqual([]))
watch(test)

test('alat pembaca PDF berjalan di WebView lama', async ({ page }) => {
  expect(await page.evaluate(() => 'try' in Promise)).toBe(false)
  for (const [id, action] of [['pdf-ke-word', /^Ubah ke Word/], ['pdf-ke-gambar', /^Ubah ke gambar/], ['kompres', /^Kompres/], ['watermark', /^Beri watermark/]] as const) {
    await open(page, id)
    await page.getByTestId('file').setInputFiles(await pdfFile(`${id}.pdf`, 2))
    if (id === 'watermark') {
      await expect(page.getByRole('img', { name: /^Pratinjau/ })).toBeVisible()
      await page.getByLabel('Teks watermark').fill('Contoh')
    }
    await run(page, action)
  }
  await open(page, 'atur-halaman')
  await page.getByTestId('file').setInputFiles(await pdfFile('susun.pdf', 2))
  await expect(page.getByText('2 dari 2 halaman')).toBeVisible()
  await run(page, /^Simpan susunan/)
})

test('OCR dan ubah format berjalan di WebView lama', async ({ page }) => {
  test.slow()
  await open(page, 'ubah-format')
  await page.getByTestId('file').setInputFiles(await photo(page, 'a.png', 'image/png'))
  await run(page, /^Ubah format/)
  await page.getByRole('button', { name: 'Olah file lain' }).click()
  await page.getByTestId('file').setInputFiles({ name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from('Nama;Harga\nA;Rp1.500,50') })
  await page.getByText('PDF', { exact: true }).click()
  await run(page, /^Ubah format/)
  await open(page, 'baca-teks')
  await page.getByTestId('file').setInputFiles(await pdfFile('baca.pdf', 1))
  await run(page, /^Baca teks/, 60_000)
})
