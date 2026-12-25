import { type Page, expect, test } from '@playwright/test'
import { open, photo, run, saveAll, watch } from './helpers'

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
  await page.getByRole('button', { name: 'Hapus kotak' }).click()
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
