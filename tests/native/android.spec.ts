import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument } from '@cantoo/pdf-lib'
import { type Page, expect, test } from '@playwright/test'
import { open, pdfFile, photo, run, save, watch } from '../ui/helpers'
import { APP, adb, pull, savedFiles, sh } from './fixtures'

watch(test)

const SHOTS = process.env.SHOTS ?? mkdtempSync(join(tmpdir(), 'caraka-layar-'))
const shot = (name: string) => { sh('screencap -p /data/local/tmp/s.png'); adb('pull', '/data/local/tmp/s.png', join(SHOTS, `${name}.png`)) }
const focus = () => sh('dumpsys activity activities | grep -m1 topResumedActivity || true')
const key = (name: string) => sh(`input keyevent ${name}`)
const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex')

/** Mencatat sidik jari setiap hasil saat keluar dari worker, untuk dibandingkan dengan file yang tersimpan. */
const recordOutputs = (page: Page) => page.evaluate(() => {
  const hashes: Record<string, string> = {}
  Object.assign(window, { hashes })
  const Original = window.Worker
  window.Worker = class extends Original {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options)
      this.addEventListener('message', ({ data }) => {
        for (const r of data.results ?? []) for (const o of r.outputs) {
          const copy = o.data.slice()
          void crypto.subtle.digest('SHA-256', copy).then((h) => { hashes[o.name] = [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('') })
        }
      })
    }
  }
})
const recorded = (page: Page) => page.evaluate(() => (window as unknown as { hashes: Record<string, string> }).hashes)

test('gabung, lalu pisah: semua file tersimpan satu per satu dan isinya sama persis', async ({ page }) => {
  await recordOutputs(page)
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
  await page.getByRole('button', { name: 'Simpan semua (3 file)' }).click()
  await expect(page.getByText('Tersimpan di Download/Caraka.')).toBeVisible()
  const hashes = await recorded(page)
  expect(savedFiles().sort()).toEqual(Object.keys(hashes).sort())
  expect(savedFiles()).toHaveLength(4)
  for (const name of savedFiles()) expect(sha(readFileSync(pull(name))), name).toBe(hashes[name])
})

test('foto HEIC dibaca di perangkat', async ({ page }) => {
  test.skip(process.platform !== 'darwin', 'Contoh HEIC dibuat dengan sips milik macOS')
  const dir = mkdtempSync(join(tmpdir(), 'caraka-heic-'))
  writeFileSync(join(dir, 'a.jpg'), (await photo(page, 'a.jpg')).buffer)
  execFileSync('sips', ['-s', 'format', 'heic', join(dir, 'a.jpg'), '--out', join(dir, 'a.heic')], { stdio: 'ignore' })
  await open(page, 'ubah-format')
  await page.getByTestId('file').setInputFiles({ name: 'iphone.heic', mimeType: 'image/heic', buffer: readFileSync(join(dir, 'a.heic')) })
  await page.getByText('WebP', { exact: true }).click()
  await run(page, /^Ubah format/)
  expect((await save(page)).data.subarray(8, 12).toString()).toBe('WEBP')
})

test('Bagikan membuka menu berbagi, menutupnya bukan kesalahan', async ({ page }) => {
  await recordOutputs(page)
  await open(page, 'kompres')
  await page.getByTestId('file').setInputFiles(await photo(page, 'surat 100% #1 (é).jpg'))
  await run(page, /^Kompres/)
  await page.getByRole('button', { name: 'Bagikan' }).click()
  await expect.poll(focus).toMatch(/Chooser|Resolver|intentresolver/i)
  await page.waitForTimeout(1500)
  shot('menu-berbagi')
  const cache = 'cache/bagikan'
  const [name] = Object.keys(await recorded(page))
  expect(sh(`run-as ${APP} sha256sum '${cache}/${name}'`).split(' ')[0]).toBe((await recorded(page))[name])
  key('BACK')
  await expect.poll(focus).toContain(APP)
  await page.waitForTimeout(500)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('tombol kembali: dari alat ke halaman utama, lalu keluar', async ({ page }) => {
  await open(page, 'kompres')
  key('BACK')
  await expect(page.getByRole('heading', { name: /^Dokumenmu/ })).toBeVisible()
  key('BACK')
  await expect.poll(focus).not.toContain(APP)
})

test('tema terang dan gelap sampai ke belakang status bar', async ({ page }) => {
  for (const name of ['terang', 'gelap']) {
    await page.waitForTimeout(800)
    shot(`tema-${name}`)
    await page.getByRole('button', { name: /^Ganti tema/ }).click()
  }
})

test('mendatar: tidak ada isi yang tertutup atau melebar', async ({ page }) => {
  try {
    sh('settings put system accelerometer_rotation 0; settings put system user_rotation 1')
    await expect.poll(() => page.evaluate(() => innerWidth > innerHeight)).toBe(true)
    for (const id of ['', 'watermark']) {
      await page.goto(`/#/${id}`)
      await page.waitForTimeout(800)
      shot(`mendatar-${id || 'utama'}`)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    }
  } finally {
    sh('settings put system user_rotation 0')
  }
})

test('keyboard tidak menutupi kolom yang sedang diisi', async ({ page }) => {
  // Tanpa ini emulator memakai keyboard laptop dan keyboard layar tidak muncul penuh.
  sh('settings put secure show_ime_with_hard_keyboard 1')
  for (const [id, label] of [['pisah-pdf', /halaman/i], ['password-pdf', 'Password baru'], ['watermark', 'Teks watermark']] as const) {
    await open(page, id)
    await page.getByTestId('file').setInputFiles(await pdfFile('a.pdf'))
    const field = page.getByLabel(label).and(page.locator('input:not([type=radio]):not([type=checkbox]):not([type=file]), textarea')).first()
    await field.click()
    await expect.poll(() => sh('dumpsys input_method | grep -m1 mInputShown')).toContain('true')
    await page.waitForTimeout(1000)
    shot(`keyboard-${id}`)
    const visible = await field.evaluate((el) => {
      const r = el.getBoundingClientRect()
      const v = visualViewport!
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + Math.min(r.height / 2, 20))
      return { inside: r.top >= v.offsetTop && r.top + Math.min(r.height, 40) <= v.offsetTop + v.height, uncovered: el === top || el.contains(top) }
    })
    expect(visible, id).toEqual({ inside: true, uncovered: true })
    key('BACK')
  }
})

test('kamera terbuka dari Scan dokumen, bisa dibatalkan, dan fotonya bisa diolah', async ({ page }) => {
  await open(page, 'scan')
  await page.getByText('Ambil foto', { exact: true }).click()
  await expect.poll(focus).toMatch(/camera/i)
  await page.waitForTimeout(2000)
  shot('kamera')
  key('BACK')
  await expect.poll(focus).toContain(APP)
  await expect(page.getByText('Ambil foto', { exact: true })).toBeVisible()

  await page.getByText('Ambil foto', { exact: true }).click()
  await expect.poll(focus).toMatch(/camera/i)
  await page.waitForTimeout(2000)
  key('CAMERA')
  await page.waitForTimeout(3000)
  shot('kamera-foto')
  const tree = sh('uiautomator dump /data/local/tmp/u.xml >/dev/null; cat /data/local/tmp/u.xml')
  const done = /resource-id="[^"]*done_button"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(tree)!.slice(1).map(Number)
  sh(`input tap ${(done[0] + done[2]) / 2} ${(done[1] + done[3]) / 2}`)
  await expect.poll(focus).toContain(APP)
  await expect(page.getByText(/^JPEG_\d+/)).toBeVisible()
  await run(page, /^Buat hasil scan/, 60_000)
  expect((await PDFDocument.load((await save(page)).data)).getPageCount()).toBe(1)
})

test('foto kamera dihapus saat aplikasi dibuka lagi', async ({ page: _ }) => {
  expect(sh(`ls /sdcard/Android/data/${APP}/files/Pictures`).trim()).toBe('')
})

test('nama pembuat membuka LinkedIn di luar aplikasi', async ({ page }) => {
  // Klik biasa menunggu halaman berpindah, padahal yang terbuka adalah aplikasi lain.
  await page.getByRole('link', { name: /^Vico Triansyah Nasril/ }).evaluate((a: HTMLElement) => { setTimeout(() => a.click(), 100) })
  await expect.poll(focus).not.toContain(APP)
  shot('linkedin')
  sh(`am start -W -n ${APP}/.MainActivity`)
  // Playwright kadang mengira halaman masih berpindah ke LinkedIn, jadi layarnya diperiksa lewat Android.
  await expect.poll(focus).toContain(APP)
  await expect.poll(() => sh('uiautomator dump /sdcard/u.xml > /dev/null; cat /sdcard/u.xml')).toContain('Vico Triansyah Nasril di LinkedIn')
})
