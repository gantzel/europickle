// England Pickleball League (Pickleball England): the national inter-club league, made up
// of regional leagues that each run on PickleBook.
//
// How data is exposed: pickleballengland.org/england-pickleball-league/ links every
// regional league's PickleBook page (/a/pbe/leagues/<id>). Each league's home page has a
// title ("SWPL West 2026/27 - Pickleball England") and a hand-written description that
// lists the match days ("Round 1: Sunday 22 November 2026", "Round 1 - 10/01/2027").
// The season runs from the first to the last date stated. A league whose page states
// no dates is skipped. Both robots.txt files allow these pages.

import { get } from '../lib/http.mjs';
import { clean, decodeEntities, monthFromName, ymd } from '../lib/util.mjs';

const PAGE = 'https://www.pickleballengland.org/england-pickleball-league/';
const PB = 'https://www.picklebook.org/a/pbe/leagues/';

/** Every date written in a text, as YYYY-MM-DD. "22 November 2026", "3rd Jan 2027", "10/01/2027" (UK day first). */
export function datesIn(text) {
  const out = [];
  for (const m of text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(20\d\d)\b/g)) {
    const mo = monthFromName(m[2]);
    if (mo && m[1] <= 31) out.push(ymd(m[3], mo, m[1]));
  }
  for (const m of text.matchAll(/\b(\d{1,2})[/.](\d{1,2})[/.](20\d\d)\b/g)) {
    if (m[2] >= 1 && m[2] <= 12 && m[1] <= 31) out.push(ymd(m[3], m[2], m[1]));
  }
  return out.sort();
}

export default {
  id: 'england-league',
  name: 'England Pickleball League',
  homepage: PAGE,
  method: "League links on Pickleball England's EPL page; season dates from the match days each league's PickleBook page states.",

  async fetch({ log }) {
    const ids = [...new Set([...(await get(PAGE)).matchAll(/picklebook\.org\/a\/pbe\/leagues\/([A-Za-z0-9]{16})/g)].map((m) => m[1]))];
    log(`${ids.length} leagues linked`);
    const out = [];
    for (const id of ids) {
      const url = PB + id;
      let html;
      try {
        html = await get(url);
      } catch (err) {
        log(`${id}: ${err.message}`);
        continue;
      }
      const title = html.match(/<meta property="og:title" content="([^"]*)"/)?.[1];
      const name = clean(decodeEntities(title || '').replace(/\s*-\s*Pickleball England\s*$/i, ''));
      // The league's own description sits in the Quill editor block; the rest of the page is chrome.
      const body = html.match(/quill[\s\S]*?<\/style>\s*<div[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<footer/)?.[1] || '';
      const dates = datesIn(decodeEntities(body.replace(/<[^>]+>/g, ' ')));
      if (!name || dates.length < 2) {
        log(`${name || id}: no season dates stated, skipped`);
        continue;
      }
      out.push({
        sourceId: id,
        kind: 'league',
        name,
        url,
        startDate: dates[0],
        endDate: dates.at(-1),
        datePrecision: 'day',
        country: 'GB',
        organizer: 'Pickleball England',
        tour: 'England Pickleball League',
      });
    }
    return { tournaments: out };
  },
};
