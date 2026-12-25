# iCal imports, editorial roles, tag suggestions and the focal point crosshair

Moved out of `CLAUDE.md` on 2026-12-24. Read this before touching the event import, accept/reject actions, contributor or manager
permissions, tag suggestions, or the photo crosshair. Day-to-day import steps are in [README.md](README.md).
Plan documents named below (`event-import-task.md`, `auto-tag-task.md`, `Event Calendar Plan.md`) are in `assets/Plans/`; the last is now `event-calendar-plan.md`.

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

### Group 4 — iCal import, tag suggestions, focal point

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
      **Deployed:** prod has the feed and the imported events (checked 2026-12-24).
- [x] **I. "Suggest tags" button for `calendar_event`.** Built (`TagSuggester`, 2026-08-18) and
      covered by `TagSuggesterTest`. The original design notes follow; full design in `auto-tag-task.md`. A curated keyword map (`apc_calendar.tag_map` config) suggests existing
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
      installed release includes the fix. **That has now happened:** `focal_point` 2.1.3 ships this hook, so
      `apc_calendar_form_media_library_add_form_dropzonejs_alter()` can go, after re-testing the crosshair.
      Keep `apc_calendar_theme()`: 2.1.3 still doesn't register that theme hook.
      **Verified live (2026-09-07):** uploading through the real dropzonejs dialog now shows the
      crosshair at the correct default position (confirmed via DOM inspection — `.focal-point-
      indicator` present and correctly positioned for the `50,25` default) and dragging/clicking it
      updates the hidden focal-point field (confirmed the value changed after clicking elsewhere on
      the image). No new watchdog errors from any of this. This closes the anonymous-submitter gap
      too — no longer stuck at the sane default with no way to adjust it, and no longer needs the
      admin-only `/media/{id}/edit` workaround (still there, still useful for post-hoc curation).
