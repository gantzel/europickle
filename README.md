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

| Source | Method | Status (17 Dec 2026) |
|---|---|---|
| **RAQT** raqt.com | Public listing (`/en?page=N`) and detail pages embed the tournament JSON in the server-rendered query cache. The JSON API under `/bff/` is **disallowed by robots.txt**, so it is not used. | ✅ 29. The scraper identifies itself in standard crawler format (`Mozilla/5.0 (compatible; EuropeanPickleballHub/0.1)`). Our first plain bot name got HTTP 403, and this format is accepted. Set `HUB_CONTACT_URL` to add a contact link once the site is public. |
| **RTA Pickleball Tour** | WordPress REST API `/wp-json/wp/v2/tournaments` for the post list, categories and images. Dates and venue are not in the API (private ACF fields), so they come from the rendered event cards. Crawl-delay 10 s honoured. | ✅ 3 upcoming |
| **European Pickleball Federation** | Official REST API from The Events Calendar (`/wp-json/tribe/events/v1/events`), with venue, geo coordinates and organiser. | ⚪ API works, but the calendar hasn't been updated since 2024 (0 upcoming) |
| **Pickleball England** | Three TablePress HTML tables. The organiser is a logo image only, shown as the thumbnail. | ✅ 15 |
| **Dansk Tennis Forbund** | Hand-written list on a WordPress page. Linked tournamentsoftware.com pages are behind a cookie-consent wall, which we don't automate, so venues are only what tennis.dk states. | ✅ 6 (all of the 2026 season is now past) |
| **Nordic Pickleball League** | Static HTML timeline cards. Some events are month-only ("dates TBC"), and the Final has no host city yet. | ✅ 6 |
| **PickleballTournaments.com** | US-centric. Results come through private Next.js server actions (no API; `/api/feed` is the blog), and tournament pages return 403 via CloudFront bot protection. A Europe map search showed 0 events. | ⛔ not collectable |
| **Pickleball Global** | robots.txt is `Disallow: /` for every agent except Googlebot. | ⛔ respected, not fetched |

Every run re-checks these limitations, so `sources.json` and the site's **Data sources** panel always show the current state.

### Next sources to add
The EPF's *Tournaments by Country* page links national calendars. Good candidates: Switzerland, Austria, France, Ireland, Sweden, Slovakia, Latvia, Scotland, Serbia, Malta and Georgia (listed in `adapters/index.mjs`). PickleBook (picklebook.org) handles registrations for EPF and Pickleball England, and would be worth an official integration.

## Data rules
- **Nothing is invented.** If a source doesn't state a field, it stays `null` and the UI hides it. A row is skipped when its year can't be read from the source.
- **Registration status** comes from stated open/close dates (RAQT) or explicit wording ("Register here", "Save the date").
- **Geocoding** uses only stated addresses, venues or cities, never event names. City-level pins are dashed on the map.
- **De-duplication** merges the same event across sources (same URL, or same start date plus matching city/name tokens). Earlier sources in the registry win; later ones only fill gaps and appear under "Also listed on".
- **Failures are safe.** If a source errors, its last good data is kept and marked `stale`.

## Adding a source
1. Create `scraper/adapters/<id>.mjs` exporting `{ id, name, homepage, method, fetch({ log }) }`.
2. Return `{ tournaments: Draft[] }`. Field list: `adapters/index.mjs`. Use `get()` from `lib/http.mjs`, which handles robots.txt and rate limits for you.
3. Register it in `adapters/index.mjs`.
