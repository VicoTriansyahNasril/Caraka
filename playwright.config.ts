import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 2,
  fullyParallel: true,
  timeout: 60_000,
  reporter: 'list',
  use: { baseURL: 'http://localhost:5199' },
  webServer: {
    command: 'npx vite build -c tests/harness/vite.config.ts --logLevel warn && npx vite preview -c tests/harness/vite.config.ts',
    url: 'http://localhost:5199/tests/harness/index.html',
    timeout: 120_000,
  },
  projects: [
    { name: 'sampel', testMatch: 'sampel.setup.ts' },
    { name: 'chromium', testMatch: 'mesin.spec.ts', use: devices['Desktop Chrome'], dependencies: ['sampel'] },
    { name: 'webkit', testMatch: 'mesin.spec.ts', use: devices['Desktop Safari'], dependencies: ['sampel'] },
  ],
})
