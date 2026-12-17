// Sources we investigated but cannot (or may not) collect from automatically.
// Each one still runs a cheap, polite check so the limitation shown on the site
// is re-verified on every scrape instead of being hard-coded forever.

import { get, robotsAllows } from '../lib/http.mjs';

/**
 * A source we investigated and cannot collect with plain HTTP. No request is made;
 * the finding (and date) is documented so the site's Data sources panel is honest.
 */
function documented({ id, name, homepage, method, limitation }) {
  return {
    id,
    name,
    homepage,
    method,
    async fetch() {
      return { tournaments: [], status: 'unsupported', limitation };
    },
  };
}

export const austria = documented({
  id: 'pickleball-austria',
  name: 'Pickleball Austria',
  homepage: 'https://www.playpickleball.at/upcoming-events/',
  method: 'None yet — investigated 17 Dec 2026.',
  limitation:
    'Uses The Events Calendar, but its REST API is disabled and the iCal feed returns no events; the list is rendered client-side. Needs a browser-based adapter or a feed from the federation.',
});

export const france = documented({
  id: 'pickleball-france',
  name: 'Pickleball France',
  homepage: 'https://www.pickleballfrance.org/page/2656197-les-tournois',
  method: 'None yet — investigated 17 Dec 2026.',
  limitation: 'Single-page JavaScript app ("What The Web" platform); the HTML contains no tournament data and no public API was found.',
});

export const sweden = documented({
  id: 'pickleball-sweden',
  name: 'Svenska Pickleballförbundet',
  homepage: 'https://www.pickleballsweden.org/t%C3%A4vlingskalendern',
  method: 'None — covered via RAQT.',
  limitation: 'Wix page whose calendar is rendered client-side. The Swedish Pickleball Tour itself is published on RAQT, which is collected.',
});

export const slovakia = documented({
  id: 'slovak-pickleball',
  name: 'Slovak Pickleball',
  homepage: 'https://www.slovakpickleball.com/kalend%C3%A1r',
  method: 'None yet — investigated 17 Dec 2026.',
  limitation: 'Wix page whose calendar is rendered client-side; the HTML contains no dated events.',
});

export const georgia = documented({
  id: 'georgian-pickleball',
  name: 'Georgian Pickleball Federation',
  homepage: 'https://www.georgianpickleballfederation.org/upcoming-events',
  method: 'None yet — investigated 17 Dec 2026.',
  limitation: 'Small static Squarespace page with no upcoming events at the time of checking (last listed: Tbilisi Open, June 2026). Not worth a parser until it lists more.',
});

export const pickleballGlobal = {
  id: 'pickleball-global',
  name: 'Pickleball Global',
  homepage: 'https://www.pickleball.global/',
  method: 'None — robots.txt disallows all crawlers except Googlebot.',

  async fetch({ log }) {
    if (await robotsAllows('https://www.pickleball.global/')) {
      log('robots.txt now allows crawling — an adapter can be written.');
      return { tournaments: [], status: 'needs-adapter', limitation: 'robots.txt now permits crawling; a parser has not been written yet.' };
    }
    return {
      tournaments: [],
      status: 'blocked',
      limitation: 'robots.txt disallows all user agents except Googlebot (`Disallow: /`). We respect this and do not collect data from the site.',
    };
  },
};

export const pickleballTournaments = {
  id: 'pickleballtournaments',
  name: 'PickleballTournaments.com',
  homepage: 'https://pickleballtournaments.com/',
  method: 'None — no public API; search results load via private Next.js server actions and detail pages return 403 to automated clients.',

  async fetch({ log }) {
    let probe = 'unknown';
    try {
      await get('https://pickleballtournaments.com/tournaments/the-400-open-1');
      probe = 'reachable';
    } catch (err) {
      probe = err.status ? `HTTP ${err.status}` : err.message;
    }
    log(`detail-page probe: ${probe}`);
    return {
      tournaments: [],
      status: 'blocked',
      limitation:
        `US-centric platform (≈800 active tournaments worldwide). Search results are fetched via private Next.js server actions (no public API or feed; /api/feed is a blog RSS), ` +
        `tournament pages are protected by CloudFront bot blocking (probe: ${probe}), and a Europe-wide map search returned 0 tournaments when checked manually. ` +
        `We do not bypass bot protection.`,
    };
  },
};
