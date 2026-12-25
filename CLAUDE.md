# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

Drupal 11 site for the Austin Progressive Calendar (austinprogressivecalendar.com), with one custom module
(`web/modules/custom/apc_calendar`) and one custom theme (`web/themes/custom/apc_brown`, an Olivero fork).
Much of the site's behavior is defined through **configuration** (`config/sync/*.yml`, exported/imported with Drush) plus a curated set of
contrib modules declared in `composer.json`. Default admin theme is Claro; default frontend theme
is APC brown (see `config/sync/system.theme.yml`).

Site is hosted on GreenGeeks (`chi204.greengeeks.net`, path `/home/austinpr/public_html/d9`,
domain `www.austinprogressivecalendar.com`). There is also a legacy Drupal 7 site running in
parallel (`d7.austinprogressivecalendar.com`) — not part of this repo.

A staging copy of this same codebase runs on the same GreenGeeks host at path
`/home/austinpr/public_html/apcdev/web`, domain
`dev.austinprogressivecalendar.com` — this is the environment `settings.php`'s
`str_contains($app_root, '/apcdev/')` branch detects and the `dev` config split targets (see
[Config split: local vs. production behavior](#config-split-local-vs-production-behavior)). Useful
for checking a change against something closer to production without touching prod itself.

New features sometimes have .md plan files in the project. Once implemented, they move to `assets/Plans/`.

## Local environment (DDEV)

This project uses DDEV (`docroot: web`, PHP 8.4, nginx-fpm, MariaDB 10.11). Prod's command line runs PHP 8.3, so don't rely on 8.4-only features.

First-time setup:
```
ddev config
# edit .ddev/config.yaml: remove the upload_dirs entry for
#   upgrade_status/tests/modules/upgrade_status_test_11_compatible/node_modules
# also remove the top-level `name` from .ddev/config.yaml
# create .ddev/config.local.yaml with:
#   timezone: America/Chicago
#   name: <your-local-dir-name>
ddev start
ddev composer install
```

Pulling a fresh copy of prod data:
```
ddev drush @apc.prod sql-dump > dbprod.sql
gzip dbprod.sql
ddev import-db --file=dbprod.sql.gz
ddev launch $(ddev drush uli)
```

The `@apc.prod` Drush alias is defined in `drush/sites/apc.site.yml`.

DB dump files (`*.sql`, `*.sql.gz`) and `.idea/` are gitignored — don't add them to commits.

### Config split: local vs. production behavior

The `local` split (devel/devel_generate/stage_file_proxy modules, plus a `system.performance`
override that disables CSS/JS aggregation and page caching) is activated via a **`$config[...]`
override in `web/sites/default/settings.local.php`**, the same mechanism `dev` uses:

```php
$config['config_split.config_split.local']['status'] = TRUE;
// $config['config_split.config_split.dev']['status'] = TRUE;   // use ONE at a time, not both
```

This is deliberately a **runtime override, not stored config** — the key property is that a
`$config[...]` override is *never captured by `cex`*, so `cim`/`cex` stay clean: the committed
`config_split.config_split.*.yml` files stay at `status: false`, they match the DB, and `cst` shows
no drift. `cst` is empty in this state, and `cex` never rewrites the split file.

- **Do NOT** use the `config-split:activate`/`deactivate` drush commands or the admin UI
  Activate/Deactivate links for `local`/`dev`. They write `status: true` into *stored* config, which
  then reappears on every `cex` as a phantom `config_split.config_split.local.yml` change you have to
  `git checkout` away. The settings.local.php override avoids this entirely.
- Enable only one split at a time — `local` and `dev` both list `stage_file_proxy.settings`.
- To preview production's real behavior locally: comment out the override line and `ddev drush cr`.
  Uncomment + `cr` to switch back.
- Verify current mode: `ddev drush cst` (empty = prod baseline) or
  `ddev drush ev 'var_dump((bool) \Drupal::config("config_split.config_split.local")->get("status"));'`.

## Common commands

Run everything through `ddev` (or `ddev ssh` first) so PHP/MySQL versions match the container.

```
ddev composer install              # install PHP dependencies (web/core, contrib modules/themes)
ddev composer update <package>     # update a single contrib dependency

ddev drush cr                      # rebuild cache
ddev drush cim -y                  # import config from config/sync into the DB
ddev drush cex -y                  # export DB config to config/sync (run after any UI config change)
ddev drush cst                     # config status — diff between DB and config/sync
ddev drush updb                    # run pending DB updates (hook_update_N)
ddev drush uli                     # generate a one-time admin login link
ddev drush @apc.prod <command>     # run drush against production over SSH
```

The only custom PHPUnit test is `apc_calendar/tests/src/Unit/TagSuggesterTest.php`. There are no
lint/build scripts in `composer.json`.

**Playwright browser tests** live in `test/playwright` (Lullabot/ddev-playwright add-on, runs
inside the web container): `ddev playwright test`. Anonymous and read-only, desktop (1280) and
phone (Pixel 7) projects: the page sweep, the event popup (GET, fits, closes, page-cache HIT),
the phone `/calendar` → `/calendar/upcoming` redirect and filter, the photo lightboxes and
filters. **Form submission tests** (anonymous event and photo submissions, form rules) write to the
local database and clean up after themselves; they refuse to run anywhere else:
`ddev playwright test --config=playwright.forms.config.ts`. See `_readme/playwright.md`. Run after layout/CSS/JS changes, after a core update, and
before a deploy.

The closest thing to a regression check is the **anonymous site sweep** — see
`_readme/anonymous-site-sweep.md`. `python3 _readme/site-sweep-http.py` (status codes, error text,
dead links/images) plus a browser pass at desktop and phone width (`_readme/site-sweep-browser.js`:
overflow, overlays, tap targets). Run it after layout/CSS/JS changes and before a deploy; the doc
also carries the known-open baseline so new problems stand out.

## Configuration workflow

For anything changed in the admin UI:
1. Make changes in the Drupal admin UI (locally, via DDEV).
2. `ddev drush cex -y` to export the change into `config/sync/*.yml`.
3. Commit the resulting YAML diff.
4. On deploy, `drush cim -y` applies it to the target environment.

Check `ddev drush cst` before exporting/committing to see exactly what changed.

## Deployment (production, GreenGeeks)

```
ssh into greengeeks
cd ~/www/d9
chmod u+w web/sites/default web/sites/default/settings.php   # unlock (see _readme/hosting.md)
git pull
composer install --no-dev
composer patches-repatch                # ONLY when patches/ or composer.json's patches changed
drush updb -y
drush cr
drush cst
drush cim -y
drush cr
chmod 444 web/sites/default/settings.php; chmod 555 web/sites/default   # re-lock
curl -s -o /dev/null https://www.austinprogressivecalendar.com/calendar   # re-warm the page cache
```

- **Unlock before `git pull` and `composer install`, re-lock after.** Use `u+w`, never `chmod 777`.
- **`composer install` does not re-apply patches to an already installed package.** When `patches/` changes,
  prod needs `composer patches-repatch`; check with the `grep` in `_readme/calendar-performance.md`.
- Same steps on staging (`~/public_html/apcdev`, usually the `develop` branch), minus the final `curl`.
- Reasons, permission errors, cron and redirects: [_readme/hosting.md](_readme/hosting.md).

## Git workflow

Gitflow-style: work happens on `develop`, then merges into `main`; `main` is what gets deployed.

## After a Drupal core update

Custom code that copies or replaces core code, and so won't pick up a change core makes. Check each
after updating `drupal/core`:

- **`EventPopupModalRenderer`** (`apc_calendar/src/Render/`) replaces core's
  `main_content_renderer.modal` and copies the body of core's `ModalRenderer::renderResponse()`
  (`core/lib/Drupal/Core/Render/MainContent/ModalRenderer.php`) for GETs of the event popup route
  (`/calendar/event/{nid}/{delta}`). It exists so the page cache can store popups for anonymous
  visitors (1–12 s → ~0.05 s on a repeat click when the host is slow); the popup links are switched to
  GET in `apc_brown/js/ajax-loading.js`, which also draws the big "Loading…" overlay. After an update:
  diff core's `ModalRenderer::renderResponse()` against the copy and carry over any change. Then, as
  anonymous, open a popup twice and check the second request's `X-Drupal-Cache` header says `HIT`.
  Also click an event popup on `/calendar/upcoming` and on the `/calendar` grid and confirm it opens.
  (The `curl` used for this: `GET /calendar/event/<nid>/0?_wrapper_format=drupal_modal&_drupal_ajax=1&dialogOptions[width]=800`.)
  `test/playwright/tests/event-popup.spec.ts` automates all of this. The cache-HIT test skips on
  local, where the `local` split turns the page cache off, so run it against staging with
  `BASE_URL` (see `_readme/playwright.md`).
- **`apc_brown/js/ajax-loading.js`** wraps `Drupal.Ajax.prototype.beforeSerialize()` and
  `beforeSend()`, and replaces `Drupal.theme.ajaxProgressIndicatorFullscreen`, from
  `core/misc/ajax.js`. If a popup stops showing the overlay or goes back to POST, look there first.

## Contrib modules

See `composer.json` for the full list. The ones most work touches: `fullcalendar_view` (patched, see
`patches/`), `smart_date`, `feeds`/`feeds_ical`/`feeds_tamper`, `focal_point`, `dropzonejs`,
`geocoder`/`geofield`/`leaflet`, `metatag`/`schema_metatag`, `simple_sitemap`, `redirect`, `rabbit_hole`,
`pathauto`, `linkchecker`, `views_bulk_operations`, `config_split`, `honeypot`/`captcha`, `seckit`.
`config_pages`, `select2_all`, `shield` and `upgrade_status` are in `composer.json` but not enabled.

## Standing rules

All learned the hard way:

1. Run `ddev drush cst` **before** `ddev drush cex`. An unguarded `cex` has already silently
   discarded hand-edited config that had not yet been imported.
2. Verify against the running site, not against exported YAML. A theming bug in this repo took
   several rounds to find because it was diagnosed from `config/sync` and from a `grep` run while
   CSS aggregation was on. Neither reflected reality.
   - **To *view* the running site in a browser, use the real Chrome via the `mcp__claude-in-chrome__*`
     tools, NOT the in-app Browser pane (`mcp__Claude_Browser__*`).** The in-app pane blocks this
     ddev host's individual (aggregation-off) stylesheets with `ERR_BLOCKED_BY_CLIENT`, so every
     page renders unstyled there and screenshots are useless for visual/CSS checks. The real Chrome
     (already logged in as admin) renders the site correctly.
3. **When fixing a bug in a contrib module, check that module's drupal.org issue queue early —
   before spending time guessing at the root cause from the running site.** Finding item J's real
   fix (see `_readme/imports-and-roles.md`) took two long rounds of live debugging guessing at internals before checking
   the `focal_point` issue queue, which turned up the exact already-diagnosed (if not yet released)
   bug on the first search. Search the queue as soon as a bug looks like it could be the contrib
   module's fault, not as a last resort after exhausting other theories.
4. **Do not commit anything (`git commit`) until the user explicitly says to.** Investigating,
   editing, and testing changes locally is fine and expected without asking; committing is a
   separate, explicit step every time, regardless of how routine the change seems.

## Read before touching

Details, reasons and rejected approaches live in these files. **Open the matching file before changing
anything in its area**; the traps listed here are only the worst ones.

| Working on | Read first |
|---|---|
| `/calendar`, `/calendar/upcoming`, page-cache re-warm, `fullcalendar_view` patches | [_readme/calendar-performance.md](_readme/calendar-performance.md) |
| Event form, event/location pages, photos, lightbox, virtual events, address lookup | [_readme/content-and-display.md](_readme/content-and-display.md) |
| Structured data, metatags, cost field, front-page flag, `/admin/content` | [_readme/events-seo-and-cost.md](_readme/events-seo-and-cost.md) |
| iCal import, accept/reject, roles, tag suggestions, photo crosshair | [_readme/imports-and-roles.md](_readme/imports-and-roles.md) |
| Crontab, redirects, `.htaccess`, "Permission denied" on deploy | [_readme/hosting.md](_readme/hosting.md) |
| Bulk photo import, reviewing imported events, server setup | [_readme/README.md](_readme/README.md) |
| Why the original event calendar design is the way it is | [assets/Plans/event-calendar-plan.md](assets/Plans/event-calendar-plan.md) |

**Traps:**

- **Never delete a rejected imported event.** The dedupe record is on the node, so it would be re-imported
  forever. Rejecting is a flag (`field_import_state`).
- **`field_charge` has no default value on purpose.** Empty means "nobody answered", not "free".
- **Keep `PATH=/usr/local/bin:$PATH` in prod's cron line.** Without it Drush gets the CGI PHP and cron stops
  silently, while `drush cron` by hand still works.
- **The calendar view's `distinct: true` does nothing.** `apc_calendar_query_views_calendar_alter()` does the
  dedupe. Don't use Views aggregation on Smart Date fields; it breaks them.
- **The location-required check runs only in the event form.** Feeds and code that save an event skip it.
- **An empty field still has a truthy render array in Twig.** Test `node.field_x.isEmpty`, not `content.field_x`.
- **`metatag.settings:separator` is `¦` on purpose.** A comma splits venue names into arrays.
- **Edit `scaffold/htaccess-prepend.txt`, not `web/.htaccess`,** for the apex redirect.

## Open to-dos

- [ ] Search Console: re-save the flagged event with its cost set, then "Validate fix"
      (`_readme/events-seo-and-cost.md`).
- [ ] Submit the sitemap to Search Console and Bing, if not already done (same file).
- [ ] Give photos without a caption a title-based meta description (same file).
- [ ] Force http → https for `www`; it still answers 200 over http (`_readme/hosting.md`).
- [ ] Remove `apc_calendar_form_media_library_add_form_dropzonejs_alter()`, now included in `focal_point`
      2.1.3, and re-test the crosshair (`_readme/imports-and-roles.md`, item J).
- [ ] Self-host the Fredoka/Figtree fonts (loaded from Google Fonts in `apc_brown/css/base/fonts.css`).
- [ ] Replace Olivero's inherited `screenshot.png`; crop `apc_logo.jpg` square.
- [ ] Update "Climate Good News and Bad News" (node 39, `/climate-good-news-and-bad-news`): a thin landing
      page linking only to `climate-news-may-2021` and `climate-news-june-2021`. Decide first whether it stays
      a hand-edited `page` or becomes a listing (a view or content type), so new months don't need a
      hand-made page each.

## Work log

After finishing a piece of work, add one short line to [_readme/work-log.md](_readme/work-log.md), newest
first. Read it only when asked what was done recently.

## Keeping this file small

This file loads into every session. Put only rules, commands, one-line traps and open to-dos here. Write up
finished work in the matching `_readme/` file, and add a trap above only if missing it would cause damage.
