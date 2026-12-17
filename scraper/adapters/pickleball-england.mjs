// Pickleball England (pickleballengland.org/tournaments/).
//
// How data is exposed: a WordPress page with three TablePress tables
// ("Pickleball England", "PickleB", "All Others"). Columns: Dates | Event |
// Venue | Organiser (logo image only) | Results sent to DUPR? | More information (link).
// No API/feed for these tables. Dates are free text ("January 16th & 17th 2027",
// "August 11th - 16th"); if no year is stated in the date or event name the row is skipped.

import { get } from '../lib/http.mjs';
import { clean, countryCode, htmlToLines, monthFromName, ymd } from '../lib/util.mjs';

const URL_ = 'https://www.pickleballengland.org/tournaments/';
const TABLE_TOURS = ['Pickleball England', 'PickleB', null];

/** Free-text English date ranges → {startDate, endDate}. */
export function parseEnRange(text, fallbackYear) {
  const t = text.replace(/(\d)(st|nd|rd|th)\b/gi, '$1').replace(/\s+/g, ' ').trim();
  const year = t.match(/\b(20\d\d)\b/)?.[1] ?? fallbackYear;
  if (!year) return null;
  // "March 30 - April 2 2027"
  let m = t.match(/^([A-Za-z]+) (\d{1,2})\s*(?:-|–|&|to)\s*([A-Za-z]+) (\d{1,2})/);
  if (m && monthFromName(m[1]) && monthFromName(m[3])) {
    let endYear = Number(year);
    const sm = monthFromName(m[1]), em = monthFromName(m[3]);
    const startYear = em < sm ? endYear - 1 : endYear;
    return { startDate: ymd(startYear, sm, m[2]), endDate: ymd(endYear, em, m[4]) };
  }
  // "January 16 & 17 2027" | "December 4-6 2026" | "August 11 - 16"
  m = t.match(/^([A-Za-z]+) (\d{1,2})\s*(?:-|–|&|to)\s*(\d{1,2})/);
  if (m && monthFromName(m[1])) {
    return { startDate: ymd(year, monthFromName(m[1]), m[2]), endDate: ymd(year, monthFromName(m[1]), m[3]) };
  }
  // "January 17 2027"
  m = t.match(/^([A-Za-z]+) (\d{1,2})\b/);
  if (m && monthFromName(m[1])) {
    const d = ymd(year, monthFromName(m[1]), m[2]);
    return { startDate: d, endDate: d };
  }
  return null;
}

function regStatus(text) {
  if (!text) return null;
  if (/registration (is )?open|register here|enter here|book here/i.test(text)) return 'open';
  if (/registration (is )?closed|sold out|fully booked/i.test(text)) return 'closed';
  if (/save the date|coming soon|opens? (on|soon)/i.test(text)) return 'upcoming';
  return null;
}

export default {
  id: 'pickleball-england',
  name: 'Pickleball England',
  homepage: URL_,
  method: 'HTML table parsing (TablePress) of the Tournament & Event Calendar page.',

  async fetch({ log }) {
    const html = await get(URL_);
    const tables = html.match(/<table[\s\S]*?<\/table>/g) || [];
    log(`${tables.length} tables`);
    if (!tables.length) log(`no tables in response (${html.length} bytes, title "${clean(html.match(/<title>([^<]*)/i)?.[1]) ?? '—'}")`);
    const out = [];
    tables.forEach((table, ti) => {
      const rows = table.match(/<tr[\s\S]*?<\/tr>/g) || [];
      for (const row of rows) {
        const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
        if (cells.length < 3) continue; // header row uses <th>
        const [dateHtml, nameHtml, venueHtml, orgHtml = '', duprHtml = '', infoHtml = ''] = cells;
        const name = clean(htmlToLines(nameHtml).join(' '));
        const dateText = htmlToLines(dateHtml).join(' ');
        const dates = parseEnRange(dateText, name?.match(/\b(20\d\d)\b/)?.[1]);
        if (/^dates$/i.test(dateText.trim())) continue; // header row rendered with <td>
        if (!name || !dates) {
          log(`skipped row "${name}" (date "${dateText}" has no parseable year/date)`);
          continue;
        }
        const venueFull = clean(htmlToLines(venueHtml).join(' '));
        const parts = venueFull?.split(',').map((s) => s.trim()) ?? [];
        const trailingCountry = parts.length > 1 ? countryCode(parts.at(-1)) : null;
        const infoLink = infoHtml.match(/<a[^>]+href="([^"]+)"/)?.[1] ?? null;
        const infoText = clean(htmlToLines(infoHtml).join(' '));
        const logo = orgHtml.match(/<img[^>]+src="([^"]+)"/)?.[1] ?? null;
        out.push({
          sourceId: `${dates.startDate}:${name}`,
          name,
          url: infoLink || URL_,
          image: logo,
          imageIsLogo: true,
          ...dates,
          datePrecision: 'day',
          venue: parts[0] || null,
          address: venueFull,
          country: trailingCountry || 'GB',
          tour: TABLE_TOURS[ti] ?? null,
          organizer: ti === 0 ? 'Pickleball England' : null,
          duprRated: /yes/i.test(htmlToLines(duprHtml).join(' ')) || null,
          registrationStatus: regStatus(infoText),
        });
      }
    });
    return { tournaments: out };
  },
};
