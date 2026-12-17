// RTA Pickleball Tour (rtapickleballtour.com) — European pro/amateur tour.
//
// How data is exposed: WordPress + Elementor. The public WP REST API lists the
// custom post type `tournaments` (title, link, featured image, category
// classes such as `tournament-category-rta2000` / `-past-tournament`), but
// dates and venues are NOT exposed via the API (ACF fields are private). Those
// are read from the rendered "Upcoming Events" cards on the homepage, falling
// back to the tournament's own page. robots.txt sets crawl-delay: 10 — the
// HTTP client honours it.

import { get } from '../lib/http.mjs';
import { clean, countryCode, htmlToLines, monthFromName, ymd } from '../lib/util.mjs';

const BASE = 'https://rtapickleballtour.com';

const CATEGORY_LABELS = {
  'pro-tour': 'RTA Pro Tour',
  'amateur-tour': 'RTA Amateur Tour',
  'rta-academy': 'RTA Academy',
  'fun-events': 'RTA Fun Events',
  apc: 'Arlberg Pickleball Championship',
  rta2000: 'RTA2000',
  rta1000: 'RTA1000',
  rta500: 'RTA500',
};
const LEVEL_SLUGS = ['apc', 'rta2000', 'rta1000', 'rta500'];
const DATE_RE = /^([A-Z][a-z]+) (\d{1,2}), (\d{4})$/;

function parseDate(line) {
  const m = line?.match(DATE_RE);
  if (!m) return null;
  const mo = monthFromName(m[1]);
  return mo ? ymd(m[3], mo, m[2]) : null;
}

/** Parse the lines of one Elementor loop card: title, date – date, tags…, venue, "City, Country", "N courts". */
function parseCardLines(lines) {
  const dateIdx = lines.findIndex((l) => DATE_RE.test(l));
  if (dateIdx < 0) return null;
  const startDate = parseDate(lines[dateIdx]);
  const endDate = lines[dateIdx + 1] === '–' ? parseDate(lines[dateIdx + 2]) : startDate;
  let city = null, country = null, venue = null, courts = null;
  for (let i = dateIdx + 1; i < lines.length; i++) {
    const m = lines[i].match(/^(.+),\s*([^,]+)$/);
    if (m && countryCode(m[2])) {
      city = m[1].trim();
      country = countryCode(m[2]);
      venue = lines[i - 1] && !DATE_RE.test(lines[i - 1]) ? lines[i - 1] : null;
      courts = lines[i + 1]?.match(/^(\d+)\s*courts?$/i)?.[1] ?? null;
      break;
    }
  }
  return { startDate, endDate, city, country, venue, courts: courts ? Number(courts) : null };
}

function cardsFromHtml(html) {
  const map = new Map();
  const parts = html.split(/class="[^"]*\be-loop-item-(\d+)\b/);
  for (let k = 1; k < parts.length; k += 2) {
    const id = Number(parts[k]);
    if (map.has(id)) continue;
    const lines = htmlToLines(parts[k + 1].split(/data-elementor-type=["']?loop-item/)[0]);
    const parsed = parseCardLines(lines);
    if (parsed?.startDate) map.set(id, parsed);
  }
  return map;
}

export default {
  id: 'rta',
  name: 'RTA Pickleball Tour',
  homepage: 'https://rtapickleballtour.com/',
  method: 'WordPress REST API (post list + images) + rendered event cards for dates/venue. Crawl-delay 10s honoured.',

  async fetch({ log }) {
    const posts = await get(`${BASE}/wp-json/wp/v2/tournaments?per_page=100&_embed=wp:featuredmedia`, { as: 'json' });
    const upcoming = posts.filter((p) => !p.class_list.includes('tournament-category-past-tournament'));
    log(`${posts.length} tournament posts, ${upcoming.length} not marked past`);
    if (!upcoming.length) return { tournaments: [] };

    const cards = cardsFromHtml(await get(`${BASE}/`));
    const out = [];
    for (const p of upcoming) {
      let info = cards.get(p.id);
      if (!info) {
        try {
          info = cardsFromHtml(await get(p.link)).get(p.id) ?? parseCardLines(htmlToLines(await get(p.link)));
        } catch (err) {
          log(`detail ${p.link} failed: ${err.message}`);
        }
      }
      if (!info?.startDate) {
        log(`no dates found for "${p.title.rendered}" — skipped (never guessed)`);
        continue;
      }
      const cats = p.class_list.filter((c) => c.startsWith('tournament-category-')).map((c) => c.slice(20));
      const level = cats.find((c) => LEVEL_SLUGS.includes(c));
      const tourCat = cats.find((c) => !LEVEL_SLUGS.includes(c) && CATEGORY_LABELS[c]);
      out.push({
        sourceId: String(p.id),
        name: clean(p.title.rendered),
        url: p.link,
        image: p._embedded?.['wp:featuredmedia']?.[0]?.source_url ?? null,
        startDate: info.startDate,
        endDate: info.endDate,
        datePrecision: 'day',
        city: info.city,
        country: info.country,
        venue: info.venue,
        courts: info.courts,
        organizer: 'RTA Pickleball Tour',
        tour: CATEGORY_LABELS[tourCat] || 'RTA Pickleball Tour',
        level: level ? CATEGORY_LABELS[level] : null,
      });
    }
    return { tournaments: out };
  },
};
