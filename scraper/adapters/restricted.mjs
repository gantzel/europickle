// Sources we investigated but cannot (or may not) collect from automatically.
// Each one still runs a cheap, polite check so the limitation shown on the site
// is re-verified on every scrape instead of being hard-coded forever.

import { get, robotsAllows } from '../lib/http.mjs';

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
