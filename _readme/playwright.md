# Playwright browser tests

Repeatable browser checks for the things the anonymous site sweep
(`anonymous-site-sweep.md`) used to do by pasting `site-sweep-browser.js` into Chrome. They use
real desktop and phone viewports: a 1280×860 desktop and an emulated Pixel 7 (412 px, touch,
mobile user agent). The default tests run anonymous and read-only: GET requests only, no form is
POSTed. That makes them safe to point at staging. Tests that submit forms are separate and local
only (see "Form submission tests").

Runs inside the DDEV web container via the
[Lullabot/ddev-playwright](https://github.com/Lullabot/ddev-playwright) add-on (installed
2026-12-11, v0.6.2). The add-on adds the browsers to the **web** image (no separate container),
plus a KasmVNC desktop for watching headed runs.

## Run

```
ddev playwright test                         # everything, desktop + phone
ddev playwright test --project=phone         # one viewport
ddev playwright test tests/event-popup.spec.ts
ddev playwright test --headed                # watch at https://apc3.ddev.site:8444 (KasmVNC)
ddev playwright show-report                  # HTML report (warnings show as annotations)
```

`show-report` serves the report at <https://apc3.ddev.site:9324> until you press Ctrl+C. Ignore the
`npx playwright show-report` hint Playwright prints after a run: it only works inside the container.
On the Mac it offers to install Playwright and then finds no report.

Against staging (anonymous, read-only; never point form-submitting tests at staging or prod):

```
ddev exec -d /var/www/html/test/playwright env BASE_URL=https://dev.austinprogressivecalendar.com npx playwright test
```

## What's covered

| File | Checks |
|---|---|
| `tests/sweep.spec.ts` | Per page × viewport: status < 400, no PHP/Drupal error text, anonymous, no horizontal scroll (names the widest elements), no broken images, no image wider than the screen, exactly one `<h1>`, a `<title>`, sticky bars ≤ 30 % of the screen. Tap targets < 24 px and text < 12 px are **warnings** (annotations), not failures: the baseline has accepted ones. Includes one sample event, location and photo page picked from `sitemap.xml`, so a fresh prod DB pull doesn't break it. |
| `tests/event-popup.spec.ts` | From `/` and `/calendar/upcoming`: the popup request is **GET**, the dialog fits the screen, and the close button, Escape and Back each close it without leaving a history entry. Desktop: a click on a `.fc-event` in the `/calendar` grid opens it. **Page-cache HIT on a repeat popup request**. This test skips on local, because the `local` split sets the page max-age to 0. Run it against staging. |
| `tests/upcoming.spec.ts` | Phone: `/calendar` → `/calendar/upcoming`; `?view=grid` stays; `?field_tags_target_id=N` → `?tag=N`; "Month view" hidden; filter box shut. Desktop: `/calendar` not redirected, grid renders. Both: picking a category submits itself, and the count in the option equals the "N events" summary. |
| `tests/menu.spec.ts` | Desktop: the menu fits on one line from 1200px, each group opens on hover and from the keyboard with its links and explanations on screen, Escape closes it, `/calendar` fills the window with equal margins. Phone: groups are open, "Add event" comes first, "Month view" is hidden. Update `GROUPS` in the file when menu links change. |
| `tests/photos.spec.ts` | Homepage hero/wall lightbox and the `/photos` rich lightbox fit the screen and close (the button and Back). `/photos` filters stay open on desktop. On a phone they're collapsible and stay open after an AJAX filter change. |

These are the checks from CLAUDE.md's "After a Drupal core update" list (popup GET, page-cache HIT,
grid + upcoming popups). Run them after every core update and before a deploy, along with
`python3 _readme/site-sweep-http.py` (links, images, status codes). The Python script is still the
link checker.

## Form submission tests (local only, writes to the database)

```
ddev playwright test --config=playwright.forms.config.ts                   # all, about 1.5 minutes
ddev playwright test --config=playwright.forms.config.ts forms/photo.spec.ts
ddev playwright show-report forms-report                                   # their own report
```

| File | Checks |
|---|---|
| `forms/event.spec.ts` | An anonymous visitor's event from form to thank-you page (desktop + phone): saved unpublished, 403 for other visitors, not listed, one "pending review" email. Rules (desktop): location optional; an online event drops its location; an unknown venue is rejected; a new venue is saved unpublished; a charge needs a price; a free event drops a leftover price; a weekly series creates the right dates; a series needs an end and at most 60 dates. |
| `forms/photo.spec.ts` | An anonymous photo through the real dropzone dialog (desktop + phone): the crosshair and its help text show, clicking moves the focal point and it is saved, the photo is unpublished and hidden from others. |

- **Local only.** The config refuses to run outside this project's DDEV container or with a `BASE_URL`
  for another site. Setup also stops if IndexNow is on or mail isn't caught by Mailpit.
- **Cleanup.** Everything created is named `Pwtest …` and deleted before and after each run, along
  with its emails. The run fails if anything is left. **Don't name real local content "pwtest…".**
- **Honeypot stays on.** Saving within 5 seconds of opening the form is a failure, and each failure
  lengthens the wait for that IP address, up to 5 minutes. `save()` waits that out. Setup and cleanup
  clear the local anonymous failure log, since all local requests share one address.
- **Helper buttons don't count.** Honeypot itself counts *any* early button press ("Add media",
  "Suggest tags"). `apc_calendar_honeypot_ignore_helper_buttons()` limits that to Save.
  `honeypot.spec.ts` checks both sides. It sets Honeypot off on purpose, so it runs last, in its own
  project. To run it alone: `--project=honeypot --no-deps`.
- The new-venue test looks up one public address (the Texas Capitol) on OpenStreetMap through the
  site's geocoder.
- Not covered yet: contact form, contributor and manager roles.

## Known, accepted findings

`KNOWN` in `sweep.spec.ts` skips one check on one page. Keep it in step with the "Still open"
table in `anonymous-site-sweep.md`. Currently: `/blog` on a phone (legacy blog image with no
`max-width`).

## Maintenance

- **Bump Playwright:** change the version in `test/playwright/package.json`, run
  `ddev exec -d /var/www/html/test/playwright npm install`, then `ddev restart`. The image caches
  browsers for the pinned version. The add-on needs Playwright ≥ 1.64.1.
- `node_modules/`, `test-results/` and `playwright-report/` are git-ignored
  (`test/playwright/.gitignore`), as are the forms equivalents. `.ddev/web-build/Dockerfile.playwright` and
  `.ddev/web-build/playwright/` are generated on every `ddev start`, and the add-on's own
  `.gitignore` covers them.
- The add-on also sets PHP-FPM `max_children` to 2 × CPUs
  (`.ddev/web-entrypoint.d/php-fpm-capacity.sh`), so parallel workers don't queue. That's local
  only.
- Not used: `@lullabot/playwright-drupal` (a separate SQLite database per test). It needs a
  clean install from config, which this site's contrib setup isn't built for.
