// Factory for WordPress sites running "The Events Calendar" (tribe) plugin.
// It ships a public, documented REST API: /wp-json/tribe/events/v1/events —
// structured venue, geo coordinates, organizer and categories. Several European
// federations use it (EPF, Ireland, Malta, Switzerland, Serbia).

import { get } from '../lib/http.mjs';
import { clean, countryCode, htmlToLines, todayISO, ymd } from '../lib/util.mjs';

function deadlineFrom(html) {
  const text = htmlToLines(html || '').join(' ');
  const m = text.match(/(?:registration |entry )?deadline[^0-9]{0,20}(\d{1,2})[./](\d{1,2})[./](\d{4})/i);
  return m ? ymd(m[3], m[2], m[1]) : null;
}

/**
 * @param {object} cfg
 * @param {string} cfg.id, cfg.name, cfg.homepage
 * @param {string} cfg.base           site origin, e.g. https://www.pickleballireland.ie
 * @param {string} [cfg.defaultCountry] ISO-2 used only when the venue has no country (national federation calendars)
 * @param {(e:object)=>boolean} [cfg.include] filter, e.g. to drop clinics/social events
 * @param {string} [cfg.note]         extra method note
 */
export function tribeEvents(cfg) {
  const API = `${cfg.base}/wp-json/tribe/events/v1/events`;
  return {
    id: cfg.id,
    name: cfg.name,
    homepage: cfg.homepage,
    method: `Official REST API (The Events Calendar: /wp-json/tribe/events/v1/events).${cfg.note ? ' ' + cfg.note : ''}`,

    async fetch({ log }) {
      const out = [];
      let url = `${API}?per_page=50&start_date=${todayISO()}`;
      for (let page = 0; url && page < 10; page++) {
        const data = await get(url, { as: 'json' });
        log(`page ${page + 1}: ${data.events?.length ?? 0} events (total ${data.total ?? 0})`);
        for (const e of data.events || []) {
          if (cfg.include && !cfg.include(e)) {
            log(`skipped non-competition "${clean(e.title)}"`);
            continue;
          }
          const v = e.venue && !Array.isArray(e.venue) ? e.venue : {};
          const org = Array.isArray(e.organizer) ? e.organizer[0] : e.organizer;
          const venueCountry = countryCode(v.country);
          out.push({
            sourceId: String(e.id),
            name: clean(e.title),
            url: e.website || e.url,
            image: e.image?.url ?? null,
            startDate: e.start_date?.slice(0, 10),
            endDate: e.end_date?.slice(0, 10),
            datePrecision: 'day',
            venue: clean(v.venue),
            address: clean([v.address, v.zip].filter(Boolean).join(', ')),
            city: clean(v.city),
            // An event without a venue is not assumed to be in the federation's own
            // country (Malta's calendar lists trips abroad, for example).
            country: venueCountry || (v.venue ? cfg.defaultCountry ?? null : null),
            lat: v.geo_lat ? Number(v.geo_lat) : null,
            lng: v.geo_lng ? Number(v.geo_lng) : null,
            organizer: clean(org?.organizer) || cfg.organizer || null,
            tour: (e.categories || []).map((c) => clean(c.name)).filter(Boolean).join(', ') || null,
            registrationCloses: deadlineFrom(e.description || e.excerpt),
          });
        }
        url = data.next_rest_url || null;
      }
      return { tournaments: out };
    },
  };
}

const NON_COMPETITION = /\b(school|clinic|camp|course|fest(ival)?|social|open play|training|workshop|try pickleball|taster)\b/i;
export const competitionsOnly = (e) => !NON_COMPETITION.test(clean(e.title) || '');

export const epf = tribeEvents({
  id: 'epf',
  name: 'European Pickleball Federation',
  homepage: 'https://europeanpickleballfederation.org/tournaments/',
  base: 'https://europeanpickleballfederation.org',
  note: 'The calendar has not been updated since 2024.',
});

export const ireland = tribeEvents({
  id: 'pickleball-ireland',
  name: 'Pickleball Ireland',
  homepage: 'https://www.pickleballireland.ie/events/',
  base: 'https://www.pickleballireland.ie',
  defaultCountry: 'IE',
  organizer: 'Pickleball Ireland',
});

export const malta = tribeEvents({
  id: 'pickleball-malta',
  name: 'Pickleball Malta',
  homepage: 'https://pickleball-malta.com/index.php/events/',
  base: 'https://pickleball-malta.com',
  defaultCountry: 'MT',
  include: competitionsOnly,
  note: 'Clinics, schools and festivals are filtered out.',
});

export const switzerland = tribeEvents({
  id: 'swiss-pickleball',
  name: 'Swiss Pickleball Association',
  homepage: 'https://pickleballverband.ch/',
  base: 'https://pickleballverband.ch',
  defaultCountry: 'CH',
  include: competitionsOnly,
  note: 'Most Swiss tournaments are published on Tournated, which is collected separately.',
});

export const serbia = tribeEvents({
  id: 'pickleball-serbia',
  name: 'Pickleball Serbia',
  homepage: 'https://pickleballserbia.org/events-page/',
  base: 'https://pickleballserbia.org',
  defaultCountry: 'RS',
  include: competitionsOnly,
});

export const germany = tribeEvents({
  id: 'dpv',
  name: 'Deutscher Pickleball Verband',
  homepage: 'https://deutscher-pickleball-verband.de/events/',
  base: 'https://deutscher-pickleball-verband.de',
  defaultCountry: 'DE',
  include: competitionsOnly,
});
