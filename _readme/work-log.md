# Work log

What we've been working on, newest first. Keep it brief: one line per piece of work, no how or why
(that belongs in the commit message or the matching `_readme/` file). Dates are commit dates unless noted.
Everything before 2026-12-24 was built from the git history.

## 2026

### December
- **12-25** Shorter main menu grouped under Events, Photos and About, with a phone layout; `/calendar` uses the full window width
- **12-25** Added Playwright tests for the menu and the calendar's width
- **12-24** Wide screens: centered the page, dropped the background pattern, gave the desktop menu its own row
- **12-24** Fixed prod's cron job, which wasn't running because it picked up the wrong PHP (changed in cPanel)
- **12-24** Split `CLAUDE.md` into `_readme/` files, corrected outdated notes, started this log
- **12-24** Playwright browser and form tests; stopped Honeypot penalizing helper buttons
- **12-11** Moved local DDEV to PHP 8.4
- **12-10** Homepage intro box, wider `/calendar/upcoming`, photo frame shadows (release)
- **12-09** Drupal cron moved to Drush in the crontab; Automated Cron uninstalled
- **12-08** "Loading…" overlay for event popups, and popups now cached
- **12-02** Drupal 11.4.14 and contrib updates

### November
- **11-23** Clean, canonical URLs turned on in the Redirect module
- **11-19** Apex → www redirect moved into the repo after the GreenGeeks hosting fix
- **11-05** Simpler lightbox on `/photos`, with previous/next arrows
- **11-01** Drupal 11.4.11; phone-safe tables; pending events view (release)

### October
- **10-15** `/calendar` made much faster; phones now go to `/calendar/upcoming`, which gained filters
- **10-13** Event cost field, better Google event data, bulk actions on `/admin/content`, Article type removed (release)
- **10-09** Search indexing: sitemap, metatags, IndexNow, social share image; Drupal 11.4.8 (release)
- **10-03 to 10-07** Event form: Organizer field, rich text editor for visitors, pending locations selectable, auto-linked domains

### September
- **09-25 to 09-26** Location and event page cleanup: Website field, separate Amenities, mobile fixes; GreenGeeks SMTP documented
- **09-20 to 09-22** Homepage redesign, `/calendar/upcoming`, `/locations` directory, site sweep tooling
- **09-17** **Upgraded Drupal 10 to 11**; fixed the "Redirects to external URLs" error (release)
- **09-15** Event image lightbox, responsive embedded video (release)
- **09-11 to 09-13** Calendar category filter, optional event location, limits on recurring events
- **09-10** Bulk photo import with AI-assisted descriptions; Drupal 10.6.16
- **09-08** iCal event import from the Forward ATX calendar; photo gallery redesign
- **09-06 to 09-07** Focal point crosshair fixed in the upload dialog
- **09-02** Community photos and signs: content type, gallery, moderation, visitor submissions

### August
- **08-23** Manage calendar view, publish controls on events, Add to Calendar button, footer redesign
- **08-21 to 08-22** Dev and local config splits; hover card on the calendar
- **08-17 to 08-18** Tag suggester, one-click publish of events and locations, clearer virtual events
- **08-10 to 08-12** Event and location detail pages, contributor and manager roles, address lookup, focal point
- **08-06 to 08-07** APC Brown theme, event popup, images on events and locations
- **08-01 to 08-04** First version of the event calendar

### Earlier in 2026
- **07-31** Event calendar plan and `CLAUDE.md` added
- **05-29 to 06-23** Drupal 10.6.10, then 10.6.12, preparing for Drupal 11 (release 06-23)

## 2021–2025
- **2025** Drupal 10.4.5 and later updates; Honeypot and CAPTCHA against spam
- **2024** Drupal 10.2 to 10.3; Linkit, IMCE, "my work" view; PHP 8.3
- **2023** Drupal 9.5, then **Drupal 10** in December
- **2021** Repo started (first commit 08-08)
