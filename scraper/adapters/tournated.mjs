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
//
// Formats & DUPR: for upcoming tournaments we read the public detail page, whose
// flight payload carries the tournament's own settings (isDuprRatingEnabled,
// isDuprRequired) and each category (type single/doubles, gender, age limits,
// min/max DUPR). Only those fields are used.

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

/** The complete JSON object starting at s[k] ('{'), or null. */
function objectAt(s, k) {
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
      return JSON.parse(s.slice(k, e + 1));
    } catch {
      return null; // not a standalone object
    }
}

/** Pull every complete JSON object whose __typename is PublicTournament. */
export function parseTournaments(html) {
  const s = flight(html);
  const found = new Map();
  for (const m of s.matchAll(/\{"id":(\d+),"title":"/g)) {
    const o = objectAt(s, m.index);
    if (o?.__typename === 'PublicTournament') found.set(o.id, o);
  }
  const meta = s.match(/"total":(\d+),"hasMore":(true|false),"__typename":"PublicTournamentListResult"/);
  return { tournaments: [...found.values()], total: meta ? Number(meta[1]) : null, hasMore: meta?.[2] === 'true' };
}

/** DUPR setting + categories from a tournament's public detail page. */
export function parseDetail(html) {
  const s = flight(html);
  const flag = (k) => {
    const m = s.match(new RegExp(`"${k}":(true|false)`));
    return m ? m[1] === 'true' : null;
  };
  const cats = new Map();
  for (const m of s.matchAll(/"category":\{/g)) {
    const o = objectAt(s, m.index + '"category":'.length);
    if (o?.__typename === 'TournamentCategory' && o.name) cats.set(o.id ?? o.name, o);
  }
  const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const classes = [...cats.values()].map((o) => ({
    name: clean(o.name),
    type: /^single/i.test(o.type) ? 'singles' : /^double/i.test(o.type) ? 'doubles' : null,
    mixed: /mixed/i.test(o.gender || ''),
    minAge: num(o.ageFrom),
    maxAge: num(o.ageTo),
    isDupr: false,
    minDupr: num(o.minDUPRSkillLevel),
    maxDupr: num(o.maxDUPRSkillLevel),
  }));
  return { duprRated: flag('isDuprRatingEnabled') || flag('isDuprRequired') || null, classes };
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
    const today = new Date().toISOString().slice(0, 10);
    let detailed = 0;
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
      const draft = out[out.length - 1];
      if ((draft.endDate || draft.startDate || '') >= today) {
        try {
          const { duprRated, classes } = parseDetail(await get(draft.url));
          if (duprRated) draft.duprRated = true;
          if (classes.length) draft.classes = classes;
          detailed++;
        } catch (err) {
          log(`detail ${t.id} failed: ${err.message}`);
        }
      }
    }
    log(`${detailed} detail pages read for formats & DUPR`);
    return { tournaments: out };
  },
};
