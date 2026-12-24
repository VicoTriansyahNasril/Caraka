import { defineConfig, devices } from '@playwright/test'

/** Menguji aplikasi hasil build lewat tampilannya, seperti pengguna sungguhan. */
export default defineConfig({
  testDir: 'tests/ui', outputDir: 'test-results/ui', fullyParallel: true, workers: 2, timeout: 30_000,
  use: { baseURL: 'http://localhost:4173', serviceWorkers: 'block' },
  webServer: { command: 'npx vite preview --port 4173 --strictPort', port: 4173, reuseExistingServer: false },
  projects: [
    { name: 'desktop', use: devices['Desktop Chrome'] },
    { name: 'iphone', use: devices['iPhone 15'] },
  ],
})
