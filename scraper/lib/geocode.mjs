// Geocoding via OpenStreetMap Nominatim, following its usage policy:
// max 1 request/second, identifying User-Agent, and a persistent cache so the
// same place is never looked up twice. Only places stated by the source
// (address / venue / city) are geocoded — nothing is guessed from event names.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { get } from './http.mjs';
import { EUROPE } from './util.mjs';

const ENDPOINT = 'https://nominatim.openstreetmap.org/search';

export async function createGeocoder(cachePath, log = () => {}) {
  let cache = {};
  try {
    cache = JSON.parse(await readFile(cachePath, 'utf8'));
  } catch {
    /* first run */
  }
  let dirty = false;

  async function lookup(q, countrycodes) {
    const key = `${q}|${countrycodes || ''}`.toLowerCase();
    if (key in cache) return cache[key];
    const params = new URLSearchParams({ q, format: 'jsonv2', limit: '1', addressdetails: '1', 'accept-language': 'en' });
    if (countrycodes) params.set('countrycodes', countrycodes);
    let hit = null;
    try {
      const res = await get(`${ENDPOINT}?${params}`, { as: 'json', minDelayMs: 1100, ignoreRobots: true });
      if (res[0]) {
        const a = res[0].address || {};
        hit = {
          lat: Number(res[0].lat),
          lng: Number(res[0].lon),
          city: a.town || a.city || a.village || a.municipality || null,
          country: a.country_code?.toUpperCase() || null,
          type: res[0].addresstype || res[0].type,
        };
      }
    } catch (err) {
      log(`geocode failed for "${q}": ${err.message}`);
      return null; // don't cache transient failures
    }
    cache[key] = hit;
    dirty = true;
    return hit;
  }

  /** Try the most specific stated location first, then fall back to city level. */
  async function geocode(t) {
    const countryName = t.country ? EUROPE[t.country] : null;
    const codes = t.country ? t.country.toLowerCase() : t.countryHint?.join(',').toLowerCase();
    const attempts = [];
    if (t.address) {
      attempts.push([t.address, 'address']);
      // UK-style postcode is the most reliable handle for Nominatim
      const pc = t.address.match(/\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/i);
      if (pc) attempts.push([`${pc[1]} ${pc[2]}`, 'address']);
      // drop the leading venue name / street, keep the town part(s)
      const parts = t.address.split(',').map((s) => s.replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i, '').trim()).filter(Boolean);
      if (parts.length > 2) attempts.push([parts.slice(-2).join(', '), 'city']);
      if (parts.length > 1) attempts.push([parts.at(-1), 'city']);
    }
    if (t.venue && t.city) attempts.push([`${t.venue}, ${t.city}`, 'venue']);
    if (t.city) attempts.push([t.city, 'city']);
    if (t.venue && !t.city && !t.address) attempts.push([t.venue, 'venue']);
    for (const [q, precision] of attempts) {
      const query = countryName && !q.toLowerCase().includes(countryName.toLowerCase()) ? `${q}, ${countryName}` : q;
      const hit = await lookup(query, codes);
      if (hit) return { ...hit, precision };
    }
    return null;
  }

  async function save() {
    if (!dirty) return;
    await mkdir(dirname(cachePath), { recursive: true });
    await writeFile(cachePath, JSON.stringify(cache, null, 1));
  }

  return { geocode, save };
}
