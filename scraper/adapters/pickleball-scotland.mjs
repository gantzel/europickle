// Pickleball Scotland (pickleballscotland.org).
//
// How data is exposed: WordPress, but robots.txt (Yoast block) DISALLOWS
// /wp-json/, so the REST API is not used. Instead: the public Yoast sitemap
// /pickleballevent-sitemap.xml lists every event post, and each post page shows
// "Start: 07 Mar 2027, 08:30:00 Finish: 07 Mar 2027, 17:00:00 Venue: …".
// When those fields are missing we fall back to dates stated in the post text,
// skipping sentences about entries/registration. Posts without a stated year
// are skipped.

import { get } from '../lib/http.mjs';
import { clean, htmlToLines, monthFromName, ymd } from '../lib/util.mjs';

const BASE = 'https://www.pickleballscotland.org';
const MONTH = '(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)';
const ORD = '(?:st|nd|rd|th)?';
const REG_SENTENCE = /\b(entr(y|ies)|regist|deadline|closes?|sign[- ]?ups?|opens? (on|at))\b/i;

const PATTERNS = [
  // 1–2 May 2027 | 17th - 18th October 2027
  [new RegExp(`(\\d{1,2})${ORD}\\s*(?:-|–|to|&|and)\\s*(\\d{1,2})${ORD}\\s+${MONTH},?\\s+(\\d{4})`, 'i'), (m) => [ymd(m[4], monthFromName(m[3]), m[1]), ymd(m[4], monthFromName(m[3]), m[2])]],
  // 7th March 2027
  [new RegExp(`(\\d{1,2})${ORD}\\s+${MONTH},?\\s+(\\d{4})`, 'i'), (m) => [ymd(m[3], monthFromName(m[2]), m[1]), ymd(m[3], monthFromName(m[2]), m[1])]],
  // March 7th, 2027
  [new RegExp(`${MONTH}\\s+(\\d{1,2})${ORD},?\\s+(\\d{4})`, 'i'), (m) => [ymd(m[3], monthFromName(m[1]), m[2]), ymd(m[3], monthFromName(m[1]), m[2])]],
];

/** First event date stated in prose, ignoring sentences about entries/registration. */
export function parseProseDate(text) {
  const explicit = text.match(/\bDates?\s*:\s*([^.\n]{0,80})/i);
  const candidates = [...(explicit ? [explicit[1]] : []), ...text.split(/(?<=[.!?])\s+/)];
  for (const sentence of candidates) {
    if (sentence !== explicit?.[1] && REG_SENTENCE.test(sentence)) continue;
    let best = null;
    for (const [re, fn] of PATTERNS) {
      const m = sentence.match(re);
      if (m && (!best || m.index < best.index)) best = { index: m.index, dates: fn(m) };
    }
    if (best) return { startDate: best.dates[0], endDate: best.dates[1] };
  }
  return null;
}

const FIELD_DATE = /(\d{1,2}) ([A-Za-z]{3,}) (\d{4})/;
const fieldDate = (v) => {
  const m = v?.match(FIELD_DATE);
  return m && monthFromName(m[2]) ? ymd(m[3], monthFromName(m[2]), m[1]) : null;
};

export default {
  id: 'pickleball-scotland',
  name: 'Pickleball Scotland',
  homepage: 'https://www.pickleballscotland.org/regional-club-events',
  method: 'Public sitemap of event posts + each post page (Start/Finish/Venue fields). The WordPress API is robots-disallowed and not used.',

  async fetch({ log }) {
    const sitemap = await get('https://pickleballscotland.org/pickleballevent-sitemap.xml');
    const entries = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?/g)]
      .map((m) => ({ url: m[1], lastmod: m[2] || '' }))
      .filter((e) => /\/pickleballevent\/.+/.test(e.url));
    // Skip posts untouched for over a year — they describe past events.
    const cutoff = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
    const recent = entries.filter((e) => !e.lastmod || e.lastmod.slice(0, 10) >= cutoff);
    log(`${entries.length} event posts in sitemap, ${recent.length} updated in the last ~13 months`);

    const out = [];
    for (const { url } of recent) {
      const html = await get(url);
      const lines = htmlToLines(html.replace(/<head[\s\S]*?<\/head>/i, ''));
      const i = lines.findIndex((l) => /^Start:/.test(l));
      const body = (i >= 0 ? lines.slice(i, i + 60) : lines).join(' ');
      const name = clean(html.match(/<meta property="og:title" content="([^"]+)"/)?.[1]?.replace(/\s+-\s+Pickleball Scotland$/, ''));
      const start = fieldDate(body.match(/Start:\s*([^F]{0,40})/)?.[1]);
      const finish = fieldDate(body.match(/Finish:\s*([^V]{0,40})/)?.[1]);
      const dates = start ? { startDate: start, endDate: finish && finish >= start ? finish : start } : parseProseDate(body);
      if (!name || !dates) {
        log(`no stated date in "${name || url}" — skipped`);
        continue;
      }
      // Fields are separate elements: "Venue:" line (value on the same or the next line).
      const field = (label) => {
        const k = lines.findIndex((l) => l.startsWith(label));
        if (k < 0) return null;
        const v = lines[k].slice(label.length).trim() || lines[k + 1] || '';
        return clean(v.split(/\s+(?:Club|Start|Finish):/)[0]);
      };
      const venueRaw = field('Venue:');
      const parts = (venueRaw || '').split(',').map((x) => x.trim()).filter(Boolean);
      const isPostcode = (x) => /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i.test(x);
      const venue = parts[0] || null;
      const city = parts.length > 1 && !isPostcode(parts.at(-1)) ? parts.at(-1).replace(/\s+[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i, '') : null;
      out.push({
        sourceId: url,
        name,
        url,
        image: html.match(/<meta property="og:image" content="([^"]+)"/)?.[1] ?? null,
        ...dates,
        datePrecision: 'day',
        venue,
        address: parts.length > 1 ? venueRaw : null,
        city,
        country: 'GB',
        organizer: field('Club:'),
        tour: /sanctioned/i.test(body) ? 'Pickleball Scotland sanctioned' : null,
      });
    }
    return { tournaments: out };
  },
};
