import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { open, pdfFile, photo, run, save, watch } from './helpers'

watch(test)

test('file yang akan diolah terlihat, dan bisa berganti', async ({ page }) => {
  await open(page, 'kompres')
  await page.getByTestId('file').setInputFiles([await photo(page, 'a.jpg'), await pdfFile('b.pdf', 2)])
  await expect(page.getByRole('img', { name: 'Pratinjau a.jpg' })).toBeVisible()
  await expect(page.getByTestId('gambar-kecil').locator('img')).toHaveCount(2)
  await page.getByRole('button', { name: /^b\.pdf/ }).click()
  await expect(page.getByRole('img', { name: 'Pratinjau b.pdf, halaman 1' })).toBeVisible()
  await page.getByRole('button', { name: 'Halaman berikutnya' }).click()
  await expect(page.getByRole('img', { name: 'Pratinjau b.pdf, halaman 2' })).toBeVisible()
})

test('tiap hasil bisa dilihat sebelum disimpan', async ({ page }) => {
  await open(page, 'pdf-ke-gambar')
  await page.getByTestId('file').setInputFiles(await pdfFile('slide.pdf', 3))
  await run(page, /^Ubah ke gambar/)
  await expect(page.getByRole('img', { name: 'Hasil slide-hal-1.jpg' })).toBeVisible()
  await page.getByRole('button', { name: /^slide-hal-3\.jpg/ }).click()
  await expect(page.getByRole('img', { name: 'Hasil slide-hal-3.jpg' })).toBeInViewport()
  expect((await save(page, /^Simpan slide-hal-3/)).name).toBe('slide-hal-3.jpg')
})

test('hasil Word, Excel, CSV, dan teks terlihat isinya', async ({ page }) => {
  test.slow()
  for (const [label, name] of [['Word', 'isi.docx'], ['Excel', 'isi.xlsx'], ['Teks', 'isi.txt']]) {
    await page.goto('/#/')
    await open(page, 'ubah-format')
    await page.getByTestId('file').setInputFiles(await pdfFile('isi.pdf', 1))
    await page.getByText(label, { exact: true }).click()
    await run(page, /^Ubah format/)
    await expect(page.getByRole('region', { name: `Hasil ${name}` }).getByText('Isi halaman 1')).toBeVisible()
  }
  await page.goto('/#/')
  await open(page, 'ubah-format')
  await page.getByTestId('file').setInputFiles({ name: 'invoice.xlsx', mimeType: '', buffer: readFileSync('tests/sampel/invoice.xlsx') })
  const paper = page.getByRole('region', { name: 'Pratinjau invoice.xlsx' })
  await expect(paper.getByText('3273011212900001')).toBeVisible()
  // Lembar diperkecil sampai muat, tidak terpotong di samping.
  expect(await paper.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
})

test('PDF terkunci dan file rusak diberi keterangan, bukan kesalahan', async ({ page }) => {
  await open(page, 'password-pdf')
  await page.getByTestId('file').setInputFiles(await pdfFile('rahasia.pdf', 1))
  await page.locator('input[type=password], input[autocomplete]').first().fill('kunci123')
  await run(page, /^Terapkan password/)
  await expect(page.getByText('Terkunci password, jadi isinya tidak ditampilkan di sini.')).toBeVisible()
  await open(page, 'kompres')
  await page.getByTestId('file').setInputFiles({ name: 'rusak.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 rusak') })
  await expect(page.getByText('Pratinjau tidak tersedia untuk file ini.')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
