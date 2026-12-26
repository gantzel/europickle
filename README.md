# EuroPickle — European Pickleball Tournament Hub

A responsive calendar of pickleball tournaments across Europe, built from per-source adapters.
Zero npm dependencies: the scraper is Node ≥ 20 (built-in `fetch`), and the site is static HTML/CSS/JS with Leaflet from a CDN.

```bash
npm run scrape     # run all adapters → public/data/tournaments.json + sources.json
node scraper/run.mjs rta pickleball-england   # refresh only some sources (others keep last data)
npm run serve      # http://localhost:5185
```

### Hosting on GitHub Pages
`.github/workflows/scrape-and-deploy.yml` runs the scraper every day at 05:17 UTC and on demand via the "Run workflow" button. It commits the refreshed JSON back to the repo, so a source that fails one day keeps its last good data, and then publishes `public/` to GitHub Pages. In the repo, set **Settings → Pages → Source: GitHub Actions**.

## Layout

```
scraper/
  run.mjs                 orchestrator: run adapters → normalise → de-duplicate → geocode → write JSON
  lib/http.mjs            robots.txt check, per-host rate limit (≥1.5 s, honours crawl-delay), retries
  lib/geocode.mjs         OpenStreetMap Nominatim (1 req/s, cached in scraper/cache/geocode.json)
  lib/util.mjs            HTML→text, multilingual month names, country codes
  adapters/*.mjs          one file per source (see table)
  adapters/index.mjs      registry + merge priority + candidate sources
public/                   the website (index.html, styles.css, app.js, data/)
```

## Sources — how each exposes data

Status as of 17 Dec 2026: 161 unique tournaments from 20 countries, 145 of them upcoming. Order = merge priority.

| Source | Method | Status |
|---|---|---|
| **RAQT** raqt.com | Public listing (`/en?page=N`) and detail pages embed tournament JSON in the server-rendered query cache. The `/bff/` API is robots-disallowed and not used. | ✅ 29 ¹ |
| **RTA Pickleball Tour** | WordPress REST API for the list and images, plus the rendered cards for dates and venue. Finished Pro and Amateur Tour stops of the current season are read once from their own pages and kept in `scraper/cache/rta-past.json`, so the Tours tab shows the whole series. Crawl-delay 10 s honoured. | ✅ 24 |
| **Tournated** tournated.com | Server-rendered listing `/tournaments?sport=6&country=XX`, one request per European country (URLs from its own sitemap). Covers federations in Latvia, Lithuania, Estonia, Poland, Ukraine, Czechia, Finland and Switzerland. | ✅ 19 |
| **PickleBook** picklebook.org | Public GeoJSON behind the Event locator map, with coordinates and registration stage. Competitions only; training sessions are skipped. | ✅ 12 |
| **PickleballFans** pickleballfans.eu | Public list page: the event JSON it embeds (`#pbfv2-events-data`) with venue coordinates, organiser and status. Clinics, camps and trips are skipped, and non-European city or address text is dropped. `/wp-json/` is robots-disallowed and not used. Main source for France's K25/K100 circuit. | ✅ 90 (62 unique) |
| **The APP** theapp.global | Public tour schedule (Webflow cards). European events are picked by the card's own `Europe/*` time zone; cards without a time zone are skipped, not guessed. This is the organisation behind pickleball.global. | ✅ 1 (European Open) |
| **Pickleball Global** pickleball.global | **Collected with permission** granted to the EuroPickle owner (Dec 2026). robots.txt only admits Googlebot, so the robots check is skipped for this source only. Data comes from the JSON list endpoint behind the public /tournaments page (region Europe, this year and next). Events over 60 days long (ladders) are skipped. | ✅ 112 (mostly 2026 events already played) |
| **PickleDeck** pickledeck.com | Not a listing source. Its tournament pages are read only to find the formats (singles, mixed, 50+, DUPR …) of events that PickleballFans links to it for registration. **Read with permission** granted to the EuroPickle owner (Dec 2026), since PickleDeck's terms forbid reuse without written permission. robots.txt is respected. Only the format facts are kept, never text. | formats for linked events |
| **PickleballTournaments.com** | **Collected with permission** (go-ahead given to the EuroPickle owner, Dec 2026; their Terms otherwise forbid automated extraction). Uses the site's own Europe region search (the `getTournaments` server action behind /search; the action id is re-discovered when the site redeploys) plus the public tournament pages for upcoming events. US-centric: about 1 upcoming and 23 in total across Europe. | ✅ 23 |
| **Pickleball England** | Three TablePress HTML tables. | ✅ 15 |
| **Pickleball Scotland** | The Yoast sitemap of event posts, then each post page's Start/Finish/Venue fields. `/wp-json/` is robots-disallowed and not used. | ✅ 14 |
| **Deutscher Pickleball Verband** | Events Calendar REST API. | ✅ 1 |
| **Pickleball Ireland** (.ie) | Events Calendar REST API. | ✅ 1 |
| **Pickleball Malta** | Events Calendar REST API. Clinics, schools and festivals are filtered out. | ✅ 4 |
| **Swiss Pickleball Association** | Events Calendar REST API. Swiss tournaments mostly come via Tournated. | ⚪ 0 upcoming |
| **Pickleball Serbia** | Events Calendar REST API. | ⚪ 0 upcoming |
| **England Pickleball League** | Regional league links on Pickleball England's EPL page; season dates from the match days each league's PickleBook page states. Leagues that state no dates are skipped. | ✅ 6 leagues |
| **PPA Tour** (incl. PPA Tour Europe) | Event objects in the public ppatour.com/events page data, European stops only. Registration is on PickleballTournaments.com, so stops usually merge with that source. PPA Spain's five announced, dated stops (Jan–May 2027) are added by hand until listed. | ✅ 8 (5 upcoming) |
| **PickleballDACH** | Curated list for Germany, Austria and Switzerland: schema.org JSON-LD on the page plus categories and deadline from each card. Descriptions are not copied. | ✅ 26 |
| **Pickleball Paris** pickleball-paris.com | The organiser's own page for the Skechers Pickleball Paris Open (dates, venue, events, level). Descriptions are not copied. Registration runs on TournoiPickleball.fr; the page does not state its status, so none is shown. | ✅ 1 |
| **Dansk Tennis Forbund** | List on a WordPress page. The linked tournamentsoftware pages are cookie-walled and not scraped; single events are added by hand in `tennis-dk.mjs` (`BY_HAND`). | ✅ 7 |
| **Nordic Pickleball League** | Static HTML timeline. | ✅ 6 |
| **European Pickleball Federation** | Events Calendar REST API. | ⚪ not updated since 2024 |
| Pickleball Austria | Events Calendar, but the REST API is disabled, the iCal feed is empty and the list renders client-side. | ⛔ needs a browser adapter |
| Pickleball France | JavaScript single-page app: every URL returns an empty shell, and the data comes from the builder's undocumented internal API. French tournaments are covered by PickleballFans. | ⛔ (covered) |
| Svenska Pickleballförbundet | Wix, rendered client-side. The Swedish tour is covered by RAQT. | ⛔ (covered) |
| Slovak Pickleball | Wix, rendered client-side. | ⛔ |
| Georgian Pickleball Federation | Static page with no upcoming events. | ⛔ |
| Pickleball Holland / KNLTB | The KNLTB calendar loads from `/api/`, which robots.txt disallows. Entries are on tournamentsoftware. Covered by PickleballFans and PickleBook. | ⛔ (covered) |
| Pickleball Belgium | No calendar; links to Pickleball Global and PickleballFans. | ➖ (covered) |
| Pickleball Norge | No tournament calendar. | ➖ |
| Pickleball Suomi | pbsuomi.fi now serves casino content. Finland is covered by Tournated. | ⛔ |
| AP Pickle (Portugal) | appickle.org redirects to a gambling site. | ⛔ |
| FITP Pickleball (Italy) | 403 to our crawler. Covered by RAQT and PickleballFans. | ⛔ (covered) |
| Pickleball Croatia | Blog only, no calendar. | ➖ |
| Pickleball Hungary | Only 2024 PDFs; the portal needs a login and is robots-disallowed. | ⛔ |
| Czech Pickleball Association | Publishes on Tournated. | ➖ (covered) |
| Pickleball Wales | Publishes on PickleBook. | ➖ (covered) |
| Pickleball Türkiye | News reports of past events only. | ➖ |
| Danske Pickleballers (Copenhagen) | Weekly schedule only. Club tournaments are on Holdsport behind login. | ⛔ |

¹ RAQT sometimes answers 403 to GitHub's data-centre IPs, while the same request works from a home connection. When that happens the last good RAQT data is kept, marked stale, and still merges with the other sources. It is not worked around.

Latvia's federation page links to Tournated, so it's covered there. Every run re-checks the live sources; `sources.json` and the site's **Data sources** panel show the current state.

All 12 EPF member federations from the original candidate list were investigated on 17 Dec 2026 (see the rows above).

## Data rules
- **Nothing is invented.** If a source doesn't state a field, it stays `null` and the UI hides it. A row is skipped when its year can't be read from the source.
- **Registration status** comes from stated open/close dates (RAQT) or explicit wording ("Register here", "Save the date").
- **Geocoding** uses only stated addresses, venues or cities, never event names. City-level pins are dashed on the map.
- **De-duplication** merges the same event across sources (same URL, or same start date plus matching city/name tokens). Earlier sources in the registry win; later ones only fill gaps and appear under "Also listed on".
- **Failures are safe.** If a source errors, its last good data is kept and marked `stale`.

## Adding a source
1. Create `scraper/adapters/<id>.mjs` exporting `{ id, name, homepage, method, fetch({ log }) }`.
2. Return `{ tournaments: Draft[] }`. Field list: `adapters/index.mjs`. Use `get()` from `lib/http.mjs`, which handles robots.txt and rate limits for you. A WordPress site with The Events Calendar needs only one `tribeEvents({...})` call in `adapters/tribe-events.mjs`.
3. Register it in `adapters/index.mjs`.

## Format & level tags

Each tournament can carry `formats` (singles, doubles, mixed, senior, junior, dupr) and a `dupr` {min,max} range, computed in `scraper/lib/formats.mjs` for every source. Tags come only from what a source states: structured category data (RAQT classes: type, gender, age and DUPR limits; Tournated categories plus its per-tournament "DUPR rating enabled/required" setting; Pickleball Global divisions plus the organiser's "DUPR tournament?" field, whose division ratings count as a DUPR range only when that field is Yes; Pickleball England's DUPR field) or explicit words in the name, tour or category names (multilingual). A division with only a lower limit ("5.0+") makes the range open-ended. Nothing is guessed; tournaments without such signals get no tags. PickleballTournaments.com shows events and DUPR settings only through calls outside the agreed listing/detail pages, so it is not read for this.

## Tournaments, leagues and clinics

Every record has a `kind`: `tournament`, `league` (anything running over 60 days: season-long leagues and ladders, listed as one entry because sources don't publish the individual match days as separate events) or `clinic` (the source says so, or the name says clinic/camp/workshop without a competition word such as tournament/open/cup). The site shows them in separate tabs; records of different kinds are never merged.

**Tours** are series of separate tournaments (stops) under one name. Sources use their "tour" field for many other things (platform names, team-entry lists, one event split by division), so tours come from a hand-checked list in `scraper/lib/tours.mjs`: a tournament joins a tour only when its own tour field or name says so, and a tour is shown only with at least two stops. `tournaments.json` carries them in a separate `tours` array (first to last stop, stop ids); each stop keeps its place in the Tournaments tab and gets a `tourId`. The Tours tab shows the tours, and its calendar and map show their stops.

## Organiser-submitted clinics

Organisers can add a clinic from the Clinics tab. Submissions go to a Supabase database and stay hidden until the site owner approves them through a private link sent by email (`public/godkend.html`). Approved clinics are loaded in the browser and labelled "Added by the organiser"; contact emails are never returned to the site. If the database is unreachable, the rest of the calendar still works. Setup: [supabase/README.md](supabase/README.md). The button is hidden until `public/config.js` is filled in.
