// Dansk Tennis Forbund — Pickleball Tour (tennis.dk/pickleball-tour/).
//
// How data is exposed: a WordPress page with a hand-written list, e.g.
//   <h4>Pickleball Tour 2026</h4>
//   <ul><li>27.-29. marts: Randers Open. <a href="…tournamentsoftware…">Resultater.</a></li>…
// plus a prose paragraph for the Danish Championships ("DM i Pickleball d. 26.-28. juni … i Herning 2026").
// Links point to dtf.tournamentsoftware.com, which sits behind a cookie-consent
// wall — we do not automate consent, so venue/city are only what tennis.dk states.

import { get } from '../lib/http.mjs';
import { clean, decodeEntities, monthFromName, ymd } from '../lib/util.mjs';

const URL_ = 'https://tennis.dk/pickleball-tour/';

// Added by hand from the tournament page, at the site owner's request. tournamentsoftware's
// robots.txt disallows /tournament/, so these are never fetched: correct them here if
// the organiser changes something. Once tennis.dk links the same page, it is not listed twice.
const BY_HAND = [
  {
    sourceId: '2027:Randers Open',
    name: 'Randers Open', // page read 18 Dec 2026
    url: 'https://dtf.tournamentsoftware.com/tournament/B143FAE5-6197-4ED1-8A0C-0B8E7318D3D3',
    startDate: '2027-02-05',
    endDate: '2027-02-07',
    datePrecision: 'day',
    venue: 'Arena Randers',
    address: 'Fynsgade 1, 8900 Randers',
    city: 'Randers',
    country: 'DK',
    organizer: 'Dansk Tennis Forbund',
    tour: 'DTF Pickleball Tour',
    registrationOpens: '2026-12-01T00:00:00+01:00',
    registrationCloses: '2027-01-18T23:59:00+01:00',
    classes: [{ name: 'Singles' }, { name: 'Doubles' }, { name: 'Mixed doubles' }, { name: '50+' }],
  },
];
const pageId = (url) => url.match(/tournament\/([0-9a-f-]{36})/i)?.[1].toLowerCase();

const DA_MONTHS = { januar: 1, februar: 2, marts: 3, april: 4, maj: 5, juni: 6, juli: 7, august: 8, september: 9, oktober: 10, november: 11, december: 12 };
const mo = (s) => DA_MONTHS[s.toLowerCase()] ?? monthFromName(s);

/** "27.-29. marts" | "5.-6. december" | "30. maj" | "30. maj-1. juni" */
export function parseDaRange(text, year) {
  let m = text.match(/(\d{1,2})\.\s*[-–]\s*(\d{1,2})\.\s*([a-zæøå]+)/i);
  if (m && mo(m[3])) return { startDate: ymd(year, mo(m[3]), m[1]), endDate: ymd(year, mo(m[3]), m[2]) };
  m = text.match(/(\d{1,2})\.\s*([a-zæøå]+)\s*[-–]\s*(\d{1,2})\.\s*([a-zæøå]+)/i);
  if (m && mo(m[2]) && mo(m[4])) return { startDate: ymd(year, mo(m[2]), m[1]), endDate: ymd(year, mo(m[4]), m[3]) };
  m = text.match(/(\d{1,2})\.\s*([a-zæøå]+)/i);
  if (m && mo(m[2])) return { startDate: ymd(year, mo(m[2]), m[1]), endDate: ymd(year, mo(m[2]), m[1]) };
  return null;
}

export default {
  id: 'tennis-dk',
  name: 'Dansk Tennis Forbund – Pickleball Tour',
  homepage: URL_,
  method: 'HTML parsing of the tour list (WordPress page). Linked tournamentsoftware pages are behind a cookie wall and not scraped; single events are added by hand on request.',

  async fetch({ log }) {
    const html = await get(URL_);
    const out = [];

    // Each "Pickleball Tour YYYY" heading followed by a <ul> of events.
    const sections = [...html.matchAll(/Pickleball Tour (\d{4})\s*<\/strong>\s*<\/h\d>\s*<ul>([\s\S]*?)<\/ul>/gi)];
    for (const [, year, ul] of sections) {
      for (const [, li] of ul.matchAll(/<li>([\s\S]*?)<\/li>/gi)) {
        const href = li.match(/<a[^>]+href="([^"]+)"/)?.[1] ?? null;
        const linkText = clean(li.match(/<a[^>]*>([\s\S]*?)<\/a>/)?.[1]?.replace(/<[^>]+>/g, ''));
        const text = clean(decodeEntities(li.replace(/<a[\s\S]*?<\/a>/g, '').replace(/<[^>]+>/g, ' ')));
        const m = text?.match(/^([^:]+):\s*(.+?)\.?$/);
        if (!m) continue;
        const dates = parseDaRange(m[1], year);
        if (!dates) {
          log(`unparseable date "${m[1]}"`);
          continue;
        }
        // "DTF Pickleball Master – Tunnel Arena" → name + venue as written on the page
        const [name, venue] = m[2].split(/\s+[–-]\s+/);
        out.push({
          sourceId: `${year}:${name}`,
          name: name.trim(),
          url: href || URL_,
          ...dates,
          datePrecision: 'day',
          venue: venue?.trim() || null,
          country: 'DK',
          organizer: 'Dansk Tennis Forbund',
          tour: `DTF Pickleball Tour ${year}`,
          registrationStatus: /tilmeld/i.test(linkText || '') && dates.endDate >= new Date().toISOString().slice(0, 10) ? 'open' : null,
        });
      }
    }

    // Danish Championships paragraph.
    const dm = html.match(/DM i Pickleball d\.\s*([^,<]+?),[^<]*?i ([A-ZÆØÅ][a-zæøå]+) (\d{4})\.?\s*(?:<a[^>]+href="([^"]+)")?/);
    if (dm) {
      const dates = parseDaRange(dm[1], dm[3]);
      if (dates) {
        out.push({
          sourceId: `${dm[3]}:DM`,
          name: `DM i Pickleball ${dm[3]} (Danish Championships)`,
          url: dm[4] || URL_,
          ...dates,
          datePrecision: 'day',
          city: dm[2],
          country: 'DK',
          organizer: 'Dansk Tennis Forbund',
          tour: 'Danish Championships',
          level: 'National Championship',
        });
      }
    }
    const byHand = new Set(BY_HAND.map((t) => pageId(t.url)));
    const listed = out.filter((t) => !byHand.has(pageId(t.url)));
    log(`${listed.length} events across ${sections.length} season list(s)`);
    return { tournaments: [...listed, ...BY_HAND] };
  },
};
