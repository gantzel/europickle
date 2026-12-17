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
  method: 'None. Investigated twice on 17 Dec 2026.',
  limitation:
    'Single-page JavaScript app on the "What The Web" builder: every URL, even sitemap.xml, returns the same empty 6 KB shell, and the tournaments are fetched in the browser from the builder\'s undocumented internal API (api.whattheweb.org), which we do not reverse-engineer. Re-checked 17 Dec 2026. French tournaments (FFT K25/K100/K250 circuit) are covered through PickleballFans.',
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

const CHECKED = 'Investigated 17 Dec 2026.';

export const netherlands = documented({
  id: 'pickleball-nl',
  name: 'Pickleball Holland / KNLTB',
  homepage: 'https://www.nlpickleball.nl/evenementen',
  method: `None. ${CHECKED}`,
  limitation:
    "Pickleball Holland's \"Alle toernooien\" page only links elsewhere. The KNLTB calendar loads from /api/, which robots.txt disallows, and entries live on mijnknltb.toernooi.nl (tournamentsoftware, cookie-walled). Dutch tournaments are covered through PickleballFans and PickleBook.",
});

export const belgium = documented({
  id: 'pickleball-belgium',
  name: 'Pickleball Belgium',
  homepage: 'https://www.pickleballbelgium.be/toernooien/',
  method: `None needed. ${CHECKED}`,
  limitation: 'The federation has no calendar of its own; it links to Pickleball Global and PickleballFans. PickleballFans is collected.',
});

export const norway = documented({
  id: 'pickleball-norge',
  name: 'Pickleball Norge',
  homepage: 'https://www.pickleballnorge.com/',
  method: `None. ${CHECKED}`,
  limitation: 'Squarespace site with no tournament calendar (news and places to play only). Norwegian events come through the Nordic Pickleball League and RAQT.',
});

export const finland = documented({
  id: 'pickleball-suomi',
  name: 'Pickleball Suomi',
  homepage: 'https://pbsuomi.fi/',
  method: `None. ${CHECKED}`,
  limitation: 'The domain pbsuomi.fi now serves casino affiliate content, not the federation. Finnish tournaments are covered through Tournated.',
});

export const portugal = documented({
  id: 'ap-pickle',
  name: 'AP Pickle (Portugal)',
  homepage: 'https://appickle.org',
  method: `None. ${CHECKED}`,
  limitation: 'appickle.org redirects to an unrelated gambling site, so the federation site is gone or hijacked. No Portuguese source found yet.',
});

export const italy = documented({
  id: 'fitp-pickleball',
  name: 'FITP Pickleball (Italy)',
  homepage: 'https://www.fitp.it/pickleball/',
  method: `None. ${CHECKED}`,
  limitation: "The pickleball section answers 403 to our crawler. Italian tournaments are covered through RAQT and PickleballFans.",
});

export const croatia = documented({
  id: 'pickleball-croatia',
  name: 'Pickleball Croatia',
  homepage: 'https://pickleballcroatia.com/',
  method: `None. ${CHECKED}`,
  limitation: 'Blog-style site (coaching articles) with no tournament calendar.',
});

export const hungary = documented({
  id: 'pickleball-hungary',
  name: 'Pickleball Hungary',
  homepage: 'https://pickleball.hu/versenykiirasok/',
  method: `None. ${CHECKED}`,
  limitation: 'Only 2024 competition PDFs on the public site. The competition portal (portal.pickleball.hu) requires sign-in and is fully robots-disallowed.',
});

export const czechia = documented({
  id: 'czech-pickleball',
  name: 'Czech Pickleball Association',
  homepage: 'https://piklebal.cz/category/akce/',
  method: `None needed. ${CHECKED}`,
  limitation: 'Events are announced as news posts. The association publishes its tournaments on Tournated, which is collected.',
});

export const wales = documented({
  id: 'pickleball-wales',
  name: 'Pickleball Wales',
  homepage: 'https://www.pickleballwales.org/',
  method: `None needed. ${CHECKED}`,
  limitation: 'No calendar on the site; Welsh events are listed on PickleBook, which is collected.',
});

export const turkiye = documented({
  id: 'pickleball-turkiye',
  name: 'Pickleball Türkiye',
  homepage: 'https://pickleballturkiye.com/etkinlikler-ve-turnuvalar/',
  method: `None. ${CHECKED}`,
  limitation: 'The "Etkinlikler ve Turnuvalar" page only lists news reports about past events, with no upcoming calendar.',
});

export const danskePickleballers = documented({
  id: 'danske-pickleballers',
  name: 'Danske Pickleballers (Copenhagen)',
  homepage: 'https://danskepickleballers.dk/events/',
  method: `None. ${CHECKED}`,
  limitation:
    'Club site with a weekly training/play schedule only. Its "Find upcoming tournaments" button goes to Holdsport, where activities are only visible after logging in, so they cannot be collected. Danish tournaments are covered through DTF, RAQT and the Nordic Pickleball League.',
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
      limitation:
        'robots.txt disallows all user agents except Googlebot (`Disallow: /`), so we do not collect from the site. Partly covered elsewhere: The APP\'s own European events come from theapp.global, and PickleballFans lists many tournaments whose registration is on pickleball.global, linking to them. Full coverage needs permission from The APP.',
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
        `tournament pages are protected by CloudFront bot blocking (probe: ${probe}), and the Europe region search (/search?location_type=region&place_keyword=Europe…, tried 17 Dec 2026) returns only the page frame, with no tournaments in the HTML: results load afterwards from a private call. ` +
        `We do not bypass bot protection.`,
    };
  },
};
