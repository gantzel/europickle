// PPA Tour (ppatour.com/events): the Professional Pickleball Association's event list,
// which includes PPA Tour Europe. ppatoureurope.com shows the same European stops.
//
// How data is exposed: the public events page (Next.js) carries every event as a flat
// object in its page data: {slug, name, city, state, venue, startDate, endDate,
// registerUrl, points, country: "Europe" for European stops, …}. US events use a
// two-letter state; European ones the country name. robots.txt allows /events/.
// Registration runs on PickleballTournaments.com, so these usually merge with that source.
//
// PPA Spain was announced as seven stops. ppatour.com gives dates only for the first and
// last; PPA's news site pickleball.com also dates four more (cities still TBA). Those five
// are added by hand below and each drops out once PPA lists a stop on the same dates.

import { get } from '../lib/http.mjs';
import { countryCode, isEuropean } from '../lib/util.mjs';

const PAGE = 'https://www.ppatour.com/events/';
const ANNOUNCEMENT = 'https://www.ppatour.com/ppa-tour-announces-ppa-spain-international-expansion/';

const PPA_NEWS = 'https://pickleball.com/news/professional-pickleball-association-announces-ppa-spain';
const DIVISIONS = [{ name: 'Singles' }, { name: 'Doubles' }, { name: 'Mixed doubles' }, { name: '50+' }, { name: 'Junior' }];

const BY_HAND = [
  {
    sourceId: 'ppa-spain-125-2027-01-27',
    name: 'PPA Spain 125',
    url: PPA_NEWS,
    startDate: '2027-01-27',
    endDate: '2027-01-31',
    country: 'ES',
    organizer: 'PPA Tour Europe',
    tour: 'PPA Tour Europe',
    level: 'PPA125',
    note: 'City, venue and registration to be announced',
    classes: DIVISIONS,
  },
  {
    sourceId: 'ppa-spain-250-2027-02-24',
    name: 'PPA Spain 250',
    url: PPA_NEWS,
    startDate: '2027-02-24',
    endDate: '2027-02-28',
    country: 'ES',
    organizer: 'PPA Tour Europe',
    tour: 'PPA Tour Europe',
    level: 'PPA250',
    note: 'City, venue and registration to be announced',
    classes: DIVISIONS,
  },
  {
    sourceId: 'ppa-spain-500-2027-03-17',
    name: 'PPA Spain 500',
    url: PPA_NEWS,
    startDate: '2027-03-17',
    endDate: '2027-03-21',
    country: 'ES',
    organizer: 'PPA Tour Europe',
    tour: 'PPA Tour Europe',
    level: 'PPA500',
    note: 'City, venue and registration to be announced',
    classes: DIVISIONS,
  },
  {
    sourceId: 'ppa-spain-250-2027-04-21',
    name: 'PPA Spain 250',
    url: PPA_NEWS,
    startDate: '2027-04-21',
    endDate: '2027-04-25',
    country: 'ES',
    organizer: 'PPA Tour Europe',
    tour: 'PPA Tour Europe',
    level: 'PPA250',
    note: 'City, venue and registration to be announced',
    classes: DIVISIONS,
  },

  {
    sourceId: 'ppa-spain-500-barcelona-2027',
    name: 'PPA Spain 500 Barcelona',
    url: ANNOUNCEMENT,
    startDate: '2027-05-05',
    endDate: '2027-05-09',
    city: 'Barcelona',
    country: 'ES',
    organizer: 'PPA Tour Europe',
    tour: 'PPA Tour Europe',
    level: 'PPA500',
    note: 'Venue and registration to be announced',
    classes: DIVISIONS,
  },
];

/** The event objects in the page's React Server Component payload. */
function events(html) {
  const payload = [...html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)].map((m) => JSON.parse(`"${m[1]}"`)).join('');
  const out = new Map();
  for (const m of payload.matchAll(/\{"slug":"/g)) {
    // Each object is flat: read to the first closing brace.
    const end = payload.indexOf('}', m.index);
    try {
      const o = JSON.parse(payload.slice(m.index, end + 1));
      if (o.name && o.startDate) out.set(o.slug, o);
    } catch {
      /* not an event object */
    }
  }
  return [...out.values()];
}

const val = (v) => (typeof v === 'string' && v.startsWith('$') ? null : v ?? null);

export default {
  id: 'ppa-tour',
  name: 'PPA Tour',
  homepage: 'https://ppatoureurope.com/',
  method: "Event objects in the public ppatour.com/events page data, European stops only. PPA Spain's five announced, dated stops are added by hand until they are listed.",

  async fetch({ log }) {
    const all = events(await get(PAGE));
    const out = [];
    for (const e of all) {
      const state = val(e.state);
      const country = state && state.length > 2 ? countryCode(state) : null; // US events carry a state code
      if (!(val(e.country) === 'Europe' || isEuropean(country))) continue;
      const url = val(e.registerUrl) || val(e.externalUrl) || `${PAGE}${e.slug}/`;
      out.push({
        sourceId: e.slug,
        name: e.name,
        url,
        startDate: e.startDate,
        endDate: val(e.endDate),
        datePrecision: 'day',
        venue: val(e.venue),
        city: val(e.city),
        country,
        organizer: 'PPA Tour Europe',
        tour: 'PPA Tour Europe',
        level: e.points ? `PPA${e.points}` : null,
      });
    }
    log(`${all.length} events, ${out.length} in Europe`);
    // Drop the hand-made entry as soon as PPA lists a Barcelona stop on the same dates.
    const listed = (t) => out.some((e) => e.startDate === t.startDate && e.country === t.country);
    return { tournaments: [...out, ...BY_HAND.filter((t) => !listed(t))] };
  },
};
