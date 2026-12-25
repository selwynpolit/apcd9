import { test, expect } from '@playwright/test';
import { samples, visit, loadLazyImages } from './helpers';

/**
 * The browser half of the anonymous site sweep (_readme/anonymous-site-sweep.md),
 * run at real desktop and phone viewports (the `desktop` and `phone` projects).
 *
 * Hard failures: bad status, PHP error text, horizontal scroll, broken images,
 * images wider than the screen, <h1> count, empty <title>, sticky bars eating
 * the screen. Small tap targets and tiny text are reported as annotations
 * (warnings in the HTML report), not failures: the baseline has known,
 * accepted ones (FullCalendar's day numbers).
 */

const PAGES = [
  '/',
  '/calendar',
  '/calendar/upcoming',
  '/locations',
  '/photos',
  '/contact',
  '/user/login',
  '/node/add/calendar_event',
  '/node/add/community_photo',
  '/blog',
  '/about',
];

/**
 * Known, accepted findings (the "Still open" table in anonymous-site-sweep.md).
 * Key: `${project} ${path}`. A listed check is skipped for that page only.
 */
const KNOWN: Record<string, string[]> = {
  // Legacy blog image without max-width; content-level, not theme.
  'phone /blog': ['horizontal-scroll', 'wide-images'],
};

const known = (project: string, path: string, check: string) =>
  (KNOWN[`${project} ${path}`] || []).includes(check);

async function sweep(page, path: string, project: string) {
  await visit(page, path);
  await loadLazyImages(page);

  const r = await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const visible = (e: Element) => {
      const cs = getComputedStyle(e);
      const b = e.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && b.width > 0 && b.height > 0;
    };
    const label = (e: Element) => {
      const cls = typeof (e as HTMLElement).className === 'string' ? (e as HTMLElement).className.trim().split(/\s+/).slice(0, 2).join('.') : '';
      const txt = (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30);
      return `${e.tagName.toLowerCase()}${cls ? '.' + cls : ''}${txt ? ` "${txt}"` : ''}`;
    };
    const short = (u: string) => u.replace(location.origin, '').split('?')[0].slice(-70);

    let overflow: string | null = null;
    const root = document.documentElement;
    if (root.scrollWidth > vw + 1) {
      const off = [...document.body.querySelectorAll('*')].filter((e) => {
        const b = e.getBoundingClientRect();
        if (b.right <= vw + 1 || b.width === 0 || !visible(e)) return false;
        for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
          if (/(hidden|clip|auto|scroll)/.test(getComputedStyle(p).overflowX)) return false;
        }
        return true;
      });
      overflow = `page is ${root.scrollWidth}px wide in a ${vw}px viewport; widest: ${off.slice(0, 3).map((e) => label(e) + ' right=' + Math.round(e.getBoundingClientRect().right)).join(' | ')}`;
    }

    const imgs = [...document.images].filter(visible);
    const broken = imgs.filter((i) => i.complete && i.naturalWidth === 0).map((i) => short(i.currentSrc || i.src));
    // Leaflet map tiles overhang their clipped map container by design.
    const wide = imgs.filter((i) => !i.closest('.leaflet-container') && i.getBoundingClientRect().right > vw + 1).map((i) => short(i.currentSrc || i.src));

    const small = [...document.querySelectorAll('button, input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea, summary, a')]
      .filter((e) => {
        if (!visible(e)) return false;
        if (e.tagName === 'A' && getComputedStyle(e).display === 'inline') return false;
        if (e.closest('.visually-hidden, .skip-link, [hidden]')) return false;
        const b = e.getBoundingClientRect();
        return b.width < 24 || b.height < 24;
      })
      .map((e) => `${label(e)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);

    const tiny = [...document.querySelectorAll('p, li, a, span, td, label, h1, h2, h3, h4, dd, dt, figcaption')]
      .filter((e) => visible(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12)
      .map(label);

    const bars = [...document.body.querySelectorAll('*')].filter((e) => {
      const cs = getComputedStyle(e);
      return (cs.position === 'fixed' || cs.position === 'sticky') && visible(e) && e.getBoundingClientRect().top <= 1 && !e.closest('.ui-dialog, .apc-lightbox, .apc-photo-lightbox');
    });
    const barHeight = bars.reduce((s, e) => s + e.getBoundingClientRect().height, 0);

    return {
      overflow,
      broken,
      wide,
      small,
      tiny,
      h1s: document.querySelectorAll('h1').length,
      title: document.title.trim(),
      bars: barHeight > vh * 0.3 ? `${Math.round(barHeight)}px of ${vh}px: ${bars.map(label).join(' | ')}` : null,
    };
  });

  expect.soft(r.title, 'non-empty <title>').not.toBe('');
  expect.soft(r.h1s, 'exactly one <h1>').toBe(1);
  if (!known(project, path, 'horizontal-scroll')) expect.soft(r.overflow, 'horizontal scroll').toBeNull();
  expect.soft(r.broken, 'broken images').toEqual([]);
  if (!known(project, path, 'wide-images')) expect.soft(r.wide, 'images wider than the viewport').toEqual([]);
  expect.soft(r.bars, 'sticky/fixed bars taking >30% of the screen').toBeNull();

  if (r.small.length) {
    test.info().annotations.push({ type: 'warning', description: `${path}: ${r.small.length} tap targets < 24px: ${r.small.slice(0, 4).join(' | ')}` });
  }
  if (r.tiny.length) {
    test.info().annotations.push({ type: 'warning', description: `${path}: ${r.tiny.length} text elements < 12px: ${r.tiny.slice(0, 3).join(' | ')}` });
  }
}

for (const path of PAGES) {
  test(`sweep ${path}`, async ({ page }, info) => {
    await sweep(page, path, info.project.name);
  });
}

// Detail pages, picked from the sitemap so they survive a DB re-pull.
for (const kind of ['event', 'location', 'photo'] as const) {
  test(`sweep sample ${kind} page`, async ({ page, request }, info) => {
    const path = (await samples(request))[kind];
    test.info().annotations.push({ type: 'page', description: path });
    await sweep(page, path, info.project.name);
  });
}
