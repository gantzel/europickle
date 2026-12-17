// RAQT (raqt.com) — European pickleball tournament platform.
//
// How data is exposed: RAQT is a TanStack Start app. Its JSON API lives under
// /bff/, which robots.txt DISALLOWS, so we never call it. Instead we read the
// public, server-rendered listing pages (/en?page=N), which embed the same
// tournament objects in the dehydrated query cache (seroval format), and the
// public detail pages (/en/tournament/:id) for tour + organizer names.

import { get } from '../lib/http.mjs';
import { isoToLocalDate, isEuropean } from '../lib/util.mjs';

const BASE = 'https://raqt.com';
const MAX_PAGES = 15;

/** Decode a seroval/JS string literal body (handles \x3C, \", å …). */
function jsString(body) {
  if (body == null) return null;
  try {
    return JSON.parse('"' + body.replace(/\\x([0-9a-fA-F]{2})/g, '\\u00$1').replace(/\\'/g, "'") + '"');
  } catch {
    return body;
  }
}

const field = (seg, key) => {
  const m = seg.match(new RegExp(`[,{]${key}:"((?:\\\\.|[^"\\\\])*)"`));
  return m ? jsString(m[1]).trim() || null : null;
};
const numField = (seg, key) => {
  const m = seg.match(new RegExp(`[,{]${key}:(\\d+)`));
  return m ? Number(m[1]) : null;
};

/** Extract the tournaments array of the ["tournaments","list"] query from a listing page. */
function parseListing(html) {
  const start = html.search(/data:\$R\[\d+\]=\{tournaments:\$R\[\d+\]=\[/);
  if (start < 0) return { items: [], hasMore: false };
  const end = html.indexOf('],hasMore:', start);
  const block = html.slice(start, end);
  const hasMore = html.slice(end, end + 20).includes('hasMore:!0');
  const segs = block.split(/(?=\$R\[\d+\]=\{id:\d+,name:")/).filter((s) => /^\$R\[\d+\]=\{id:/.test(s));
  const items = segs.map((seg) => ({
    id: numField(seg, 'id'),
    name: field(seg, 'name'),
    startDate: field(seg, 'startDate'),
    endDate: field(seg, 'endDate'),
    registrationOpen: field(seg, 'registrationOpen'),
    registrationClose: field(seg, 'registrationClose'),
    img: field(seg, 'imgW800') || field(seg, 'img'),
    country: field(seg, 'country'),
    location: field(seg, 'location'),
    pinLocation: field(seg, 'pinLocation'),
  }));
  return { items, hasMore };
}

function parseDetail(html, id) {
  const i = html.search(new RegExp(`=\\{id:${id},name:"`));
  if (i < 0) return {};
  const seg = html.slice(i, i + 8000);
  return { tourName: field(seg, 'tourName'), communityName: field(seg, 'communityName'), timeZone: field(seg, 'timeZone'), classes: parseClasses(html) };
}

// Tournament classes (categories): type 1 = singles, 2 = doubles; gender 3 = mixed; age and DUPR limits.
function parseClasses(html) {
  const num = (v) => (v == null || v === 'null' ? null : Number(v));
  const out = [];
  for (const m of html.matchAll(/gender:(\d),minAge:([\d.]+|null),maxAge:([\d.]+|null),minDupr:([\d.]+|null),maxDupr:([\d.]+|null)/g)) {
    const before = html.slice(Math.max(0, m.index - 700), m.index);
    const name = [...before.matchAll(/name:"([^"]*)"/g)].pop()?.[1];
    const type = [...before.matchAll(/\btype:(\d+)/g)].pop()?.[1];
    const after = html.slice(m.index, m.index + 2500);
    out.push({
      name: name || null,
      type: type === '1' ? 'singles' : type === '2' ? 'doubles' : null,
      mixed: m[1] === '3',
      minAge: num(m[2]),
      maxAge: num(m[3]),
      minDupr: num(m[4]),
      maxDupr: num(m[5]),
      isDupr: /^[^}]*?isDupr:!0/.test(after),
    });
  }
  return out;
}

export function registrationStatus(opens, closes, now = new Date()) {
  const o = opens ? new Date(opens) : null;
  const c = closes ? new Date(closes) : null;
  if (o && now < o) return 'upcoming';
  if (c && now > c) return 'closed';
  if (o || c) return 'open';
  return null;
}

const looksLikeUrl = (s) => /^https?:\/\//i.test(s || '');
const looksLikeAddress = (s) => /\d|,/.test(s || '');

export default {
  id: 'raqt',
  name: 'RAQT',
  homepage: 'https://raqt.com/en',
  method: 'Server-rendered listing + detail pages (embedded JSON). /bff/ API is robots-disallowed, so not used.',

  async fetch({ log }) {
    const seen = new Map();
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = `${BASE}/en${page > 1 ? `?page=${page}` : ''}`;
      const html = await get(url);
      const { items, hasMore } = parseListing(html);
      log(`page ${page}: ${items.length} tournaments`);
      for (const it of items) if (it.id && !seen.has(it.id)) seen.set(it.id, it);
      if (!hasMore || items.length === 0) break;
    }

    const out = [];
    for (const it of seen.values()) {
      const country = it.country?.toUpperCase();
      if (!isEuropean(country)) continue;

      let detail = {};
      try {
        detail = parseDetail(await get(`${BASE}/en/tournament/${it.id}`), it.id);
      } catch (err) {
        log(`detail ${it.id} failed: ${err.message}`);
      }
      const tz = detail.timeZone || 'Europe/Paris';
      const pin = it.pinLocation;
      out.push({
        sourceId: String(it.id),
        name: it.name,
        url: `${BASE}/en/tournament/${it.id}`,
        image: it.img,
        startDate: isoToLocalDate(it.startDate, tz),
        endDate: isoToLocalDate(it.endDate, tz),
        datePrecision: 'day',
        country,
        venue: it.location,
        city: pin && !looksLikeUrl(pin) && !looksLikeAddress(pin) ? pin : null,
        address: pin && !looksLikeUrl(pin) && looksLikeAddress(pin) ? pin : null,
        mapUrl: looksLikeUrl(pin) ? pin : null,
        organizer: detail.communityName,
        tour: detail.tourName,
        classes: detail.classes,
        registrationOpens: it.registrationOpen,
        registrationCloses: it.registrationClose,
        registrationStatus: registrationStatus(it.registrationOpen, it.registrationClose),
      });
    }
    return { tournaments: out };
  },
};
