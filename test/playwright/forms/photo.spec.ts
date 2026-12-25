import { test, expect } from '@playwright/test';
import { drupal, errors, openForm, save, testName } from './support';

/** Anonymous photo submission, through the real dropzone dialog. */
test('visitor submits a photo @phone', async ({ page, browser }, info) => {
  const title = testName('photo');
  const filename = `${title.toLowerCase().replaceAll(' ', '-')}.jpg`;
  const path = info.outputPath(filename);
  await drupal('photo', path);

  await openForm(page, 'community_photo');
  await page.locator('[name="title[0][value]"]').fill(title);
  await page.locator('[name="field_photo_image-media-library-open-button"]').click();
  const dialog = page.locator('.ui-dialog.media-library-widget-modal, .ui-dialog:has(#media-library-wrapper)');
  await expect(dialog.locator('.dropzone')).toBeVisible();
  // Dropzone keeps its real file input at the end of <body>.
  await page.locator('input.dz-hidden-input').last().setInputFiles(path);

  // The crosshair (_readme/imports-and-roles.md item J): shown, at the 50,25 default, and movable.
  const indicator = dialog.locator('.focal-point-indicator');
  if (!(await indicator.isVisible())) {
    const proceed = dialog.getByRole('button', { name: /^(add|upload|continue)/i }).last();
    await expect(indicator.or(proceed).first()).toBeVisible();
    if (!(await indicator.isVisible())) await proceed.click();
  }
  await expect(indicator).toBeVisible();
  await expect(dialog.locator('.apc-focal-point-help'), 'explanation of the crosshair').toBeVisible();
  const focal = dialog.locator('input.focal-point');
  await expect(focal).toHaveValue('50,25');
  const image = dialog.locator('.focal-point-indicator ~ img, img[data-drupal-selector*="preview"], .media-library-add-form__preview img').first();
  const box = (await image.boundingBox())!;
  await image.click({ position: { x: box.width * 0.75, y: box.height * 0.6 } });
  await expect(focal).not.toHaveValue('50,25');
  const [fx, fy] = (await focal.inputValue()).split(',').map(Number);
  expect(Math.abs(fx - 75)).toBeLessThanOrEqual(3);
  expect(Math.abs(fy - 60)).toBeLessThanOrEqual(3);

  await dialog.locator('.ui-dialog-buttonpane').getByRole('button', { name: /insert|save/i }).last().click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.media-library-item img')).toBeVisible();

  await page.locator('[name="field_caption[0][value]"]').fill('A test caption.');
  await page.locator('[name="field_gallery_placement[community_photo]"]').check();
  await save(page);

  expect(await errors(page).allInnerTexts(), 'the form should accept this').toEqual([]);
  await expect(page).toHaveURL(/\/photo-submitted$/);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText(/waiting for review/)).toBeVisible();
  await expect(page.locator('.apc-photo-submitted img')).toBeVisible();

  const photo = await drupal('node', title);
  expect(photo).toMatchObject({
    type: 'community_photo',
    published: false,
    uid: 0,
    caption: 'A test caption.',
    placement: ['community_photo'],
    file: filename,
    size: [900, 1600],
  });
  expect(photo.focal[0]).toBeCloseTo(fx, 0);
  expect(photo.focal[1]).toBeCloseTo(fy, 0);

  const other = await browser.newContext();
  expect((await other.request.get(`/node/${photo.nid}`)).status()).toBe(403);
  expect(await (await other.request.get('/photos')).text()).not.toContain(title);
  await other.close();
});
