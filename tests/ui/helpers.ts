import { readFileSync } from 'node:fs'
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib'
import { unzipSync } from 'fflate'
import { type Page, type test as Test, expect } from '@playwright/test'

export const pdfFile = async (name: string, pages = 3) => {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (let i = 1; i <= pages; i++) doc.addPage([595, 842]).drawText(`Isi halaman ${i}`, { x: 72, y: 740, size: 14, font })
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) }
}
export const photo = async (page: Page, name: string, type = 'image/jpeg') => {
  const data = await page.evaluate((type) => {
    const c = Object.assign(document.createElement('canvas'), { width: 1200, height: 900 })
    const g = c.getContext('2d')!
    for (let i = 0; i < 6000; i++) {
      g.fillStyle = `hsl(${(i * 47) % 360} 60% ${30 + (i % 50)}%)`
      g.fillRect((i * 97) % 1200, (i * 61) % 900, 40, 40)
    }
    return c.toDataURL(type, 0.95).split(',')[1]
  }, type)
  return { name, mimeType: type, buffer: Buffer.from(data, 'base64') }
}
export const open = async (page: Page, id: string) => {
  await page.goto(`/#/${id}`)
  await expect(page.getByRole('link', { name: 'Kembali ke daftar alat' })).toBeVisible()
  await expect(page).toHaveTitle(new RegExp(id.replaceAll('-', ' '), 'i'))
}
export const save = async (page: Page, button = /^Simpan/) => {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).first().click()])
  return { name: download.suggestedFilename(), data: readFileSync((await download.path())!) }
}
/** Semua file hasil: satu ZIP di web, file satu per satu di Android. */
export const saveAll = async (page: Page): Promise<Record<string, Uint8Array>> => {
  const { data } = await save(page)
  return (page as Page & { others?: () => Record<string, Uint8Array> }).others?.() ?? unzipSync(data)
}
export const run = async (page: Page, action: RegExp, timeout = 20_000) => {
  await page.getByRole('button', { name: action }).click()
  await expect(page.getByRole('heading', { name: 'Selesai' })).toBeVisible({ timeout })
}

/** Pesan ikon pemutar video berasal dari WebKit sendiri. Setiap tes juga gagal bila ada error di konsol atau permintaan ke luar aplikasi. */
export function watch(test: typeof Test) {
  let problems: string[]
  test.beforeEach(async ({ page }) => {
    problems = []
    page.on('pageerror', (e) => problems.push(e.message))
    page.on('console', (m) => m.type() === 'error' && !/^Button failed to load, iconName/.test(m.text()) && problems.push(m.text()))
    page.on('request', (r) => { if (!/^(blob:|data:|android-webview-video-poster:|http:\/\/localhost:4173\/|https:\/\/localhost\/)/.test(r.url())) problems.push(`Permintaan keluar: ${r.url()}`) })
    await page.goto('/')
  })
  test.afterEach(() => expect(problems).toEqual([]))
}
