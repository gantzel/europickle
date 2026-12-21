// Polite HTTP client: robots.txt aware, per-host rate limiting, retries.
// Zero dependencies — uses Node's built-in fetch (Node 18+).

// Standard self-identifying crawler format (same convention as Googlebot/Bingbot).
// We never impersonate a browser. Set HUB_CONTACT_URL to add a "+url" contact
// page once the site is public, as crawler etiquette recommends.
export const USER_AGENT = `Mozilla/5.0 (compatible; EuropeanPickleballHub/0.1${
  process.env.HUB_CONTACT_URL ? `; +${process.env.HUB_CONTACT_URL}` : ''
})`;

const DEFAULT_DELAY_MS = 1500; // between requests to the same host
const robotsCache = new Map(); // host -> { rules, crawlDelayMs }
const lastHit = new Map(); // host -> timestamp

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Parse robots.txt into allow/disallow rules for `*` (and our UA). */
function parseRobots(txt) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === 'user-agent') {
      if (!lastWasAgent || !current) {
        current = { agents: [], rules: [], crawlDelay: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === 'allow' || key === 'disallow') current.rules.push({ type: key, path: value });
    if (key === 'crawl-delay') current.crawlDelay = Number(value) || null;
  }
  const ours = 'europeanpickleballhub';
  const matching = groups.filter((g) => g.agents.some((a) => a === '*' || ours.includes(a)));
  const rules = matching.flatMap((g) => g.rules);
  const crawlDelay = Math.max(0, ...matching.map((g) => g.crawlDelay || 0));
  return { rules, crawlDelayMs: crawlDelay * 1000 };
}

function ruleToRegex(path) {
  const escaped = path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp('^' + (escaped.endsWith('\\$') ? escaped.slice(0, -2) + '$' : escaped));
}

/** Longest-match wins, Allow beats Disallow on ties (Google semantics). */
function isAllowed(rules, pathAndQuery) {
  let best = null;
  for (const r of rules) {
    if (r.type === 'disallow' && r.path === '') continue; // empty Disallow = allow all
    if (ruleToRegex(r.path).test(pathAndQuery)) {
      if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.type === 'allow')) {
        best = r;
      }
    }
  }
  return !best || best.type === 'allow';
}

async function getRobots(origin) {
  if (robotsCache.has(origin)) return robotsCache.get(origin);
  let parsed = { rules: [], crawlDelayMs: 0 };
  try {
    const res = await fetch(origin + '/robots.txt', { headers: { 'User-Agent': USER_AGENT } });
    if (res.ok) parsed = parseRobots(await res.text());
  } catch {
    /* no robots.txt reachable → treat as allow-all */
  }
  robotsCache.set(origin, parsed);
  return parsed;
}

export class RobotsDisallowedError extends Error {
  constructor(url) {
    super(`robots.txt disallows ${url}`);
    this.name = 'RobotsDisallowedError';
  }
}

/** Check (without fetching the page) whether robots.txt permits a URL. */
export async function robotsAllows(url) {
  const u = new URL(url);
  const robots = await getRobots(u.origin);
  return isAllowed(robots.rules, u.pathname + u.search);
}

/**
 * fetch wrapper. Options: { as: 'text'|'json'|'buffer', headers, retries, ignoreRobots, method, body }
 * `ignoreRobots` exists ONLY for (a) third-party services we use by their own
 * published policy (e.g. the Nominatim geocoder) and (b) sources whose owner has
 * given the hub's owner explicit permission. Such an adapter must say so in its
 * `permission` field, which is shown on the site.
 */
export async function get(url, { as = 'text', headers = {}, retries = 2, ignoreRobots = false, minDelayMs, method = 'GET', body } = {}) {
  const u = new URL(url);
  const robots = ignoreRobots ? { rules: [], crawlDelayMs: 0 } : await getRobots(u.origin);
  if (!isAllowed(robots.rules, u.pathname + u.search)) throw new RobotsDisallowedError(url);

  const delay = Math.max(minDelayMs ?? DEFAULT_DELAY_MS, robots.crawlDelayMs);
  const wait = (lastHit.get(u.host) || 0) + delay - Date.now();
  if (wait > 0) await sleep(wait);

  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    lastHit.set(u.host, Date.now());
    try {
      const res = await fetch(url, {
        method,
        body,
        headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en', ...headers },
        signal: AbortSignal.timeout(30_000),
      });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status} for ${url}`);
        err.status = res.status;
        throw err;
      }
      return as === 'json' ? await res.json() : as === 'buffer' ? Buffer.from(await res.arrayBuffer()) : await res.text();
    } catch (err) {
      lastErr = err;
      if (err.status && err.status < 500) break; // 4xx: don't retry
      await sleep(delay * (attempt + 1));
    }
  }
  throw lastErr;
}
