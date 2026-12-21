#!/usr/bin/env node
// Runs every source adapter, normalises + de-duplicates the results, geocodes
// stated locations, and writes public/data/{tournaments,sources}.json.
//
//   node scraper/run.mjs              # all sources
//   node scraper/run.mjs raqt rta     # only these (others keep their last data)

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import adapters, { CANDIDATE_SOURCES } from './adapters/index.mjs';
import { createGeocoder } from './lib/geocode.mjs';
import { EUROPE, clean } from './lib/util.mjs';
import { deriveFormats, mergeFormats } from './lib/formats.mjs';
import { buildTours } from './lib/tours.mjs';
import { enrichFormatsFromPages } from './lib/detail-formats.mjs';
import { addTourColors } from './lib/image-color.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'public', 'data');
const T_PATH = join(OUT_DIR, 'tournaments.json');
const S_PATH = join(OUT_DIR, 'sources.json');

const only = process.argv.slice(2);
const readJson = async (p, fallback) => {
  try {
    return JSON.parse(await readFile(p, 'utf8'));
  } catch {
    return fallback;
  }
};

// ---- normalise -------------------------------------------------------------

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

const MAX_EVENT_DAYS = 60;
// kind: 'tournament' | 'league' | 'clinic'. Leagues = anything running over 60 days (season-long
// leagues and ladders); clinics = the source says so, or the name says clinic/camp/workshop.
const CLINIC_RX = /\b(clinics?|camps?|bootcamp|workshop|stage de)\b/i;
const COMPETITION_RX = /\b(tournaments?|torneo|tournoi|turnier|turnering|toernooi|open|cup|championships?|campeonato)\b/i;
// "Clinic" in the name always means a clinic; camp/workshop only when no competition word is present.
const clinicName = (n) => /\bclinics?\b/i.test(n) || (CLINIC_RX.test(n) && !COMPETITION_RX.test(n));
const tooLong = (t) => !!t.endDate && (Date.parse(t.endDate) - Date.parse(t.startDate)) / 86_400_000 + 1 > MAX_EVENT_DAYS;

function normalise(draft, adapter) {
  const name = clean(draft.name);
  if (!name || !isDate(draft.startDate) || !draft.url) return null;
  const endDate = isDate(draft.endDate) && draft.endDate >= draft.startDate ? draft.endDate : draft.datePrecision === 'month' ? null : draft.startDate;
  // Season-long leagues (months of weekly matches) are not tournaments: skip anything over 60 days, for every source.
  return {
    id: `${adapter.id}:${draft.sourceId ?? name}`,
    kind: draft.kind || (tooLong({ startDate: draft.startDate, endDate }) ? 'league' : clinicName(name) ? 'clinic' : 'tournament'),
    name,
    image: draft.image || null,
    imageIsLogo: !!draft.imageIsLogo,
    startDate: draft.startDate,
    endDate,
    datePrecision: draft.datePrecision || 'day',
    venue: clean(draft.venue),
    address: clean(draft.address),
    city: clean(draft.city),
    country: draft.country || null,
    countryHint: draft.countryHint || null,
    lat: Number.isFinite(draft.lat) ? draft.lat : null,
    lng: Number.isFinite(draft.lng) ? draft.lng : null,
    geoPrecision: Number.isFinite(draft.lat) ? 'source' : null,
    mapUrl: draft.mapUrl || null,
    organizer: clean(draft.organizer),
    tour: clean(draft.tour),
    level: clean(draft.level),
    courts: draft.courts ?? null,
    duprRated: draft.duprRated ?? null,
    ...deriveFormats({ name, tour: draft.tour, level: draft.level, classes: draft.classes, duprRated: draft.duprRated }),
    registration: {
      status: draft.registrationStatus || null,
      opens: draft.registrationOpens || null,
      closes: draft.registrationCloses || null,
    },
    note: draft.note || null,
    url: draft.url,
    regUrl: draft.regUrl || null, // the organiser's own registration page, when the listing links one
    source: { id: adapter.id, name: adapter.name },
    alsoListedOn: [],
  };
}

// ---- de-duplicate ----------------------------------------------------------

const STOP = new Set('the a of and de del la le el di in i pickleball tournament tournoi torneo turnering open cup series event tour npl dtf rta 2025 2026 2027 2028'.split(' '));
const tokens = (s) =>
  new Set(
    (s || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .split(/[^a-z0-9+]+/)
      .filter((w) => w.length > 2 && !STOP.has(w))
  );
const overlap = (a, b) => [...a].filter((x) => b.has(x)).length;

const jaccard = (a, b) => {
  const inter = overlap(a, b);
  return inter / (a.size + b.size - inter || 1);
};

/** 0 = different events; higher = more confident they are the same event. */
function matchScore(a, b) {
  if (a.kind !== b.kind) return 0; // never merge a clinic or league into a tournament
  if (a.url === b.url) return 10;
  if (a.startDate !== b.startDate) return 0;
  const ta = tokens(a.name), tb = tokens(b.name);
  const shared = overlap(ta, tb);
  const cityA = (a.city || '').toLowerCase(), cityB = (b.city || '').toLowerCase();
  if (cityA && cityA === cityB && shared >= 1) return 1 + jaccard(ta, tb);
  // Same venue (e.g. "Hampshire Court Hotel" vs "The Hampshire Court Hotel & Spa") on the same day.
  if (shared >= 1 && overlap(tokens(a.venue), tokens(b.venue)) >= 2) return 1 + jaccard(ta, tb);
  // One name is fully contained in the other ("PickleB Series Event 1" ⊂ "PickleB Series - Event 1 - Jan 8-10th").
  const small = ta.size <= tb.size ? ta : tb, large = small === ta ? tb : ta;
  if (small.size >= 1 && overlap(small, large) === small.size && (cityA === cityB || !cityA || !cityB || a.country === b.country)) return 1 + jaccard(ta, tb);
  if (shared >= Math.max(2, Math.min(ta.size, tb.size))) return 1 + jaccard(ta, tb);
  return 0;
}

function merge(primary, other) {
  for (const [k, v] of Object.entries(other)) {
    if (['id', 'source', 'alsoListedOn', 'registration', 'formats', 'dupr'].includes(k)) continue;
    if ((primary[k] == null || primary[k] === false) && v != null) primary[k] = v;
  }
  for (const k of ['status', 'opens', 'closes']) primary.registration[k] ??= other.registration[k];
  if (primary.imageIsLogo && other.image && !other.imageIsLogo) {
    primary.image = other.image;
    primary.imageIsLogo = false;
  }
  mergeFormats(primary, other);
  primary.alsoListedOn.push({ ...other.source, url: other.url });
}

// ---- main --------------------------------------------------------------------

const prevT = await readJson(T_PATH, { tournaments: [] });
const prevS = await readJson(S_PATH, { sources: [] });
const geocoder = await createGeocoder(join(ROOT, 'scraper', 'cache', 'geocode.json'), (m) => console.log('  [geo]', m));

const sourceReports = [];
const perSource = new Map();

// Each source's own last good events (before merging) live in scraper/cache/sources/<id>.json,
// so a skipped or failing source can be carried over and re-merged cleanly.
const SNAP_DIR = join(ROOT, 'scraper', 'cache', 'sources');
await mkdir(SNAP_DIR, { recursive: true });
const withKind = (t) => (t.kind ? t : { ...t, kind: tooLong(t) ? 'league' : clinicName(t.name) ? 'clinic' : 'tournament' });
async function lastGood(id) {
  const snap = await readJson(join(SNAP_DIR, `${id}.json`), null);
  if (snap) return snap.map(withKind);
  // first run after upgrading: fall back to the published file (this source's own records only)
  return prevT.tournaments.filter((t) => t.source.id === id).map((t) => withKind({ ...t, alsoListedOn: [], stale: undefined }));
}

for (const adapter of adapters) {
  const prevReport = prevS.sources.find((s) => s.id === adapter.id);
  if (only.length && !only.includes(adapter.id)) {
    if (prevReport) sourceReports.push(prevReport);
    perSource.set(adapter.id, await lastGood(adapter.id));
    continue;
  }
  const logLines = [];
  const log = (m) => {
    logLines.push(m);
    console.log(`  [${adapter.id}] ${m}`);
  };
  console.log(`\n▶ ${adapter.name}`);
  const started = Date.now();
  const report = { id: adapter.id, name: adapter.name, homepage: adapter.homepage, method: adapter.method, checkedAt: new Date().toISOString() };
  try {
    const res = await adapter.fetch({ log });
    const items = (res.tournaments || []).map((d) => normalise(d, adapter)).filter(Boolean);
    const dropped = (res.tournaments || []).length - items.length;
    if (dropped) log(`${dropped} draft(s) dropped for missing name/date/url`);
    // A source that had events last time and suddenly returns none was most likely
    // served a block/challenge page or changed its layout — don't wipe its data.
    const prevCount = (await lastGood(adapter.id)).length;
    if (!items.length && !res.status && prevCount > 0) {
      throw new Error(`returned 0 tournaments (had ${prevCount} last run) — page probably blocked or changed; keeping last good data`);
    }
    perSource.set(adapter.id, items);
    await writeFile(join(SNAP_DIR, `${adapter.id}.json`), JSON.stringify(items, null, 1));
    Object.assign(report, {
      status: res.status || (items.length ? 'ok' : 'empty'),
      count: items.length,
      limitation: res.limitation || null,
      lastSuccessAt: report.checkedAt,
    });
  } catch (err) {
    log(`FAILED: ${err.message}`);
    // keep the last good data for this source, flagged as stale
    const stale = (await lastGood(adapter.id)).map((t) => ({ ...t, stale: true }));
    perSource.set(adapter.id, stale);
    Object.assign(report, {
      status: err.status === 403 || err.name === 'RobotsDisallowedError' ? 'blocked' : 'error',
      count: stale.length,
      error: err.message,
      limitation:
        err.name === 'RobotsDisallowedError'
          ? 'robots.txt disallows the pages needed.'
          : err.status === 403
            ? "The site's firewall refuses our self-identifying crawler (HTTP 403). We don't disguise the scraper as a browser — this source needs the owner's permission or API access."
            : null,
      lastSuccessAt: prevReport?.lastSuccessAt ?? null,
    });
  }
  report.log = logLines.slice(-12);
  report.durationMs = Date.now() - started;
  sourceReports.push(report);
}

// Merge in registry order (priority), de-duplicating across sources.
const merged = [];
for (const adapter of adapters) {
  for (const src of perSource.get(adapter.id) || []) {
    const t = { ...structuredClone(src), alsoListedOn: [] }; // merges are always recomputed from scratch
    // Best-scoring existing event from another source that hasn't already absorbed one from this source.
    let dupe = null, best = 0;
    for (const m of merged) {
      if (m.source.id === t.source.id || m.alsoListedOn.some((a) => a.id === t.source.id)) continue;
      const score = matchScore(m, t);
      if (score > best) [dupe, best] = [m, score];
    }
    if (dupe) {
      merge(dupe, t);
      console.log(`  ↳ merged "${t.name}" (${t.source.id}) into "${dupe.name}" (${dupe.source.id})`);
    } else merged.push(t);
  }
}

// Formats for events whose listing names none: read the organiser's own page.
console.log('\n▶ Formats from event pages');
await enrichFormatsFromPages(merged, { cachePath: join(ROOT, 'scraper', 'cache', 'event-formats.json'), today: new Date().toISOString().slice(0, 10), log: console.log });

// Geocode anything without coordinates.
console.log('\n▶ Geocoding');
for (const t of merged) {
  if (t.lat != null || (!t.address && !t.city && !t.venue)) continue;
  const hit = await geocoder.geocode(t);
  if (!hit) continue;
  t.lat = hit.lat;
  t.lng = hit.lng;
  t.geoPrecision = hit.precision;
  if (!t.city && hit.city) t.city = hit.city;
  if (!t.country && hit.country) t.country = hit.country;
}
await geocoder.save();

for (const t of merged) {
  delete t.countryHint;
  delete t.regUrl;
  t.countryName = t.country ? EUROPE[t.country] ?? t.country : null;
}
merged.sort((a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name));
const tours = await buildTours(merged, (c) => EUROPE[c] ?? c);
await addTourColors(tours, { cachePath: join(ROOT, 'scraper', 'cache', 'tour-colors.json'), log: console.log });
console.log(`\n▶ Tours: ${tours.map((t) => `${t.name} (${t.stops.length})`).join(', ')}`);

await mkdir(OUT_DIR, { recursive: true });
await writeFile(T_PATH, JSON.stringify({ generatedAt: new Date().toISOString(), count: merged.length, tournaments: merged, tours }, null, 1));

// Registration dates for the reminder service (supabase/reminders.sql reads this file daily).
// Only facts the site already shows; date-only values get the start (opens) or end (closes) of that day.
const asTime = (v, endOfDay) => (!v ? null : /T\d{2}:\d{2}/.test(v) ? new Date(v).toISOString() : `${v.slice(0, 10)}T${endOfDay ? '23:59:00' : '00:00:00'}Z`);
const today = new Date().toISOString().slice(0, 10);
const remindable = merged
  .filter((t) => t.kind === 'tournament' && t.datePrecision === 'day' && (t.endDate || t.startDate) >= today)
  .map((t) => ({ id: t.id, name: t.name, url: t.url, start: t.startDate, end: t.endDate || t.startDate, opens: asTime(t.registration?.opens), closes: asTime(t.registration?.closes, true), closesHasTime: /T\d{2}:\d{2}/.test(t.registration?.closes || ''), status: t.registration?.status || null }))
  .filter((e) => e.opens || e.closes || e.status);
await writeFile(join(OUT_DIR, 'registration.json'), JSON.stringify({ generatedAt: new Date().toISOString(), events: remindable }));
await writeFile(S_PATH, JSON.stringify({ generatedAt: new Date().toISOString(), sources: sourceReports, candidates: CANDIDATE_SOURCES }, null, 1));

console.log(`\n✔ ${merged.length} tournaments written to public/data/tournaments.json`);
for (const s of sourceReports) console.log(`  ${s.status.padEnd(8)} ${String(s.count ?? 0).padStart(3)}  ${s.name}`);
