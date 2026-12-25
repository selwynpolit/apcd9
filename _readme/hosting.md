# Hosting: cron, redirects and file permissions (GreenGeeks)

Moved out of `CLAUDE.md` on 2026-12-24. Read this before changing the crontab, redirects, `.htaccess`, or when a deploy fails with
"Permission denied". The deploy steps themselves stay in `CLAUDE.md`.

## Drupal cron

- **Drupal cron runs from the crontab via Drush, and `automated_cron` is uninstalled (2026-12-08).**
  Prod's crontab line is
  `0,30 * * * * cd ~/public_html/d9 && PATH=/usr/local/bin:$PATH vendor/bin/drush cron > ~/cron.log 2>&1`.
  **Keep the `PATH=` part:** with cron's minimal `PATH`, `php` resolves to `/usr/bin/php`, which is the CGI
  build, and Drush exits with "Drush is designed to run via the command line". An SSH session finds the CLI
  build in `/usr/local/bin` first, so running `drush cron` by hand works even when the crontab job is broken.
  The first version of this line had no `PATH=` and hid the error with `--quiet`; found and fixed 2026-12-24,
  and the next scheduled run completed. It used to
  be a `wget` of the `/cron/<key>` URL through Cloudflare. A run takes about 2 minutes (`system_cron`
  ~50 s, `search` ~20 s, `simple_sitemap`/`update` ~12 s each), and a few runs a day were cut off by a
  web timeout during queue processing. Each logged `2014 Cannot execute queries while other unbuffered
  queries are active` from `_drupal_shutdown_function()` → `DatabaseLockBackend::releaseAll()` at :02 or
  :32, with no "Cron run completed." in dblog. Drush has no web timeout. `automated_cron` (interval
  10800) never fired with a 30-minute crontab, and as a fallback it would run cron inside a visitor's
  request, the setup that was failing, so it was removed. Downsides: if the crontab breaks, cron stops
  completely, so check "Cron last run" on `/admin/reports/status` now and then. The re-warm subscriber
  skips the command line, so a Drush cron run doesn't re-warm `/calendar` (the 15-minute `curl` covers that). `MAILTO=""`
  discards cron's own output, so look in `~/cron.log` on prod for Drush errors; it holds only the latest run
  (overwritten each time), and an empty file means Drush reported nothing.

## `sites/default` permissions (git / composer fail with "Permission denied")

Drupal locks `web/sites/default` to `555` and `settings.php` to `444` once the site runs. Git replaces a
changed file by unlinking it first, which needs write permission on the *directory*, so `git checkout` /
`git pull` fail with `error: unable to unlink old 'web/sites/default/settings.php': Permission denied`
(and `git pull` then aborts with "local changes would be overwritten" because the locked file looks
modified). `composer install` hits the same wall: the scaffold step rewrites `default.settings.php` and
`default.services.yml` in that directory.

- **Unlock before the deploy, re-lock after** — the `chmod` lines in `CLAUDE.md`'s deployment block. Do the unlock
  *before* `composer install`, not just before `git pull`.
- Use `u+w`, **not `chmod 777`**: the deploy user owns the directory, so owner-write is enough. If a past
  deploy left it at `777` (or `u+w`), `chmod 555 web/sites/default` puts it back.
- Same on staging (`~/public_html/apcdev`, path `web/sites/default` relative to it).
- Optional, once per clone: `git config core.fileMode false` stops a locked `settings.php` (mode `444`
  vs the committed `644`) from showing as a local modification. It does not remove the need to unlock.

The last line of that block (the `curl`) matters: `drush cr` empties the page cache, so the first visitor would otherwise pay for a
cold `/calendar` render (~7 s on prod before the dedupe in
[calendar-performance.md](calendar-performance.md), ~1.3 s after). **`composer install`
does not re-apply patches to a package that is already installed** — `contrib/` is gitignored, so a new
entry under `extra.patches` only reaches prod via `composer patches-repatch` (it deletes and re-downloads
the patched modules, a few seconds). Check with the `grep` in that file's dedupe bullet.

## Apex → www redirect

**Current state (since 2026-11-19):** the redirect is in this repo. `scaffold/htaccess-prepend.txt` is
prepended to `web/.htaccess` by the Drupal scaffold (so it survives core updates), and `settings.php` has a
PHP fallback for the same redirect. The apex is an addon domain pointing at `d9/web`. Edit the scaffold file,
not `web/.htaccess`. The apex DNS record is DNS-only (not proxied), so Cloudflare rules can't affect it.

Check (expect `301 https://www.austinprogressivecalendar.com/<path>`; confirmed 2026-12-24):

```bash
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" https://austinprogressivecalendar.com/calendar
```

The related Drupal 11 "Redirects to external URLs are not allowed" bug is in
[cron-redirect-bug-task.md](cron-redirect-bug-task.md).

### History: before the addon domain (no longer in effect)

The rules in `/home/austinpr/public_html/.htaccess` described here are now all commented out on the server.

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

## Open: force http → https for `www`

- [ ] Force http → https for `www` (low priority). `http://www.austinprogressivecalendar.com/` still
      serves 200 over plain http; only the apex redirect (see
      [Apex → www redirect](#apex--www-redirect-lives-outside-this-repo)) upgrades to https. HSTS is
      already sent on the https side, so returning browsers upgrade themselves — this only affects
      first-time visitors, crawlers, and old http links. Preferred fix: Cloudflare → SSL/TLS → Edge
      Certificates → "Always Use HTTPS" (`www` is the only proxied host). Confirm SSL mode is
      "Full (strict)" first, and leave GreenGeeks' "Force HTTPS Redirect" off to avoid a loop. Verify
      with `curl -sI http://www.austinprogressivecalendar.com/` → expect a 301 to https.
