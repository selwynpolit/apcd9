# Event structured data, cost field and front-page flag

Moved out of `CLAUDE.md` on 2026-12-24. Read this before touching Event JSON-LD, `SeoTokens.php`, metatag defaults, `field_charge` /
`field_price`, the "promoted to front page" flag, or `/admin/content` bulk actions.

### Group 6 — Events structured data, cost field, front-page flag (done 2026-10-12, deployed)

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
- [ ] **Now that this is deployed:** edit+save the flagged event with its cost set, then "Validate fix" in Search
      Console. The `offers` warning only clears for events saved through the form again.
- [x] **Testing note for the cost form:** in a *programmatic* `FormState`, `['value' => 0]` on a checkbox
      still counts as checked (key presence = checked). Represent "unchecked" by omitting the key, as a
      real POST does, or the test falsely reports `charge=1`.

**Event `location` in the structured data (done 2026-10-13, deployed):**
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
  types, which fixes every field at once (nothing we publish relies on comma-splitting). Deployed;
  prod's setting was confirmed as `¦` on 2026-12-24.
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

### Sitemap and search engines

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
