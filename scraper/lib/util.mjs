// Shared helpers for adapters: HTML → text, dates, countries.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };

export function decodeEntities(s = '') {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

/** Strip tags → array of trimmed, non-empty text lines. */
export function htmlToLines(html = '') {
  const t = html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, '\n');
  return decodeEntities(t)
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

export const clean = (s) => {
  if (s == null) return null;
  const v = decodeEntities(String(s)).replace(/\s+/g, ' ').trim();
  return v || null;
};

// ---- Dates -----------------------------------------------------------------

const MONTHS = {
  jan: 1, january: 1, januar: 1, janvier: 1, enero: 1, gennaio: 1, januari: 1,
  feb: 2, february: 2, februar: 2, februari: 2, fev: 2,
  mar: 3, march: 3, marts: 3, mars: 3, marzo: 3, märz: 3, maart: 3,
  apr: 4, april: 4, abril: 4, aprile: 4,
  may: 5, maj: 5, mai: 5, mayo: 5, maggio: 5, mei: 5,
  jun: 6, june: 6, juni: 6, juin: 6, junio: 6, giugno: 6,
  jul: 7, july: 7, juli: 7, juillet: 7, julio: 7, luglio: 7,
  aug: 8, august: 8, augusti: 8, août: 8, agosto: 8, augustus: 8,
  sep: 9, sept: 9, september: 9, septembre: 9, septiembre: 9, settembre: 9,
  oct: 10, okt: 10, october: 10, oktober: 10, octobre: 10, octubre: 10, ottobre: 10,
  nov: 11, november: 11, novembre: 11, noviembre: 11,
  dec: 12, december: 12, dezember: 12, décembre: 12, diciembre: 12, dicembre: 12,
};

export function monthFromName(name) {
  if (!name) return null;
  const k = name.toLowerCase().replace(/\.$/, '');
  return MONTHS[k] ?? MONTHS[k.slice(0, 3)] ?? null;
}

export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

/** ISO timestamp → YYYY-MM-DD in the given IANA timezone (default Europe/Paris). */
export function isoToLocalDate(iso, timeZone = 'Europe/Paris') {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  return parts; // en-CA formats as YYYY-MM-DD
}

export const todayISO = () => new Date().toISOString().slice(0, 10);

// ---- Countries -------------------------------------------------------------

export const EUROPE = {
  AD: 'Andorra', AL: 'Albania', AT: 'Austria', BA: 'Bosnia and Herzegovina', BE: 'Belgium', BG: 'Bulgaria',
  BY: 'Belarus', CH: 'Switzerland', CY: 'Cyprus', CZ: 'Czechia', DE: 'Germany', DK: 'Denmark', EE: 'Estonia',
  ES: 'Spain', FI: 'Finland', FO: 'Faroe Islands', FR: 'France', GB: 'United Kingdom', GE: 'Georgia', GI: 'Gibraltar',
  GR: 'Greece', HR: 'Croatia', HU: 'Hungary', IE: 'Ireland', IM: 'Isle of Man', IS: 'Iceland', IT: 'Italy',
  JE: 'Jersey', GG: 'Guernsey', LI: 'Liechtenstein', LT: 'Lithuania', LU: 'Luxembourg', LV: 'Latvia', MC: 'Monaco',
  MD: 'Moldova', ME: 'Montenegro', MK: 'North Macedonia', MT: 'Malta', NL: 'Netherlands', NO: 'Norway', PL: 'Poland',
  PT: 'Portugal', RO: 'Romania', RS: 'Serbia', SE: 'Sweden', SI: 'Slovenia', SK: 'Slovakia', SM: 'San Marino',
  TR: 'Türkiye', UA: 'Ukraine', VA: 'Vatican City', XK: 'Kosovo',
};

const NAME_TO_CODE = Object.fromEntries(
  Object.entries(EUROPE).map(([c, n]) => [n.toLowerCase(), c]).concat([
    ['england', 'GB'], ['scotland', 'GB'], ['wales', 'GB'], ['northern ireland', 'GB'], ['uk', 'GB'],
    ['great britain', 'GB'], ['czech republic', 'CZ'], ['turkey', 'TR'], ['holland', 'NL'],
    ['españa', 'ES'], ['espana', 'ES'], ['italia', 'IT'], ['deutschland', 'DE'], ['österreich', 'AT'],
    ['danmark', 'DK'], ['sverige', 'SE'], ['norge', 'NO'], ['suomi', 'FI'], ['schweiz', 'CH'], ['suisse', 'CH'],
  ])
);

export function countryCode(nameOrCode) {
  if (!nameOrCode) return null;
  const s = String(nameOrCode).trim();
  if (/^[A-Za-z]{2}$/.test(s)) return s.toUpperCase() === 'UK' ? 'GB' : s.toUpperCase();
  return NAME_TO_CODE[s.toLowerCase()] ?? null;
}

export const isEuropean = (code) => !!code && code in EUROPE;
