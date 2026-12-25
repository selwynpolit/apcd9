import { test, expect, Page } from '@playwright/test';
import { visit } from './helpers';

/**
 * The main menu: groups that open as dropdowns on desktop and stay open in the
 * phone menu. See _readme/content-and-display.md, "Main menu".
 */

const GROUPS: Record<string, Record<string, RegExp>> = {
  Events: {
    Upcoming: /^\/calendar\/upcoming$/,
    'Month view': /^\/calendar$/,
    'Key dates': /^\/austin-planning-calendar$/,
  },
  Photos: { Gallery: /^\/photos$/, 'Add photo': /^\/node\/add\/community_photo$/ },
  About: { 'About us': /^\/about$/, 'Election resources': /^\/election-support-resources/ },
};

const button = (page: Page, name: string) => page.locator('.primary-nav').getByRole('button', { name, exact: true });
const item = (page: Page, title: string) =>
  page.locator('.primary-nav__menu-link--level-2').filter({ has: page.getByText(title, { exact: true }) });
const addEvent = (page: Page) => page.locator('.primary-nav__menu-link--level-1[href="/node/add/calendar_event"]');

test.describe('desktop', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'desktop-only behaviour'));

  test('menu fits on one line at 1200px and up', async ({ page }) => {
    for (const width of [1200, 1280, 1920]) {
      await page.setViewportSize({ width, height: 860 });
      await visit(page, '/about');
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('body'), `${width}px`).not.toHaveClass(/is-always-mobile-nav/);
      await expect(page.locator('.mobile-nav-button'), `${width}px`).toBeHidden();
      await expect(addEvent(page), `${width}px`).toBeInViewport({ ratio: 1 });
    }
  });

  test('hovering a group shows its links, on screen and explained', async ({ page }) => {
    await visit(page, '/about');
    for (const [group, links] of Object.entries(GROUPS)) {
      await button(page, group).hover();
      for (const [title, path] of Object.entries(links)) {
        const link = item(page, title);
        await expect(link).toBeInViewport({ ratio: 1 });
        await expect(link).toHaveAttribute('href', path);
        await expect(link.locator('.primary-nav__menu-description')).not.toBeEmpty();
      }
    }
    // Only the last group is still open.
    await expect(item(page, 'Upcoming')).toBeHidden();
  });

  test('a group opens from the keyboard and Escape closes it', async ({ page }) => {
    await visit(page, '/about');
    await button(page, 'Events').focus();
    await page.keyboard.press('Enter');
    await expect(item(page, 'Upcoming')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(item(page, 'Upcoming')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(item(page, 'Upcoming')).toBeHidden();
    await expect(button(page, 'Events')).toBeFocused();
  });

  test('/calendar fills the window with equal margins', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 860 });
    await visit(page, '/calendar');
    await expect(page.locator('.fc-view')).toBeVisible();
    const box = (await page.locator('.fc').boundingBox())!;
    const right = (await page.evaluate(() => document.documentElement.clientWidth)) - box.x - box.width;
    expect(box.x, 'left margin').toBeLessThanOrEqual(40);
    expect(Math.abs(box.x - right), 'left and right margins match').toBeLessThanOrEqual(1);
  });
});

test.describe('phone', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'phone-only behaviour'));

  test('groups are open, "Add event" comes first, "Month view" is hidden', async ({ page }) => {
    await visit(page, '/about');
    await page.locator('.mobile-nav-button').click();
    await expect(addEvent(page)).toBeInViewport({ ratio: 1 });

    const top = async (locator: ReturnType<typeof item>) => (await locator.boundingBox())!.y;
    const addEventTop = await top(addEvent(page));
    for (const [group, links] of Object.entries(GROUPS)) {
      await expect(page.locator('.primary-nav__group-label', { hasText: group })).toBeVisible();
      await expect(button(page, group)).toBeHidden();
      for (const title of Object.keys(links)) {
        if (title === 'Month view') {
          await expect(item(page, title)).toBeHidden();
          continue;
        }
        await expect(item(page, title)).toBeVisible();
        expect(await top(item(page, title)), `${title} is below "Add event"`).toBeGreaterThan(addEventTop);
      }
    }

    await item(page, 'Key dates').click();
    await expect(page).toHaveURL(/\/austin-planning-calendar$/);
  });
});
