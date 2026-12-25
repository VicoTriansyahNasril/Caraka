import { readFileSync } from 'node:fs'
import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, test } from '@playwright/test'
import { strFromU8, unzipSync } from 'fflate'
import { open, pdfFile, photo, run, save, saveAll, watch } from './helpers'

watch(test)
const book = { name: 'invoice.xlsx', mimeType: 'application/octet-stream', buffer: readFileSync('tests/sampel/invoice.xlsx') }

test('Excel dikenali, ditaksir, lalu menjadi PDF, Word, CSV, dan gambar', async ({ page }) => {
  test.slow()
  await open(page, 'ubah-format')
  await page.getByTestId('file').setInputFiles(book)
  await expect(page.getByTestId('ukuran')).toContainText(/Perkiraan hasil \d/)
  await run(page, /^Ubah format/)
  await expect(page.getByText(/3 halaman.*lembar tersembunyi dilewati/)).toBeVisible()
  expect((await PDFDocument.load((await save(page)).data)).getPageCount()).toBe(3)

  await page.getByRole('button', { name: 'Ubah pengaturan' }).click()
  await page.getByText('Word', { exact: true }).click()
  await run(page, /^Ubah format/)
  const word = strFromU8(unzipSync((await save(page)).data)['word/document.xml'])
  expect(word).toContain('Rp90.800.059,00')
  expect(word).toContain('3273011212900001')

  await page.getByRole('button', { name: 'Ubah pengaturan' }).click()
  await page.getByText('CSV', { exact: true }).click()
  await run(page, /^Ubah format/)
  const lists = await saveAll(page)
  expect(Object.keys(lists).sort()).toEqual(['invoice-Invoice.csv', 'invoice-Rekap lebar.csv'])
  expect(strFromU8(lists['invoice-Invoice.csv'])).toContain('1,Barang contoh nomor 1,2026-01-02,2,12500.5,25001')

  await page.getByRole('button', { name: 'Ubah pengaturan' }).click()
  await page.getByText('JPG', { exact: true }).click()
  await run(page, /^Ubah format/, 40_000)
  await expect(page.getByText('invoice-hal-3.jpg')).toBeVisible()
})

test('CSV ke Excel menjaga NIK, PDF ke Excel dan teks', async ({ page }) => {
  await open(page, 'ubah-format')
  await page.getByTestId('file').setInputFiles({ name: 'gaji.csv', mimeType: 'text/csv', buffer: Buffer.from('Nama;NIK;Gaji\nAni;3273011212900001;1.500.000,50\nBudi;0812;2.000.000,00') })
  await run(page, /^Ubah format/)
  const xml = strFromU8(unzipSync((await save(page)).data)['xl/worksheets/sheet1.xml'])
  expect(xml).toContain('3273011212900001</t>')
  expect(xml).toContain('<v>1500000.5</v>')

  for (const [label, part] of [['Teks', ''], ['Excel', 'xl/worksheets/sheet1.xml']]) {
    await page.goto('/#/')
    await open(page, 'ubah-format')
    await page.getByTestId('file').setInputFiles(await pdfFile('isi.pdf', 2))
    await page.getByText(label, { exact: true }).click()
    await run(page, /^Ubah format/)
    const { data } = await save(page)
    expect(strFromU8(part ? unzipSync(data)[part] : data)).toContain('Isi halaman 2')
  }
})

test('gambar ke SVG, BMP, dan dari SVG', async ({ page }) => {
  await open(page, 'ubah-format')
  await page.getByTestId('file').setInputFiles(await photo(page, 'foto.jpg'))
  await page.getByText('SVG', { exact: true }).click()
  await expect(page.getByTestId('ukuran')).toContainText(/Perkiraan hasil \d/)
  await expect(page.getByRole('radio', { name: /Sama persis/ })).toBeChecked()
  await run(page, /^Ubah format/)
  expect((await save(page)).data.toString()).toMatch(/^<svg .*href="data:image\/jpeg;base64,/)
  await page.getByRole('button', { name: 'Ubah pengaturan' }).click()
  await page.getByText('Garis vektor').click()
  await run(page, /^Ubah format/)
  expect((await save(page)).data.toString()).toContain('<path')
  await page.getByRole('button', { name: 'Ubah pengaturan' }).click()
  await page.getByText('BMP', { exact: true }).click()
  await run(page, /^Ubah format/)
  const bmp = (await save(page)).data
  expect([bmp.toString('latin1', 0, 2), bmp.readInt32LE(18), bmp.readInt32LE(22)]).toEqual(['BM', 1200, 900])

  await page.getByRole('button', { name: 'Olah file lain' }).click()
  await page.getByTestId('file').setInputFiles({ name: 'ikon.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 12"><script>alert(1)</script><rect width="24" height="12" fill="#1F2FB8"/></svg>') })
  await expect(page.getByText(/^SVG, \d/)).toBeVisible()
  await page.getByText('PNG', { exact: true }).click()
  await run(page, /^Ubah format/)
  const png = (await save(page)).data
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([2048, 1024])
})

test('tujuan bisa dipilih di awal, dan diberi tahu bila tidak cocok', async ({ page }) => {
  await open(page, 'ubah-format')
  await page.getByRole('button', { name: 'WebP' }).click()
  await expect(page.getByText('Bisa dari PDF, Word, Excel, CSV, atau gambar.')).toBeVisible()
  await page.getByTestId('file').setInputFiles(await photo(page, 'a.jpg'))
  await expect(page.getByRole('radio', { name: /^WebP/ })).toBeChecked()
  await page.getByRole('button', { name: 'Keluarkan a.jpg' }).click()
  await page.getByRole('button', { name: 'MP4' }).click()
  await page.getByTestId('file').setInputFiles([await photo(page, 'b.jpg'), await pdfFile('c.pdf', 1)])
  await expect(page.getByText('File ini tidak bisa langsung menjadi MP4.')).toBeVisible()
  await expect(page.getByRole('radio', { name: /^PNG/ })).toBeChecked()
  await run(page, /^Ubah format/)
  await expect(page.getByText('c-hal-1.png')).toBeVisible()
})

test('dari halaman utama langsung ke format tujuan', async ({ page }) => {
  await page.getByTestId('file').setInputFiles(book)
  await expect(page.getByText('Ubah format menjadi')).toBeVisible()
  await page.getByRole('button', { name: 'CSV', exact: true }).click()
  await expect(page.getByRole('radio', { name: /^CSV/ })).toBeChecked()
  await expect(page.getByText('invoice.xlsx')).toBeVisible()
})

test('file lama dan rusak dijelaskan', async ({ page }) => {
  await open(page, 'ubah-format')
  await page.getByTestId('file').setInputFiles({ name: 'lama.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from('d0cf11e0a1b11ae1', 'hex') })
  await expect(page.getByRole('alert')).toContainText('disimpan ulang dulu sebagai .docx atau .xlsx')
  await page.getByTestId('file').setInputFiles({ name: 'rusak.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK\x03\x04rusak') })
  await page.getByRole('button', { name: /^Ubah format/ }).click()
  await expect(page.getByText('File Excel ini tidak bisa dibaca.')).toBeVisible()
})

test('video ke audio dan perbaiki video', async ({ page, browserName }) => {
  test.slow()
  const clip = browserName === 'chromium' ? 'klip.webm' : 'klip.mp4'
  await open(page, 'perbaiki-video')
  await page.getByTestId('file').setInputFiles(`tests/sampel/${clip}`)
  await run(page, /^Perbaiki video/, 40_000)
  await expect(page.getByLabel('Hasil video')).toBeVisible()
  await expect(page.getByText(/klip-diperbaiki\.(mp4|webm)/)).toBeVisible()
  await open(page, 'ubah-format')
  await page.getByTestId('file').setInputFiles('tests/sampel/asal.mov')
  await expect(page.getByRole('radio', { name: /^MP4/ })).toBeChecked()
  await expect(page.getByTestId('ukuran')).toContainText(/Perkiraan hasil \d/)
  await run(page, /^Ubah format/)
  expect((await save(page)).data.toString('latin1', 4, 8)).toBe('ftyp')
})
