// Pickleball Global (pickleball.global), The APP's tournament platform.
//
// PERMISSION: pickleball.global's robots.txt only admits Googlebot. EuroPickle's
// owner has been given permission to include Pickleball Global's tournaments
// (confirmed 17 Dec 2026). This adapter therefore skips the robots check, and
// it says so on the site. Without that permission it must not run.
//
// How data is exposed: the public /tournaments page is filled by the same JSON
// list endpoint its own JavaScript calls
// (index.php?option=com_socialnet&task=socialgames.fetch_list, POST). We send the
// page's own default filters with region = EU, for this year and next year, and
// follow the pages (48 per page). Each event has title, dates, registration window,
// address, coordinates, image, tier and organiser. The record's `country` field is
// unreliable (often "US"), so the country comes from its flag (`ccode`, e.g. "IT.png").

import { get } from '../lib/http.mjs';
import { clean, decodeEntities, isEuropean, todayISO } from '../lib/util.mjs';

const BASE = 'https://pickleball.global';
const LIST = `${BASE}/index.php?option=com_socialnet&task=socialgames.fetch_list`;
const PER_PAGE = 48;
const MAX_DAYS = 60; // longer entries are year-round ladders or leagues, not tournaments

function filters(year, page) {
  return new URLSearchParams({
    view_type: 'list', game_year: String(year), game_name: '', game_region: 'EU', game_tier: '', game_skill: '',
    game_age: '', tournament_age: '0', tournament_ntrpfrom: '0', hiddenBanners: '', startdate: 'allYear',
    enddate: 'allYear', showHiddenTournaments: '1', s_event_type: '4', page_no: String(page), sort_by: '',
    sort_direction: '', per_page: String(PER_PAGE),
  }).toString();
}

async function fetchPage(year, page) {
  const raw = await get(LIST, {
    ignoreRobots: true, // permission granted, see header
    method: 'POST',
    body: filters(year, page),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' },
  });
  // The endpoint sometimes prefixes PHP notices before the JSON.
  const start = raw.indexOf('{"data"');
  if (start < 0) throw new Error('unexpected response from the list endpoint (no JSON)');
  return JSON.parse(raw.slice(start));
}

const validDate = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') && !d.startsWith('0000') ? d : null);

function regStatus(opens, closes, today) {
  if (opens && today < opens) return 'upcoming';
  if (closes && today > closes) return 'closed';
  if (opens || closes) return 'open';
  return null;
}

export default {
  id: 'pickleball-global',
  name: 'Pickleball Global',
  homepage: 'https://pickleball.global/tournaments',
  method:
    "Collected with permission from Pickleball Global (granted to EuroPickle's owner, Dec 2026). Its robots.txt only admits Googlebot, so the robots check is skipped for this source only. Data: the JSON list endpoint behind the public /tournaments page, region Europe, this year and next.",
  permission: 'Granted to the EuroPickle owner by Pickleball Global, December 2026.',

  async fetch({ log }) {
    const today = todayISO();
    const year = Number(today.slice(0, 4));
    const byId = new Map();
    for (const y of [year, year + 1]) {
      for (let page = 1; page <= 10; page++) {
        const d = await fetchPage(y, page);
        const rows = Array.isArray(d.data) ? d.data : [];
        rows.forEach((e) => byId.set(e.id, e));
        log(`${y} page ${page}: ${rows.length} (total ${d.total_records})`);
        if (rows.length < PER_PAGE || page * PER_PAGE >= Number(d.total_records || 0)) break;
      }
    }

    const out = [];
    for (const e of byId.values()) {
      const start = validDate(e.intro_date);
      if (!start) continue;
      const end = validDate(e.enddate);
      if (end && (Date.parse(end) - Date.parse(start)) / 86_400_000 > MAX_DAYS) continue;
      const country = (e.ccode || '').replace(/\.png$/i, '').toUpperCase() || null;
      if (country && !isEuropean(country)) continue;
      const opens = validDate(e.reg_intro_date);
      const closes = validDate(e.reg_deadline_date);
      const hasPage = e.event_link && e.event_link.startsWith('/');
      const lat = Number(e.latitude), lng = Number(e.longitude);
      out.push({
        sourceId: String(e.id),
        name: clean(decodeEntities(e.session_title || '')),
        // Events without a public page get a unique anchor on the list page, so they never merge by URL.
        url: hasPage ? BASE + e.event_link : `${BASE}/tournaments#pg-${e.id}`,
        image: e.gameimgpath ? `${BASE}/${e.gameimgpath.replace(/^\//, '')}` : e.filename_thumb || null,
        startDate: start,
        endDate: end && end >= start ? end : start,
        datePrecision: 'day',
        venue: clean(decodeEntities((e.address || e.court_txt || '').split(',')[0] || '')) || null,
        address: clean(decodeEntities(e.address || '')) || null,
        country,
        lat: Number.isFinite(lat) && lat !== 0 ? lat : null,
        lng: Number.isFinite(lng) && lng !== 0 ? lng : null,
        organizer: clean(decodeEntities([e.u_name, e.u_lastname].filter(Boolean).join(' '))) || null,
        level: clean(e.tier_level) || null,
        tour: e.event_type_title && e.event_type_title !== 'TOURNAMENT' ? clean(e.event_type_title) : null,
        registrationOpens: opens,
        registrationCloses: closes,
        registrationStatus: regStatus(opens, closes, today),
      });
    }
    log(`${byId.size} European events listed, ${out.length} kept`);
    return { tournaments: out };
  },
};
