// Nordic Pickleball League (nordicpbleague.com) — Nordic tour, season 2027.
//
// How data is exposed: a static, hand-built HTML page. The "#tour" section is a
// timeline of <article class="stop-card"> elements: poster image (alt = event
// name), date text (e.g. "19–21 FEB 2027" or just "APR 2027") and host city.
// No API, feed or structured data. Registration happens on RAQT.

import { get } from '../lib/http.mjs';
import { clean, decodeEntities, monthFromName, ymd } from '../lib/util.mjs';

const BASE = 'https://www.nordicpbleague.com/';

/** "19–21 FEB 2027" | "6–8 AUG 2027" | "APR 2027" | "28 FEB–2 MAR 2027" */
export function parseNplDate(text) {
  const t = text.replace(/\s+/g, ' ').trim().toUpperCase();
  let m = t.match(/^(\d{1,2})\s*[–-]\s*(\d{1,2})\s+([A-ZÅÄÖ]+)\.?\s+(\d{4})$/);
  if (m) {
    const mo = monthFromName(m[3]);
    if (mo) return { startDate: ymd(m[4], mo, m[1]), endDate: ymd(m[4], mo, m[2]), datePrecision: 'day' };
  }
  m = t.match(/^(\d{1,2})\s+([A-ZÅÄÖ]+)\s*[–-]\s*(\d{1,2})\s+([A-ZÅÄÖ]+)\s+(\d{4})$/);
  if (m) {
    const a = monthFromName(m[2]), b = monthFromName(m[4]);
    if (a && b) return { startDate: ymd(m[5], a, m[1]), endDate: ymd(m[5], b, m[3]), datePrecision: 'day' };
  }
  m = t.match(/^(\d{1,2})\s+([A-ZÅÄÖ]+)\s+(\d{4})$/);
  if (m) {
    const mo = monthFromName(m[2]);
    if (mo) return { startDate: ymd(m[3], mo, m[1]), endDate: ymd(m[3], mo, m[1]), datePrecision: 'day' };
  }
  m = t.match(/^([A-ZÅÄÖ]+)\s+(\d{4})$/);
  if (m) {
    const mo = monthFromName(m[1]);
    if (mo) return { startDate: ymd(m[2], mo, 1), endDate: null, datePrecision: 'month' };
  }
  return null;
}

const titleCase = (s) => s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

export default {
  id: 'nordic-pb-league',
  name: 'Nordic Pickleball League',
  homepage: 'https://www.nordicpbleague.com/#tour',
  method: 'Static HTML parsing of the tour timeline section.',

  async fetch({ log }) {
    const html = await get(BASE);
    const cards = html.match(/<article class="stop-card[\s\S]*?<\/article>/g) || [];
    log(`${cards.length} tour cards`);
    const out = [];
    for (const card of cards) {
      const alt = card.match(/<img[^>]+alt="([^"]*)"/)?.[1];
      const src = card.match(/<img[^>]+src="([^"]*)"/)?.[1];
      const dateText = card.match(/<p[^>]*>([^<]+)<\/p>/)?.[1];
      const h3 = card.match(/<h3([^>]*)>([^<]*)<\/h3>/);
      const h3Attrs = h3?.[1] || '';
      if (/data-i18n="vacant"/.test(h3Attrs)) continue; // open slot looking for a host — not an event
      const dates = dateText ? parseNplDate(decodeEntities(dateText)) : null;
      if (!dates) {
        log(`skipped card (unparseable date "${dateText}")`);
        continue;
      }
      const isFinal = /data-i18n="final"/.test(h3Attrs);
      const city = isFinal ? null : clean(h3?.[2]) && titleCase(clean(h3[2]));
      const name = clean(decodeEntities(alt || '')) || `NPL 2027 – ${city}`;
      const confirmed = /status confirmed/.test(card);
      out.push({
        sourceId: name,
        name,
        url: BASE + '#tour',
        image: src ? new URL(src, BASE).href : null,
        ...dates,
        city,
        countryHint: ['SE', 'NO', 'DK', 'FI', 'IS'], // Nordic tour: geocoder restricted to these
        organizer: 'Nordic Pickleball League',
        tour: 'Nordic Pickleball League',
        note: isFinal ? 'Host city to be announced' : confirmed ? null : 'Exact dates to be announced',
      });
    }
    return { tournaments: out };
  },
};
