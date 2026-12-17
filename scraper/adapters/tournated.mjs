// Tournated (tournated.com) — multi-sport tournament platform used by several
// European pickleball federations and clubs (Latvia, Lithuania, Estonia,
// Poland, Ukraine, Switzerland, RTA …).
//
// How data is exposed: a Next.js app. The public listing page
// /tournaments?sport=6&country=XX (sport 6 = Pickleball; URLs of this form are
// in Tournated's own sitemap) server-renders the first 10 tournaments as JSON
// inside the React flight payload. "Load more" uses a client-side GraphQL call
// we don't touch, so we query one European country at a time — each country
// has far fewer than 10 upcoming events. Detail pages also carry schema.org
// SportsEvent JSON-LD. robots.txt allows everything.

import { get } from '../lib/http.mjs';
import { EUROPE, clean, isEuropean, isoToLocalDate } from '../lib/util.mjs';

const BASE = 'https://tournated.com';
const PICKLEBALL = 6;

/** Concatenate the self.__next_f flight chunks into one decoded string. */
function flight(html) {
  let s = '';
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,"((?:\\.|[^"\\])*)"\]\)/g)) {
    try {
      s += JSON.parse(`"${m[1]}"`);
    } catch {
      /* skip malformed chunk */
    }
  }
  return s;
}

/** Pull every complete JSON object whose __typename is PublicTournament. */
export function parseTournaments(html) {
  const s = flight(html);
  const found = new Map();
  for (const m of s.matchAll(/\{"id":(\d+),"title":"/g)) {
    const k = m.index;
    let depth = 0, inStr = false, esc = false, e = k;
    for (; e < s.length && e < k + 200_000; e++) {
      const c = s[e];
      if (inStr) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) break;
    }
    try {
      const o = JSON.parse(s.slice(k, e + 1));
      if (o.__typename === 'PublicTournament') found.set(o.id, o);
    } catch {
      /* not a standalone object */
    }
  }
  const meta = s.match(/"total":(\d+),"hasMore":(true|false),"__typename":"PublicTournamentListResult"/);
  return { tournaments: [...found.values()], total: meta ? Number(meta[1]) : null, hasMore: meta?.[2] === 'true' };
}

export default {
  id: 'tournated',
  name: 'Tournated',
  homepage: 'https://tournated.com/tournaments?sport=6',
  method: 'Server-rendered listing per European country (sport=6, pickleball): JSON from the Next.js flight payload. No private API used.',

  async fetch({ log }) {
    const seen = new Map();
    let truncated = 0;
    for (const cc of Object.keys(EUROPE)) {
      const { tournaments, total, hasMore } = parseTournaments(await get(`${BASE}/tournaments?sport=${PICKLEBALL}&country=${cc}`));
      if (tournaments.length) log(`${cc}: ${tournaments.length}${total != null ? ` of ${total}` : ''}`);
      if (hasMore) truncated++;
      for (const t of tournaments) seen.set(t.id, t);
    }
    if (truncated) log(`⚠ ${truncated} country listing(s) had more than one page — only the first 10 were read`);

    const out = [];
    for (const t of seen.values()) {
      const venue = t.venues?.[0] || {};
      const country = (venue.country || t.country || '').toUpperCase();
      if (!isEuropean(country)) continue; // listing can include featured events from elsewhere
      const tz = t.timeZone || 'Europe/Paris';
      out.push({
        sourceId: String(t.id),
        name: clean(t.title),
        url: `${BASE}/tournament/${t.id}`,
        image: t.poster || t.coverPhoto || null,
        startDate: isoToLocalDate(t.startDate, tz),
        endDate: isoToLocalDate(t.endDate, tz),
        datePrecision: 'day',
        venue: clean(venue.title),
        address: clean(t.address),
        city: clean(venue.city || t.city),
        country,
        organizer: clean(t.organizer?.organizationName) || clean(t.platform?.title),
        tour: clean(t.league?.title) || clean(t.platform?.title),
        registrationOpens: t.registrationStartDate || null,
        registrationCloses: t.entryDeadline || null,
        registrationStatus: t.closeRegistration ? 'closed' : null,
      });
    }
    return { tournaments: out };
  },
};
