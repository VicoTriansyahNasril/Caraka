import { defineConfig } from 'playwright/test'

/** Menjalankan tes tampilan yang sama di dalam aplikasi Android. Cara pakai: docs/MOBILE.md. */
export default defineConfig({
  testDir: '..', testMatch: ['ui/*.spec.ts', 'native/*.spec.ts'], tsconfig: './tsconfig.json', outputDir: '../../test-results/native',
  // Meniru WebView lama tidak perlu di sini: WebView-nya sudah yang asli.
  testIgnore: 'ui/lama.spec.ts',
  // Service worker tidak dipakai di aplikasi; hasil banyak file tidak menjadi ZIP, jadi diuji di android.spec.ts.
  grepInvert: [/tanpa internet/, /pisah menghasilkan ZIP/],
  workers: 1, timeout: 120_000, expect: { timeout: 15_000 }, reporter: 'list',
})
