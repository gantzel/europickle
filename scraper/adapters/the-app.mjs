// The APP (Association of Pickleball Players), theapp.global.
//
// The APP runs pickleball.global (collected separately, with permission; see
// pickleball-global.mjs). Its own tour site, theapp.global, has no robots restrictions and no
// scraping clause in its terms, and it publishes The APP's schedule, including
// the big European events (European Pickleball Open, English Open, …).
//
// How data is exposed: a Webflow page (/tour) with one card per event. Each card
// carries a data-tz time zone, a date line ("Nov 3 – Nov 8, 2026"), venue, title,
// logo and a link to /tour-schedule/<slug>. We keep only cards whose time zone is
// Europe/*. That time zone is the source's own statement of where the event is played.
// Cards without a time zone state no location at all (neither does their event page),
// so they are left out rather than guessed.

import { get } from '../lib/http.mjs';
import { clean, decodeEntities, monthFromName, ymd } from '../lib/util.mjs';

const BASE = 'https://www.theapp.global';

// Europe/* time zone → ISO country. Only zones that map to exactly one country.
const TZ_COUNTRY = {
  'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Lisbon': 'PT', 'Europe/Madrid': 'ES', 'Europe/Paris': 'FR',
  'Europe/Brussels': 'BE', 'Europe/Amsterdam': 'NL', 'Europe/Luxembourg': 'LU', 'Europe/Berlin': 'DE', 'Europe/Zurich': 'CH',
  'Europe/Rome': 'IT', 'Europe/Vienna': 'AT', 'Europe/Prague': 'CZ', 'Europe/Bratislava': 'SK', 'Europe/Budapest': 'HU',
  'Europe/Warsaw': 'PL', 'Europe/Copenhagen': 'DK', 'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO', 'Europe/Helsinki': 'FI',
  'Europe/Tallinn': 'EE', 'Europe/Riga': 'LV', 'Europe/Vilnius': 'LT', 'Europe/Athens': 'GR', 'Europe/Istanbul': 'TR',
  'Europe/Bucharest': 'RO', 'Europe/Sofia': 'BG', 'Europe/Belgrade': 'RS', 'Europe/Zagreb': 'HR', 'Europe/Ljubljana': 'SI',
  'Europe/Malta': 'MT', 'Europe/Kiev': 'UA', 'Europe/Kyiv': 'UA', 'Europe/Monaco': 'MC', 'Europe/Andorra': 'AD',
  'Atlantic/Reykjavik': 'IS', 'Asia/Nicosia': 'CY', 'Europe/Nicosia': 'CY',
};
const isEuropeTz = (tz) => /^Europe\//.test(tz) || tz in TZ_COUNTRY;

const textOf = (html) => clean(decodeEntities(html.replace(/<[^>]+>/g, ' ')));

/** "Nov 3 – Nov 8, 2026" | "Dec 30 – Jan 2, 2027" | "Nov 3, 2026" */
export function parseAppDates(s) {
  const t = s.replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
  let m = t.match(/^([A-Za-z]{3,}) (\d{1,2}) [–-] ([A-Za-z]{3,}) (\d{1,2}), (\d{4})$/);
  if (m && monthFromName(m[1]) && monthFromName(m[3])) {
    const m1 = monthFromName(m[1]), m2 = monthFromName(m[3]), y2 = Number(m[5]);
    return { startDate: ymd(m1 > m2 ? y2 - 1 : y2, m1, m[2]), endDate: ymd(y2, m2, m[4]) };
  }
  m = t.match(/^([A-Za-z]{3,}) (\d{1,2}) [–-] (\d{1,2}), (\d{4})$/);
  if (m && monthFromName(m[1])) return { startDate: ymd(m[4], monthFromName(m[1]), m[2]), endDate: ymd(m[4], monthFromName(m[1]), m[3]) };
  m = t.match(/^([A-Za-z]{3,}) (\d{1,2}), (\d{4})$/);
  if (m && monthFromName(m[1])) {
    const d = ymd(m[3], monthFromName(m[1]), m[2]);
    return { startDate: d, endDate: d };
  }
  return null;
}

export function parseCards(html) {
  const out = new Map();
  const starts = [...html.matchAll(/<div[^>]*data-tz="([^"]*)"[^>]*class="tour-card_element/g)];
  for (let i = 0; i < starts.length; i++) {
    const tz = starts[i][1];
    const chunk = html.slice(starts[i].index, starts[i + 1]?.index ?? starts[i].index + 20000);
    const href = chunk.match(/href="(\/tour-schedule\/[^"]+)"/)?.[1];
    const title = textOf(chunk.match(/class="tour-card_title[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1] || '');
    const dates = parseAppDates(textOf(chunk.match(/class="tour-card_dateline_dates[^"]*"[^>]*>([\s\S]*?)<\/div><\/div>/)?.[1] || ''));
    if (!href || !title || out.has(href)) continue;
    out.set(href, {
      tz,
      href,
      title,
      dates,
      venue: textOf(chunk.match(/class="meta_wrap[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1] || '') || null,
      logo: chunk.match(/<img[^>]+src="([^"]+)"[^>]*class="tour-card_logo/)?.[1] ?? null,
      link: chunk.match(/class="tour-card_links[^"]*"[^>]*>\s*<a href="([^"]+)"[^>]*>\s*<div>([^<]*)<\/div>/),
    });
  }
  return [...out.values()];
}

export default {
  id: 'the-app',
  name: 'The APP (Pickleball Global)',
  homepage: 'https://www.theapp.global/tour',
  method: "The APP's public tour schedule on theapp.global (Webflow cards). European events are picked by the card's own Europe/* time zone. pickleball.global's own tournaments come from the separate Pickleball Global source.",

  async fetch({ log }) {
    const cards = parseCards(await get(`${BASE}/tour`));
    const eu = cards.filter((c) => isEuropeTz(c.tz));
    log(`${cards.length} events on the schedule, ${eu.length} in Europe`);
    const out = [];
    for (const c of eu) {
      if (!c.dates) {
        log(`no parseable date for "${c.title}" — skipped`);
        continue;
      }
      const linkText = c.link?.[2] || '';
      out.push({
        sourceId: c.href,
        name: c.title,
        url: BASE + c.href,
        image: c.logo,
        imageIsLogo: true,
        ...c.dates,
        datePrecision: 'day',
        venue: c.venue,
        country: TZ_COUNTRY[c.tz] ?? null,
        countryHint: TZ_COUNTRY[c.tz] ? [TZ_COUNTRY[c.tz]] : undefined,
        organizer: 'The APP',
        tour: 'APP Tour',
        registrationStatus: /register/i.test(linkText) ? 'open' : null,
      });
    }
    return { tournaments: out };
  },
};
