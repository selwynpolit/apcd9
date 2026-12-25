import { test, expect, Page } from '@playwright/test';
import { samples, visit, overlayFitIssues } from './helpers';

/**
 * Photo lightboxes and the /photos collapsible filters
 * (ported from overlays() / photosFilters() in _readme/site-sweep-browser.js).
 */

const overlayState = (page: Page) => page.evaluate(() => !!(history.state && history.state.apcOverlay));

/**
 * The simple single-image lightbox (apc_brown/lightbox): the homepage hero
 * placard and the signs/memes wall (wall-lightbox.js) on /, /photos and the
 * /calendar/upcoming sidebar.
 */
const SIMPLE = [
  ['homepage hero', '/', '[data-apc-lightbox-trigger]'],
  ['homepage wall', '/', '[data-apc-wall-lightbox] .apc-photo-gallery__photo'],
  ['/photos wall', '/photos', '[data-apc-wall-lightbox] .apc-photo-gallery__photo'],
] as const;

for (const [name, path, sel] of SIMPLE) test(`${name} lightbox fits and closes`, async ({ page }) => {
  await visit(page, path);
  // Only one shuffle placard is shown at a time; take a visible one.
  const trigger = page.locator(sel).filter({ visible: true }).first();
  test.skip((await trigger.count()) === 0, `no ${name} lightbox on ${path} right now`);

  const box = page.locator('.apc-lightbox');
  await trigger.click();
  await expect(box).toBeVisible();
  expect(await overlayFitIssues(page, 'lightbox', '.apc-lightbox__viewport', '.apc-lightbox__close')).toEqual([]);

  await page.locator('.apc-lightbox__close').click();
  await expect(box).toBeHidden();
  expect(await overlayState(page)).toBe(false);

  const url = page.url();
  await trigger.click();
  await expect(box).toBeVisible();
  await page.goBack();
  await expect(box).toBeHidden();
  expect(page.url()).toBe(url);
  expect(await overlayState(page)).toBe(false);
});

/** The rich prev/next + caption lightbox (photo-lightbox.js), on a photo's own page. */
test('photo page rich lightbox fits and Back closes it', async ({ page, request }) => {
  const path = (await samples(request)).photo;
  test.info().annotations.push({ type: 'page', description: path });
  await visit(page, path);
  const photo = page.locator('[data-apc-photo-grid] .apc-photo-gallery__photo, [data-apc-photo-lightbox] .apc-photo-gallery__photo').first();
  test.skip((await photo.count()) === 0, `no rich lightbox on ${path}`);
  await expect(photo).toBeVisible();

  const box = page.locator('.apc-photo-lightbox');
  await photo.click();
  await expect(box).toBeVisible();
  expect(await overlayFitIssues(page, 'photo lightbox', '.apc-photo-lightbox', '.apc-photo-lightbox__close')).toEqual([]);

  const url = page.url();
  await page.goBack();
  await expect(box).toBeHidden();
  expect(page.url()).toBe(url);
  expect(await overlayState(page)).toBe(false);
});

test('/photos filters: open on desktop, collapsible on phone', async ({ page }, info) => {
  await visit(page, '/photos');
  const det = page.locator('[data-apc-photo-filters]');
  const toggle = det.locator('summary');
  const desktop = (page.viewportSize()?.width ?? 0) >= 1000;

  if (desktop) {
    await expect(det).toHaveAttribute('open', /.*/);
    await expect(toggle).toBeHidden();
    return;
  }

  await expect(det).not.toHaveAttribute('open', /.*/);
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(det).toHaveAttribute('open', /.*/);

  // Tick a filter: the AJAX refresh must keep the box open and show a count.
  await det.locator('input[type=checkbox], input[type=radio]').first().check({ force: true });
  await expect(page.locator('[data-apc-filter-count]')).toHaveText(/\(\d+\)/);
  await expect(page.locator('[data-apc-photo-filters]')).toHaveAttribute('open', /.*/);
});
