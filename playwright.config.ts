import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4392'
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 3,
  timeout: 30000,
  expect: { timeout: 6000 },
  reporter: 'list',
  use: {
    baseURL,
    viewport: { width: 1360, height: 855 },
    actionTimeout: 6000,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
  },
  projects: ['chromium', 'webkit', 'firefox'].map((browserName) => ({
    name: browserName,
    use: { browserName: browserName as 'chromium' | 'webkit' | 'firefox' },
  })),
  webServer: {
    command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4392 --strictPort',
    url: baseURL + '/app',
    reuseExistingServer: false,
    timeout: 14000,
  },
})
