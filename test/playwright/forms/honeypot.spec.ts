import { test, expect, Page } from '@playwright/test';
import { drupal, errors, field, fillBasics, openForm, testName } from './support';

/**
 * Honeypot's minimum wait applies to Save, not to the form's helper buttons.
 *
 * Every failure slows down the whole address, and all local requests share one,
 * so these run one at a time, after the other form tests (see the "honeypot"
 * project in playwright.forms.config.ts).
 */
test.describe.configure({ mode: 'default' });
test.beforeEach(() => drupal('reset-spam'));
test.afterAll(() => drupal('reset-spam'));

const failures = async () => (await drupal('counts')).spam_failures;

/**
 * Fall into the trap field, then raise the minimum wait to 5 minutes, so that
 * "pressed too early" doesn't depend on how fast this machine is.
 * Returns the number of failures now on record.
 */
async function becomeSuspect(page: Page): Promise<number> {
  await openForm(page, 'calendar_event');
  await field(page, 'url').evaluate((el: HTMLInputElement) => { el.value = 'http://spam.example'; });
  const response = page.waitForResponse((r) => r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Suggest tags' }).click();
  await response;
  expect(await failures(), 'the trap field applies to helper buttons too').toBeGreaterThan(0);
  await drupal('make-suspect');
  return failures();
}

test('helper buttons pressed too early are not counted as spam', async ({ page }) => {
  const before = await becomeSuspect(page);

  for (const [bundle, button] of [
    ['community_photo', 'field_photo_image-media-library-open-button'],
    ['calendar_event', 'field_event_image-media-library-open-button'],
  ] as const) {
    await openForm(page, bundle);
    await field(page, button).click();
    await expect(page.locator('.ui-dialog .dropzone')).toBeVisible();
    expect(await failures(), `"Add media" on ${bundle}`).toBe(before);
  }

  await openForm(page, 'calendar_event');
  await page.getByRole('button', { name: 'Suggest tags' }).click();
  await expect(page.locator('#apc-tag-suggestions')).toContainText('No tag suggestions found');
  expect(await failures(), '"Suggest tags"').toBe(before);
});

for (const bundle of ['calendar_event', 'community_photo'] as const) {
  test(`saving too early is still blocked: ${bundle}`, async ({ page }) => {
    const before = await becomeSuspect(page);
    const title = testName('too early');
    await openForm(page, bundle);
    if (bundle === 'calendar_event') await fillBasics(page, title);
    else await field(page, 'title[0][value]').fill(title);
    await Promise.all([
      page.waitForEvent('domcontentloaded'),
      page.locator('input[data-drupal-selector="edit-submit"][value="Save"]').click(),
    ]);
    await expect(errors(page)).toContainText(/Please wait 300 seconds/);
    expect(await drupal('node', title)).toBeNull();
    expect(await failures()).toBe(before + 1);
  });
}
