// PickleballFans (pickleballfans.eu): a Belgian community platform with a pan-European
// tournament calendar. It is the best public source for France (FFT K25/K100/K250
// circuit), and it also covers Belgium, Italy, Spain, the Netherlands and more.
//
// How data is exposed: the public list page /nl/tournaments/ embeds every upcoming
// event as JSON in <script id="pbfv2-events-data">. Each event has its title, dates,
// venue with coordinates, country, organiser, registration status and link. It also
// has a schema.org ItemList. Posters come from the card markup. robots.txt allows the
// page; /wp-json/ is disallowed and is not used.

import { get } from '../lib/http.mjs';
import { clean, decodeEntities } from '../lib/util.mjs';

const LIST = 'https://pickleballfans.eu/nl/tournaments/';

// Things the source lists that are not competitions.
const NON_COMPETITION = /\b(clinics?|camp|training|social play|trip|travel|workshop|stage de|initiation|cours)\b/i;
const STATUS = { open: 'open', binnenkort: 'upcoming', gesloten: 'closed', vol: 'closed' };
const MAX_DAYS = 60; // longer "events" are ongoing ladders or leagues, not tournaments

// Keep a city or address only if it is written in a script used in Europe (Latin, Greek or Cyrillic).
// The source sometimes geocodes to the wrong place, for example a French event with a Thai city name.
const plausibleCity = (s) => (s && /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\s.,'’()\-\/0-9]+$/u.test(s) ? s : null);

const inEurope = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && lat > 27 && lat < 72 && lng > -32 && lng < 45;
const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

export default {
  id: 'pickleballfans',
  name: 'PickleballFans',
  homepage: LIST,
  method: 'Public list page: the event JSON it embeds (#pbfv2-events-data), plus poster images from the cards. The /wp-json/ API is robots-disallowed and not used.',

  async fetch({ log }) {
    const html = await get(LIST);
    const raw = html.match(/<script type="application\/json" id="pbfv2-events-data">([\s\S]*?)<\/script>/)?.[1];
    if (!raw) throw new Error('event data block not found (page layout changed?)');
    const events = JSON.parse(raw);

    const posters = new Map();
    for (const m of html.matchAll(/<a[^>]+href="https:\/\/pickleballfans\.eu\/nl\/tournaments\/([a-z0-9%-]+)\/"[^>]*>\s*(?:<[^>]+>\s*)*?<img[^>]+src="([^"]+)"/g)) {
      if (!posters.has(m[1])) posters.set(m[1], m[2]);
    }

    const out = [];
    let skipped = 0;
    for (const e of events) {
      const name = clean(decodeEntities(e.title || ''));
      const start = (e.start || '').slice(0, 10);
      const end = (e.end || e.start || '').slice(0, 10);
      if (!name || !start) continue;
      if (e.soort_lbl === 'Clinic' || NON_COMPETITION.test(name) || days(start, end) > MAX_DAYS) {
        skipped++;
        continue;
      }
      const v = e.venues?.[0] || {};
      const country = (e.land || '').toUpperCase() || null;
      out.push({
        sourceId: String(e.id),
        name,
        url: e.url,
        image: posters.get(e.slug) || null,
        startDate: start,
        endDate: end >= start ? end : start,
        datePrecision: 'day',
        venue: clean(decodeEntities(v.title || '')) || null,
        address: plausibleCity(clean(decodeEntities(v.adres || ''))),
        city: plausibleCity(clean(decodeEntities(e.plaats || ''))),
        country,
        lat: inEurope(v.lat, v.lng) ? v.lat : null,
        lng: inEurope(v.lat, v.lng) ? v.lng : null,
        organizer: clean(decodeEntities(e.organisator || '')) || null,
        registrationStatus: STATUS[e.status] ?? null,
      });
    }
    log(`${events.length} events listed, ${out.length} competitions, ${skipped} clinics/camps/trips/long-running skipped, ${posters.size} posters`);
    return { tournaments: out };
  },
};
