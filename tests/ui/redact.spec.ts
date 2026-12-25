import { type Page, expect, test } from '@playwright/test'
import { open, photo, run, save, saveAll, watch } from './helpers'

watch(test)
const drag = async (page: Page, [x1, y1, x2, y2]: number[]) => {
  await page.getByTestId('stage').scrollIntoViewIfNeeded()
  await page.evaluate(() => document.querySelector('[data-testid=stage]')!.scrollIntoView({ block: 'start' }))
  const box = (await page.getByTestId('stage').boundingBox())!
  await page.mouse.move(box.x + box.width * x1, box.y + box.height * y1)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * x2, box.y + box.height * y2, { steps: 4 })
  await page.mouse.up()
}
/** Warna satu titik di gambar hasil. */
const pixel = (page: Page, data: Uint8Array, x: number, y: number) => page.evaluate(async ({ list, x, y }) => {
  const img = await createImageBitmap(new Blob([new Uint8Array(list)]))
  const c = new OffscreenCanvas(img.width, img.height).getContext('2d')!
  c.drawImage(img, 0, 0)
  return Math.max(...c.getImageData(x * img.width, y * img.height, 1, 1).data.slice(0, 3))
}, { list: [...data], x, y })

test('satu kotak berlaku untuk semua gambar, lalu bisa diatur per file', async ({ page }) => {
  test.slow()
  await open(page, 'sensor')
  await page.getByTestId('file').setInputFiles([await photo(page, 'a.jpg'), await photo(page, 'b.jpg'), await photo(page, 'c.jpg')])
  await expect(page.getByTestId('stage')).toBeVisible()
  await drag(page, [0.1, 0.1, 0.4, 0.3])
  await expect(page.getByRole('button', { name: /^Periksa .*, 1 kotak$/ })).toHaveCount(3)

  await page.locator('label', { hasText: 'Atur per file' }).click()
  await page.getByRole('button', { name: /^Periksa b\.jpg/ }).click()
  await expect(page.getByTestId('stage')).toBeVisible()
  await page.getByRole('button', { name: 'Hapus semua tanda' }).click()
  await page.getByRole('button', { name: /^Sensor permanen/ }).click()
  await expect(page.getByRole('alert')).toContainText('Belum ada kotak di b.jpg')
  await drag(page, [0.6, 0.6, 0.9, 0.8])
  await run(page, /^Sensor permanen/)
  const files = await saveAll(page)
  expect(Object.keys(files)).toHaveLength(3)
  for (const [name, first] of [['a-sensor.jpg', true], ['b-sensor.jpg', false], ['c-sensor.jpg', true]] as const) {
    const [one, two] = [await pixel(page, files[name], 0.25, 0.2), await pixel(page, files[name], 0.75, 0.7)]
    expect([one < 12, two < 12], name).toEqual([first, !first])
  }
})

test('data pribadi dicari dan ditandai otomatis di beberapa foto', async ({ page }) => {
  test.setTimeout(120_000)
  await open(page, 'sensor')
  await page.getByTestId('file').setInputFiles(['tests/sampel/kartu1.jpg', 'tests/sampel/kartu2.jpg'])
  await page.getByPlaceholder('Tambah kata').fill('Mawar')
  await page.getByRole('button', { name: 'Cari dan tandai' }).click()
  await expect(page.getByText(/^8 bagian ditandai\. Periksa semuanya/)).toBeVisible({ timeout: 90_000 })
  await run(page, /^Sensor permanen/)
  const files = await saveAll(page)
  // NIK tertutup, sedangkan judulnya tidak.
  for (const name of ['kartu1-sensor.jpg', 'kartu2-sensor.jpg']) {
    expect(await pixel(page, files[name], 0.35, 0.215), name).toBeLessThan(12)
    expect(await pixel(page, files[name], 0.05, 0.05), name).toBeGreaterThan(100)
  }
})

/** Letak titik pada gambar di layar. */
const spot = async (page: Page, x: number, y: number) => {
  const b = (await page.getByTestId('stage').boundingBox())!
  return [b.x + b.width * x, b.y + b.height * y] as const
}
const card = async (page: Page) => {
  await open(page, 'sensor')
  await page.getByTestId('file').setInputFiles('tests/sampel/kartu1.jpg')
  await expect(page.getByText(/^Ketuk tulisan untuk menutupnya/)).toBeVisible({ timeout: 90_000 })
  await page.evaluate(() => document.querySelector('[data-testid=stage]')!.scrollIntoView({ block: 'center' }))
}

test('ketuk kata, tekan lama lalu geser, urungkan, dan warna penutup', async ({ page }) => {
  test.setTimeout(120_000)
  await card(page)
  const marks = page.getByTestId('mark')
  const undo = page.getByRole('button', { name: 'Urungkan' })
  await expect(undo).toBeDisabled()
  // Tombol urungkan terlihat tanpa menggulir, tepat di atas gambar.
  expect((await undo.boundingBox())!.y).toBeLessThan((await page.getByTestId('stage').boundingBox())!.y)
  await expect(undo).toBeInViewport()

  await page.mouse.click(...(await spot(page, 0.35, 0.215)))
  await expect(marks).toHaveCount(1)
  await page.mouse.click(...(await spot(page, 0.35, 0.215)))
  await expect(marks).toHaveCount(0)
  await undo.click()
  await expect(marks).toHaveCount(1)
  await page.getByRole('button', { name: 'Hapus semua tanda' }).click()
  await expect(marks).toHaveCount(0)
  await undo.click()
  await expect(marks).toHaveCount(1)

  // Tekan lama di "NIK", lalu geser ke nomornya: satu kotak untuk satu baris.
  await page.getByRole('button', { name: 'Hapus semua tanda' }).click()
  await expect(marks).toHaveCount(0)
  await page.mouse.move(...(await spot(page, 0.08, 0.215)))
  await page.mouse.down()
  await expect(page.getByTestId('pick')).toHaveCount(1)
  await page.mouse.move(...(await spot(page, 0.45, 0.215)), { steps: 5 })
  await expect(page.getByTestId('pick')).not.toHaveCount(1)
  await page.mouse.up()
  await expect(marks).toHaveCount(1)

  // Di tempat kosong muncul petunjuk, bukan kotak.
  await page.mouse.click(...(await spot(page, 0.5, 0.95)))
  await expect(page.getByText(/^Tidak ada tulisan di titik itu/)).toBeVisible()
  await expect(marks).toHaveCount(1)

  await page.getByRole('button', { name: 'Putih' }).click()
  await run(page, /^Sensor permanen/)
  await expect(page.getByText('File aslimu tidak diubah')).toBeVisible()
  const { name, data } = await save(page)
  expect(name).toBe('kartu1-sensor.jpg')
  // Seluruh baris NIK putih bersih, dari awal kata sampai nomornya.
  for (const x of [0.07, 0.2, 0.35, 0.5]) expect(await pixel(page, data, x, 0.215)).toBeGreaterThan(250)
})

test('ketukan saat tulisan masih dibaca tidak hilang', async ({ page }) => {
  test.setTimeout(120_000)
  await open(page, 'sensor')
  await page.getByTestId('file').setInputFiles('tests/sampel/kartu1.jpg')
  await expect(page.getByRole('img', { name: 'Halaman 1' })).toBeVisible()
  await page.mouse.click(...(await spot(page, 0.35, 0.215)))
  await expect(page.getByTestId('mark')).toHaveCount(1, { timeout: 90_000 })
  await expect(page.getByRole('button', { name: 'Urungkan' })).toBeEnabled()
})

test('diperbesar dulu untuk menandai bagian kecil', async ({ page, browserName }) => {
  test.setTimeout(120_000)
  await card(page)
  const stage = page.getByTestId('stage')
  const wide = (await stage.boundingBox())!.width
  await page.getByRole('button', { name: 'Perbesar' }).click()
  await page.getByRole('button', { name: 'Perbesar' }).click()
  await expect.poll(async () => (await stage.boundingBox())!.width / wide).toBeCloseTo(2.56, 1)
  const view = (await stage.locator('..').boundingBox())!
  const [x, y] = [view.x + view.width / 2, view.y + view.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 26, y + 26, { steps: 4 })
  await page.mouse.up()
  // Kotaknya tepat di bawah jari, dan ukurannya mengikuti pembesaran.
  const mark = (await page.getByTestId('mark').last().boundingBox())!
  for (const [a, b] of [[mark.x, x], [mark.y, y], [mark.width, 26], [mark.height, 26]]) expect(Math.abs(a - b)).toBeLessThan(2)
  await page.getByRole('button', { name: 'Urungkan' }).click()

  await page.getByRole('button', { name: 'Perkecil' }).click()
  await page.getByRole('button', { name: 'Perkecil' }).click()
  await expect(page.getByRole('button', { name: 'Perkecil' })).toBeDisabled()
  if (browserName !== 'chromium') return

  // Cubit sungguhan: titik di antara dua jari tetap di tempatnya, dan tidak ada kotak yang tertinggal.
  const cdp = await page.context().newCDPSession(page)
  const [cx, cy] = await spot(page, 0.3, 0.4)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', far?: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: far ? [{ x: cx - far, y: cy, id: 0 }, { x: cx + far, y: cy, id: 1 }] : [] })
  await touch('touchStart', 20)
  for (const far of [30, 40, 50, 60]) await touch('touchMove', far)
  await touch('touchEnd')
  const after = (await stage.boundingBox())!
  expect(after.width / wide).toBeCloseTo(3, 1)
  expect(Math.abs(after.x + after.width * 0.3 - cx)).toBeLessThan(3)
  await expect(page.getByTestId('mark')).toHaveCount(0)
})
