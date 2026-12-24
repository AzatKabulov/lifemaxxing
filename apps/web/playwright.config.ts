import { defineConfig, devices } from '@playwright/test'

// The tests use the built site with made-up data in memory. They never touch a real day.
const onGitHub = Boolean(process.env.CI)

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: onGitHub,
  retries: onGitHub ? 1 : 0,
  workers: onGitHub ? 2 : 4,
  reporter: onGitHub ? [['github'], ['html', { open: 'never' }]] : [['list']],
  timeout: 20_000,
  expect: { timeout: 4_000 },
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:4173',
    viewport: { width: 1920, height: 950 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'pnpm build:demo && pnpm preview:demo',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
