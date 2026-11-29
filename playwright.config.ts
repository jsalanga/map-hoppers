import { defineConfig, devices } from '@playwright/test';

/**
 * Smoke tests run against the production build (so the service worker is real).
 * Projects emulate an iPhone and an iPad viewport. WebKit projects are included for
 * Safari-engine coverage; Chromium projects are the default fast path.
 */
const PORT = 4317;
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}/`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { args: ['--use-angle=metal', '--ignore-gpu-blocklist'] },
  },
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium', browserName: 'chromium' } },
    { name: 'ipad', use: { ...devices['iPad (gen 7) landscape'], defaultBrowserType: 'chromium', browserName: 'chromium' } },
    { name: 'iphone-webkit', use: { ...devices['iPhone 13'], launchOptions: {} } },
  ],
});
