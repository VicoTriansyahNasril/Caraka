import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, test } from '@playwright/test'
import { open, pdfFile, photo, run, save, watch } from './helpers'

watch(test)

test('file dari halaman utama diteruskan ke alat, dan alat yang tidak cocok disembunyikan', async ({ page }) => {
  await page.getByTestId('file').setInputFiles(await photo(page, 'foto.jpg'))
  await expect(page.getByRole('button', { name: /^PDF ke Word/ })).toHaveCount(0)
  await page.getByRole('button', { name: /^Watermark/ }).click()
  await expect(page.getByText('foto.jpg')).toBeVisible()
  await page.getByLabel('Teks watermark').fill('Milik Ani')
  await page.getByText('Penuh kecil', { exact: true }).click()
  await run(page, /^Beri watermark/)
  expect((await save(page)).name).toBe('foto-watermark.jpg')
})

test('watermark PDF: KTP, template, dan rentang halaman yang salah', async ({ page }) => {
  await open(page, 'watermark')
  await page.getByTestId('file').setInputFiles(await pdfFile('ktp.pdf'))
  await page.getByText('Lindungi KTP').click()
  await page.getByLabel('Dokumen ini untuk apa?').fill('pendaftaran di Bank X')
  await page.getByRole('button', { name: 'Pasang di seluruh dokumen' }).click()
  await expect(page.getByLabel('Teks watermark')).toHaveValue(/^Hanya untuk pendaftaran di Bank X\n\d+ \w+ \d{4}$/)
  await page.getByRole('button', { name: 'Simpan susunan ini' }).click()
  await page.getByText('Satuan', { exact: true }).click()
  await page.getByRole('button', { name: /^Hanya untuk/ }).click()
  await expect(page.getByText('Penuh kecil', { exact: true })).toBeVisible()
  await page.getByLabel('Halaman PDF').fill('9')
  await page.getByRole('button', { name: /^Beri watermark/ }).click()
  await expect(page.getByText('PDF ini punya 3 halaman.')).toBeVisible()
  await page.getByRole('button', { name: 'Ubah pengaturan' }).click()
  await page.getByLabel('Halaman PDF').fill('1-2')
  await run(page, /^Beri watermark/)
  const out = await save(page)
  expect((await PDFDocument.load(out.data)).getPageCount()).toBe(3)
})

test('logo sebagai watermark; tanpa logo diberi tahu', async ({ page }) => {
  await open(page, 'watermark')
  await page.getByTestId('file').setInputFiles(await photo(page, 'a.png', 'image/png'))
  await page.getByText('Logo', { exact: true }).click()
  await page.getByRole('button', { name: /^Beri watermark/ }).click()
  await expect(page.getByRole('alert')).toContainText('Pilih gambar logo dulu.')
  await page.getByTestId('logo').setInputFiles(await photo(page, 'logo.png', 'image/png'))
  await run(page, /^Beri watermark/)
})

test('teks watermark kosong di awal dan wajib diisi', async ({ page }) => {
  await open(page, 'watermark')
  await page.getByTestId('file').setInputFiles(await photo(page, 'foto.jpg'))
  const field = page.getByLabel('Teks watermark')
  const hint = page.getByText('Tulis teksnya dulu untuk melihat watermark')
  const go = page.getByRole('button', { name: /^Beri watermark/ })
  await expect(field).toHaveValue('')
  await expect(hint).toBeVisible()
  // Spasi dan baris kosong tidak dihitung sebagai isi.
  for (const empty of ['', '  \n ']) {
    await field.fill(empty)
    await go.click()
    await expect(page.getByRole('alert')).toContainText('Teks watermark masih kosong')
    await expect(field).toBeFocused()
    await expect(page.getByRole('heading', { name: 'Selesai' })).toHaveCount(0)
  }
  await field.fill('Milik Ani')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(hint).toHaveCount(0)
  await run(page, /^Beri watermark/)
})

test('posisi watermark bisa digeser di pratinjau', async ({ page }) => {
  await open(page, 'watermark')
  await page.getByTestId('file').setInputFiles(await pdfFile('geser.pdf'))
  const canvas = page.getByRole('img', { name: /^Pratinjau/ })
  const shot = () => canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL())
  await expect(canvas).toBeVisible()
  await page.getByLabel('Teks watermark').fill('Geser')
  const before = await shot()
  await canvas.click({ position: { x: 60, y: 60 } })
  await expect.poll(shot).not.toBe(before)
})

test('kompres ke target ukuran', async ({ page }) => {
  await open(page, 'kompres')
  const input = await photo(page, 'besar.jpg')
  await page.getByTestId('file').setInputFiles(input)
  await page.getByText('Target ukuran', { exact: true }).click()
  await page.getByText('100 KB').click()
  await run(page, /^Kompres/)
  const out = await save(page)
  expect(out.data.length).toBeLessThanOrEqual(100_000)
  expect(input.buffer.length).toBeGreaterThan(100_000)
})

test('PDF ke Word', async ({ page }) => {
  await open(page, 'pdf-ke-word')
  await page.getByTestId('file').setInputFiles(await pdfFile('surat.pdf'))
  await run(page, /^Ubah ke Word/)
  const out = await save(page)
  expect(out.name).toBe('surat.docx')
  expect(out.data.subarray(0, 2).toString()).toBe('PK')
})

test('gabung mengikuti urutan, pisah menghasilkan ZIP', async ({ page }) => {
  await open(page, 'gabung-pdf')
  await page.getByTestId('file').setInputFiles([await pdfFile('a.pdf', 1), await pdfFile('b.pdf', 2)])
  await page.getByRole('button', { name: 'Naikkan b.pdf' }).click()
  await run(page, /^Gabungkan/)
  const merged = await save(page)
  expect(merged.name).toBe('b-gabungan.pdf')
  expect((await PDFDocument.load(merged.data)).getPageCount()).toBe(3)

  await open(page, 'pisah-pdf')
  await page.getByTestId('file').setInputFiles(await pdfFile('c.pdf', 3))
  await page.getByText('Pecah semua halaman').click()
  await run(page, /^Pisahkan/)
  expect((await save(page, /^Simpan semua \(3 file/)).name).toBe('caraka-pisah-pdf.zip')
})

test('gambar ke PDF dan ubah format', async ({ page }) => {
  await open(page, 'gambar-ke-pdf')
  await page.getByTestId('file').setInputFiles([await photo(page, '1.jpg'), await photo(page, '2.png', 'image/png')])
  await run(page, /^Buat PDF/)
  expect((await PDFDocument.load((await save(page)).data)).getPageCount()).toBe(2)

  await open(page, 'ubah-format')
  await page.getByTestId('file').setInputFiles(await photo(page, 'foto.png', 'image/png'))
  await page.getByText('WebP', { exact: true }).click()
  await run(page, /^Ubah format/)
  expect((await save(page)).data.subarray(8, 12).toString()).toBe('WEBP')
})

test('satu file rusak tidak menggagalkan yang lain', async ({ page }) => {
  await open(page, 'kompres')
  await page.getByTestId('file').setInputFiles([await photo(page, 'baik.jpg'), { name: 'rusak.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 rusak') }])
  await run(page, /^Kompres/)
  await expect(page.getByText('PDF tidak bisa dibaca, kemungkinan rusak.')).toBeVisible()
  await expect(page.getByText('baik-kompres.jpg')).toBeVisible()
})

test('file yang tidak didukung ditolak dengan namanya', async ({ page }) => {
  await page.getByTestId('file').setInputFiles([{ name: 'catatan.txt', mimeType: 'text/plain', buffer: Buffer.from('halo') }, { name: 'nol.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(0) }])
  await expect(page.getByRole('alert')).toContainText('catatan.txt, nol.pdf (kosong)')
})

test('tidak ada tampilan yang melebar ke samping di setiap alat', async ({ page }) => {
  for (const id of ['', 'watermark', 'kompres', 'pdf-ke-word', 'gabung-pdf', 'pisah-pdf', 'gambar-ke-pdf', 'ubah-format', 'atur-halaman', 'nomor-halaman', 'tanda-tangan', 'sensor', 'hapus-metadata', 'pdf-ke-gambar', 'edit-gambar', 'perbaiki-foto', 'perbaiki-video', 'word-ke-pdf', 'baca-teks', 'scan', 'password-pdf']) {
    await page.goto(`/#/${id}`)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    expect(overflow, id).toBeLessThanOrEqual(0)
  }
})

test('nama file panjang tidak melebarkan halaman', async ({ page }) => {
  const file = { ...(await photo(page, 'a.jpg')), name: 'JPEG_20261225_011552_36058820798862101221234567890.jpg' }
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  await page.getByTestId('file').setInputFiles(file)
  await expect(page.getByText(file.name)).toBeVisible()
  expect(await overflow()).toBeLessThanOrEqual(0)
  for (const [id, action] of [['scan', /^Buat hasil scan/], ['kompres', /^Kompres/]] as const) {
    await open(page, id)
    await page.getByTestId('file').setInputFiles(file)
    await expect(page.getByText(file.name)).toBeVisible()
    expect(await overflow(), id).toBeLessThanOrEqual(0)
    await run(page, action)
    expect(await overflow(), `${id} selesai`).toBeLessThanOrEqual(0)
  }
})

test('file Word di halaman utama hanya menawarkan alat yang cocok', async ({ page }) => {
  await page.getByTestId('file').setInputFiles({ name: 'surat.docx', mimeType: '', buffer: Buffer.from('PK\x03\x04 word/') })
  await expect(page.getByRole('button', { name: /^Word ke PDF/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Watermark/ })).toHaveCount(0)
})

test('tema gelap terpasang sebelum halaman digambar, tanpa kilatan terang', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.addInitScript(() => {
    new MutationObserver((_, o) => {
      if (!document.body) return
      o.disconnect()
      ;(window as unknown as { early?: string }).early = document.documentElement.dataset.theme
    }).observe(document, { childList: true, subtree: true })
  })
  await page.goto('./')
  await expect(page.getByText('Atau mulai dari alatnya')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { early?: string }).early)).toBe('dark')
})

test('logo beranimasi sekali saat dibuka, tidak saat pindah alat atau bila gerakan dikurangi', async ({ page }) => {
  const count = () => page.evaluate(() => (window as unknown as { mulai: number }).mulai)
  await page.addInitScript(() => {
    Object.assign(window, { mulai: 0 })
    document.addEventListener('animationstart', (e) => { if (e.animationName === 'ck-is') (window as unknown as { mulai: number }).mulai++ })
  })
  await page.goto('./')
  const mask = page.locator('#ck-intro')
  await expect.poll(count).toBe(1)
  await expect(mask).toHaveCount(0)
  await page.getByRole('button', { name: /^Kompres/ }).click()
  await page.getByRole('link', { name: 'Kembali ke daftar alat' }).click()
  await expect(page.getByText('Atau mulai dari alatnya')).toBeVisible()
  expect(await count()).toBe(1)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload()
  await expect(page.getByRole('img', { name: 'Caraka' })).toBeVisible()
  await expect(mask).toHaveCount(0)
  expect(await count()).toBe(0)
})

test('hak cipta tampil di setiap halaman dan menuju LinkedIn', async ({ page }) => {
  for (const id of ['', 'kompres']) {
    await page.goto(`/#/${id}`)
    const link = page.getByRole('link', { name: /^Vico Triansyah Nasril/ })
    await expect(link).toBeVisible()
    await expect(link).toHaveAttribute('href', 'https://www.linkedin.com/in/vico-triansyah-nasril/')
    await expect(link).toHaveAttribute('rel', /noopener/)
  }
})

test('kolom yang diisi tidak tertutup tombol utama', async ({ page }) => {
  await open(page, 'watermark')
  await page.getByTestId('file').setInputFiles(await pdfFile('a.pdf', 1))
  const field = page.getByLabel('Teks watermark')
  await field.evaluate((el: HTMLElement) => el.focus({ preventScroll: true }))
  // Isi yang baru dimuat di atasnya mendorong kolom ke bawah.
  await page.waitForTimeout(500)
  await page.locator('main').evaluate((el: HTMLElement) => { scrollTo(0, 0); el.style.paddingTop = `${innerHeight / 2}px` })
  await expect.poll(() => field.evaluate((el) => { const r = el.getBoundingClientRect(); return el === document.elementFromPoint(r.x + r.width / 2, r.bottom - 6) })).toBe(true)
})
