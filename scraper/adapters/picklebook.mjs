// PickleBook (picklebook.org) — club & event platform used by Pickleball
// England, the EPF and many UK/Irish clubs for registrations.
//
// How data is exposed: the public "Event locator" map (/a/pb/eventlocator/map)
// loads a GeoJSON file of upcoming events (name, category, host, venue +
// address, coordinates, registration stage, date text). The file name is a
// content hash, so we read it from the map page each run. Only competition
// categories ("Tournament …", "League") are kept — training sessions are not.

import { get } from '../lib/http.mjs';
import { clean, countryCode, monthFromName, ymd } from '../lib/util.mjs';

const BASE = 'https://www.picklebook.org';

/** "18 Dec, 2026" | "6 - 8 Mar, 2027" | "28 Feb - 1 Mar, 2027" | "30 Dec, 2026 - 2 Jan, 2027" */
export function parsePbDates(text) {
  const t = (text || '').replace(/\s+/g, ' ').trim();
  let m = t.match(/^(\d{1,2}) ([A-Za-z]{3,}),? (\d{4}) - (\d{1,2}) ([A-Za-z]{3,}),? (\d{4})$/);
  if (m) return { startDate: ymd(m[3], monthFromName(m[2]), m[1]), endDate: ymd(m[6], monthFromName(m[5]), m[4]) };
  m = t.match(/^(\d{1,2}) ([A-Za-z]{3,}) - (\d{1,2}) ([A-Za-z]{3,}),? (\d{4})$/);
  if (m && monthFromName(m[2]) && monthFromName(m[4])) {
    const y2 = Number(m[5]), y1 = monthFromName(m[2]) > monthFromName(m[4]) ? y2 - 1 : y2;
    return { startDate: ymd(y1, monthFromName(m[2]), m[1]), endDate: ymd(y2, monthFromName(m[4]), m[3]) };
  }
  m = t.match(/^(\d{1,2})\s*-\s*(\d{1,2}) ([A-Za-z]{3,}),? (\d{4})$/);
  if (m && monthFromName(m[3])) return { startDate: ymd(m[4], monthFromName(m[3]), m[1]), endDate: ymd(m[4], monthFromName(m[3]), m[2]) };
  m = t.match(/^(\d{1,2}) ([A-Za-z]{3,}),? (\d{4})$/);
  if (m && monthFromName(m[2])) {
    const d = ymd(m[3], monthFromName(m[2]), m[1]);
    return { startDate: d, endDate: d };
  }
  return null;
}

const STAGE = { open: 'open', 'registration open': 'open', closed: 'closed', 'registration closed': 'closed', full: 'closed', 'coming soon': 'upcoming', upcoming: 'upcoming' };

export default {
  id: 'picklebook',
  name: 'PickleBook',
  homepage: 'https://www.picklebook.org/a/pb/eventlocator',
  method: 'Public GeoJSON behind the Event locator map (path read from /a/pb/eventlocator/map each run). Competitions only.',

  async fetch({ log }) {
    const page = await get(`${BASE}/a/pb/eventlocator/map`);
    const path = page.match(/loadGeoJson\(\s*['"`]([^'"`]+\.json)/)?.[1];
    if (!path) throw new Error('GeoJSON path not found on the event locator page (layout changed?)');
    const geo = await get(new URL(path, BASE).href, { as: 'json' });
    const features = geo.features || [];
    const out = [];
    let skipped = 0;
    for (const f of features) {
      const p = f.properties || {};
      if (!/tournament|league/i.test(p.category || '')) {
        skipped++;
        continue;
      }
      const dates = parsePbDates(p.event_dates);
      if (!dates) {
        log(`unparseable date "${p.event_dates}" for "${p.event_name}" — skipped`);
        continue;
      }
      const [lng, lat] = f.geometry?.coordinates || [];
      const countryName = (p.country || '').replace(/, (Republic|Kingdom) of.*$/i, '');
      out.push({
        sourceId: p.slug,
        name: clean(p.event_name),
        url: p.event_url ? new URL(p.event_url, BASE).href : `${BASE}/a/pb/eventlocator`,
        image: p.image_url ? new URL(p.image_url, BASE).href : null,
        imageIsLogo: true,
        ...dates,
        datePrecision: 'day',
        venue: clean(p.venue_name),
        address: clean([p.address1, p.address2, p.address3].filter(Boolean).join(', ')),
        city: clean(p.location?.split(',')[0]),
        country: countryCode(countryName),
        lat: Number.isFinite(lat) ? lat : null,
        lng: Number.isFinite(lng) ? lng : null,
        organizer: clean(p.host),
        tour: /league/i.test(p.category) ? 'League' : null,
        registrationStatus: STAGE[(p.stage || '').toLowerCase()] ?? null,
      });
    }
    log(`${features.length} events in feed, ${out.length} competitions, ${skipped} training/social skipped`);
    return { tournaments: out };
  },
};
