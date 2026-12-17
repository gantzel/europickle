// PickleballTournaments.com (Pickleball.com).
//
// PERMISSION: Pickleball.com's Terms of Use forbid automated data extraction
// "unless authorized under a separate written agreement". EuroPickle's owner has
// been given the go-ahead by PickleballTournaments.com (17 Dec 2026). Without that
// permission this adapter must not run. robots.txt allows /search and /tournaments/.
//
// How data is exposed: the public search page (/search, region "Europe") gets its
// results from a Next.js server action called "getTournaments". We call that same
// action with the page's own Europe filter, once for upcoming events and once with
// past events included. The action id changes on every deploy, so we keep the last
// working id in a cache and look it up again in the page's JS chunks when needed.
// For upcoming events we also read the public tournament page (schema.org SportsEvent
// plus page data) to get venue, address, organiser and registration dates.

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { get } from '../lib/http.mjs';
import { clean, decodeEntities, isoToLocalDate, monthFromName, todayISO, ymd } from '../lib/util.mjs';

const BASE = 'https://pickleballtournaments.com';
const CACHE = join(dirname(fileURLToPath(import.meta.url)), '..', 'cache', 'pickleballtournaments-action.json');

// The site's own "Europe" region (same values as its Europe search link).
const EUROPE_FILTER = {
  keyword: null, showAll: false, locationType: 'region', placeKeyword: 'Europe',
  place: { place_id: 'ChIJhdqtz4aI7UYRefD8s-aZ73I', formatted_address: 'Europe' },
  center: { lat: 54.5259614, lng: 15.2551187 },
  bounds: { ne_lat: 68.35516402975539, ne_lng: 36.444713183188014, sw_lat: 22.837528730295368, sw_lng: -13.659909741717627 },
  googlePlaceId: 'ChIJhdqtz4aI7UYRefD8s-aZ73I', dateFrom: null, dateTo: null, pastTours: false, zoomLevel: 3,
  currentPage: 1, tournamentFilter: null, partner: null, clubId: null, eventFormats: ['all'], loading: false,
  // Required by the action. A neutral point (Europe's centre); no user data is sent.
  userLocation: { query: '', lat: 54.5259614, lng: 15.2551187, city: '', region: '', country: '' },
};

const ISO3 = {
  AUT: 'AT', BEL: 'BE', BGR: 'BG', HRV: 'HR', CYP: 'CY', CZE: 'CZ', DNK: 'DK', EST: 'EE', FIN: 'FI', FRA: 'FR', DEU: 'DE',
  GRC: 'GR', HUN: 'HU', ISL: 'IS', IRL: 'IE', ITA: 'IT', LVA: 'LV', LTU: 'LT', LUX: 'LU', MLT: 'MT', NLD: 'NL', NOR: 'NO',
  POL: 'PL', PRT: 'PT', ROU: 'RO', SVK: 'SK', SVN: 'SI', ESP: 'ES', SWE: 'SE', CHE: 'CH', GBR: 'GB', UKR: 'UA', SRB: 'RS',
  TUR: 'TR', MNE: 'ME', ALB: 'AL', BIH: 'BA', MKD: 'MK', MDA: 'MD', GEO: 'GE', ARM: 'AM', AND: 'AD', MCO: 'MC', LIE: 'LI',
};

async function findActionId(log) {
  const page = await get(`${BASE}/search`);
  const chunks = [...new Set(page.match(/\/_next\/static\/chunks\/[^"' ]+\.js/g) || [])];
  for (const c of chunks) {
    const js = await get(BASE + c, { minDelayMs: 300 });
    const m = js.match(/createServerReference\)\("([0-9a-f]{40,})",[^)]*?"getTournaments"\)/);
    if (m) {
      log(`found getTournaments action in ${c.split('/').pop()}`);
      return m[1];
    }
  }
  throw new Error('getTournaments server action not found in the search page scripts');
}

async function search(actionId, extra) {
  const text = await get(`${BASE}/search`, {
    method: 'POST',
    body: JSON.stringify([{ ...EUROPE_FILTER, ...extra }]),
    headers: { 'Next-Action': actionId, Accept: 'text/x-component', 'Content-Type': 'text/plain;charset=UTF-8' },
    retries: 0,
  });
  const line = text.split('\n').find((l) => l.startsWith('1:'));
  if (!line) throw new Error('unexpected server action response');
  const res = JSON.parse(line.slice(2));
  if (res.error || !res.data) throw new Error(`search failed: ${res.error || 'no data'}`);
  return res.data;
}

async function searchAll(actionId, pastTours) {
  const items = [];
  for (let page = 1; page <= 10; page++) {
    const d = await search(actionId, { pastTours, currentPage: page });
    items.push(...(d.items || []));
    if (!d.items?.length || items.length >= d.totalCount) break;
  }
  return items;
}

/** "Oct 15 2026" → "2026-10-15" */
const pbtDate = (s) => {
  const m = (s || '').match(/^([A-Za-z]{3,}) (\d{1,2}),? (\d{4})$/);
  return m && monthFromName(m[1]) ? ymd(m[3], monthFromName(m[1]), m[2]) : null;
};

async function details(slug) {
  const html = await get(`${BASE}/tournaments/${slug}`);
  let flight = '';
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,"((?:\\.|[^"\\])*)"\]\)/g)) {
    try {
      flight += JSON.parse(`"${m[1]}"`);
    } catch {
      /* skip */
    }
  }
  const field = (k) => flight.match(new RegExp(`"${k}":"([^"]*)"`))?.[1] || null;
  const ld = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => {
      try {
        return JSON.parse(m[1]);
      } catch {
        return null;
      }
    })
    .find((o) => o?.['@type'] === 'SportsEvent');
  return {
    venue: field('venueName'),
    street: field('street'),
    cityStateZip: field('cityStateZip'),
    city: field('city') || ld?.location?.address?.addressLocality || null,
    organizer: ld?.organizer?.name || field('clubTitle'),
    image: field('imgUrl'),
    regOpens: pbtDate(field('regOpenDate')),
    regCloses: pbtDate(field('regCloseDate')),
  };
}

export default {
  id: 'pickleballtournaments',
  name: 'PickleballTournaments.com',
  homepage:
    'https://pickleballtournaments.com/search?location_type=region&place_keyword=Europe&place_id=ChIJhdqtz4aI7UYRefD8s-aZ73I',
  method:
    "Collected with permission from PickleballTournaments.com (go-ahead given to EuroPickle's owner, Dec 2026). Uses the site's own Europe region search (the getTournaments action behind /search) plus the public tournament pages for upcoming events.",
  permission: 'Go-ahead given to the EuroPickle owner by PickleballTournaments.com, December 2026.',

  async fetch({ log }) {
    const cached = JSON.parse(await readFile(CACHE, 'utf8').catch(() => '{}'));
    let actionId = cached.actionId;
    let upcoming;
    try {
      if (!actionId) throw new Error('no cached action id');
      upcoming = await searchAll(actionId, false);
    } catch (err) {
      log(`cached action id not usable (${err.message}); looking it up again`);
      actionId = await findActionId(log);
      upcoming = await searchAll(actionId, false);
    }
    await writeFile(CACHE, JSON.stringify({ actionId, foundAt: new Date().toISOString() }, null, 1));
    const withPast = await searchAll(actionId, true);
    const byId = new Map([...withPast, ...upcoming].map((t) => [t.id, t]));
    const upcomingIds = new Set(upcoming.map((t) => t.id));
    log(`Europe search: ${upcoming.length} upcoming, ${byId.size} including this season's past events`);

    const today = todayISO();
    const out = [];
    for (const t of byId.values()) {
      if (t.isCanceled) continue;
      const [cityPart, iso3] = (t.location || '').split(/,\s*(?=[A-Z]{3}$)/);
      const country = ISO3[iso3] ?? null;
      if (!country) continue; // outside Europe (the map bounds reach into North Africa / Middle East)
      const d = upcomingIds.has(t.id) ? await details(t.slug).catch((e) => (log(`details failed for ${t.slug}: ${e.message}`), {})) : {};
      const opens = d.regOpens ?? null;
      const closes = d.regCloses ?? null;
      out.push({
        sourceId: t.id,
        name: clean(decodeEntities(t.title || '')),
        url: `${BASE}/tournaments/${t.slug}`,
        image: t.logo || d.image || null,
        imageIsLogo: true,
        startDate: isoToLocalDate(t.dateFrom, 'Europe/Paris'),
        endDate: isoToLocalDate(t.dateTo || t.dateFrom, 'Europe/Paris'),
        datePrecision: 'day',
        venue: d.venue ? clean(d.venue) : null,
        address: d.street ? clean([d.street, d.cityStateZip].filter(Boolean).join(', ')) : null,
        city: clean(d.city || cityPart) || null,
        country,
        lat: Number.isFinite(t.lat) ? t.lat : null,
        lng: Number.isFinite(t.lng) ? t.lng : null,
        organizer: d.organizer ? clean(d.organizer) : null,
        registrationOpens: opens,
        registrationCloses: closes,
        registrationStatus: t.isRegistrationClosed ? 'closed' : opens && today < opens ? 'upcoming' : upcomingIds.has(t.id) ? 'open' : null,
      });
    }
    return { tournaments: out };
  },
};
