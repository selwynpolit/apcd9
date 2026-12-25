import { defineConfig, devices } from '@playwright/test';
import { assertLocal } from './forms/support';

/**
 * Tests that SUBMIT forms and so write to the database. Local DDEV only:
 *   ddev playwright test --config=playwright.forms.config.ts
 *
 * They are kept out of playwright.config.ts so the read-only tests stay safe
 * to point at staging. There is no BASE_URL here on purpose, and assertLocal()
 * refuses to run outside this project's own DDEV web container.
 */
const baseURL = assertLocal();

export default defineConfig({
  testDir: './forms',
  globalSetup: './forms/global-setup.ts',
  globalTeardown: './forms/global-teardown.ts',
  outputDir: './forms-results',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: 4,
  retries: 0,
  reporter: process.argv.includes('--list')
    ? 'list'
    : [['list'], ['html', { open: 'never', outputFolder: 'forms-report' }]],
  use: { baseURL, actionTimeout: 15_000, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', testIgnore: /honeypot/, use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 } } },
    // The rules are enforced on the server, so only the full journeys repeat on a phone.
    { name: 'phone', testIgnore: /honeypot/, use: { ...devices['Pixel 7'] }, grep: /@phone/ },
    // Sets off Honeypot on purpose, which slows every other submission, so it goes last.
    { name: 'honeypot', testMatch: /honeypot/, dependencies: ['desktop', 'phone'], use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 } } },
  ],
});
