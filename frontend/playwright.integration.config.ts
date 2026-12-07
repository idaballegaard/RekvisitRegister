import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './integration',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: 'line',
  use: { ...devices['Desktop Chrome'], headless: true, trace: 'retain-on-failure' },
})
