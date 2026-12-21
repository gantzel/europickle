// Formats from a tournament's own page.
//
// Many sources list a tournament without its events (singles, mixed doubles, 50+ ...),
// while the organiser's own page states them. For every upcoming event that still has
// no format tags, this reads the pages we already link to (the listing, the organiser's
// registration page, the other listings of the same event) and looks for explicit
// event names in the page text. Only plain statements count ("Mixed Doubles",
// "50+", "Men's Singles"); nothing is guessed, and a page that says nothing adds nothing.
//
// Rules: robots.txt is respected (lib/http.mjs), hosts whose terms forbid reuse are never
// fetched unless their owner has given permission, and results are cached for a week so
// each page is read about once a week.
//
// PickleDeck (pickledeck.com): its terms forbid reuse without written permission. PickleDeck
// gave the EuroPickle owner that permission (Dec 2026). Its robots.txt is still respected
// (tournament pages are allowed, /register pages are not), and only the format facts are kept.

import { readFile, writeFile } from 'node:fs/promises';
import { get } from './http.mjs';
import { FORMAT_TAGS } from './formats.mjs';
import { decodeEntities } from './util.mjs';

// Never fetched: robots.txt forbids the pages (tournamentsoftware), or they are social networks.
const BLOCKED = /(^|\.)(tournamentsoftware\.com|facebook\.com|instagram\.com|fb\.me|x\.com|twitter\.com)$/i;
// Owners who gave the hub's owner permission to collect their pages (see their adapters' `permission`).
const PERMITTED = /(^|\.)(pickleball\.global|pickleballtournaments\.com)$/i;
const REFRESH_DAYS = 7;

// Stricter than the name patterns in formats.mjs: page text is long and full of everyday words,
// so a tag needs an unmistakable event name, not just "double" or "mixed".
const PAGE_RX = {
  singles: /\b(singles|(?:men'?s|women'?s|ladies'?|open|gender)\s+singles|herreneinzel|dameneinzel|einzel|simples?\s+(?:hommes|dames|messieurs|mixtes?)|singolare|individuales|enkel\s+(?:heren|dames|mannen|vrouwen))\b/i,
  doubles: /\b(doubles|dobles|doppio|doppel|dubbel|doubles?\s+(?:hommes|dames|messieurs)|gender\s+doubles)\b/i,
  mixed: /\b(mixed[\s-]+doubles?|mix[\s-]+doubles?|doubles?\s+mixtes?|dobles\s+mixtos?|doppio\s+misto|gemischtes?\s+doppel|mixed\s+dubbel|mixdubbel|gemengd\s+dubbel)\b/i,
  senior: /\b(50|55|60|65|70)\s?\+|\b(seniors?|over\s?(50|55|60|65))\b/i,
  junior: /\b(juniors?|youth|u\s?1[0-9]|under\s?1[0-9]|1[0-8]\s?under)\b/i,
  dupr: /\bDUPR\b/i,
};

/** The readable text of a page: no scripts, styles, menus, headers or footers. */
function pageText(html) {
  const body = html.match(/<main[\s\S]*?<\/main>/i)?.[0] || html.match(/<article[\s\S]*?<\/article>/i)?.[0] || html;
  return decodeEntities(
    body
      .replace(/<(script|style|noscript|svg|nav|header|footer|form|aside)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ');
}

export function formatsFromText(text) {
  // "Singles & Couples welcome" means people without a partner, not a singles event.
  text = text.replace(/\bsingles?\s*(?:&|and|\+|\/|og|en|et|und|y)\s*couples\b|\bsingles\s+welcome\b/gi, ' ');
  // "Mixed Doubles" alone is not a (gender) doubles event: look for doubles with the mixed phrases taken out.
  const noMixed = text.replace(new RegExp(PAGE_RX.mixed.source, 'gi'), ' ');
  // ...but "Men's, Women's and Mixed Doubles" / "Gender and Mixed Doubles" do name gender doubles too.
  const genderDoubles = /\b(men's|women's|ladies'?|gender)(?:(?!singles)[^.]){0,30}\bdoubles\b/i.test(text);
  // "No DUPR" / "Geen Dupr" / "sans DUPR" / "non-DUPR" says the opposite: those mentions don't count.
  const noDupr = text.replace(/\b(no|not|non|geen|niet|sans|pas|kein\w*|ohne|ingen|ikke|inte|sin|senza|without)[\s-]+(?:\w+[\s-]+)?dupr\b/gi, ' ');
  return FORMAT_TAGS.filter((tag) =>
    tag === 'doubles' ? genderDoubles || PAGE_RX.doubles.test(noMixed) : PAGE_RX[tag].test(tag === 'dupr' ? noDupr : text)
  );
}

/**
 * PickleDeck pages carry each event's own settings (type, gender, age limits) as data.
 * Only those event fields are read; player names and ratings on the page are never touched.
 * "Americano" events have individual entry (participant_type "singles") but are not singles play,
 * so they add no tag.
 */
export function pickledeckFormats(html) {
  const s = html.replace(/\\"/g, '"');
  const tags = new Set();
  const rx = /"name":"([^"]*)","short_name":[^,]*,"participant_type":"([a-z_]+)","gender_restriction":[^,]*,"min_age":(null|\d+),"max_age":(null|\d+)/g;
  for (const [, name, type, minAge, maxAge] of s.matchAll(rx)) {
    if (type === 'singles' && !/americano/i.test(name)) tags.add('singles');
    if (type === 'doubles') tags.add('doubles');
    if (type === 'mixed_doubles') tags.add('mixed');
    if (minAge !== 'null' && +minAge >= 50) tags.add('senior');
    if (maxAge !== 'null' && +maxAge <= 18) tags.add('junior');
  }
  return [...tags];
}

const allowedUrl = (u) => {
  try {
    const url = new URL(u);
    return /^https?:$/.test(url.protocol) && !BLOCKED.test(url.hostname) && !/\.pdf$/i.test(url.pathname);
  } catch {
    return false;
  }
};
const noHash = (u) => u.replace(/#.*$/, '');

/**
 * Adds format tags read from each event's own pages to events that have none.
 * `events` is mutated. Returns how many events gained tags.
 */
export async function enrichFormatsFromPages(events, { cachePath, today, log = console.log }) {
  let cache = {};
  try {
    cache = JSON.parse(await readFile(cachePath, 'utf8'));
  } catch {}
  const fresh = (hit) => hit && Date.now() - Date.parse(hit.at) < REFRESH_DAYS * 86_400_000;

  let gained = 0, fetched = 0;
  for (const t of events) {
    if (t.kind === 'tour' || t.kind === 'league' || t.formats?.length) continue;
    if ((t.endDate || t.startDate) < today) continue;
    const urls = [...new Set([t.url, t.regUrl, ...(t.alsoListedOn || []).map((a) => a.url)].filter(Boolean).filter(allowedUrl).map(noHash))];
    const tags = new Set();
    for (const url of urls) {
      let hit = cache[url];
      if (!fresh(hit)) {
        try {
          const html = await get(url, { ignoreRobots: PERMITTED.test(new URL(url).hostname) });
          const found = formatsFromText(pageText(html));
          if (/(^|\.)pickledeck\.com$/i.test(new URL(url).hostname)) {
            // The event data is exact; from the text only DUPR is taken ("Compte DUPR relié obligatoire").
            found.splice(0, found.length, ...new Set([...pickledeckFormats(html), ...found.filter((f) => f === 'dupr')]));
          }
          hit = { at: new Date().toISOString(), formats: FORMAT_TAGS.filter((f) => found.includes(f)) };
        } catch (e) {
          // robots.txt says no, or the page is gone: remember that too, so it is not retried every day.
          hit = { at: new Date().toISOString(), formats: [], error: String(e.message).slice(0, 120) };
        }
        cache[url] = hit;
        fetched++;
      }
      hit.formats.forEach((f) => tags.add(f));
    }
    if (tags.size) {
      t.formats = FORMAT_TAGS.filter((f) => tags.has(f));
      t.formatsFrom = 'page'; // read from the organiser's page, not the listing
      gained++;
    }
  }
  // Keep the cache small: drop pages not looked at for a month.
  for (const [u, hit] of Object.entries(cache)) if (Date.now() - Date.parse(hit.at) > 30 * 86_400_000) delete cache[u];
  await writeFile(cachePath, JSON.stringify(cache, null, 1));
  log(`  ${gained} events got formats from their own pages (${fetched} pages read, rest from cache)`);
  return gained;
}
