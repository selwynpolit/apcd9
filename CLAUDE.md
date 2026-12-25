# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

Drupal 10 site for the Austin Progressive Calendar (austinprogressivecalendar.com).
This is a Drupal build: with 1 custom module one custom theme. The site's behavior is defined mostly through
**configuration** (`config/sync/*.yml`, exported/imported with Drush) plus a curated set of
contrib modules declared in `composer.json`. Default admin theme is Claro; default frontend theme
is APC brown (see `config/sync/system.theme.yml`).

Site is hosted on GreenGeeks (`chi204.greengeeks.net`, path `/home/austinpr/public_html/d9`,
domain `www.austinprogressivecalendar.com`). There is also a legacy Drupal 7 site running in
parallel (`d7.austinprogressivecalendar.com`) — not part of this repo.

A staging copy of this same codebase runs on the same GreenGeeks host at path
`/home/austinpr/public_html/apcdev/web` (confirmed via `ddev drush @apc.dev status` — an earlier
version of this doc said `~/www/apcdev/web`, which is wrong), domain
`dev.austinprogressivecalendar.com` — this is the environment `settings.php`'s
`str_contains($app_root, '/apcdev/')` branch detects and the `dev` config split targets (see
[Config split: local vs. production behavior](#config-split-local-vs-production-behavior)). Useful
for checking a change against something closer to production without touching prod itself.

New features sometimes will have .md files created in the project.  Once these have been implemented the .md files are moved to the assets directory.


## Local environment (DDEV)

This project uses DDEV (`docroot: web`, PHP 8.3, nginx-fpm, MariaDB 10.11).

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
  `git checkout` away. The settings.local.php override avoids this entirely. (This reverses an earlier
  decision in this repo that used command activation specifically to keep the UI toggle working; the
  clean-`cex` property won out.)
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

There is no custom PHPUnit suite in this repo (only Drupal core's own tests under
`web/core/tests`); there are no lint/build scripts defined in `composer.json`.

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

Because there's no custom code, most "development" here is config management:
1. Make changes in the Drupal admin UI (locally, via DDEV).
2. `ddev drush cex -y` to export the change into `config/sync/*.yml`.
3. Commit the resulting YAML diff.
4. On deploy, `drush cim -y` applies it to the target environment.

Check `ddev drush cst` before exporting/committing to see exactly what changed.

## Deployment (production, GreenGeeks)

```
ssh into greengeeks
cd ~/www/d9
chmod u+w web/sites/default web/sites/default/settings.php   # unlock (see "sites/default permissions" below)
git pull
composer install --no-dev
composer patches-repatch                # ONLY when patches/ or composer.json's patches changed (see Group 7)
drush updb
drush cr
drush cst
drush cim -y
drush cr
chmod 444 web/sites/default/settings.php; chmod 555 web/sites/default   # re-lock
curl -s -o /dev/null https://www.austinprogressivecalendar.com/calendar   # re-warm the page cache
```

### `sites/default` permissions (git / composer fail with "Permission denied")

Drupal locks `web/sites/default` to `555` and `settings.php` to `444` once the site runs. Git replaces a
changed file by unlinking it first, which needs write permission on the *directory*, so `git checkout` /
`git pull` fail with `error: unable to unlink old 'web/sites/default/settings.php': Permission denied`
(and `git pull` then aborts with "local changes would be overwritten" because the locked file looks
modified). `composer install` hits the same wall: the scaffold step rewrites `default.settings.php` and
`default.services.yml` in that directory.

- **Unlock before the deploy, re-lock after** — the `chmod` lines in the block above. Do the unlock
  *before* `composer install`, not just before `git pull`.
- Use `u+w`, **not `chmod 777`**: the deploy user owns the directory, so owner-write is enough. If a past
  deploy left it at `777` (or `u+w`), `chmod 555 web/sites/default` puts it back.
- Same on staging (`~/public_html/apcdev`, path `web/sites/default` relative to it).
- Optional, once per clone: `git config core.fileMode false` stops a locked `settings.php` (mode `444`
  vs the committed `644`) from showing as a local modification. It does not remove the need to unlock.

The last line matters: `drush cr` empties the page cache, so the first visitor would otherwise pay for a
cold `/calendar` render (~7 s on prod before the dedupe in Group 7, ~1.3 s after). **`composer install`
does not re-apply patches to a package that is already installed** — `contrib/` is gitignored, so a new
entry under `extra.patches` only reaches prod via `composer patches-repatch` (it deletes and re-downloads
the patched modules, a few seconds). Check with the `grep` in Group 7's dedupe bullet.

### Apex → www redirect lives outside this repo

The non-www → www redirect is **not** in `web/.htaccess` (its `www` rules there are commented out) and
**not** in Cloudflare. It is in `/home/austinpr/public_html/.htaccess` on GreenGeeks — the parent of
`d9/`, which also routes the `www` host into `d9/web/`. That file is untracked, so `git pull` never
touches it. The apex DNS record points straight at the GreenGeeks origin (DNS-only, not proxied);
only `www` goes through Cloudflare, so Cloudflare rules can't affect the apex.

The rule must keep the path and force https:

```apache
RewriteCond %{HTTP_HOST} ^austinprogressivecalendar\.com$ [NC]
RewriteRule ^(.*)$ https://www.austinprogressivecalendar.com/$1 [R=301,L]
```

The old rule hardcoded `http://www.austinprogressivecalendar.com` (no `$1`), so every apex URL —
including the Google Search Console verification file — landed on the homepage over http. Fixed
2026-10-07. Check with
`curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" https://austinprogressivecalendar.com/<path>`
(expect `301 https://www.austinprogressivecalendar.com/<path>`). Back the file up before editing
(`.htaccess_bk*` pattern).

This is the current file as of 10-7-26:
```.sh
# 10-7-26: fix redirect issue
# Redirect apex to https://www, preserving path (and query, appended automatically).
# Cloudflare doesn't handle the apex (DNS-only), so this is the only redirect for it.
RewriteEngine on
RewriteCond %{HTTP_HOST} ^austinprogressivecalendar\.com$ [NC]
RewriteRule ^(.*)$ https://www.austinprogressivecalendar.com/$1 [R=301,L]

RewriteCond %{HTTP_HOST} ^www\.austinprogressivecalendar\.com$ [NC]
RewriteRule ^$ d9/web/index.php [L]
RewriteCond %{HTTP_HOST} ^www\.austinprogressivecalendar\.com$ [NC]
RewriteCond %{DOCUMENT_ROOT}/d9/web%{REQUEST_URI} -f
RewriteRule .* d9/web/$0 [L]
RewriteCond %{HTTP_HOST} ^www\.austinprogressivecalendar\.com$ [NC]
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule .* d9/web/index.php?q=$0 [QSA]
```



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

## Contrib module surface

Notable contrib modules in use (see `composer.json` for the full/versioned list): `pathauto`,
`redirect`, `linkit`, `linkchecker` + `feeds`/`feeds_tamper` (content import/tamper pipelines),
`smart_date`, `config_pages`, `dynamic_entity_reference`, `rabbit_hole`, `simple_sitemap`,
`better_exposed_filters`, `chosen`/`select2_all`/jQuery UI family (widgets/filters), `honeypot` +
`captcha` (spam protection), `seckit` + `shield` (security hardening), `admin_toolbar`,
`module_filter`, `upgrade_status` (Drupal 11 upgrade readiness — repo is mid-prep for a Drupal 11
move per recent commit history).

`find-broken-links.sh` parses a `wget` recursive-crawl log (e.g. `wget.log`) to extract
source/broken-URL pairs for dead-link auditing; run as `./find-broken-links.sh wget.log`.

---

## TODO — next phase

Background for anyone picking this up: `Event Calendar Plan.md` is the authoritative record of what
has been built and, importantly, *why several planned approaches were abandoned*. Read it before
starting — three of the items below re-enter territory where an obvious-looking approach has already
been tried and rejected.

**Standing rules for this codebase, all learned the hard way:**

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
   fix (see Group 4) took two long rounds of live debugging guessing at internals before checking
   the `focal_point` issue queue, which turned up the exact already-diagnosed (if not yet released)
   bug on the first search. Search the queue as soon as a bug looks like it could be the contrib
   module's fault, not as a last resort after exhausting other theories.
4. **Do not commit anything (`git commit`) until the user explicitly says to.** Investigating,
   editing, and testing changes locally is fine and expected without asking; committing is a
   separate, explicit step every time, regardless of how routine the change seems.

Items are ordered by dependency, not by importance. **A, B, C are independent and can be done in any
order; D depends on A; F depends on E.**

### Group 1 — Anonymous form polish (one hook, three items)

`core.entity_form_display.node.calendar_event.default.yml` is the *only* form display for this
bundle, and Drupal form displays are per-bundle, not per-role. So none of these can be done in the
UI. All three belong in the existing `if ($account->isAnonymous())` branch of
`apc_calendar_form_node_calendar_event_form_alter()`, alongside the revision-hiding code already
there. Do them as one change, not three.

- [x] **Hide the body summary from anonymous submitters.** Done. Widget is
      `text_textarea_with_summary` with `display_summary: true`; set
      `$form['body']['widget'][0]['summary']['#access'] = FALSE` in the anonymous branch of
      `apc_calendar_form_node_calendar_event_form_alter()`. `display_summary` in field config was
      left untouched, so admins still see it.
- [x] **Allow recurring events for anonymous submitters.** Decision reversed from the original plan
      (which called for blocking this) — anonymous submitters should be able to create recurring
      events. Turned out to need no `#access` code at all: the recurrence UI
      (`repeat`/`interval`/`repeat-end`/advanced weekday controls) is only added to the widget's
      render array in the first place when the current user has the `make smart dates recur`
      permission — see `smart_date_recur_widget_extra_fields()` in `smart_date_recur.module`. Granted
      that permission to both the `anonymous` and `event_contributor` roles. `field_event_date` is
      the only field of type `smartdate` on the site, so the permission is effectively scoped to
      this one form. Verified on the running site: the add-event form shows the repeat controls for
      both `anonymous` and `event_contributor`, and body summary/revision fields stay hidden for
      anonymous only, as designed.
- [x] **Force an initial capital on taxonomy terms.** Done. Extended
      `apc_calendar_taxonomy_term_presave()` to run on every save (not just new terms) for both the
      `locations` and `tags` vocabularies, using `\Drupal\Component\Utility\Unicode::ucfirst()` so
      multibyte leading characters aren't corrupted — verified against the running site with an
      accented name (`étoile lounge` → `Étoile lounge`). No exception carved out for deliberately-
      lowercase names; decided not worth the complexity.

### Group 2 — Content and display

- [x] **A. Past events block on the location detail page.** Done. Added an `attachment_1` display
      ("Past Events") attached after `page_1` on `views.view.location_page`, with the inverse filter
      (`field_event_date_end_value < now`), `DESC` sort, and a `some` pager capped at 5 items.
      `location_upcoming_events` (the separate block-display view) was confirmed orphaned, not just
      possibly redundant: its block placements (both `apc_brown` and `olivero`) had a visibility rule
      targeting `/taxonomy/term/*`, but `rabbit_hole.behavior_settings.taxonomy_term.locations.yml`
      302-redirects that path to `/locations/[term:tid]` before any block region renders — the same
      fate as `views.view.location_reference`. Deleted the view; both block placements cascade-deleted
      automatically as dependents.
      **The `distinct` concern turned out to be a red herring — tested and confirmed, not assumed.**
      A 5-instance recurring event was verified to produce 5 separate rows on this page (each a real,
      individually-matching Smart Date delta). Neither `distinct: true` nor Views aggregation
      (`group_by` + `MIN()`/`MAX()`) fixes this cleanly: aggregating a composite field like Smart Date
      (`value`/`end_value`/`duration`/`rrule` stored together) per-column independently breaks the
      formatter (it rendered raw unformatted numbers instead of a date). **Deliberately not fixed** —
      decided a recurring series showing each instance separately is acceptable, normal calendar UX;
      no dedup code was added. `distinct` was left at its existing `false` on both the `default` and
      new `attachment_1` displays.
      **Also hit and worth remembering:** building a new Views display programmatically (not through
      Views UI) requires calling the display handler's `setOverride($section, FALSE)` for each
      section you intend to customize (`header`, `footer`, `filters`, `sorts`, `title`, `empty`) —
      Views' "same as Default" behavior is governed by a `display_options.defaults` flag per option,
      not by merely writing a value into the display's own `display_options` array. Hand-writing that
      `defaults` array directly and saving via the plain entity API silently failed to persist it;
      only the official `setOverride()` API worked. Also: Views' `title` option does **not** render as
      a visible on-page heading for attachment/block displays in this theme (`apc_brown`'s
      `views-view.html.twig` only prints `title` for the admin preview) — the existing "Upcoming
      Events" heading on this same view is a `header` text area (`<h2>Upcoming Events</h2>`), not the
      `title` option; the new "Past Events" heading was built the same way.
- [x] **B. Improve `/event-submitted`.** Done. Replaced the hand-rolled `buildSummary()` loop with a
      dedicated `submission_confirmation` node view mode
      (`core.entity_view_display.node.calendar_event.submission_confirmation.yml`) — `field_event_image`
      now appears (the original gap), plus `field_tags`. The controller still does **not** call the
      full node view builder (that would bring back node/contextual links pointing at a URL the
      submitter gets a 403 on) — it renders each of the view mode's configured field components
      individually, in weight order. Two non-obvious things baked into this:
      - `field_location` on this view mode uses `entity_reference_label` with `link: false`, not the
        `entity_reference_entity_view` "card" formatter used on the public view modes — a newly
        auto-created location term is unpublished too, so a linked card would 403 the person who just
        typed it.
      - `EntityDisplayBase::init()` always re-adds node base fields (`title`, `uid`, `created`) as
        visible components on every fresh `getComponents()` call, regardless of what's actually
        persisted in this view mode's config — discovered by testing against the running site, not by
        reading the YAML. The controller filters to `field_*` names plus `body` to exclude them.
      - `field_virtual`'s formatter setting `format_custom_false: ''` means a non-virtual event has
        nothing to print; the controller skips it outright when false rather than rendering an empty
        field wrapper.
      Session/freshness guards in `loadSubmittedNode()` and `no_cache: TRUE` on the route were left
      untouched, as required.
- [x] **C. Templates for event detail and location detail.** Done, built against the Claude Design
      comps in `assets/*.pdf`. One template each, not separate mobile/desktop templates — the comps
      are the same layout reflowing at a breakpoint, handled entirely in `css/components/detail-page.css`
      (stacks below `62.5rem`, sidebar grid above).
      - `node--calendar-event--full.html.twig` — badges (`field_tags`), title, date/time, an "Add to
        calendar" Google Calendar link (`_apc_brown_google_calendar_url()` — no ICS service exists in
        this codebase, so this is a plain prefilled URL, no new dependency), a single "Get directions"
        Google Maps link, an image gallery, and sidebar cards.
      - **The location page's whole architecture changed**, not just a template add. It used to be a
        Views page (`location_page`) that Rabbit Hole redirected `/taxonomy/term/%` to. That's gone —
        `rabbit_hole.behavior_settings.taxonomy_term.locations.yml` now uses `display_page` (normal
        entity render) instead of `page_redirect`, and a new `pathauto.pattern.locations` pattern
        (`/locations/[term:name]`) gives terms their own alias so the URL keeps working. `location_page`
        lost its `page_1`/`attachment_1` displays (the path they lived at is now the term's own alias —
        keeping them would have meant two routes competing for the same path) and gained two **block**
        displays instead, `block_upcoming` and `block_past`, embedded directly in
        `taxonomy-term--locations--full.html.twig` via
        `Views::getView('location_page')->buildRenderable(...)` in `apc_brown_preprocess_taxonomy_term()`.
      - **Non-obvious, found by testing against the running site, not by reading the YAML:** disabling
        the redirect didn't hand rendering to the plain entity view builder — it revealed
        `views.view.taxonomy_term`, Drupal's optional default "Taxonomy term" view. It was `status: true`
        this whole time, silently masked because it registers its own route at the literal path
        `taxonomy/term/%`, which Views intentionally lets take priority over the plain entity route —
        Rabbit Hole's redirect ran first and nobody ever saw it. It was never an intentional part of this
        site (would apply to every vocabulary, `tags` included) and is now disabled.
      - **Also non-obvious:** `taxonomy_theme_suggestions_taxonomy_term()` in core only adds
        `taxonomy_term__BUNDLE` and `taxonomy_term__ID` suggestions — unlike nodes, there is no free
        `taxonomy_term__BUNDLE__VIEWMODE` suggestion, so a `taxonomy-term--locations--full.html.twig`
        file is silently never picked up on its own. Added
        `apc_brown_theme_suggestions_taxonomy_term_alter()` to add it.
      - New `field_tags` field added to the `locations` vocabulary (targeting the same `tags`
        vocabulary events use) for the amenity pills ("Wheelchair accessible", "Free parking") the
        comps show — there was no backing field for these before.
      - New `taxonomy_term.location_reference` view mode (name + address only) for the event page's
        compact "Location" sidebar card — reusing the existing `card` formatter there rendered a full
        embedded card (map, image, full address) that was never right for a sidebar.
      - **Known gap, not built:** the comp's "Organizer" sidebar card on the event page has no backing
        field (no `field_organizer` exists) and was left out rather than guessed at — needs a real
        decision (plain text vs. a reference) before it's added.
      - **Known simplification:** the embedded upcoming/past events lists on the location page render
        with the `location_page` view's own default field-row markup, not bespoke `.apc-event-card`
        styling — functionally correct and reasonably readable, just not pixel-matched to the comp's
        card treatment.
      - Gallery click-to-swap (event and location pages both): `apc_brown/js/gallery.js`, plain JS using
        `<button>` thumbnails (free keyboard support) that swap the hero `<img>`/`<source>` via data
        attributes — no framework, no Views/render-array involvement for the interactive part.
      - **Fixed after initial build, from user feedback:**
        - The event page's "Get directions" was a single Google-only link
          (`apc_calendar_get_directions_url()`); changed to the same two-link OSM+Google block
          (`apc_calendar_build_directions()`) the location page uses, for consistency.
        - The location page's map was missing entirely — `field_geofield` had been removed from
          `taxonomy_term.locations.default`'s components on the assumption it was "only used
          internally" for geocoding/directions. It wasn't; `card`'s own `leaflet_formatter_default`
          formatter was the map the comp's "Map" placeholder was standing in for. Restored with the
          same formatter settings as `card`, placed side by side with the gallery
          (`.apc-detail__media`, a two-column grid above `62.5rem`).
        - An anonymous visitor viewing a **published** event whose referenced location term is still
          **unpublished** (a real case — an event can be approved before its newly-typed location is)
          saw a "Location" sidebar card with a visible label but a blank value: `entity_reference_label`
          correctly access-checks the referenced term per-item and silently renders nothing, but
          `{% if content.field_location %}` in the template still evaluated truthy (the render array
          exists, it's just empty), so the broken-looking blank card wasn't caught by that guard. Now
          shows "Pending review" instead — computed by checking `$term->isPublished()` directly in
          `apc_brown_preprocess_node()` (reading a loaded entity's own property isn't subject to the
          same access check formatter rendering is), gated on `\Drupal::currentUser()->isAnonymous()`
          so a manager or admin still sees the real venue name and link. Deliberately shows the literal
          word "Pending review", not the unapproved venue's actual name.
      - **A second round of fixes, from a closer look at the live pages:**
        - Both detail pages showed the title twice — the theme's generic "Page title" block
          (`apc_brown_page_title`, placed in `content_above` site-wide) stacked on top of each
          template's own styled `<h1>`. That block already excluded the `/calendar` listing page;
          added `/calendar/*` and `/locations/*` to its `request_path` visibility so it's hidden on
          every individual event/location page too, site-wide, with no template code needed.
        - Location page amenity badges (`field_tags`) moved from just under the title to after "About
          this location" — matches where the design comp actually places them.
        - **The map settings restored earlier for the location page were wrong** — an abbreviated
          hand-typed settings array, missing `disable_wheel` among others, so scroll-wheel zoom was
          silently enabled when it shouldn't have been. Re-fixed by copying `card`'s `field_geofield`
          component **verbatim** (`$card->getComponent('field_geofield')`, not retyped) onto both
          `taxonomy_term.locations.default` and the event page's `location_reference` view mode, so
          both pages now match `card`'s exact settings, including `disable_wheel: true` and
          `map_position.zoom: 15`.
        - **The event page's map was gone too**, and for the same root cause as the "Get directions"
          regression: `field_location` used to render via `entity_reference_entity_view` +
          `card` (which includes the Leaflet map), and swapping it to the slimmer `location_reference`
          view mode for the sidebar dropped the map along with the embedded photo/full address it was
          also trying to shed. Fix was config-only — add `field_geofield` (with `card`'s exact
          settings) as a component of `location_reference` — no template change needed, since
          `content.field_location` already renders the whole embedded view mode.
      - **Added `focal_point` module** (`drupal/focal_point:^2.1`, pulls in `drupal/crop`) after a
        portrait-orientation event photo (2268×4032, a vertical phone shot) got center-cropped into
        the landscape hero box and lost the subject's head — `gallery_hero_mobile`/`_desktop`/`_thumb`
        were plain `image_scale_and_crop` with a `center-center` anchor, fine for landscape/square
        photos but not portrait ones. All three now use `focal_point_scale_and_crop` instead.
        - `field_media_image` on the `Image` media type's form display now uses the `image_focal_point`
          widget (was plain `image_image`) — whoever uploads a photo gets a crosshair to click the
          actual subject. This applies to **anonymous submitters too**, since they upload through the
          same Media Library "Add media" dialog. Decided deliberately, after weighing hiding it for
          anonymous users the way the body summary/recurrence UI already are — the crosshair has no
          built-in explanation of what it does, so a clear field description was added instead of
          hiding it: "After uploading, click on the photo to mark its most important part…".
        - **Two separate "sane default" settings, both changed from the module's stock `50,50`
          (dead center) to `50,25` (top-center-ish)** — matters because most portrait photos frame
          the subject in the upper portion, and because someone will inevitably skip the crosshair:
          - The widget's own `default_focal_point` setting (`image_focal_point` on `field_media_image`)
            — where the crosshair starts before anyone touches it.
          - `focal_point.settings.default_value` (a **site-wide** setting, unrelated to the widget
            setting above despite the similar name) — this is what a fresh `Crop` entity uses when one
            doesn't exist yet, per `focal_point_entity_update()` in `focal_point.module`. It's what
            actually governs pre-existing images that predate this module and have never been opened
            in the widget, and — easy to miss — it's *not* automatically kept in sync with the widget
            default, so both had to be set to avoid one silently reverting to dead-center.
        - Existing images don't get a focal point retroactively just from installing this — a `Crop`
          entity is only created the next time that specific media entity is saved (openly resaving in
          the UI is enough; no need to touch the crosshair). Confirmed by resaving the media entity
          behind the head-clipping photo: `Crop` entity created at `(1134, 1008)` on a 2268×4032
          image — exactly 50%/25%, matching the new site-wide default — and the regenerated
          `gallery_hero_mobile` derivative showed the full head and face.
      - **Third round: a full redesign of `event_detail.pdf`** (desktop only — the mobile comp wasn't
        updated alongside it; a naive responsive stack was accepted as good-enough for now, real
        mobile polish is follow-up work once that comp exists). Single column, no sidebar, replacing
        the two-column grid entirely:
        - "Get directions" dropped from the top actions row; the two-link OSM+Google block moved into
          a new **Location card** embedded in the main content flow, which also gained the location's
          own photo gallery (`field_location_image`, reusing `_apc_brown_build_gallery()`) opening in
          a **true modal lightbox** (`apc_brown/lightbox` — new library, `js/lightbox.js` +
          `css/components/lightbox.css`; not the existing hero-swap `apc_brown/gallery` pattern, a
          deliberately different interaction per this decision) and a "View location page" link.
          `location_reference` (the view mode driving this card) gained a `directions` component
          alongside its existing address/map, so `content.field_location` alone now renders the whole
          card's address + map + directions — no separate `apc_calendar_build_directions()` call
          needed in the node preprocess any more.
        - Amenity badges (`field_tags`) moved from the top to the bottom, mirroring the same move
          already made on the location page.
        - Virtual events: always show "Online only" in the actions row, plus the event URL if one was
          given — a deliberate change from the previous either/or framing.
        - New closing CTA ("Have an event of your own? / Submit your event", linking to
          `/node/add/calendar_event`) — kept directly in this template rather than built as a
          reusable block, since only this one comp currently calls for it.
        - `_apc_brown_build_gallery()` gained a `full` key (the original, uncropped image URL) for the
          lightbox — deliberately not a cropped style, since a lightbox has no fixed box to fill.
        - The gallery's "thumbnails beside the hero at desktop" rule was scoped from bare `.apc-gallery`
          to `.apc-detail__media .apc-gallery`, since the two pages now disagree: the event page always
          keeps thumbnails below the hero (matching the new comp), while the location page (whose
          gallery sits inside `.apc-detail__media` next to the map) keeps the side-by-side desktop
          layout unchanged.
        - **Two bugs found only by testing in the browser, both instances of the same root cause
          hit earlier in this file for `location_pending`:** a Twig truthiness check on a *render
          array* (`{% if content.field_location %}`) is not the same as checking whether the
          *field* has a value — Drupal still builds a render array for a configured, empty field
          component. This time it showed up as an empty "LOCATION" card with no content on every
          virtual event. Fixed by checking the field directly instead:
          `{% elseif not node.field_location.isEmpty %}`.
        - **A CSS specificity trap**: `field_tags` on a *node* renders through Olivero's own
          do-not-edit `field--node--field-tags.html.twig` (different classes —
          `.field--tags__item`, not `.field__item` — from the plain `field.html.twig` a
          *taxonomy_term*'s `field_tags` uses), with its own comma-separated-link styling in
          `tags.css`. A first attempt to override its auto-inserted comma
          (`.field--tags__item::after { content: none; }`) silently didn't work: Olivero's own rule
          targets `.field--tags__item:nth-last-child(n + 2)::after`, and the added pseudo-class
          selector out-specifies a plain-class one regardless of stylesheet load order. Had to match
          that same selector shape to win.
- [x] **D. Responsive images.** Done, folded into item C rather than done separately, since both
      needed the same hero image markup. Enabled `responsive_image`; new `gallery_hero_mobile` /
      `gallery_hero_desktop` / `gallery_thumb` image styles (scale-and-crop, well under the `2000x2000`
      upload cap) and a `gallery_hero` responsive image style mapped to the `apc_brown.lg` breakpoint.
      Used directly in `_apc_brown_build_gallery()` (in `apc_brown.theme`) rather than through the
      Field UI formatter system — the interactive gallery needs precomputed mobile+desktop URLs on
      every thumbnail for the swap JS, which a standard responsive-image field formatter has no way to
      expose.

### Group 3 — Editorial workflow and access

- [x] **E. Contributor and manager roles.** Done. `event_contributor` (create own events/locations,
      `publish calendar_event content immediately` + `bypass location approval`) and `event_manager`
      (edit/delete any event, taxonomy administration via `taxonomy_manager`/`term_merge`) both exist
      with a real permission matrix — see `apc_calendar.permissions.yml`.
      `apc_calendar_taxonomy_term_presave()` was revisited as planned: it now gates on the
      `bypass location approval` permission rather than `!isAnonymous()`, so a future low-trust
      authenticated role doesn't silently inherit instant-publish. `field_term_author` (on the
      `locations` vocabulary) was added alongside this so pending locations show who submitted them
      without needing full revisions.
- [x] **F. One-click publish of event + its location.** Done.
      `Plugin/Action/PublishEventAndLocation.php` publishes the node and, if its referenced location
      term is still unpublished, publishes that too — with a status message and a log entry so an
      admin is never surprised by a venue going live. Wired into `pending_events`'s
      `selected_actions`. Access is checked via ordinary entity update access rather than core's
      publish action (which requires `administer nodes` for the `status` field) so `event_manager`
      can use it without that broader permission.

### Group 4 — Designed, written up separately

- [x] **H. Import events from external iCal calendars.** Built and verified locally (2026-09-03);
      full record, including several real bugs found only by running a live import, in
      `event-import-task.md`. First source is the Forward TX Google Calendar (permission confirmed
      by Wendy, its author); the design is multi-source from the start — one `ical_event_import`
      feed type (parser: Ical, shared across any future iCal/Google source), one feed per calendar,
      an `event_sources` vocabulary with `field_source_url` for credited attribution. Imports into
      `calendar_event` unpublished (`field_import_state`: pending/accepted/rejected) and are curated
      via the new `/imported-events` view — *not* a staging content type. **The one thing to know
      before touching it:** deleting a rejected import causes it to be re-imported forever, because
      the dedupe state lives in `feeds_item` on the node. Rejection is a flag
      (`apc_calendar_reject_imported_event`, a VBO action), never a delete. Built on item F's publish
      action — `apc_calendar_accept_imported_event` extends `PublishEventAndLocation` and additionally
      marks `field_import_state = accepted`.
      **Real bugs found only by running the first live import (not visible from reading the feed or
      module source alone) — full detail in event-import-task.md's "Bugs found only by running a
      real import":** the feed-field mapping source works as designed, but needs `reference_by: tid`
      rather than the default `name`; `apc_calendar_node_presave()`'s auto-publish-on-permission
      check (built for the human-submission form) also fired during an admin-triggered import,
      publishing every imported node immediately — fixed by skipping that branch whenever
      `feeds_item` is non-empty; `feeds_ical` hardcodes UTC as the timezone for bare `VALUE=DATE`
      all-day entries, shifting them to the previous evening on display — fixed with a narrow,
      DST-safe presave correction rather than patching the contrib module; Google's DESCRIPTION HTML
      needs the body mapping's filter format set to `basic_html`, not the default `plain_text`.
      **Not yet done:** production deployment — everything above was built and verified against the
      local DDEV site only.
- [ ] **I. "Suggest tags" button for `calendar_event`.** Full design in `auto-tag-task.md`. Status:
      designed, not started. A curated keyword map (`apc_calendar.tag_map` config) suggests existing
      `tags` terms via an AJAX "Suggest tags" button below `field_tags`, all checked by default —
      cutting near-duplicate tag fragmentation without gating free-typed tags the way `locations` is
      gated (see `Event Calendar Plan.md` §3e). Deliberately **on-request, not automatic on save** —
      the doc's "Rejected approaches" section records an earlier automatic-tagging design and the
      substantial JS/flag machinery it required just to stay safe against a user disagreeing with it.
      **The one thing to know before touching it:** step 1 of the doc's Sequence is to smoke-test a
      bare AJAX button's full-form rebuild against Smart Date, Media Library, and the focal-point
      widget on the running site before building anything else — everything else in the design depends
      on that rebuild being safe. Item H's importer reuses the `TagSuggester` service built here (see
      that doc's own "Collisions" section), so this task's service should exist before wiring tags into
      H's import path.
- [x] **J. Focal point widget's crosshair never appeared in the Media Library "Add media" dialog.**
      Done — fixed for both `community_photo` and `calendar_event` (both fields share the same
      `image` media bundle and widget config). Three stacked bugs, the last one found by searching
      the focal_point issue queue instead of continuing to guess from the running site:
      1. `FocalPointImageWidget::process()` (`focal_point` 2.1.2) special-cases Media Library
         rendering with a form-id check that dropzonejs's renamed form
         (`media_library_add_form_dropzonejs`) never matches, so focal_point's own
         `focal_point_media_library_image_widget` theme override never engages.
      2. That theme hook is also never registered by `focal_point.module`'s own `hook_theme()` —
         fixed in `apc_calendar_theme()` (`'base hook' => 'image_widget'`, reusing core's
         `template_preprocess_image_widget()`).
      3. **The actual mechanism that makes the crosshair visible turned out to be unrelated to #1/#2
         and lives entirely in `focal_point_form_media_library_add_form_upload_alter()`
         (`focal_point.module`).** That `hook_form_FORM_ID_alter()` adds a `#process` callback,
         `_focal_point_replace_media_library_preview()`, which copies the field widget's own preview
         (indicator + thumbnail — normally hidden by Media Library behind `#access = FALSE` in favor
         of Media Library's *own* static preview) into Media Library's real preview slot at
         `['media', $delta, 'preview', 'thumbnail']`. That hook is keyed to the exact form ID
         `media_library_add_form_upload` — dropzonejs's pre-rename form ID — so it, and the
         `#process` callback it registers, never ran either. This is why fixing #1 and #2 alone
         (verified live) still left the crosshair invisible and the plain thumbnail missing too: the
         render array built by `process()` was fully correct every time, but nothing ever relocated
         it into a slot Media Library would actually display.
      **This exact gap is a known, already-fixed-upstream bug:**
      [`focal_point` issue #3344369, "Compatibility with DropzoneJS"](https://www.drupal.org/project/focal_point/issues/3344369) —
      committed to the 2.x branch 2025-02-27, not yet shipped in a tagged release as of 2.1.2 (the
      version this site runs). The upstream fix adds a new
      `focal_point_form_media_library_add_form_dropzonejs_alter()` hook that just calls the existing
      `..._upload_alter()` logic for the renamed form id. **Implemented that exact hook in
      `apc_calendar.module` instead of waiting for a release or patching the contrib module**, so it
      survives `composer update` regardless of when focal_point tags one — delete it once an
      installed release includes the fix.
      **Verified live (2026-09-07):** uploading through the real dropzonejs dialog now shows the
      crosshair at the correct default position (confirmed via DOM inspection — `.focal-point-
      indicator` present and correctly positioned for the `50,25` default) and dragging/clicking it
      updates the hidden focal-point field (confirmed the value changed after clicking elsewhere on
      the image). No new watchdog errors from any of this. This closes the anonymous-submitter gap
      too — no longer stuck at the sane default with no way to adjust it, and no longer needs the
      admin-only `/media/{id}/edit` workaround (still there, still useful for post-hoc curation).

### Group 5 — Needs a decision before any implementation

- [x] **G. Virtual / online-only events.** Done. `field_virtual` (boolean, default off) plus an
      optional `field_event_url` (link, external URLs only) were added to `calendar_event`. Checking
      the box hides `field_location` client-side via `#states`, but the actual enforcement is
      server-side: `apc_calendar_node_presave()` clears `field_location` whenever `field_virtual` is
      TRUE, and a validate handler added in
      `apc_calendar_form_node_calendar_event_form_alter()` requires `field_location` when it is
      FALSE. **That validation is a form validate handler, not an entity-level constraint** — it only
      runs for submissions through the node-add/edit form. Anything that creates or saves a
      `calendar_event` another way bypasses it entirely; see `event-import-task.md`, where Feeds does
      exactly that. Item H's importer will need its own answer for this (e.g. default imported events
      to non-virtual, or add an equivalent check in the import pipeline) rather than assuming this
      validation covers it.
      The ripple effects this bullet originally worried about **do not apply, and no guards were
      added for them.** Both the geocoder and `apc_calendar_build_directions()` are reached only from
      `apc_calendar_taxonomy_term_view()` on the location *term* — never from the node — so a virtual
      event, which has no location term, never touches either path. Don't re-add guards there later
      on the assumption they're needed.

### Group 6 — Events structured data, cost field, front-page flag (done 2026-10-12, local only — not yet deployed)

Triggered by Google Search Console's "Events structured data" email (non-critical: missing
`performer`, `eventStatus`, `offers`; only 1 item was flagged, 0 invalid). The Event JSON-LD is the
`metatag.metatag_defaults.node__calendar_event` config (schema_metatag), fed by the custom tokens in
`SeoTokens.php` / `apc_calendar_token_info()`.

- [x] **`eventStatus`** — static `https://schema.org/EventScheduled` in that metatag default. Nothing on
      the site tracks cancellation, so every event is "scheduled".
- [x] **`offers` via a cost field.** `field_charge` (boolean, "There is a charge for this event") and
      `field_price` (decimal, USD, shown only when charge is checked via `#states`). Emits an
      `Offer` (url, price, priceCurrency) from tokens `apc-seo-offer-price` / `-url` / `-currency`.
      **The one thing to know before touching it: `field_charge` deliberately has NO default value.**
      A boolean can't otherwise tell "free" from "nobody answered", and a wrong price in structured data
      is a Google policy problem. Only the form stores an explicit 0 (= free → Offer with price `0.00`).
      Legacy events and Feeds imports never saw the form, so the field stays NULL → no Offer, no cost
      line on the page. To mark an old/imported event free, save it once with the box unchecked.
      Rules baked in: `apc_calendar_validate_event_price()` requires a price when charge is checked;
      `apc_calendar_node_presave()` clears the price when charge is explicitly unchecked (the form only
      hides it client-side). Page display: "Free event" / "Tickets from $X" in
      `node--calendar-event--full.html.twig`.
      Two traps found by testing: (1) **free is emitted as `"0.00"`, not `"0"`** — schema_metatag's
      `arrayTrim()` drops anything `empty()` accepts and `empty("0")` is TRUE, so a literal `"0"` price
      silently vanished; (2) an Offer with only url + currency (no price) would still render, so the url
      and currency tokens also return '' when there is no price, letting the whole Offer be trimmed.
- [x] **`performer` deliberately not added.** No performer data exists; mapping `field_organizer` onto it
      was rejected as a loose fit. It stays as a non-critical suggestion.
- [ ] **After deploy:** edit+save the flagged event with its cost set, then "Validate fix" in Search
      Console. The `offers` warning only clears for events saved through the form again.
- [x] **Testing note for the cost form:** in a *programmatic* `FormState`, `['value' => 0]` on a checkbox
      still counts as checked (key presence = checked). Represent "unchecked" by omitting the key, as a
      real POST does, or the test falsely reports `charge=1`.

**Event `location` in the structured data (done 2026-10-13, local only — not yet deployed):**
- **In-person events with no venue** publish a city-level place — name "Austin, TX", city Austin, state TX,
  country US — and the event page shows a matching "Location: Austin, TX" card (the `elseif` after the
  Location card in `node--calendar-event--full.html.twig`), so the markup never claims anything a visitor
  can't see. Done by the `apc-seo-location-name` / `-address-locality` / `-address-region` /
  `-address-country` tokens (`SeoTokens::locationPart()`). A venue that exists but has no address is
  deliberately **not** given a guessed city. Checked with Google's Rich Results Test: valid Event.
  The importer does **not** publish events itself (imports land unpublished and a person clicks Accept),
  but nothing stops Accept on a location-less event — an optional Accept guard was discussed, not built.
- **Online-only events get no Google event rich result, and nothing we can honestly do changes that.**
  Verified in the real Rich Results Test (URL and Code tab, future dates): `OnlineEventAttendanceMode`
  → "No items detected" (with `VirtualLocation` or a `Place`); without the attendance mode the same
  markup is recognised but rejected, *Invalid object type for field "location"*. The `VirtualLocation`
  markup stays (valid schema.org, harmless); don't "fix" it by faking an in-person place.
- **Comma bug, fixed:** schema_metatag splits nested values on Metatag's separator, which was the default
  comma, so a venue named "Carver Branch, Austin Public Library" (and any organizer "Last, First") was
  published as a two-item *array* for `name`. `metatag.settings:separator` is now `¦`, a character nobody
  types, which fixes every field at once (nothing we publish relies on comma-splitting). Prod's two
  library-branch venues are affected until this deploys.
- [ ] **Title-based meta description for photos without a caption.** As of 2026-10-13, 16 of the sitemap's
      237 pages that are `community_photo` nodes with no `field_caption` all carry the site-wide fallback
      description ("Austin's community calendar of progressive, peace, justice…"), identical to each other
      and to the 7 listing pages (the listing pages are fine; the photos are not). `SeoTokens::nodeDescription()`
      falls back to `globalTag('description')` when a node has neither body nor caption. For
      `community_photo`, build a sentence from the node's title instead (e.g. a photo-gallery line naming
      the photo) so each page has its own description. Don't put the submitter's name in it —
      `field_credit_publicly` controls whether credit is shown at all. Not built; discussed 2026-10-13.

**"Promoted to front page" is now off by default for every content type** (it was on for events, blog
entries and community photos). It is **used**, but only by two things:
- `FrontPageController` (`/home`): the large *featured event* is the soonest upcoming event with
  `promote = 1`, falling back to the soonest event overall. The "Coming up" strip ignores the flag. So
  promote is now an editor's pick; prod events were bulk-unpromoted except one on 2026-10-12.
- The `frontpage` view (`/node`, `/rss.xml`) used to filter on it. **It now filters on content type
  (blog entry + community photo) instead** — events are deliberately excluded (the feed sorts by
  created date, which is meaningless for an event). `/rss.xml` is linked from `/home` (feed icon).

**The unused `article` content type was deleted** (zero nodes locally — **verify prod has none before
`cim`**: `ddev drush @apc.prod sqlq "select count(*) from node_field_data where type='article'"`).
Deleting it cascaded away `field.storage.node.comment` too (only Article had a comment field). The
remaining types: blog_entry, calendar_event, community_photo, my_work, page.

**`/admin/content` now uses Views Bulk Operations** (`views_bulk_operations_bulk_form`, same as
`pending_events`) instead of core's `node_bulk_form`, which can only act on the current page. Gives
"Select / deselect all results (all pages)", batched 10 at a time. Actions kept: publish, unpublish,
promote, demote, sticky, not sticky, save, update URL alias, delete. The event-specific actions
(publish event + location, accept/reject import, apply photo category) stay on their own views.
Note VBO remembers the selection across pages **and reloads** — clear it before submitting an action.

### Group 7 — `/calendar` performance (investigated 2026-10-14; deployed and verified on prod 2026-10-15)

`/calendar` was the slowest page on the site by a wide margin: on prod a cold render (page-cache miss)
took **5.6–7.5 s** against 0.1–0.5 s for `/home`, `/locations` etc. Cached it was 0.16–0.33 s, so the cost
was paid by whoever visited first after the hourly expiry, a node save (`node_list` is invalidated by
*every* node save, including unpublished anonymous submissions and Feeds imports) or a `drush cr`.

**Prod baseline, 2026-10-14 (before any change)** — compare against this after deploying. Cold = a
unique `?cb=<random>` query string (the page cache keys on the full URL), TTFB:
`/calendar` cold 5.6–7.5 s (first request after a `drush cr`: 7.45 s) · cached 0.16–0.33 s ·
`/home` cold 0.13–0.55 s · HTML 998 KB raw / 29 KB gzipped · **1,229 events embedded**.
Local, same change: cold 1.5–2.0 s → 0.19–0.51 s, HTML 565 KB → 113 KB, 693 → 81 events.

**Prod after deploying, 2026-10-15** (same method): `/calendar` cold **1.0–1.35 s** (was 5.6–7.5 s) · cached
0.10–0.23 s · `/home` cold 0.12–0.27 s · `/calendar/upcoming` incl. tag/date filters 0.28–0.36 s ·
HTML **178 KB** raw / 20 KB gzipped (was 998 / 29) · **155 events, 0 malformed** (was 1,229). A
category-filtered `/calendar` (Protest) cold: 0.8–1.7 s, 58 events. Anonymous HTTP sweep of prod (251
pages, 645 links): no server errors, only the known legacy 404s (plus Cloudflare's `/cdn-cgi/l/email-protection`
link, which isn't ours).

- [x] **Dedupe (the real fix).** `apc_calendar_query_views_calendar_alter()` in `apc_calendar.module`
      forces `DISTINCT` on the calendar view's query. **The one thing to know:** the view already had
      `distinct: true`, but Views only honours it when the query selects a column besides the base
      field — every field here is an entity-field handler that adds none — so it silently did nothing
      and the view returned one row per matching *date value*. `fullcalendar_view`'s preprocess
      (`FullcalendarViewPreprocess.php`) then emits **every** date value of each row's node, so a
      recurring event with N dates was emitted N times per row (quadratic). Of the 693 events locally
      only 81 were real: the other 612 were malformed all-day entries whose `start` was a raw epoch
      string (`"1788267600"`), which FullCalendar can't parse. All 81 real events are identical
      before and after (compared by node + start), and the grid, recurring series and click-popup all
      work in a real browser. Applies to both `page_1` and `page_manage` (same view id).
      Don't try Views aggregation (`group_by`) instead — it breaks Smart Date's composite value.
      **Side effect of deduping, and the patch that fixes it** (`patches/fullcalendar_view-row-index-is-a-result-index.patch`):
      `FullcalendarViewPreprocess` sets `$view->row_index` to a *date delta* for the start field, but
      Views treats `row_index` as an index into `$view->result` (`EntityField::prepareItemsByDelta()`
      reads `result[row_index]` because `field_event_date` has `delta_limit: 1`, which is deliberate —
      it fixed the manage view's OOM, see `EventPopupProcessor`). With the old 77-row result every delta
      index happened to exist; after dedupe a filtered render (e.g. 4 rows, a weekly series of 17 dates)
      logged ~26 `Undefined array key N` PHP warnings **per render** — dblog spam on every use of the
      category filter. The patch passes `$row->index` for every field (nothing reads a delta back out of
      it). Verified: 0 warnings for `/calendar`, `/calendar?field_tags_target_id=…` and the drush render,
      where the unpatched dedupe gave 26. Registered in `composer.json` (+ `patches.lock.json`;
      `composer.lock` only got a new `content-hash` from `composer update --lock`).
      **Deploy check:** `contrib/` is gitignored, so prod only gets the patch via composer. After
      `composer install --no-dev`, confirm
      `grep -n "view->row_index = " web/modules/contrib/fullcalendar_view/src/FullcalendarViewPreprocess.php`
      shows `$row->index` on the second line (≈232); if not, `composer patches-repatch`. Without the patch
      the dedupe still works but filtered renders log warnings. **This happened on the 2026-10-15
      deploy:** the patch file, `composer.json` and `patches.lock.json` were all on prod but the module was
      unpatched until `composer patches-repatch` was run; afterwards a filtered render logged 0 warnings.
- [x] **Re-warm after a save** (`CalendarRewarmTracker` + `EventSubscriber/CalendarRewarmSubscriber`).
      The tracker is a `cache_tags_invalidator` (no constructor dependencies on purpose — those
      services are built under the cache layer) that flags `node_list`, `taxonomy_term_list` or
      `config:views.view.calendar` being invalidated. On `kernel.terminate` the subscriber then does an
      anonymous GET of `/calendar`, so the *saving* request pays for the rebuild, not a visitor. One
      warm per request (a bulk approve or an import batch = one), a 60 s lock so overlapping warms
      don't stack, failures logged as warnings and swallowed. The URL is built from the current
      request's host, so each environment warms itself. **Off under DDEV** (`IS_DDEV_PROJECT`); force
      with `$settings['apc_calendar_rewarm'] = TRUE;`. **Skipped on the command line**
      (`PHP_SAPI === 'cli'`). Drush *does* dispatch `kernel.terminate` after some commands (seen after a
      `cim` that installed/uninstalled modules), but with no `uri` configured the URL comes out as
      `http://default/calendar` and the warm fails with "Could not resolve host: default". Before the
      CLI check (2026-12-09) that showed up as a warning after `cim` on dev.
      Does it slow saving? Shouldn't: prod runs LiteSpeed (`lsphp`), and Symfony's `Response::send()`
      calls `litespeed_finish_request()`, so the response is flushed before terminate work runs (same
      mechanism `IndexNowOnPublishSubscriber` already relies on). **Verified on prod 2026-10-15** by
      saving an event through the admin UI: the cached `/calendar` was rebuilt 1–2 s after the save (its
      `Last-Modified` header moved to the save second, and it was a `HIT` immediately after, well clear
      of any cron warm). A second save, posted with `fetch()`, got its redirect back in **331 ms** while the
      calendar's `Last-Modified` moved ~1 s *later* — i.e. the response left before the re-warm finished,
      so saves are not slowed. (Tip for repeating it: `last-modified` on a `HEAD /calendar` shows when the
      page-cache entry was built.)
- [x] **Cron warm (the safety net, outside the repo) — in place on prod, 2026-10-15.** The crontab has
      `*/15 * * * * curl -s -o /dev/null --max-time 30 https://www.austinprogressivecalendar.com/calendar`
      (every **15** minutes, not 10 — fine, it just bounds the cold window at 15 min), next to the existing
      `0,30 * * * *` Drupal cron line (now `drush cron`, see below). Re-warm doesn't cover the hourly max-age expiry or
      `drush cr`; this does. Recommended entry, every 5–10 minutes:
      `curl -s -o /dev/null --max-time 30 https://www.austinprogressivecalendar.com/calendar`
      It must be the exact public URL with no query string and no cookies. A cache *hit* does not
      extend an entry's expiry, so warming every 30 min would still leave up to a 30-minute cold window
      after each expiry — the interval is the worst-case exposure, not the cache lifetime. A hit costs
      ~0.2 s, so frequent is cheap.
- **Drupal cron runs from the crontab via Drush, and `automated_cron` is uninstalled (2026-12-08).**
  Prod's crontab line is `0,30 * * * * cd ~/public_html/d9 && vendor/bin/drush cron --quiet`. It used to
  be a `wget` of the `/cron/<key>` URL through Cloudflare. A run takes about 2 minutes (`system_cron`
  ~50 s, `search` ~20 s, `simple_sitemap`/`update` ~12 s each), and a few runs a day were cut off by a
  web timeout during queue processing. Each logged `2014 Cannot execute queries while other unbuffered
  queries are active` from `_drupal_shutdown_function()` → `DatabaseLockBackend::releaseAll()` at :02 or
  :32, with no "Cron run completed." in dblog. Drush has no web timeout. `automated_cron` (interval
  10800) never fired with a 30-minute crontab, and as a fallback it would run cron inside a visitor's
  request, the setup that was failing, so it was removed. Downsides: if the crontab breaks, cron stops
  completely, so check "Cron last run" on `/admin/reports/status` now and then. The re-warm subscriber
  skips the command line, so a Drush cron run doesn't re-warm `/calendar` (the 15-minute `curl` covers that). `--quiet`
  plus `MAILTO=""` hide Drush errors; to debug, append `>> ~/cron.log 2>&1` to the line.
- [x] **After deploy (done 2026-10-15; see the prod numbers above):** re-measure with the baseline above;
      time an event save; check `/calendar` returns `x-drupal-cache: HIT` right after a save. Cold is now
      ~1.3 s, so a longer page `max-age`
      (suggested ~4 h, not the 1-day maximum) matters little. Longer values only cut hourly-expiry
      misses; tag invalidation already keeps content correct, and the same setting sets `Cache-Control`
      for browsers, so a day would let a visitor see a fixed or newly approved event up to a day late.
- **Cloudflare/Purge modules: deliberately not installed.** Cloudflare isn't caching HTML at all
  (`cf-cache-status: DYNAMIC`; Drupal's page cache is the only HTML cache), so they'd only help if we
  also added an edge Cache Rule. That has real costs on the free plan (per-location caches, 30 URLs per
  purge call, tag purging documented inconsistently, `Vary: Cookie,User-Agent` plus anonymous
  sessions on the forms) for a gain that mostly disappears once the cold render is fast. Revisit only
  if traffic grows or origin load becomes a problem; start with a short-TTL Cache Rule, no purge module.
- **Alternatives considered for the grid itself (not chosen):** Calendar View
  (`drupal/calendar_view`, server-rendered month grid, Smart Date aware, security-covered) would fetch
  only the displayed month and need no JS, but gives none of our click-popup, hover card
  (`event-hover.js` reads FullCalendar's in-memory event objects) or "+N more" handling for free; the
  popup route `/calendar/event/{node}/{delta}` would carry over with `use-ajax` links, the hover card
  would need rebuilding. Its own open issue ("Slow render time", #3491030) says it renders every row
  the view returns regardless of the displayed month; the documented fix is offset date filters
  relative to *now*, which means a fixed window and empty months beyond it. `fullcalendar_view` lists
  AJAX event loading as a *premium* (unreleased) feature.

**Mobile `/calendar` (built 2026-10-14, deployed 2026-10-15).** Below 768 px `fullcalendar_view`
swapped to `listYear` (`default_mobile_view` in `views.view.calendar`): a *calendar-year* list that
starts at the first event inside the view's "ends ≥ 1 month ago" window, so a phone landed on
**September 1** with past events first (on 2026-10-14, 27 of 53 date headings were already in the past —
≈3,700 px of scrolling before today), events after Dec 31 were hidden until you tapped ›, and the phone
still downloaded FullCalendar (~110 KB gzipped) plus the whole event payload.
- **Phones are now sent to `/calendar/upcoming`**, which already existed (`UpcomingEventsController`: 12
  cards per page, from now onward, popup cards, pager). `js/calendar-mobile-redirect.js`, attached in the
  `<head>` by `apc_brown_preprocess_views_view()` (library `calendar-mobile-redirect`, `header: true`),
  does `location.replace()` when `matchMedia('(max-width: 768px)')` matches — the same breakpoint as
  `fullcalendar_view`'s `mobile_width`. `?view=grid` skips it (narrow desktop window, testing). A
  category already chosen on `/calendar` (`?field_tags_target_id=12`) carries over as `?tag=12`.
  Crawlers and desktop are unaffected (it's client-side). **Don't** "fix" the leftover `listYear`
  setting — it's still what a narrow window sees with `?view=grid`.
- **Category filter on `/calendar/upcoming`:** plain GET `?tag=<term id>`; the dropdown auto-submits
  (`js/upcoming-filter.js`; the form's Apply button is the no-JS fallback) so every filtered page is a normal
  bookmarkable URL and the pager resets to page 1. Options are only tags with an upcoming occurrence,
  with **occurrence** counts (`EventCardBuilder::countUpcomingByTag()`), so the number beside a category
  always equals the cards it shows — *not* the same numbers as `/calendar`'s dropdown, which counts
  distinct events in a wider window (`_apc_calendar_calendar_tag_event_counts()`). An unknown or stale
  `?tag=` is ignored (shows everything). `findEvents()`/`countEvents()` gained a trailing `$tag_tid`
  argument, applied as an `IN` subquery so a doubly-tagged event can't duplicate cards. The page's
  cache varies on `url.query_args:tag`.
- **Date range + pager (2026-10-14, second pass; collapsed box + past dates 2026-10-15):** `?from=` /
  `?to=` (YYYY-MM-DD) via two native date pickers, applied with an always-visible **Apply** button (a
  half-typed date must not fire a request; the category dropdown still submits itself and carries the
  dates along). **Dates in the past are allowed on purpose** — visitors can go looking for older events.
  An explicit `from` is taken at its word and runs from that day's midnight (so picking today includes
  events already over); with no `from` it is still the upcoming list (from now), except a past-only `to`
  with no `from`, which reaches back to the first event on record. The h1 reads "Events" instead of
  "Upcoming events" whenever the range reaches before now. Dates are read in the visitor's/site
  timezone, anything unparsable is ignored, and a `to` earlier than `from` swaps them. Category counts
  follow the range (`countUpcomingByTag($lower, $upper)`). Verified against direct SQL: 20 Oct–5 Nov = 16
  occurrences (12 Protest), 1–30 Sep = 31, through 15 Sep = 10. A "Showing 13–24 of 36 events" line sits
  above the grid, with a "Clear filters" link whenever anything is applied.
  **The filters live in a collapsed `<details>` box** ("Filter by date or category"), shut by default so
  the list is the first thing on a phone. While shut, its heading says what is applied
  (`filter.description`, e.g. "Oct 20 – Nov 5 · Protest"), and the Clear link sits in the "Showing…" line
  so it works without opening the box. Not auto-opened after a submit.
  **Pager:** it was already Olivero's first/previous/numbers/next/last; what changed is `#quantity: 5`
  (default 9 numbers + 4 controls can't share a row on a phone) and phone CSS (≤31.24rem: items shrink
  to 2.25rem, 2rem under 21rem, first/last hidden) so it stays on **one row down to 320 px** — checked
  with a worst-case 5-number pager at 320 and 360 px. Pager links keep `from`/`to`/`tag`.
- **"Tiny dropdown font" — not a site bug.** The small text seen in Chrome was the *option list the
  browser pops open* for the category dropdown (macOS Chrome's native menu, in a small system font), not
  the dropdown itself: the select computes to 16 px at 320–412 px with no horizontal overflow, and
  Firefox's mobile emulation shows it fine. The popup is drawn by the OS/browser and can't be styled
  with CSS (`option { font-size }` is ignored there); on a real phone it's the platform's own picker.
  Left alone. The controls in the filter form still have an explicit 16 px font and 44 px height (also
  stops iOS zooming on focus) — harmless, keep.
- **"Month view →" link** next to the heading on `/calendar/upcoming` goes to `/calendar`; hidden by CSS
  at ≤768 px (phones never see a month grid).
- Verified in real Chrome (iframes at 412/768 px, the way `_readme/anonymous-site-sweep.md` does it):
  `/calendar` → `/calendar/upcoming`; tag carried over; `?view=grid` stays; the dropdown submits itself
  and keeps the selection; no horizontal scroll; counts match the cards (Protest: 23 → 12 + 11 over two
  pages). Phone-width browser sweep (anonymous, local, 412 px) later passed `/` (7,058 px tall),
  `/locations` (9,127 px) and `/locations/acc-highland` (2,662 px) with no issues — it needs one page
  per call and patience (each iframe load is slow; running several in one call timed out). On prod, the
  redirect, `?view=grid`, the collapsed filter box, past-range "Events" heading and 16 px controls were
  re-checked in Chrome at 412 px. A true 769 px boundary can't be checked in an iframe (its scrollbar
  eats ~4 px).
- Considered and not done: a custom FullCalendar list view with a fixed 60-day duration (starts at
  today) instead of the redirect — the module's UI can't configure custom views, and phones would still
  download the calendar library.

### Pre-launch (carried over from `Event Calendar Plan.md`)

- [x] Swap the Nominatim User-Agent/Referer off `apc3.ddev.site` to the production domain.
- [ ] Self-host the Caprasimo/Figtree fonts.
- [ ] Replace Olivero's inherited `screenshot.png`; crop `apc_logo.jpg` square.
- [ ] Seed 15–30 starter tags.
- [ ] Confirm asset-packagist is reachable from GreenGeeks before the first production
      `composer install`.
- [ ] **Update the "Climate Good News and Bad News" page** (node 39,
      `/climate-good-news-and-bad-news`; renamed from "Climate Crisis News" 2026-10-09). Currently a
      ~115-character landing page ("Select a month below to read more") that links to the two monthly
      pages `climate-news-may-2021` and `climate-news-june-2021` — nothing newer than June 2021, and thin
      enough to be a weak page for search. User will enlist Claude's help on the content/structure later;
      decide first whether it stays a hand-edited `page` or becomes a proper listing (e.g. a view or a
      dedicated content type) so new months don't need a new hand-made page each time.
- [ ] Delete smoke-test content (node 125, term 97).
- [ ] Force http → https for `www` (low priority). `http://www.austinprogressivecalendar.com/` still
      serves 200 over plain http; only the apex redirect (see
      [Apex → www redirect](#apex--www-redirect-lives-outside-this-repo)) upgrades to https. HSTS is
      already sent on the https side, so returning browsers upgrade themselves — this only affects
      first-time visitors, crawlers, and old http links. Preferred fix: Cloudflare → SSL/TLS → Edge
      Certificates → "Always Use HTTPS" (`www` is the only proxied host). Confirm SSL mode is
      "Full (strict)" first, and leave GreenGeeks' "Force HTTPS Redirect" off to avoid a loop. Verify
      with `curl -sI http://www.austinprogressivecalendar.com/` → expect a 301 to https.
- [ ] **Submit the sitemap to Google Search Console and Bing Webmaster Tools** (one-time, after the
      metatag/sitemap/IndexNow work deploys). URL: `https://www.austinprogressivecalendar.com/sitemap.xml`.
      Search Console → Sitemaps → add `sitemap.xml`. Bing Webmaster Tools → Sitemaps (or just import the
      site from Search Console). No periodic resubmission: crawlers re-fetch it on their own, it is
      advertised in `robots.txt`, and it regenerates on cron. Google does **not** support IndexNow, so it
      finds new events only through the sitemap; Bing and the other IndexNow engines are told the moment
      something is published (`IndexNowOnPublishSubscriber`). After deploying, also: confirm the next
      approved event updates `\Drupal::state()->get('simple_sitemap_engines.index_now.last')` on prod, run
      one event URL through Google's Rich Results Test, and check Search Console's Sitemaps page for
      "Discovered URLs" in a week or two.
- [x] Place blocks into the APC Brown regions — Olivero's `config/` was deliberately not copied
      during the fork, so region assignments do not carry over. Already done, just uncounted:
      every `block.block.apc_brown_*` placement exists, is enabled, and sits in a sensible region
      matching Olivero's own layout (site branding → `header`, main menu → `primary_menu`,
      breadcrumbs → `breadcrumb`, page title/help → `content_above`, messages/local tasks →
      `highlighted`, etc.), plus one extra (`apc_brown_greenwebsite` in `footer_bottom`).

### Address lookup helpers on the `locations` term form

Done — full design was in `location-address-lookup-task.md` (now removed; superseded by this note).
`apc_calendar_form_taxonomy_term_locations_form_alter()` adds two independent tools:

- **Find on Google Maps / OpenStreetMap** — static links (no AJAX, no geocoder call) built from the
  term's current name + city/state, defaulting to "Austin TX" when no address is saved yet.
- **Paste-box geocoder** — a textfield that accepts either a `lat,lon` pair or an address string,
  dispatches to `\Drupal::service('geocoder')` (`reverse()`/`geocode()`, `nominatim` provider),
  shows the candidate(s) (radios if more than one), and an "Apply" button that saves
  `field_address`/`field_geofield` and reloads the page.
- **`UsStates`** (`src/UsStates.php`) — the state-abbreviation list moved out of `AddLocationForm`
  here so both consumers share it, plus a new `NAME_TO_CODE` map for normalizing Nominatim's
  spelled-out state names ("Texas") to the two-letter code the Address field wants — confirmed live
  against real Nominatim responses that `getAdminLevels()` really does come back with an empty
  `code` and only a `name` some of the time, exactly as the design doc warned.
- **`apc_calendar_get_directions_destination()` / `apc_calendar_get_directions_url()`** — the
  destination-resolution half of `apc_calendar_build_directions()` was split out so a single-link
  consumer doesn't need to duplicate the coordinates-preferred-over-address logic. (Ended up used by
  the event detail page's "Get directions" button as well as this feature.)
- **Non-obvious, found only by testing in the browser, not by reasoning about the API:**
  `$form_state->setValueForElement()` on the Apply button changes what a *submit handler* reads, not
  what a *rebuilt widget displays* — field widgets rebuild their shown value from the form's entity,
  not from `$form_state`'s values. Setting the values directly on the (still-unsaved) entity before
  `$form_state->setRebuild(TRUE)` was tried next and still didn't reliably redisplay — Address
  (composite element) and Geofield (GeoJSON textarea + its own map widget) both have enough internal
  state that an in-memory rebuild wasn't trustworthy. **Apply saves immediately and redirects back to
  the same edit page** instead — simpler, and a fresh page load is the one path every field widget is
  guaranteed to render correctly. Trade-off: other fields the admin was mid-editing (name, notes,
  image, tags) are not part of this intermediate save; they stay in the form to submit normally
  afterward, not lost, just not saved by this button.
- Also non-obvious: the `apc_geocode` fieldset needs `'#tree' => TRUE` for its children's form
  values to nest under `['apc_geocode', ...]` — without it Drupal flattens them to top-level keys,
  silently breaking every `$form_state->getValue(['apc_geocode', ...])` call in the form.
