// Pickleball Paris (pickleball-paris.com): the organiser's own site for the Skechers
// Pickleball Paris Open.
//
// How data is exposed: a public page per edition (/pages/skechers-pickleball-paris-open-YYYY),
// linked from the homepage, in plain French text: "se déroulera du 21 au 25 mai 2027, au
// Centre Sportif …, (address, postcode city)", then a day-by-day list of events
// ("Double mixte +50"). robots.txt allows these pages. Only the facts are read; no
// descriptions are copied. Registration runs on TournoiPickleball.fr; the page does not
// say whether it is open, so no status is given.

import { get } from '../lib/http.mjs';
import { clean, htmlToLines, monthFromName, ymd } from '../lib/util.mjs';

const BASE = 'https://pickleball-paris.com';
const PAGE_RX = /\/pages\/skechers-pickleball-paris-open-(\d{4})\b/g;
const LOGO = `${BASE}/cdn/shop/files/PickleballParis_sansfond.png?width=600`;
const WHEN_RX = /du (\d{1,2})(?:\s+(\p{L}+))? au (\d{1,2}) (\p{L}+) (\d{4})/iu;
const WHERE_RX = /au (Centre Sportif [^,(]+?)\s*,?\s*\(([^()]*?),\s*(\d{5}) ([^()]+?)\)/i;
const EVENT_RX = /\b(?:Simple|Double)\s+(?:femme|homme|mixte)\s+\+\s?\d{2}\b/gi;

export default {
  id: 'pickleball-paris',
  name: 'Pickleball Paris',
  homepage: `${BASE}/`,
  method: "The organiser's own page for the Skechers Pickleball Paris Open",
  async fetch({ log }) {
    const home = await get(`${BASE}/`);
    const years = [...new Set([...home.matchAll(PAGE_RX)].map((m) => m[1]))];
    const tournaments = [];
    for (const year of years) {
      const url = `${BASE}/pages/skechers-pickleball-paris-open-${year}`;
      const text = htmlToLines(await get(url)).join(' ');
      const w = text.match(WHEN_RX);
      const endMonth = w && monthFromName(w[4]);
      const startMonth = w && (w[2] ? monthFromName(w[2]) : endMonth);
      if (!startMonth || !endMonth || w[5] !== year) {
        log(`${year}: no dates found on the page`);
        continue;
      }
      const place = text.match(WHERE_RX);
      const events = [...new Set((text.match(EVENT_RX) || []).map(clean))];
      tournaments.push({
        sourceId: `paris-open-${year}`,
        name: `Skechers Pickleball Paris Open ${year}`,
        url,
        image: LOGO,
        imageIsLogo: true,
        startDate: ymd(w[5], startMonth, w[1]),
        endDate: ymd(w[5], endMonth, w[3]),
        venue: place ? clean(place[1]) : null,
        address: place ? clean(`${place[2]}, ${place[3]} ${place[4]}`) : null,
        city: place ? clean(place[4]) : null,
        country: 'FR',
        organizer: 'Pickleball Paris',
        level: text.match(/niveau (K\d+)/i)?.[1] || null,
        courts: Number(text.match(/sur (\d+) terrains/i)?.[1]) || null,
        duprRated: /identifiant DUPR[^.]*résultats/i.test(text) || null,
        classes: events.map((name) => ({ name })),
      });
    }
    log(`${tournaments.length} edition(s)`);
    return { tournaments };
  },
};
