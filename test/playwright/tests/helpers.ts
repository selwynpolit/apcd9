import { APIRequestContext, Page, expect } from '@playwright/test';

/**
 * Sample detail pages, picked from the sitemap at run time so the tests keep
 * working after a fresh prod DB pull (node IDs and slugs change).
 */
export type Samples = { event: string; location: string; photo: string };

let cached: Samples | null = null;

export async function samples(request: APIRequestContext): Promise<Samples> {
  if (cached) return cached;
  const res = await request.get('/sitemap.xml');
  expect(res.ok(), 'sitemap.xml should load').toBeTruthy();
  const paths = [...(await res.text()).matchAll(/<loc>([^<]+)<\/loc>/g)]
    // Strip the host: the sitemap may carry a different base URL than BASE_URL.
    .map((m) => m[1].replace(/^https?:\/\/[^/]+/, ''));
  const pick = (re: RegExp, what: string) => {
    const p = paths.find((x) => re.test(x));
    if (!p) throw new Error(`No ${what} page found in sitemap.xml`);
    return p;
  };
  cached = {
    // Events live at /calendar/<slug>; skip the listing pages.
    event: pick(/^\/calendar\/(?!upcoming$|event\/)[^/]+$/, 'event'),
    location: pick(/^\/locations\/[^/]+$/, 'location'),
    photo: pick(/^\/photos\/[^/]+$/, 'photo'),
  };
  return cached;
}

/** Text that only shows up when PHP or Drupal printed an error into the page. */
export const ERROR_TEXT =
  /(Warning|Notice|Deprecated|Fatal error|Parse error): .+ in .+ on line \d+|The website encountered an unexpected error|Uncaught (PHP )?Exception/i;

/** Visit a page anonymously and fail on a bad status or error text. */
export async function visit(page: Page, path: string) {
  const res = await page.goto(path, { waitUntil: 'load' });
  expect(res, `no response for ${path}`).not.toBeNull();
  expect(res!.status(), `${path} status`).toBeLessThan(400);
  const body = await page.content();
  expect(body.match(ERROR_TEXT)?.[0] ?? null, `${path} shows PHP/Drupal error text`).toBeNull();
  expect(
    await page.evaluate(() => document.body.classList.contains('user-logged-in')),
    'tests must run anonymous',
  ).toBe(false);
  return res!;
}

/** Scroll through the page so lazy-loaded images load, then back to the top. */
export async function loadLazyImages(page: Page) {
  await page.evaluate(async () => {
    const step = window.innerHeight * 0.8;
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
  // Give the last images a moment; never wait on Leaflet tile servers.
  await page.waitForTimeout(500);
}

/**
 * Does `box` fit inside the viewport, and is its close control on screen and
 * at least 24x24? Returns a list of problems (empty = fine).
 */
export async function overlayFitIssues(page: Page, name: string, boxSel: string, closeSel: string) {
  return page.evaluate(
    ([name, boxSel, closeSel]) => {
      const issues: string[] = [];
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const box = document.querySelector(boxSel);
      if (!box) return [`${name}: ${boxSel} not found`];
      const b = box.getBoundingClientRect();
      if (b.left < -1 || b.right > vw + 1) issues.push(`${name} spills horizontally (${Math.round(b.left)}..${Math.round(b.right)} in ${vw}px)`);
      if (b.top < -1 || b.bottom > vh + 1) issues.push(`${name} spills vertically (${Math.round(b.top)}..${Math.round(b.bottom)} in ${vh}px)`);
      const close = box.querySelector(closeSel) || document.querySelector(closeSel);
      if (!close) issues.push(`${name}: no close control (${closeSel})`);
      else {
        const c = close.getBoundingClientRect();
        if (c.left < 0 || c.right > vw || c.top < 0 || c.bottom > vh) issues.push(`${name}: close control off-screen`);
        if (c.width < 24 || c.height < 24) issues.push(`${name}: close control only ${Math.round(c.width)}x${Math.round(c.height)}`);
      }
      return issues;
    },
    [name, boxSel, closeSel] as const,
  );
}
