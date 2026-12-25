import { defineConfig, devices } from '@playwright/test'
import { DEMO, LOGIN } from './e2e/port.ts'

// The tests never touch a real day. One copy of the site has made-up data in memory,
// the other one has a login service that does not exist, for the tests of the login page.
// `pnpm e2e` builds both copies first, and e2e/serve.mjs serves them.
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
    baseURL: DEMO,
    viewport: { width: 1920, height: 950 },
    // Films every step with pictures. That costs seconds per test, so it only runs when a failed test is repeated.
    trace: 'on-first-retry',
  },
  webServer: { command: 'node e2e/serve.mjs', url: LOGIN, reuseExistingServer: !onGitHub, timeout: 15_000 },
})
