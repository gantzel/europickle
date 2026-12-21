// PickleballDACH (pickleballdach.de/turniere): a hand-curated list of tournaments in
// Germany, Austria and Switzerland.
//
// How data is exposed: the page embeds a schema.org JSON-LD array of SportsEvent
// objects (name, dates, place, city, country, poster, organiser, registration URL),
// published for machines. Each tournament also has an <article> card that lists its
// categories ("Herren-Einzel", "Mixed 14+ (2.5-3.0 und 3.5+)") and, when known, a
// "Anmeldeschluss 23.12." deadline. robots.txt allows everything (except Meta's bot).
// Their own descriptions are not copied: we keep facts only.

import { get } from '../lib/http.mjs';
import { clean, decodeEntities, ymd } from '../lib/util.mjs';

const BASE = 'https://www.pickleballdach.de';
const PAGE = `${BASE}/turniere`;

const text = (html) => clean(decodeEntities(html.replace(/<[^>]+>/g, ' ')));
const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Facts from one card: category names, deadline "DD.MM.", DPV ranking tournament. */
function readCard(article) {
  // Category chips carry the trophy icon (path starting "M10 14.66"); the same icon also marks
  // the ranking badge, which sits in the header, before the description.
  const body = article.slice(article.indexOf('</p>'));
  const classes = [...body.matchAll(/<span[^>]*><svg[^>]*>(?:(?!<\/svg>)[\s\S])*?M10 14\.66[\s\S]*?<\/svg>([\s\S]*?)<\/span>/g)]
    .map((m) => text(m[1]))
    .filter(Boolean);
  const deadline = article.match(/Anmeldeschluss\s*(\d{1,2})\.(\d{1,2})\.(\d{4})?/);
  return { classes, deadline, ranking: /DPV-Ranglistenturnier/.test(article) };
}

/** "23.12." before a 2027-01-02 start → 2026-12-23 (the latest such date on or before the start). */
function deadlineDate([, d, m, y], startDate) {
  if (y) return ymd(y, m, d);
  const sy = Number(startDate.slice(0, 4));
  const same = ymd(sy, m, d);
  return same <= startDate ? same : ymd(sy - 1, m, d);
}

export default {
  id: 'pickleball-dach',
  name: 'PickleballDACH',
  homepage: PAGE,
  method: 'schema.org SportsEvent JSON-LD on the public tournament page, plus categories and deadline from each tournament card.',

  async fetch({ log }) {
    const html = await get(PAGE);
    let events = [];
    for (const [, json] of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
      try {
        const j = JSON.parse(json);
        if (Array.isArray(j) && j.some((e) => e['@type'] === 'SportsEvent')) events = j.filter((e) => e['@type'] === 'SportsEvent');
      } catch {
        /* not ours */
      }
    }
    const cards = new Map();
    for (const a of html.match(/<article[\s\S]*?<\/article>/g) || []) {
      const h2 = a.match(/<h2[^>]*>([\s\S]*?)<\/h2>/)?.[1];
      // "🇨🇭 Grenchen XMAS Fun Tournament": drop the flag
      if (h2) cards.set(text(h2).replace(/^[\u{1F1E6}-\u{1F1FF}]{2}\s*/u, ''), a);
    }
    log(`${events.length} events, ${cards.size} cards`);

    const out = [];
    for (const e of events) {
      const name = clean(e.name);
      if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(e.startDate || '')) continue;
      const addr = e.location?.address || {};
      const city = /^ort folgt$/i.test(addr.addressLocality || '') ? null : clean(addr.addressLocality);
      const place = clean(e.location?.name);
      const card = cards.get(name);
      const { classes = [], deadline = null, ranking = false } = card ? readCard(card) : {};
      const url = e.url && !e.url.startsWith(PAGE) ? e.url : `${PAGE}#${slug(name)}`;
      out.push({
        sourceId: slug(name),
        name,
        url,
        image: e.image || null,
        startDate: e.startDate,
        endDate: e.endDate || e.startDate,
        datePrecision: 'day',
        // "Tennishalle Grenchen (Flughafenstrasse 38, 2540 Grenchen)" | "thePickle, Carl-Zeiss-Straße 4, 38518 Gifhorn"
        venue: place && city ? clean(place.split(/[,(]/)[0]) : null,
        address: place && /\d{4,5}\s/.test(place) ? place.replace(/^[^(]*\((.*)\)$/, '$1') : null,
        city,
        country: addr.addressCountry || null,
        organizer: clean(e.organizer?.name) || null,
        tour: ranking ? 'DPV-Ranglistenturnier' : null,
        classes: classes.map((n) => ({ name: n })),
        duprRated: classes.some((c) => /\bDUPR\b/i.test(c)) || /\bDUPR\b/i.test(e.description || '') || null,
        registrationCloses: deadline ? `${deadlineDate(deadline, e.startDate)}T23:59:00` : null,
      });
    }
    return { tournaments: out };
  },
};
