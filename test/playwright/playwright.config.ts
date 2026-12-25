import { defineConfig, devices } from '@playwright/test';

/**
 * Browser regression tests for austinprogressivecalendar.com.
 * See _readme/playwright.md for how to run them.
 *
 * BASE_URL picks the site under test. Every test is anonymous and read-only
 * (GET requests, no form POSTs), so pointing it at staging is safe:
 *   ddev playwright test                                   # local DDEV site
 *   ddev exec -d /var/www/html/test/playwright env BASE_URL=https://dev.austinprogressivecalendar.com npx playwright test
 *
 * Tests that submit forms are separate: see playwright.forms.config.ts.
 */
const baseURL = process.env.BASE_URL || 'https://apc3.ddev.site';

export default defineConfig({
  testDir: './tests',
  // Local DDEV renders uncached (the `local` config split turns the page cache
  // off), so a cold page can take a few seconds.
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: 0,
  // `--list` runs nothing but would still overwrite the last HTML report with
  // an empty one, so leave the HTML reporter out for it.
  reporter: process.argv.includes('--list') ? 'list' : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 } },
    },
    {
      // Real mobile emulation (412px wide, touch, mobile UA), not a narrow iframe.
      name: 'phone',
      use: { ...devices['Pixel 7'] },
    },
  ],
});
