// Tours: series of separate tournaments ("stops") under one name, often with points.
//
// Sources don't agree on what a "tour" is: their tour fields also hold platform names
// (Tournated), team-entry lists or one event split into divisions. So tours are a fixed,
// hand-checked list. A tournament belongs to a tour when its own tour field or its name
// says so. Nothing else is inferred, and a tour needs at least two stops to be shown.

import { get } from './http.mjs';
import { decodeEntities } from './util.mjs';

const TOURS = [
  {
    id: 'ppa-tour-europe', name: 'PPA Tour Europe', organizer: 'PPA Tour Europe', url: 'https://ppatoureurope.com/', siteImage: true,
    match: (t) => t.tour === 'PPA Tour Europe' || /^PPA (tour europe|spain|italy)\b/i.test(t.name),
  },
  {
    id: 'rta-pro-tour', name: 'RTA Pro Tour', organizer: 'RTA Pickleball Tour', url: 'https://rtapickleballtour.com/', siteImage: true,
    match: (t) => t.tour === 'RTA Pro Tour',
  },
  {
    id: 'rta-amateur-tour', name: 'RTA Amateur Tour', organizer: 'RTA Pickleball Tour', url: 'https://rtapickleballtour.com/', siteImage: true,
    match: (t) => t.tour === 'RTA Amateur Tour',
  },
  {
    id: 'nordic-pickleball-league', name: 'Nordic Pickleball League', organizer: 'Nordic Pickleball League', url: 'https://www.nordicpbleague.com/#tour',
    match: (t) => t.tour === 'Nordic Pickleball League' || /^NPL \d{4}\b/.test(t.name),
  },
  {
    id: 'dtf-pickleball-tour', name: 'DTF Pickleball Tour', organizer: 'Dansk Tennis Forbund', url: 'https://tennis.dk/pickleball-tour/',
    match: (t) => /^DTF Pickleball Tour\b/.test(t.tour || ''),
  },
  {
    id: 'swiss-pickleball-tour', name: 'Swiss Pickleball Tour', organizer: 'Swiss Pickleball Association', url: 'https://pickleballverband.ch/',
    match: (t) => /^SPT \d{4}\b|\bSwiss Pickleball Tour\b/i.test(t.name),
  },
  {
    id: 'pickleb-series', name: 'PickleB Series', organizer: null, url: null,
    match: (t) => /^PickleB \d{4} Series\b/i.test(t.name),
  },
  {
    id: 'nvz-tour', name: 'NVZ Tour', organizer: null, url: null,
    match: (t) => /\bNVZ Tour\b/i.test(`${t.name} ${t.tour || ''}`),
  },
  {
    id: 'portugal-pickleball-tour', name: 'Portugal Pickleball Tour', organizer: null, url: null,
    match: (t) => /Portugal Pickleball Tour/i.test(t.tour || '') || /\bPPT\b.*\bSTAGE\b/i.test(t.name),
  },
  {
    id: 'swedish-pickleball-tour', name: 'Swedish Pickleball Tour', organizer: null, url: null,
    match: (t) => t.tour === 'Swedish Pickleball Tour',
  },
  {
    id: 'italian-pickleball-tour', name: 'Italian Pickleball Tour', organizer: null, url: null,
    match: (t) => /\bITALIAN PICKLEBALL TOUR\b/i.test(t.name),
  },
  {
    // The "… inscritos / inscrites" entries are team lists for a stop, not stops.
    id: 'picklelove-tour', name: 'PickleLove Tour', organizer: null, url: null,
    match: (t) => /\bPICKLE ?LOVE ?TOUR\b/i.test(t.name) && !/INSCRIT/i.test(t.name),
  },
  {
    id: 'wpc-series', name: 'WPC Series', organizer: null, url: null,
    match: (t) => /\bWPC SERIES\b/i.test(t.name),
  },
  {
    id: 'roma-milano-open-tour', name: 'Roma Milano Open Tour', organizer: null, url: null,
    match: (t) => /\bRoma Milano Open Tour\b/i.test(t.name),
  },
  {
    id: 'grand-slam-singles', name: 'Grand Slam Singles', organizer: null, url: null,
    match: (t) => t.tour === 'Grand Slam Singles',
  },
  {
    id: 'dpv-ranglistenturniere', name: 'DPV-Ranglistenturniere', organizer: 'Deutscher Pickleball Verband', url: null,
    match: (t) => t.tour === 'DPV-Ranglistenturnier',
  },
];

/**
 * Tag each matching tournament with its tourId and return one record per tour:
 * kind 'tour', spanning its first to last stop, with the stop ids in date order.
 */
export async function buildTours(tournaments, countryName) {
  const out = [];
  for (const def of TOURS) {
    const stops = tournaments.filter((t) => t.kind === 'tournament' && !t.tourId && def.match(t));
    if (stops.length < 2) continue;
    stops.sort((a, b) => a.startDate.localeCompare(b.startDate));
    for (const s of stops) s.tourId = `tour:${def.id}`;
    const countries = [...new Set(stops.map((s) => s.country).filter(Boolean))];
    const sources = [...new Map(stops.flatMap((s) => [s.source, ...s.alsoListedOn]).map((s) => [s.id, s])).values()];
    // A stop's poster names that stop, so a tour prefers its own site's share image.
    const own = def.siteImage ? await siteImage(def.url) : null;
    const pic = own ? { image: own, imageIsLogo: false } : stops.find((s) => s.image && !s.imageIsLogo) || stops.find((s) => s.image);
    const formats = [...new Set(stops.flatMap((s) => s.formats || []))];
    out.push({
      id: `tour:${def.id}`,
      kind: 'tour',
      name: def.name,
      organizer: def.organizer || commonValue(stops.map((s) => s.organizer)),
      url: def.url, // null when the tour has no page of its own
      image: pic?.image || null,
      imageIsLogo: !!pic?.imageIsLogo,
      startDate: stops[0].startDate,
      endDate: stops.reduce((m, s) => ((s.endDate || s.startDate) > m ? s.endDate || s.startDate : m), stops[0].startDate),
      datePrecision: 'day',
      country: countries.length === 1 ? countries[0] : null,
      countries,
      countryName: countries.length === 1 ? countryName(countries[0]) : null,
      formats,
      dupr: null,
      registration: { status: null, opens: null, closes: null },
      stops: stops.map((s) => s.id),
      source: { id: sources[0].id, name: sources[0].name },
      alsoListedOn: sources.slice(1).map((s) => ({ id: s.id, name: s.name, url: s.url || null })),
    });
  }
  return out;
}

/** The og:image of a tour's own homepage (robots.txt respected), or null. */
async function siteImage(url) {
  try {
    const html = await get(url);
    const m = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    return m ? new URL(decodeEntities(m[1]), url).href : null;
  } catch (e) {
    console.warn(`  tour image ${url}: ${e.message}`);
    return null;
  }
}

/** The value all stops share, else null (never pick one at random). */
const commonValue = (vals) => (vals.length && vals.every((v) => v && v === vals[0]) ? vals[0] : null);
