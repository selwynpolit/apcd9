import { test, expect } from '@playwright/test';
import { visit } from './helpers';

/**
 * Phones go from /calendar to /calendar/upcoming (calendar-mobile-redirect.js),
 * and the upcoming list's category filter submits itself (upcoming-filter.js).
 * See _readme/calendar-performance.md, "Mobile /calendar".
 */

test.describe('phone', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'phone-only behaviour'));

  test('/calendar redirects to /calendar/upcoming', async ({ page }) => {
    await page.goto('/calendar');
    await expect(page).toHaveURL(/\/calendar\/upcoming$/);
  });

  test('?view=grid keeps the month grid', async ({ page }) => {
    await page.goto('/calendar?view=grid');
    await expect(page).toHaveURL(/\/calendar\?view=grid$/);
  });

  test('a chosen category carries over as ?tag=', async ({ page }) => {
    await page.goto('/calendar?field_tags_target_id=140');
    await expect(page).toHaveURL(/\/calendar\/upcoming\?tag=140$/);
  });

  test('"Month view" link is hidden', async ({ page }) => {
    await visit(page, '/calendar/upcoming');
    await expect(page.locator('.apc-upcoming__month-link')).toBeHidden();
  });

  test('filter box is collapsed by default', async ({ page }) => {
    await visit(page, '/calendar/upcoming');
    await expect(page.locator('details.apc-upcoming__filters')).not.toHaveAttribute('open', /.*/);
  });
});

test.describe('desktop', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'desktop-only behaviour'));

  test('/calendar is not redirected', async ({ page }) => {
    await visit(page, '/calendar');
    await expect(page).toHaveURL(/\/calendar$/);
    await expect(page.locator('.fc')).toBeVisible();
  });
});

test('category filter submits itself and its count matches the list', async ({ page }) => {
  await visit(page, '/calendar/upcoming');
  await page.locator('summary.apc-upcoming__filters-toggle').click();

  const select = page.locator('#apc-upcoming-tag');
  // Pick the first real category (the option after "- Any -").
  const option = select.locator('option:not([value=""])').first();
  const value = await option.getAttribute('value');
  const label = (await option.textContent())!.trim();
  const expected = Number(label.match(/\((\d+)\)$/)?.[1]);
  expect(expected, `option "${label}" carries a count`).toBeGreaterThan(0);

  await select.selectOption(value!);
  await expect(page).toHaveURL(new RegExp(`[?&]tag=${value}(&|$)`));

  // "8 events" or "Showing 13–24 of 36 events".
  const summary = (await page.locator('.apc-upcoming__summary').textContent())!.replace(/\s+/g, ' ');
  const total = Number(summary.match(/(?:of )?(\d+) events?/)?.[1]);
  expect(total, `summary "${summary.trim()}" vs option "${label}"`).toBe(expected);
  await expect(page.locator('#apc-upcoming-tag')).toHaveValue(value!);
  await expect(page.locator('.apc-upcoming__clear')).toBeVisible();
});
