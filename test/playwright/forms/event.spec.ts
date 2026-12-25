import { test, expect, Page } from '@playwright/test';
import { daysAhead, drupal, errors, field, fillBasics, openForm, pendingMails, save, testName } from './support';

/** Anonymous event submissions: the whole journey, then the form's rules. */

const DATE = 'field_event_date[0]';

/** Choose the first existing venue the autocomplete offers. */
async function pickVenue(page: Page) {
  const input = field(page, 'field_location[0][target_id]');
  await input.pressSequentially('aus', { delay: 50 });
  await page.locator('.ui-autocomplete:visible li:not(.apc-autocomplete-add-new)').first().click();
  await expect(input).toHaveValue(/\(\d+\)/);
}

const accepted = async (page: Page, title: string) => {
  expect(await errors(page).allInnerTexts(), 'the form should accept this').toEqual([]);
  await expect(page).toHaveURL(/\/event-submitted$/);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  return drupal('node', title);
};

const rejected = async (page: Page, title: string, message: RegExp) => {
  await expect(errors(page)).toContainText(message);
  expect(await drupal('node', title), 'a rejected event must not be saved').toBeNull();
};

test('visitor submits an event @phone', async ({ page, browser }) => {
  const title = testName('event');
  await openForm(page, 'calendar_event');
  const day = await fillBasics(page, title);
  await pickVenue(page);
  await page.locator('.ck-editor__editable').first().fill('Bring a sign and water.');
  await save(page);

  const event = await accepted(page, title);
  await expect(page.getByText(/waiting for review/)).toBeVisible();
  await expect(page.getByText('Bring a sign and water.')).toBeVisible();
  expect(event).toMatchObject({
    type: 'calendar_event',
    published: false,
    uid: 0,
    body: 'Bring a sign and water.',
    dates: [[`${day} 18:00`, `${day} 20:00`]],
    virtual: false,
    charge: false,
    price: null,
    location: { published: true },
  });

  // A different visitor can't see it.
  const other = await browser.newContext();
  const status = async (path: string) => (await other.request.get(path)).status();
  expect(await status(`/node/${event.nid}`)).toBe(403);
  expect(await status(`/calendar/event/${event.nid}/0`)).toBe(403);
  const list = await other.request.get(`/calendar/upcoming?from=${day}&to=${day}`);
  expect(list.status()).toBe(200);
  expect(await list.text()).not.toContain(title);
  const thanks = await other.request.get('/event-submitted');
  expect(await thanks.text(), "another visitor's thank-you page").not.toContain(title);
  await other.close();

  const mails = await pendingMails(title);
  expect(mails).toHaveLength(1);
  expect(mails[0].Subject).toContain('Event pending review');
  expect(mails[0].Text).toContain(`/node/${event.nid}/edit`);
});

test('an event can be saved without a location', async ({ page }) => {
  const title = testName('no venue');
  await openForm(page, 'calendar_event');
  await fillBasics(page, title);
  await save(page);
  expect(await accepted(page, title)).toMatchObject({ location: null, virtual: false });
});

test('an online event hides and drops its location', async ({ page }) => {
  const title = testName('online');
  await openForm(page, 'calendar_event');
  await fillBasics(page, title);
  await pickVenue(page);
  await field(page, 'field_virtual[value]').check();
  await expect(field(page, 'field_location[0][target_id]')).toBeHidden();
  await save(page);
  expect(await accepted(page, title)).toMatchObject({ location: null, virtual: true });
});

test('a venue that does not exist is rejected with a hint', async ({ page }) => {
  const title = testName('unknown venue');
  await openForm(page, 'calendar_event');
  await fillBasics(page, title);
  await field(page, 'field_location[0][target_id]').fill('Pwtest nowhere at all');
  await save(page);
  await rejected(page, title, /couldn’t find a location called.*Add a new location/s);
});

test('a new venue is saved unpublished', async ({ page, browser }) => {
  const title = testName('new venue event');
  const venue = testName('venue');
  await openForm(page, 'calendar_event');
  await fillBasics(page, title);

  await page.locator('.apc-add-location-link').click();
  const dialog = page.locator('.ui-dialog:has(#apc-add-location-form-wrapper)');
  await dialog.locator('[name="name"]').fill(venue);
  // Saving looks the address up on OpenStreetMap, so use a real public one.
  await dialog.locator('[name="address_line1"]').fill('1100 Congress Ave');
  await dialog.locator('[name="postal_code"]').fill('78701');
  await dialog.locator('.ui-dialog-buttonpane button:has-text("Add this location"), input[value="Add this location"]:visible').first().click();
  await expect(dialog).toBeHidden();
  await expect(field(page, 'field_location[0][target_id]')).toHaveValue(new RegExp(`^${venue} - pending \\(\\d+\\)$`));

  await save(page);
  const event = await accepted(page, title);
  expect(event.location).toMatchObject({ name: venue, published: false, street: '1100 Congress Ave' });

  const other = await browser.newContext();
  expect((await other.request.get(`/taxonomy/term/${event.location.tid}`)).status()).toBe(403);
  expect(await (await other.request.get('/locations')).text()).not.toContain(venue);
  await other.close();

  expect((await pendingMails(title))[0].Text).toContain('NEW - also needs approval');
});

test('a charge needs a price', async ({ page }) => {
  const title = testName('no price');
  await openForm(page, 'calendar_event');
  await fillBasics(page, title);
  await expect(field(page, 'field_price[0][value]')).toBeHidden();
  await field(page, 'field_charge[value]').check();
  await expect(field(page, 'field_price[0][value]')).toBeVisible();
  await save(page);
  await rejected(page, title, /enter the ticket price/);
});

test('a price is saved with a charge', async ({ page }) => {
  const title = testName('paid');
  await openForm(page, 'calendar_event');
  await fillBasics(page, title);
  await field(page, 'field_charge[value]').check();
  await field(page, 'field_price[0][value]').fill('12.50');
  await save(page);
  expect(await accepted(page, title)).toMatchObject({ charge: true, price: '12.50' });
});

test('a leftover price is dropped when the event is free', async ({ page }) => {
  const title = testName('free after all');
  await openForm(page, 'calendar_event');
  await fillBasics(page, title);
  await field(page, 'field_charge[value]').check();
  await field(page, 'field_price[0][value]').fill('12.50');
  await field(page, 'field_charge[value]').uncheck();
  await save(page);
  expect(await accepted(page, title)).toMatchObject({ charge: false, price: null });
});

test('a weekly event creates one date per week', async ({ page }) => {
  const title = testName('weekly');
  await openForm(page, 'calendar_event');
  await fillBasics(page, title);
  await field(page, `${DATE}[repeat]`).selectOption('WEEKLY');
  await field(page, `${DATE}[repeat-end]`).selectOption('COUNT');
  await field(page, `${DATE}[repeat-end-count]`).fill('4');
  await save(page);
  const { dates } = await accepted(page, title);
  expect(dates).toEqual([20, 27, 34, 41].map((n) => [`${daysAhead(n)} 18:00`, `${daysAhead(n)} 20:00`]));
});

test('a repeating event needs an end', async ({ page }) => {
  const title = testName('endless');
  await openForm(page, 'calendar_event');
  await fillBasics(page, title);
  await field(page, `${DATE}[repeat]`).selectOption('WEEKLY');
  await save(page);
  await rejected(page, title, /Recurring events need a defined end/);
});

test('a repeating event is capped at 60 dates', async ({ page }) => {
  const title = testName('too many');
  await openForm(page, 'calendar_event');
  await fillBasics(page, title);
  await field(page, `${DATE}[repeat]`).selectOption('DAILY');
  await field(page, `${DATE}[repeat-end]`).selectOption('COUNT');
  await field(page, `${DATE}[repeat-end-count]`).fill('61');
  await save(page);
  await rejected(page, title, /more than this calendar page can reliably display/);
});
