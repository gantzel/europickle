// European Pickleball Federation (europeanpickleballfederation.org).
//
// How data is exposed: WordPress with "The Events Calendar" plugin, which ships
// a public, documented REST API: /wp-json/tribe/events/v1/events. This is the
// cleanest source structurally (venue, geo coordinates, organizer, categories).
// Note: at the time of writing the EPF calendar has not been updated since
// 2024, so it usually returns 0 upcoming events — the adapter is ready for
// when they publish again. EPF also links to each member country's own
// tournament page (see /tournaments-by-country/), listed in sources.json.

import { get } from '../lib/http.mjs';
import { clean, countryCode, htmlToLines, todayISO, ymd } from '../lib/util.mjs';

const API = 'https://europeanpickleballfederation.org/wp-json/tribe/events/v1/events';

function deadlineFrom(html) {
  const text = htmlToLines(html || '').join(' ');
  const m = text.match(/(?:registration )?deadline[^0-9]{0,20}(\d{1,2})[./](\d{1,2})[./](\d{4})/i);
  return m ? ymd(m[3], m[2], m[1]) : null;
}

export default {
  id: 'epf',
  name: 'European Pickleball Federation',
  homepage: 'https://europeanpickleballfederation.org/tournaments/',
  method: 'Official REST API (The Events Calendar: /wp-json/tribe/events/v1/events).',

  async fetch({ log }) {
    const out = [];
    let url = `${API}?per_page=50&start_date=${todayISO()}`;
    for (let page = 0; url && page < 10; page++) {
      const data = await get(url, { as: 'json' });
      log(`page ${page + 1}: ${data.events?.length ?? 0} events (total ${data.total ?? 0})`);
      for (const e of data.events || []) {
        const v = e.venue && !Array.isArray(e.venue) ? e.venue : {};
        const org = Array.isArray(e.organizer) ? e.organizer[0] : e.organizer;
        const deadline = deadlineFrom(e.description || e.excerpt);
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
          country: countryCode(v.country),
          lat: v.geo_lat ? Number(v.geo_lat) : null,
          lng: v.geo_lng ? Number(v.geo_lng) : null,
          organizer: clean(org?.organizer),
          tour: (e.categories || []).map((c) => clean(c.name)).filter(Boolean).join(', ') || null,
          registrationCloses: deadline,
        });
      }
      url = data.next_rest_url || null;
    }
    return { tournaments: out };
  },
};
