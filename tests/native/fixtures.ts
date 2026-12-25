import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type Page, _android, expect, test as base } from 'playwright/test'

export * from 'playwright/test'

export const APP = 'id.caraka.app'
export const SAVED = '/sdcard/Download/Caraka'
const ADB = join(process.env.ANDROID_HOME ?? join(process.env.HOME!, 'Library/Android/sdk'), 'platform-tools/adb')
export const adb = (...args: string[]) => execFileSync(ADB, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
/** Satu baris perintah di shell perangkat. */
export const sh = (command: string) => adb('shell', command)
export const savedFiles = () => sh(`ls ${SAVED} 2>/dev/null || true`).split('\n').map((s) => s.trim()).filter(Boolean)

const pulled = mkdtempSync(join(tmpdir(), 'caraka-android-'))
export const pull = (name: string) => {
  const to = join(pulled, name)
  adb('pull', `${SAVED}/${name}`, to)
  return to
}

/** Menyamakan halaman WebView dengan yang diharapkan tes web: alamat relatif, dan "unduhan" berarti file baru di Download/Caraka. */
function adapt(page: Page) {
  const [goto, waitForEvent, on] = [page.goto.bind(page), page.waitForEvent.bind(page), page.on.bind(page)]
  const known = new Set<string>()
  let last: string[] = []
  return Object.assign(page, {
    others: () => Object.fromEntries(last.map((f) => [f, new Uint8Array(readFileSync(pull(f)))])),
    goto: (url: string) => goto(new URL(url, 'https://localhost/').href),
    waitForEvent: async (event: string, ...rest: unknown[]) => {
      if (event !== 'download') return waitForEvent(event as 'load', ...(rest as []))
      await page.getByText('Tersimpan di Download/Caraka.').waitFor({ timeout: 30_000 })
      const name = savedFiles().find((f) => !known.has(f))
      if (!name) throw new Error('Tidak ada file baru di Download/Caraka')
      last = savedFiles().filter((f) => !known.has(f))
      last.forEach((f) => known.add(f))
      return { suggestedFilename: () => name, path: async () => pull(name) }
    },
    // Capacitor mencatat dua hal wajar sebagai error: folder hasil belum ada, dan menu berbagi ditutup.
    on: (event: string, fn: (arg: never) => void) =>
      on(event as 'console', event === 'console' ? (m) => { if (!/OS-PLUG-FILE-0008|Share canceled/.test(m.text())) (fn as (m: unknown) => void)(m) } : (fn as () => void)),
  }) as Page
}

export const test = base.extend<{ page: Page }>({
  page: async ({}, use) => {
    const start = () => sh(`rm -rf ${SAVED}; am force-stop ${APP}; am start -W -n ${APP}/.MainActivity`)
    start()
    const [device] = await _android.devices()
    // Emulator yang sibuk, misalnya baru membuka browser, kadang terlambat menawarkan WebView-nya. Hanya sambungannya yang diulang, bukan tesnya.
    const view = await device.webView({ pkg: APP }).catch(() => (start(), device.webView({ pkg: APP })))
    const page = await view.page()
    await page.getByRole('heading').first().waitFor()
    await page.evaluate(() => localStorage.clear())
    // pdf.js hanya memberi peringatan bila WebView kekurangan sebuah fitur, padahal isi PDF bisa hilang.
    const missing: string[] = []
    page.on('console', (m) => { if (/is not a (function|constructor)|is not defined/.test(m.text())) missing.push(m.text()) })
    await use(adapt(page))
    expect(missing).toEqual([])
    await device.close()
  },
})
