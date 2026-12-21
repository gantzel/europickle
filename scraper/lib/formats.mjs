// Level & format tags, shared by every source.
//
// Tags come only from what a source states: structured category data where a
// source has it (e.g. RAQT classes, Pickleball England's DUPR field), otherwise
// explicit words in the tournament's name / tour / category names. Nothing is
// guessed: a tournament without any of these signals simply gets no tags.

export const FORMAT_TAGS = ['singles', 'doubles', 'mixed', 'senior', 'junior', 'dupr'];

// Multilingual keywords (EN, ES, IT, FR, DE, NL, Nordic, PT, CZ/SK, LT).
const RX = {
  singles: /\b(singles?|singolar[ei]|individual(es)?|simples?|einzel|(?:herren|damen|frauen)einzel|enkel(spel)?|singel|singiel|dvouhra|dvojhra|vienet\w*)\b|\bIND\s+(MASC|FEM)/i,
  doubles: /\b(doubles?|dobles|doppi[oa]?|doppel|(?:herren|damen|frauen)doppel|dubbel(spel)?|double|duplas?|debel\w*|čtyřhra|štvorhra|dvejet\w*)\b/i,
  mixed: /\b(mixed|mixto|misto|mixte|mix|mixt|gemischt|blandet|mixad|mikst\w*|mišr\w*)\b/i,
  senior: /(\b|\+)(50|55|60|65|70)\s?\+|\+\s?(50|55|60|65|70)\b|\b(seniors?|senior[ei]s?|veterans?|vétérans?|over\s?(50|55|60|65))\b/i,
  junior: /\b(juniors?|junior[ei]s?|youth|jeugd|juvenil|giovanil[ei]|jugend|kids|u ?(1[0-9]|21))\b/i,
  dupr: /\bDUPR\b/i,
};

/** Tags + DUPR range for one source record. `classes` is optional structured category data. */
export function deriveFormats({ name, tour, level, classes, duprRated, texts = [] }) {
  const tags = new Set();
  const all = [name, tour, level, ...texts, ...(classes || []).map((c) => c.name)].filter(Boolean).join(' · ');
  for (const [tag, rx] of Object.entries(RX)) if (rx.test(all)) tags.add(tag);
  if (duprRated) tags.add('dupr');

  let duprMin = null;
  let duprMax = null;
  let openTop = false;
  let openBottom = false;
  for (const c of classes || []) {
    if (c.type === 'singles') tags.add('singles');
    if (c.type === 'doubles') tags.add(c.mixed ? 'mixed' : 'doubles');
    if (c.minAge >= 50) tags.add('senior');
    if (c.maxAge != null && c.maxAge <= 21) tags.add('junior');
    if (c.isDupr || c.minDupr != null || c.maxDupr != null) tags.add('dupr');
    if (c.minDupr != null) duprMin = duprMin == null ? c.minDupr : Math.min(duprMin, c.minDupr);
    if (c.maxDupr != null) duprMax = duprMax == null ? c.maxDupr : Math.max(duprMax, c.maxDupr);
    // A class with only a lower limit ("5.0+") has no ceiling, and one with only an upper limit no floor.
    if (c.minDupr != null && c.maxDupr == null) openTop = true;
    if (c.maxDupr != null && c.minDupr == null) openBottom = true;
  }
  if (openTop) duprMax = null;
  if (openBottom) duprMin = null;
  return { formats: FORMAT_TAGS.filter((t) => tags.has(t)), dupr: duprMin != null || duprMax != null ? { min: duprMin, max: duprMax } : null };
}

/** Union two records' tags when a duplicate is merged. */
export function mergeFormats(a, b) {
  const tags = new Set([...(a.formats || []), ...(b.formats || [])]);
  a.formats = FORMAT_TAGS.filter((t) => tags.has(t));
  if (b.dupr) {
    a.dupr = a.dupr
      ? { min: a.dupr.min == null || b.dupr.min == null ? null : Math.min(a.dupr.min, b.dupr.min),
          max: a.dupr.max == null || b.dupr.max == null ? null : Math.max(a.dupr.max, b.dupr.max) }
      : { ...b.dupr };
  }
}
