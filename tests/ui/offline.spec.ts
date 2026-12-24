import { test } from '@playwright/test'
import { open, pdfFile, run } from './helpers'

test.use({ serviceWorkers: 'allow' })

test('tetap berfungsi tanpa internet setelah dimuat sekali', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright tidak mendukung service worker offline di WebKit')
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  await page.reload()
  await open(page, 'pdf-ke-word')
  await page.getByTestId('file').setInputFiles(await pdfFile('offline.pdf', 2))
  await run(page, /^Ubah ke Word/)
})
