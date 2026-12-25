import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import { Page, expect } from '@playwright/test';

const run = promisify(execFile);
const ROOT = '/var/www/html';
const MAILPIT = 'http://127.0.0.1:8025/api/v1';

/** Refuse to run anywhere but this project's DDEV web container. Returns the site URL. */
export function assertLocal(): string {
  const url = process.env.DDEV_PRIMARY_URL || '';
  if (process.env.IS_DDEV_PROJECT !== 'true' || !/^https?:\/\/[^/]+\.ddev\.site(:\d+)?$/.test(url)) {
    throw new Error('The form tests write to the database, so they only run inside DDEV: ddev playwright test --config=playwright.forms.config.ts');
  }
  if (process.env.BASE_URL && new URL(process.env.BASE_URL).host !== new URL(url).host) {
    throw new Error(`The form tests never run against another site (BASE_URL=${process.env.BASE_URL}).`);
  }
  return url;
}

/** Run a command in support.php and return its JSON. */
export async function drupal<T = any>(command: string, argument = ''): Promise<T> {
  assertLocal();
  const { stdout } = await run(`${ROOT}/vendor/bin/drush`, ['php:script', `${__dirname}/support.php`, '--', command, argument], { cwd: ROOT });
  return JSON.parse(stdout.trim().split('\n').pop()!);
}

/** A unique name. Cleanup deletes whatever starts with "pwtest", so everything created must use this. */
export const testName = (what: string) => `Pwtest ${what} ${randomBytes(4).toString('hex')}`;

/** YYYY-MM-DD, `days` from today. */
export function daysAhead(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The "pending review" emails for a title, as caught by DDEV's Mailpit. */
export async function pendingMails(title: string): Promise<{ Subject: string; Text: string }[]> {
  const res = await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`subject:"${title}"`)}`);
  const { messages } = await res.json();
  return Promise.all(messages.map(async (m: { ID: string }) => (await fetch(`${MAILPIT}/message/${m.ID}`)).json()));
}

export async function deleteTestMails() {
  await fetch(`${MAILPIT}/search?query=${encodeURIComponent('subject:"Pwtest"')}`, { method: 'DELETE' });
}

const opened = new WeakMap<Page, number>();

/** Wait until the form has been open longer than Honeypot's minimum for Save (5 s). */
async function waitOutHoneypot(page: Page) {
  const left = 6000 - (Date.now() - (opened.get(page) ?? Date.now()));
  if (left > 0) await page.waitForTimeout(left);
}

/** Press Save as a person would, and wait for the page that comes back. */
export async function save(page: Page) {
  await waitOutHoneypot(page);
  await Promise.all([
    page.waitForEvent('domcontentloaded'),
    page.locator('input[data-drupal-selector="edit-submit"][value="Save"]').click(),
  ]);
}

/** Open a submission form as an anonymous visitor. */
export async function openForm(page: Page, bundle: 'calendar_event' | 'community_photo') {
  const res = await page.goto(`/node/add/${bundle}`);
  expect(res!.status()).toBe(200);
  opened.set(page, Date.now());
  await expect(page.locator('body')).not.toHaveClass(/user-logged-in/);
}

/** The error shown after a rejected submission. */
export const errors = (page: Page) => page.locator('.messages--error');

const DATE = 'field_event_date[0]';
/** A form control by its name attribute. */
export const field = (page: Page, name: string) => page.locator(`[name="${name}"]`);

/** Title, day and times of an event. Returns the day. */
export async function fillBasics(page: Page, title: string, day = daysAhead(20)) {
  await field(page, 'title[0][value]').fill(title);
  await field(page, `${DATE}[time_wrapper][value][date]`).fill(day);
  await field(page, `${DATE}[time_wrapper][value][time]`).fill('18:00');
  // The form hides the end date while it equals the start date.
  await field(page, `${DATE}[time_wrapper][end_value][time]`).fill('20:00');
  return day;
}
