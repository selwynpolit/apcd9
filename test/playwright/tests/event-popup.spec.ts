import { test, expect, Page } from '@playwright/test';
import { visit, overlayFitIssues } from './helpers';

/**
 * The event popup (`/calendar/event/{nid}/{delta}`), from CLAUDE.md's
 * "After a Drupal core update" checklist: EventPopupModalRenderer copies core's
 * ModalRenderer, and ajax-loading.js switches popup links to GET so the page
 * cache can store them.
 */

// Not the aria-hidden link stretched over each card: the card's title can sit on
// top of its middle, depending on which event comes first.
const POPUP_LINK = 'a.use-ajax[href*="/calendar/event/"]:not([aria-hidden="true"])';
const DIALOG = '.ui-dialog:has(.apc-event-popup)';

async function openPopup(page: Page) {
  const link = page.locator(POPUP_LINK).first();
  await expect(link, 'a popup link on the page').toBeVisible();
  const req = page.waitForRequest((r) => r.url().includes('/calendar/event/'));
  await link.click();
  const r = await req;
  await expect(page.locator(DIALOG)).toBeVisible();
  // jQuery UI positions the dialog after opening.
  await page.waitForTimeout(400);
  return r;
}

const overlayState = (page: Page) => page.evaluate(() => !!(history.state && history.state.apcOverlay));

for (const path of ['/', '/calendar/upcoming']) {
  test(`popup from ${path}: GET, fits, closes every way`, async ({ page }) => {
    await visit(page, path);

    const req = await openPopup(page);
    expect(req.method(), 'popup requests must be GET (ajax-loading.js) so the page cache can store them').toBe('GET');
    expect(await overlayFitIssues(page, 'event popup', DIALOG, '.ui-dialog-titlebar-close')).toEqual([]);

    // Close button.
    await page.locator(`${DIALOG} .ui-dialog-titlebar-close`).click();
    await expect(page.locator(DIALOG)).toBeHidden();
    expect(await overlayState(page), 'history entry left after close button').toBe(false);

    // Escape.
    await openPopup(page);
    await page.keyboard.press('Escape');
    await expect(page.locator(DIALOG)).toBeHidden();
    expect(await overlayState(page), 'history entry left after Escape').toBe(false);

    // Back gesture (overlay-history.js) closes it and stays on the page.
    const url = page.url();
    await openPopup(page);
    await page.goBack();
    await expect(page.locator(DIALOG)).toBeHidden();
    expect(page.url(), 'Back should close the popup, not leave the page').toBe(url);
    expect(await overlayState(page), 'history entry left after back').toBe(false);
  });
}

test('popup from the /calendar month grid', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'phones are redirected to /calendar/upcoming');
  await visit(page, '/calendar');
  const ev = page.locator('.fc-event').first();
  await expect(ev, 'the month grid shows at least one event').toBeVisible();
  const req = page.waitForRequest((r) => r.url().includes('/calendar/event/'));
  await ev.click();
  expect((await req).method()).toBe('GET');
  await expect(page.locator(DIALOG)).toBeVisible();
});

test('popup response is served from the page cache on a repeat request', async ({ page, request }, info) => {
  test.skip(info.project.name === 'phone', 'server behaviour; once is enough');
  await visit(page, '/calendar/upcoming');
  const href = await page.locator(POPUP_LINK).first().getAttribute('href');
  expect(href).toMatch(/\/calendar\/event\/\d+\/\d+/);
  const url = `${href!.split('?')[0]}?_wrapper_format=drupal_modal&_drupal_ajax=1&dialogOptions%5Bwidth%5D=800`;

  const first = await request.get(url);
  expect(first.status()).toBe(200);
  // The `local` config split sets the page cache max-age to 0, so nothing is
  // ever stored locally. Run against staging (BASE_URL) or with the split off.
  const cc = first.headers()['cache-control'] || '';
  test.skip(!/max-age=[1-9]/.test(cc), `page cache is off on this site (Cache-Control: ${cc}); run against staging`);

  const second = await request.get(url);
  expect(second.headers()['x-drupal-cache'], 'second anonymous GET of the popup').toBe('HIT');
});
