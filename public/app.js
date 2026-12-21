// EuroPickle frontend — vanilla JS, reads data/tournaments.json + data/sources.json.

import { clinicsEnabled, loadClinics, renderClinicForm, rpc } from './clinics.js';
import { REMINDERS_LIVE } from './config.js';
import { canCalendar, downloadIcs, googleUrl } from './calendar.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const TODAY = new Date().toISOString().slice(0, 10);
const DAY = 86_400_000;

const state = {
  all: [],
  sources: null,
  view: 'list',
  kind: 'home',
  home: '', // the visitor's country on the home page ('' = all of Europe)
  q: '',
  country: '',
  month: '',
  fmt: '',
  past: false,
  calMonth: null, // 'YYYY-MM'
  index: new Map(), // id → event or tour
};

// ---------- language ----------

const STR = {
  en: {
    pageTitle: 'EuroPickle — every pickleball tournament in Europe',
    skip: 'Skip to tournaments', eyebrow: 'The European tournament calendar', title1: 'Every pickleball tournament in Europe.', title1League: 'Every pickleball league in Europe.', title1Clinic: 'Every pickleball clinic in Europe.', title1Tour: 'Every pickleball tour in Europe.', statTours: 'upcoming tours', tabTours: 'Tours', nStops: (n) => `${n} stop${n === 1 ? '' : 's'}`, nextStop: 'Next stop', railPrev: 'Earlier stops', railNext: 'More stops', lastStop: 'Last stop', dStops: 'Stops', dCountries: 'Countries', viewTour: 'Go to the tour', dPartOf: 'Tour', remindMe: 'Remind me', remindLead: 'We’ll email you — nothing else, and only after you confirm.', remindOpens: 'When registration opens', remindCloses: '3 days before the deadline', remindEmail: 'Your email', remindSend: 'Send confirmation', remindFine: 'Used only for this reminder, and deleted when the tournament is over. Every email has a one-click unsubscribe.', remindDone: 'Check your inbox', remindDoneText: 'Click the link in the email to switch the reminder on.', remindBadEmail: 'That email address doesn’t look right.', remindBusy: 'Too many requests right now. Please try again later.', remindFail: 'That didn’t work. Please try again.', remindPick: 'Choose at least one reminder.', addCal: 'Add to calendar', calGoogle: 'Google Calendar', calIcs: 'Apple / Outlook (.ics)', calIcsTour: 'All stops (.ics)', calOpens: 'Registration opens', calCloses: 'Registration deadline',
    statLeagues: 'upcoming leagues', season: 'Season', startsIn: 'Starts in {x}', endsIn: 'Ends in {x}', endsToday: 'Ends today', seasonOver: 'Season finished', inDays: (n) => `${n} day${n === 1 ? '' : 's'}`, inWeeks: (n) => `${n} weeks`, inMonths: (n) => `${n} month${n === 1 ? '' : 's'}`, statClinics: 'upcoming clinics', title2: 'One calendar.',
    search: 'Search tournaments, cities, tours, organisers…', searchAria: 'Search',
    allCountries: 'All countries', anyMonth: 'Any month', anyReg: 'Any registration', regOpen: 'Registration open', opensSoon: 'Opens soon', regClosed: 'Registration closed',
    anyFormat: 'Any format', grpFormat: 'Format', optSingles: 'Singles', optDoubles: 'Doubles', optMixed: 'Mixed doubles', optSenior: 'Senior (50+)', optJunior: 'Junior',
    grpDupr: 'DUPR level', optDupr: 'DUPR-rated', optDuprLo: 'DUPR up to 3.5', optDuprMid: 'DUPR 3.5–4.5', optDuprHi: 'DUPR 4.5+',
    allSources: 'All sources', tabHome: 'Home', tabTournaments: 'Tournaments', homeEyebrow: 'Tournaments · Tours · Clinics', homeIn: 'Pickleball in {c}.', homeLine2: 'What’s on near you.', homeEurope: 'Pickleball in Europe.', homeNotHere: 'Not in {c}? Change country', homePick: 'Pick your country', homeAllEurope: 'All of Europe', homeT: 'Tournaments in {c}', homeTours: 'Tours in {c}', homeClinics: 'Clinics in {c}', homeOther: 'More tournaments in Europe', homeTE: 'Upcoming tournaments', homeToursE: 'Tours', homeClinicsE: 'Clinics', seeAll: 'See all', homeChamps: 'Championships', emTag: 'Euro', emTitle: 'European Championships', emText: 'National teams from all over Europe meet at the European Championships. The next team championships are in 2027.', dmTag: 'DM', dmTitle: 'Danish Championships', linkDmUgen: 'Sports at DM-ugen', linkTeam: 'The Danish national team', linkEpf: 'European Pickleball Federation', readMore: 'Read more', emM1: 'Next team championships: 2027', emM2: 'Europe · 39 member countries', dmM1: 'Every year in DIF’s DM-ugen', dmM2: 'DM 2027: DM-ugen in Aarhus', dmV4: 'Danish Tennis Federation', dmBody: 'The Danish Championships (DM) in pickleball were first played in 2024. Every year since, they have been part of DM-ugen, where the Danish sports confederation DIF gathers the championships of many sports in one city for one week.\n\nThe DM is run by the Danish Tennis Federation, which looks after pickleball within DIF. In 2026 it was played in Herning on 26–28 June, and it comes back in 2027, when DM-ugen is held in Aarhus.\n\nThe DM also matters for the national team: results there count when the federation picks players for the team heading to the European Championships in 2027.', emBody: 'The European Championships are run by the European Pickleball Federation (EPF), which brings together the national federations of Europe. It was founded in 2023 and now has 39 member countries.\n\nThe team championships are for national teams. They were first played in 2024, and in 2025 thirty countries met in Rome for three days of singles, doubles and mixed doubles, in both Open and 50+ divisions. Denmark took part. The next team championships are in 2027.\n\nAlongside them, the EPF holds an individual European Open. In 2026 it was played in Manavgat, Türkiye, in November, with juniors taking part too.', emF1: 'Team championships', emV1: '2024 · 2025 (Rome, 30 countries) · 2027', emF2: 'Individual', emV2: 'European Open, Manavgat, Türkiye, 3–8 Nov 2026', emV3: 'European Pickleball Federation', dmF1: 'First DM', dmV1: '2024', dmF2: 'DM 2026', dmV2: 'DM-ugen in Herning, 26–28 June', dmF3: 'DM 2027', dmV3: 'DM-ugen in Aarhus, 21–27 June', dmText: 'The Danish Championships have been part of DIF\'s DM-ugen every year since the first one in 2024.', homeTours0: 'tours', homeClinics0: 'clinics', tabLeagues: 'Leagues', tabClinics: 'Clinics', aKind: 'Event type',
    nLeagues: (n) => `${n} league${n > 1 ? 's' : ''}`, nClinics: (n) => `${n} clinic${n > 1 ? 's' : ''}`, showPast: 'Show past', reset: 'Reset', list: 'List', calendar: 'Calendar', map: 'Map',
    aCountry: 'Country', aMonth: 'Month', aReg: 'Registration', aFmt: 'Format and level', aSource: 'Source', aView: 'View', aMap: 'Map of tournaments', close: 'Close',
    footer: "Aggregated from public listings. Always confirm dates and entry details on the organiser's page before you travel.", dataSources: 'Data sources', lastUpdated: 'Last updated {d}',
    statUpcoming: 'upcoming tournaments', statCountries: 'countries', statOpen: 'open for registration',
    closesToday: 'closes today', daysLeft: '{n} days left', opensOn: 'Opens {d}',
    live: 'Happening now', finished: 'Finished', datesTbc: 'Dates TBC', datesTbcShort: 'dates TBC',
    fSingles: 'Singles', fDoubles: 'Doubles', fMixed: 'Mixed', fSenior: '50+', fJunior: 'Junior', duprUpTo: 'DUPR up to {x}',
    noMatch: 'No tournaments match', tryOther: 'Try another country or month, or include past events.', clear: 'Clear filters',
    nTournaments: (n) => `${n} tournament${n > 1 ? 's' : ''}`, more: '+{n} more', prevMonth: 'Previous month with tournaments', nextMonth: 'Next month with tournaments',
    noDated: 'No tournaments with confirmed dates this month.', tbcMonth: 'This month, dates to be confirmed', locTbc: 'Location TBC',
    mapFail: 'The map library could not load (offline?).', onMap: '{n} on the map', noLoc: '{n} without a published location', details: 'Details',
    dCountry: 'Country', dLocation: 'Location', dTour: 'Tour', dOrganizer: 'Organizer', dOpens: 'Registration opens', dDeadline: 'Registration deadline', dSource: 'Source',
    register: 'Register', viewT: 'View tournament', onRaqt: ' on RAQT', alsoListed: 'Also listed on', stale: 'This source could not be refreshed on the last update; details may be out of date.',
    sLead: 'Each source has its own adapter. We prefer official APIs, respect robots.txt and rate limits, and never invent missing details — empty fields are simply hidden. Updated {d}.',
    checked: 'Checked {d}', stOk: 'Live', stEmpty: 'No upcoming events', stBlocked: 'Not collectable', stUnsupported: 'Not collectable yet', stError: 'Error', stNeeds: 'Needs adapter',
    notInvestigated: 'Not investigated yet', candidatesLead: "Member federations of the European Pickleball Federation whose sites haven't been checked for a calendar yet:",
    loadFail: "Couldn't load tournaments",
    addClinic: 'Add your clinic', clinicAsk: 'Running a clinic?', byOrganizer: 'Added by the organiser', goSignup: 'Go to sign-up',
    lv_all: 'All levels', lv_beginner: 'Beginner', lv_intermediate: 'Intermediate', lv_advanced: 'Advanced',
    cfLead: 'Free to list. We check every clinic before it appears on the site.',
    cfName: 'Clinic name', cfStart: 'Start date', cfEnd: 'End date', cfEndHint: 'Leave empty for one day', cfVenue: 'Venue or club', cfCity: 'Town or city', cfChoose: 'Choose country',
    cfLevel: 'Level', cfDesc: 'Short description (optional)', cfUrl: 'Link for signing up', cfImage: 'Picture (optional)', cfEmail: 'Your email', cfEmailHint: 'Not shown on the site. Only used if we have a question about the clinic.',
    cfSend: 'Send for approval', cfSending: 'Sending…', cfDone: 'Thanks, we have your clinic', cfDoneText: 'It appears on the Clinics page once it has been approved.',
    cfErr: "Your clinic wasn't sent. Check your connection and try again.", cfErrImage: "That picture couldn't be used. Try a JPG or PNG, or send without it.", cfErrBusy: "We've received a lot of clinics right now. Please try again in an hour.", cfErrDate: 'Choose a date between today and two years from now.', cfErrLong: 'A clinic can last 60 days at most, and the end date must come after the start date.',
  },
  da: {
    pageTitle: 'EuroPickle — alle pickleballturneringer i Europa',
    skip: 'Gå til turneringer', eyebrow: 'Den europæiske turneringskalender', title1: 'Alle pickleballturneringer i Europa.', title1League: 'Alle pickleball-ligaer i Europa.', title1Clinic: 'Alle pickleball-clinics i Europa.', title1Tour: 'Alle pickleball-tours i Europa.', statTours: 'kommende tours', tabTours: 'Tours', nStops: (n) => `${n} stop`, nextStop: 'Næste stop', railPrev: 'Tidligere stop', railNext: 'Flere stop', lastStop: 'Sidste stop', dStops: 'Stop', dCountries: 'Lande', viewTour: 'Gå til touren', dPartOf: 'Tour', remindMe: 'Påmind mig', remindLead: 'Vi sender dig en mail – kun det, og først når du har bekræftet.', remindOpens: 'Når tilmeldingen åbner', remindCloses: '3 dage før tilmeldingsfristen', remindEmail: 'Din e-mail', remindSend: 'Send bekræftelse', remindFine: 'Bruges kun til denne påmindelse og slettes, når turneringen er slut. Alle mails har et link, så du kan afmelde med ét klik.', remindDone: 'Tjek din indbakke', remindDoneText: 'Klik på linket i mailen for at slå påmindelsen til.', remindBadEmail: 'Den e-mailadresse ser ikke rigtig ud.', remindBusy: 'Der er for mange forespørgsler lige nu. Prøv igen senere.', remindFail: 'Det lykkedes ikke. Prøv igen.', remindPick: 'Vælg mindst én påmindelse.', addCal: 'Tilføj til kalender', calGoogle: 'Google Kalender', calIcs: 'Apple / Outlook (.ics)', calIcsTour: 'Alle stop (.ics)', calOpens: 'Tilmelding åbner', calCloses: 'Tilmeldingsfrist',
    statLeagues: 'kommende ligaer', season: 'Sæson', startsIn: 'Starter om {x}', endsIn: 'Slutter om {x}', endsToday: 'Slutter i dag', seasonOver: 'Sæsonen er slut', inDays: (n) => `${n} ${n === 1 ? 'dag' : 'dage'}`, inWeeks: (n) => `${n} uger`, inMonths: (n) => `${n} ${n === 1 ? 'måned' : 'måneder'}`, statClinics: 'kommende clinics', title2: 'Én kalender.',
    search: 'Søg i turneringer, byer, tours, arrangører…', searchAria: 'Søg',
    allCountries: 'Alle lande', anyMonth: 'Alle måneder', anyReg: 'Al tilmelding', regOpen: 'Tilmelding åben', opensSoon: 'Åbner snart', regClosed: 'Tilmelding lukket',
    anyFormat: 'Alle formater', grpFormat: 'Format', optSingles: 'Single', optDoubles: 'Double', optMixed: 'Mixed double', optSenior: 'Senior (50+)', optJunior: 'Junior',
    grpDupr: 'DUPR-niveau', optDupr: 'DUPR-ratet', optDuprLo: 'DUPR op til 3.5', optDuprMid: 'DUPR 3.5–4.5', optDuprHi: 'DUPR 4.5+',
    allSources: 'Alle kilder', tabHome: 'Forside', tabTournaments: 'Turneringer', homeEyebrow: 'Turneringer · Tours · Clinics', homeIn: 'Pickleball i {c}.', homeLine2: 'Det sker nær dig.', homeEurope: 'Pickleball i Europa.', homeNotHere: 'Ikke i {c}? Skift land', homePick: 'Vælg dit land', homeAllEurope: 'Hele Europa', homeT: 'Turneringer i {c}', homeTours: 'Tours i {c}', homeClinics: 'Clinics i {c}', homeOther: 'Flere turneringer i Europa', homeTE: 'Kommende turneringer', homeToursE: 'Tours', homeClinicsE: 'Clinics', seeAll: 'Se alle', homeChamps: 'Mesterskaber', emTag: 'EM', emTitle: 'EM i pickleball', emText: 'Landshold fra hele Europa mødes til EM. Næste hold-EM er i 2027.', dmTag: 'DM', dmTitle: 'DM i pickleball', linkDmUgen: 'Sportsgrene i DM-ugen', linkTeam: 'Landsholdet', linkEpf: 'European Pickleball Federation', readMore: 'Læs mere', emM1: 'Næste hold-EM: 2027', emM2: 'Europa · 39 medlemslande', dmM1: 'Hvert år i DIF’s DM-uge', dmM2: 'DM 2027: DM-ugen i Aarhus', dmV4: 'Dansk Tennis Forbund', dmBody: 'Danmarksmesterskabet i pickleball blev spillet første gang i 2024. Siden har det hvert år været en del af DM-ugen, hvor Danmarks Idrætsforbund samler mange sportsgrenes mesterskaber i én by på én uge.\n\nDM arrangeres af Dansk Tennis Forbund, som står for pickleball under DIF. I 2026 blev DM spillet i Herning 26.–28. juni, og det kommer igen i 2027, hvor DM-ugen holdes i Aarhus.\n\nDM betyder også noget for landsholdet: Resultaterne tæller med, når forbundet udtager spillere til holdet, der skal til EM i 2027.', emBody: 'EM i pickleball arrangeres af European Pickleball Federation (EPF), som samler de nationale forbund i Europa. Forbundet blev stiftet i 2023 og har i dag 39 medlemslande.\n\nHold-EM er for landshold. Det blev spillet første gang i 2024, og i 2025 mødtes 30 lande i Rom til tre dages kampe i single, double og mixed double, både i Open og for spillere over 50. Danmark var med. Næste hold-EM er i 2027.\n\nVed siden af holder EPF et individuelt mesterskab, European Open. I 2026 blev det spillet i Manavgat i Tyrkiet i november, og her var juniorerne også med.', emF1: 'Hold-EM', emV1: '2024 · 2025 (Rom, 30 lande) · 2027', emF2: 'Individuelt EM', emV2: 'European Open, Manavgat, Tyrkiet, 3.–8. nov. 2026', emV3: 'European Pickleball Federation', dmF1: 'Første DM', dmV1: '2024', dmF2: 'DM 2026', dmV2: 'DM-ugen i Herning, 26.–28. juni', dmF3: 'DM 2027', dmV3: 'DM-ugen i Aarhus, 21.–27. juni', dmText: 'DM i pickleball har været en del af DIF\'s DM-uge hvert år siden det første DM i 2024.', homeTours0: 'tours', homeClinics0: 'clinics', tabLeagues: 'Ligaer', tabClinics: 'Clinics', aKind: 'Type',
    nLeagues: (n) => `${n} ${n > 1 ? 'ligaer' : 'liga'}`, nClinics: (n) => `${n} ${n > 1 ? 'clinics' : 'clinic'}`, showPast: 'Vis afsluttede', reset: 'Nulstil', list: 'Liste', calendar: 'Kalender', map: 'Kort',
    aCountry: 'Land', aMonth: 'Måned', aReg: 'Tilmelding', aFmt: 'Format og niveau', aSource: 'Kilde', aView: 'Visning', aMap: 'Kort over turneringer', close: 'Luk',
    footer: 'Samlet fra offentlige opslag. Tjek altid datoer og tilmelding på arrangørens side, før du rejser.', dataSources: 'Datakilder', lastUpdated: 'Sidst opdateret {d}',
    statUpcoming: 'kommende turneringer', statCountries: 'lande', statOpen: 'åbne for tilmelding',
    closesToday: 'lukker i dag', daysLeft: '{n} dage tilbage', opensOn: 'Åbner {d}',
    live: 'I gang nu', finished: 'Afsluttet', datesTbc: 'Datoer følger', datesTbcShort: 'datoer følger',
    fSingles: 'Single', fDoubles: 'Double', fMixed: 'Mixed', fSenior: '50+', fJunior: 'Junior', duprUpTo: 'DUPR op til {x}',
    noMatch: 'Ingen turneringer passer', tryOther: 'Prøv et andet land eller en anden måned, eller vis afsluttede turneringer.', clear: 'Ryd filtre',
    nTournaments: (n) => `${n} ${n > 1 ? 'turneringer' : 'turnering'}`, more: '+{n} flere', prevMonth: 'Forrige måned med turneringer', nextMonth: 'Næste måned med turneringer',
    noDated: 'Ingen turneringer med bekræftede datoer denne måned.', tbcMonth: 'Denne måned, datoer følger', locTbc: 'Sted følger',
    mapFail: 'Kortet kunne ikke indlæses (offline?).', onMap: '{n} på kortet', noLoc: '{n} uden offentliggjort sted', details: 'Detaljer',
    dCountry: 'Land', dLocation: 'Sted', dTour: 'Tour', dOrganizer: 'Arrangør', dOpens: 'Tilmelding åbner', dDeadline: 'Tilmeldingsfrist', dSource: 'Kilde',
    register: 'Tilmeld dig', viewT: 'Se turneringen', onRaqt: ' på RAQT', alsoListed: 'Også opslået på', stale: 'Kilden kunne ikke opdateres ved sidste opdatering, så oplysningerne kan være forældede.',
    sLead: 'Hver kilde har sin egen adapter. Vi foretrækker officielle API’er, respekterer robots.txt og rate limits og opfinder aldrig manglende oplysninger — tomme felter skjules. Opdateret {d}.',
    checked: 'Tjekket {d}', stOk: 'Live', stEmpty: 'Ingen kommende turneringer', stBlocked: 'Kan ikke indsamles', stUnsupported: 'Kan ikke indsamles endnu', stError: 'Fejl', stNeeds: 'Mangler adapter',
    notInvestigated: 'Ikke undersøgt endnu', candidatesLead: 'Medlemsforbund i European Pickleball Federation, hvis sider endnu ikke er tjekket for en kalender:',
    loadFail: 'Turneringerne kunne ikke indlæses',
    addClinic: 'Opret din clinic', clinicAsk: 'Holder du en clinic?', byOrganizer: 'Oprettet af arrangøren', goSignup: 'Gå til tilmelding',
    lv_all: 'Alle niveauer', lv_beginner: 'Begynder', lv_intermediate: 'Øvet', lv_advanced: 'Avanceret',
    cfLead: 'Det er gratis. Vi kigger hver clinic igennem, før den kommer på siden.',
    cfName: 'Clinicens navn', cfStart: 'Startdato', cfEnd: 'Slutdato', cfEndHint: 'Lad feltet stå tomt ved én dag', cfVenue: 'Klub eller hal', cfCity: 'By', cfChoose: 'Vælg land',
    cfLevel: 'Niveau', cfDesc: 'Kort beskrivelse (valgfri)', cfUrl: 'Link til tilmelding', cfImage: 'Billede (valgfrit)', cfEmail: 'Din e-mail', cfEmailHint: 'Vises ikke på siden. Bruges kun, hvis vi har spørgsmål til clinicen.',
    cfSend: 'Send til godkendelse', cfSending: 'Sender…', cfDone: 'Tak, vi har modtaget din clinic', cfDoneText: 'Den kommer på Clinics-siden, når den er godkendt.',
    cfErr: 'Din clinic blev ikke sendt. Tjek din forbindelse, og prøv igen.', cfErrImage: 'Billedet kunne ikke bruges. Prøv en JPG eller PNG, eller send uden billede.', cfErrBusy: 'Vi har modtaget mange clinics lige nu. Prøv igen om en time.', cfErrDate: 'Vælg en dato mellem i dag og to år frem.', cfErrLong: 'En clinic kan højst vare 60 dage, og slutdatoen skal ligge efter startdatoen.',
  },
};
const LANGS = ['en', 'da'];
let LANG = (() => {
  const q = new URLSearchParams(location.search).get('lang');
  if (LANGS.includes(q)) return q;
  try {
    const saved = localStorage.getItem('lang');
    if (LANGS.includes(saved)) return saved;
  } catch {}
  return /^(da|nb|nn|no)\b/i.test(navigator.language || '') ? 'da' : 'en';
})();
let LOCALE = LANG === 'da' ? 'da-DK' : 'en-GB';
function tr(key, vars = {}) {
  const v = STR[LANG][key] ?? STR.en[key] ?? key;
  return String(v).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}
let regionNames = null;
/** Country name in the current language (falls back to the data's English name). */
function cname(t) {
  if (!t.country) return t.countryName || '';
  try {
    regionNames ??= new Intl.DisplayNames([LOCALE], { type: 'region' });
    return regionNames.of(t.country) || t.countryName || '';
  } catch {
    return t.countryName || '';
  }
}
/** Text that lives in index.html: data-i18n (text), -ph (placeholder), -aria (aria-label), -label (optgroup label). */
function applyStatic() {
  document.documentElement.lang = LANG;
  document.title = tr('pageTitle');
  $$('[data-i18n]').forEach((el) => (el.textContent = tr(el.dataset.i18n)));
  $$('[data-i18n-ph]').forEach((el) => (el.placeholder = tr(el.dataset.i18nPh)));
  $$('[data-i18n-aria]').forEach((el) => el.setAttribute('aria-label', tr(el.dataset.i18nAria)));
  $$('[data-i18n-label]').forEach((el) => (el.label = tr(el.dataset.i18nLabel)));
  $$('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === LANG)));
}
function setLang(l) {
  if (!LANGS.includes(l) || l === LANG) return;
  LANG = l;
  LOCALE = l === 'da' ? 'da-DK' : 'en-GB';
  regionNames = null;
  try {
    localStorage.setItem('lang', l);
  } catch {}
  applyStatic();
  if (!state.all.length) return;
  $('#updated').textContent = tr('lastUpdated', { d: fmtDateTime(state.generatedAt) });
  buildFilters();
  render();
  const m = location.hash.match(/^#t=(.+)$/);
  if (m && !$('#detail').hidden) openDetail(decodeURIComponent(m[1]));
  if (!$('#sources').hidden) renderSources();
  if (!$('#clinic-form').hidden) showClinicForm(true);
}

// ---------- formatting ----------

const parseDay = (s) => new Date(s + 'T12:00:00');
const fmt = (s, o) => parseDay(s).toLocaleDateString(LOCALE, o);
const flag = (cc) => (cc && /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '');
const monthKey = (s) => s.slice(0, 7);
const cap = (x) => x.charAt(0).toLocaleUpperCase(LOCALE) + x.slice(1);
const monthLabel = (key) => cap(parseDay(key + '-01').toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' }));

function dateRange(t) {
  if (t.datePrecision === 'month') return `${fmt(t.startDate, { month: 'long', year: 'numeric' })} · ${tr('datesTbcShort')}`;
  const s = parseDay(t.startDate), e = parseDay(t.endDate || t.startDate);
  const sameDay = t.startDate === (t.endDate || t.startDate);
  if (sameDay) return fmt(t.startDate, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  if (s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear())
    return `${s.getDate()}–${e.getDate()} ${fmt(t.startDate, { month: 'short', year: 'numeric' })}`;
  const startYear = s.getFullYear() !== e.getFullYear() ? { year: 'numeric' } : {};
  return `${fmt(t.startDate, { day: 'numeric', month: 'short', ...startYear })} – ${fmt(t.endDate, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

function fmtDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const hasTime = /T\d{2}:\d{2}/.test(iso);
  return d.toLocaleString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric', ...(hasTime ? { hour: '2-digit', minute: '2-digit' } : {}) });
}

const place = (t) => [t.venue, t.city].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ');
const kindOf = (t) => t.kind || 'tournament';
const byId = (id) => state.index.get(id);
const stopsOf = (tour) => (tour.stops || []).map(byId).filter(Boolean);
/** A tour lies in a country when any of its stops does. */
const inCountry = (t, c) => t.country === c || (t.countries || []).includes(c);
/** Season-style views (list) show tours; date and place views (calendar, map) show their stops. */
const asStops = (items) =>
  state.kind === 'tour' ? [...new Map(items.flatMap(stopsOf).filter((s) => state.past || timing(s) !== 'past').map((s) => [s.id, s])).values()] : items;
const end = (t) => t.endDate || (t.datePrecision === 'month' ? monthEnd(t.startDate) : t.startDate);
const monthEnd = (s) => {
  const d = parseDay(s);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0, 12).toISOString().slice(0, 10);
};

/** Event timing: past | live | upcoming */
const timing = (t) => (end(t) < TODAY ? 'past' : t.startDate <= TODAY && t.datePrecision === 'day' ? 'live' : 'upcoming');

/** Registration state, recomputed from the stated window when we have one. */
function regState(t) {
  // A tour is open when any of its stops is, else opening soon when any stop will open.
  if (kindOf(t) === 'tour') {
    const states = stopsOf(t).map(regState);
    return states.includes('open') ? 'open' : states.includes('upcoming') ? 'upcoming' : null;
  }
  const r = t.registration || {};
  if (timing(t) === 'past') return null;
  const now = Date.now();
  if (r.opens && now < new Date(r.opens).getTime()) return 'upcoming';
  if (r.closes && now > new Date(r.closes).getTime()) return 'closed';
  if (r.opens || r.closes) return 'open';
  return r.status || null;
}

function regPill(t) {
  const s = regState(t);
  const r = t.registration || {};
  if (s === 'open') {
    const days = r.closes ? Math.ceil((new Date(r.closes) - Date.now()) / DAY) : null;
    const extra = days != null && days <= 14 ? ` · ${days <= 1 ? tr('closesToday') : tr('daysLeft', { n: days })}` : '';
    return `<span class="pill pill--open">${tr('regOpen')}${extra}</span>`;
  }
  if (s === 'upcoming') return `<span class="pill pill--upcoming">${r.opens ? tr('opensOn', { d: fmt(r.opens.slice(0, 10), { day: 'numeric', month: 'short' }) }) : tr('opensSoon')}</span>`;
  if (s === 'closed') return `<span class="pill pill--closed">${tr('regClosed')}</span>`;
  return '';
}

const timingPill = (t) => {
  const s = timing(t);
  if (s === 'live') return `<span class="pill pill--live">${tr('live')}</span>`;
  if (s === 'past') return `<span class="pill pill--closed">${tr('finished')}</span>`;
  if (t.datePrecision === 'month') return `<span class="pill pill--tbc">${tr('datesTbc')}</span>`;
  return '';
};

const initials = (name) =>
  name
    .replace(/\b(20\d\d|the|of|and|–|-)\b/gi, ' ')
    .split(/\s+/)
    .filter((w) => /^[\p{L}\d]/u.test(w))
    .slice(0, 3)
    .map((w) => w[0].toUpperCase())
    .join('');

const media = (t, cls = '') =>
  t.image
    ? `<img src="${esc(t.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'art',innerHTML:'<span>${esc(initials(t.name))}</span>'}))" />`
    : `<div class="art ${cls}"><span>${esc(initials(t.name))}</span></div>`;

// ---------- filtering ----------

// ---------- format & level ----------

const FORMAT_KEY = { singles: 'fSingles', doubles: 'fDoubles', mixed: 'fMixed', senior: 'fSenior', junior: 'fJunior' };
const formatLabels = (t) => (t.formats || []).map((f) => (f === 'dupr' ? 'DUPR' : FORMAT_KEY[f] ? tr(FORMAT_KEY[f]) : null)).filter(Boolean);
const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
function duprRange(t) {
  const lo = t.dupr?.min || null;
  const hi = t.dupr?.max ?? null;
  if (lo && hi) return `DUPR ${r1(lo)}–${r1(hi)}`;
  if (hi) return tr('duprUpTo', { x: r1(hi) });
  if (lo) return `DUPR ${r1(lo)}+`;
  return '';
}
function matchesFormat(t, f) {
  const has = (x) => (t.formats || []).includes(x);
  if (f === 'doubles') return has('doubles') || has('mixed');
  if (f.startsWith('dupr-')) {
    if (!t.dupr) return false;
    const lo = t.dupr.min || 0;
    const hi = t.dupr.max ?? 99;
    if (f === 'dupr-lo') return lo < 3.5;
    if (f === 'dupr-mid') return lo < 4.5 && hi >= 3.5;
    return hi >= 4.5;
  }
  return has(f);
}
const formatChips = (t) =>
  [...formatLabels(t).filter((l) => l !== 'DUPR' || !t.dupr), duprRange(t)].filter(Boolean).map((l) => `<span class="chip chip--fmt">${esc(l)}</span>`).join('');

const viaLabel = (t) => (t.submitted ? t.source.name : `via ${t.source.name}${t.alsoListedOn.length ? ` +${t.alsoListedOn.length}` : ''}`);

function filtered({ ignoreMonth = false } = {}) {
  const q = state.q.trim().toLowerCase();
  return state.all.filter((t) => {
    if (kindOf(t) !== state.kind) return false;
    if (!state.past && timing(t) === 'past') return false;
    if (state.country && !inCountry(t, state.country)) return false;
    if (!ignoreMonth && state.month && !(t.startDate.slice(0, 7) <= state.month && end(t).slice(0, 7) >= state.month)) return false;
    if (state.fmt && !matchesFormat(t, state.fmt)) return false;
    if (q) {
      const hay = [t.name, t.city, t.venue, t.address, t.countryName, cname(t), t.tour, t.organizer, t.level, formatLabels(t).join(' '), t.source.name, ...(t.countries || []).map(countryLabel), ...stopsOf(t).flatMap((x) => [x.name, x.city])].join(' ').toLowerCase();
      if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

// ---------- league card ----------

function humanSpan(days) {
  const L = STR[LANG];
  if (days < 14) return L.inDays(days);
  if (days < 63) return L.inWeeks(Math.round(days / 7));
  return L.inMonths(Math.round(days / 30.4));
}

/** How far a league or tour season has come: label, status and a progress bar. */
function seasonBar(t) {
  const start = parseDay(t.startDate).getTime();
  const stop = parseDay(end(t)).getTime();
  const now = parseDay(TODAY).getTime();
  const pct = Math.max(0, Math.min(100, ((now - start) / Math.max(DAY, stop - start)) * 100));
  const status =
    now < start ? tr('startsIn', { x: humanSpan(Math.round((start - now) / DAY)) })
    : now > stop ? tr('seasonOver')
    : stop === now ? tr('endsToday')
    : tr('endsIn', { x: humanSpan(Math.round((stop - now) / DAY)) });
  return `<div class="season" aria-label="${esc(tr('season'))}: ${esc(dateRange(t))}">
        <div class="season__row"><span>${esc(tr('season'))}</span><b>${esc(status)}</b></div>
        <div class="season__bar"><i style="width:${pct.toFixed(1)}%"></i></div>
        <div class="season__row season__dates"><span>${esc(fmt(t.startDate, { day: 'numeric', month: 'short', year: 'numeric' }))}</span><span>${esc(fmt(end(t), { day: 'numeric', month: 'short', year: 'numeric' }))}</span></div>
      </div>`;
}

/** Leagues run for a season: a wide card with a season progress bar instead of a date badge. */
function leagueCard(t, opts = {}) {
  const loc = opts.loc ?? esc([place(t), cname(t)].filter(Boolean).join(' · '));
  const named = t.organizer || (t.tour !== t.organizer ? t.tour : null);
  const who = named && named !== t.name ? named : null; // a tour run by a body of the same name
  const fmts = [...formatLabels(t).filter((l) => l !== 'DUPR' || !t.dupr), duprRange(t)].filter(Boolean);
  return `
  <button class="lcard ${timing(t) === 'past' ? 'is-past' : ''}" data-id="${esc(t.id)}" type="button">
    <div class="lcard__media ${t.imageIsLogo ? 'is-logo' : opts.whole && t.image ? 'is-whole' : ''}"${opts.whole && t.image && !t.imageIsLogo ? ` style="--bg:url('${esc(t.image)}')"` : ''}>${media(t)}</div>
    <div class="lcard__body">
      <div class="lcard__top">${timingPill(t)}${regPill(t)}</div>
      <h3 class="lcard__title">${esc(t.name)}</h3>
      ${who ? `<p class="lcard__who">${esc(who)}</p>` : ''}
      ${loc ? `<p class="lcard__loc">${opts.loc ? loc : `${flag(t.country) || '📍'} ${loc}`}</p>` : ''}
      ${opts.extra || ''}
      ${seasonBar(t)}
      <div class="lcard__foot">
        ${fmts.map((l) => `<span class="chip chip--fmt">${esc(l)}</span>`).join('')}
        <span class="card__src">${esc(viaLabel(t))}</span>
      </div>
    </div>
  </button>`;
}

// ---------- tour card ----------

const countryLabel = (c) => cname({ country: c, countryName: c });
const countryLine = (t) =>
  t.countries?.length > 1
    ? t.countries.length > 3
      ? `${t.countries.map(flag).join(' ')}`
      : t.countries.map((c) => `${flag(c)} ${esc(countryLabel(c))}`).join(' · ')
    : t.country ? `${flag(t.country)} ${esc(cname(t))}` : '';

/** A tour is a series of stops: the league card's season bar, plus the stop count and the next stop. */
function tourCard(t) {
  const stops = stopsOf(t);
  const next = stops.find((s) => timing(s) !== 'past');
  const nextLine = next
    ? `<p class="lcard__next"><span>${esc(tr('nextStop'))}</span> ${esc(next.name)} · ${esc(fmt(next.startDate, { day: 'numeric', month: 'short' }))}${next.city ? ` · ${esc(next.city)}` : ''}</p>`
    : '';
  return leagueCard(t, { whole: true, loc: countryLine(t), extra: `<p class="lcard__stops">${esc(STR[LANG].nStops(stops.length))}</p>${nextLine}` });
}

/** Tours pinned to the top of the Tours page, in this order. */
const TOUR_FIRST = ['tour:dtf-pickleball-tour', 'tour:nordic-pickleball-league', 'tour:ppa-tour-europe'];

/** Stops in carousel order: the coming ones by date (the next first), then the finished ones, also by date. */
function railStops(t) {
  const byDate = (a, b) => a.startDate.localeCompare(b.startDate);
  const stops = stopsOf(t);
  return [...stops.filter((x) => timing(x) !== 'past').sort(byDate), ...stops.filter((x) => timing(x) === 'past').sort(byDate)];
}

/** A tour as one row: the tour itself on the left, its stops in a sideways carousel on the right. */
function tourRow(t) {
  const stops = railStops(t);
  const next = stops.find((x) => timing(x) !== 'past');
  const flags = (t.countries?.length ? t.countries : [t.country]).filter(Boolean).map(flag).join(' ');
  return `<section class="trow" aria-label="${esc(t.name)}">
    <button class="trow__info" type="button" data-id="${esc(t.id)}">
      <h3 class="trow__title">${esc(t.name)}</h3>
      <p class="trow__meta">${esc(STR[LANG].nStops(stops.length))}${flags ? `<span class="trow__flags">${flags}</span>` : ''}</p>
    </button>
    <div class="rail">
      <button class="rail__btn rail__btn--prev" type="button" data-rail="-1" aria-label="${esc(tr('railPrev'))}" hidden>‹</button>
      <div class="rail__track">${stops.map((x) => card(x, { next: x === next, compact: true })).join('')}</div>
      <button class="rail__btn rail__btn--next" type="button" data-rail="1" aria-label="${esc(tr('railNext'))}" hidden>›</button>
    </div>
  </section>`;
}

/** Keep a rail's arrows right when it scrolls or changes size (window resize, view shown, cards loaded). */
const railSizes = typeof ResizeObserver === 'function' ? new ResizeObserver((es) => es.forEach((e) => syncRail(e.target.parentElement))) : null;
function watchRail(r) {
  const track = r.querySelector('.rail__track');
  syncRail(r);
  track.addEventListener('scroll', () => syncRail(r), { passive: true });
  railSizes?.observe(track);
}

/** Show a rail's arrows only when there is more to scroll that way. */
function syncRail(rail) {
  const tr_ = rail.querySelector('.rail__track');
  const max = tr_.scrollWidth - tr_.clientWidth;
  if (!tr_.clientWidth) return; // not laid out yet; the observer calls again
  rail.querySelector('.rail__btn--prev').hidden = tr_.scrollLeft < 4;
  rail.querySelector('.rail__btn--next').hidden = tr_.scrollLeft > max - 4;
}

// ---------- home: rails for the visitor's own country ----------

/** Time zone → country. Read in the browser only; nothing is sent anywhere. */
const TZ_COUNTRY = {
  Copenhagen: 'DK', Stockholm: 'SE', Oslo: 'NO', Helsinki: 'FI', Berlin: 'DE', Busingen: 'DE', Paris: 'FR', Madrid: 'ES', Canary: 'ES', Ceuta: 'ES',
  Lisbon: 'PT', Madeira: 'PT', Azores: 'PT', Rome: 'IT', London: 'GB', Dublin: 'IE', Amsterdam: 'NL', Brussels: 'BE', Zurich: 'CH', Vienna: 'AT',
  Prague: 'CZ', Warsaw: 'PL', Ljubljana: 'SI', Zagreb: 'HR', Budapest: 'HU', Bratislava: 'SK', Athens: 'GR', Istanbul: 'TR', Malta: 'MT',
  Luxembourg: 'LU', Vilnius: 'LT', Riga: 'LV', Tallinn: 'EE', Bucharest: 'RO', Sofia: 'BG', Belgrade: 'RS', Reykjavik: 'IS', Monaco: 'MC',
  Andorra: 'AD', Gibraltar: 'GI', Kyiv: 'UA', Kiev: 'UA', Nicosia: 'CY', Sarajevo: 'BA', Podgorica: 'ME', Skopje: 'MK', Tirane: 'AL', Vaduz: 'LI',
};
const LANG_COUNTRY = { da: 'DK', sv: 'SE', nb: 'NO', nn: 'NO', no: 'NO', fi: 'FI', de: 'DE', fr: 'FR', es: 'ES', it: 'IT', nl: 'NL', pl: 'PL', pt: 'PT', cs: 'CZ', sl: 'SI', hu: 'HU', el: 'GR', tr: 'TR', lt: 'LT' };

function guessCountry() {
  const q = new URLSearchParams(location.search).get('home');
  if (q !== null) return /^[A-Z]{2}$/.test(q) ? q : '';
  try {
    const saved = localStorage.getItem('homeCountry');
    if (saved !== null) return saved;
  } catch {}
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const c = TZ_COUNTRY[tz.split('/').pop()];
    if (/^(Europe|Atlantic)\//.test(tz) && c) return c;
  } catch {}
  for (const l of navigator.languages || [navigator.language || '']) {
    const [lang, region] = l.split('-');
    if (region && /^[A-Z]{2}$/.test(region) && region !== 'US') return region;
    if (LANG_COUNTRY[lang?.toLowerCase()]) return LANG_COUNTRY[lang.toLowerCase()];
  }
  return '';
}

const upcomingOf = (kind) => state.all.filter((t) => kindOf(t) === kind && timing(t) !== 'past');
const tourLive = (t) => stopsOf(t).some((x) => timing(x) !== 'past');
/** Countries with anything coming up, for the picker. */
const homeCountries = () =>
  [...new Set(state.all.filter((t) => timing(t) !== 'past' && kindOf(t) !== 'league').flatMap((t) => (t.countries?.length ? t.countries : [t.country])).filter(Boolean))];

function homeRail(title, items, kind, country, extra = []) {
  if (!items.length && !extra.length) return '';
  return `<section class="hrow">
    <div class="hrow__head">
      <h2 class="hrow__title">${esc(title)} <span>${items.length + extra.length}</span></h2>
      ${kind ? `<button class="linkbtn hrow__all" type="button" data-see="${esc(kind)}" data-see-country="${esc(country || '')}">${esc(tr('seeAll'))} →</button>` : ''}
    </div>
    <div class="rail">
      <button class="rail__btn rail__btn--prev" type="button" data-rail="-1" aria-label="${esc(tr('railPrev'))}" hidden>‹</button>
      <div class="rail__track">${extra.join('')}${items.slice(0, 24).map((x) => card(x, { compact: true })).join('')}</div>
      <button class="rail__btn rail__btn--next" type="button" data-rail="1" aria-label="${esc(tr('railNext'))}" hidden>›</button>
    </div>
  </section>`;
}

// Championships: the federations' own pages, plus national championships found in the data.
// Only stated facts (from the federations' pages and the site owner). Each card opens a panel.
const CHAMP_RX = /championships?|mesterskab|meisterschaft|championnat|campeonato|campionat|kampioenschap|mistrovstv|\b(DM|EM|NM|SM)\b/i;
const LINK_EPF = 'https://europeanpickleballfederation.org/';
const LINK_DMUGEN = 'https://www.dif.dk/dm-ugen/sportsgrene';
const LINK_TEAM = 'https://tennis.dk/pickleball/landshold/';
const CHAMP_INFO = [
  {
    id: 'em', tag: 'emTag', logo: 'https://europeanpickleballfederation.org/wp-content/uploads/2023/05/EPF_horizontal-logo-positive.jpg', meta: ['emM1', 'emM2'], title: 'emTitle', text: 'emText',
    body: 'emBody', facts: [['emF1', 'emV1'], ['emF2', 'emV2'], ['dOrganizer', 'emV3']],
    links: [[LINK_EPF, 'linkEpf'], [LINK_TEAM, 'linkTeam']],
  },
  {
    id: 'dm', tag: 'dmTag', logo: 'https://www.dif.dk/media/31vlokdd/logo-color-svg-1.svg', meta: ['dmM1', 'dmM2'], title: 'dmTitle', text: 'dmText', country: 'DK',
    body: 'dmBody', facts: [['dmF1', 'dmV1'], ['dmF2', 'dmV2'], ['dmF3', 'dmV3'], ['dOrganizer', 'dmV4']],
    links: [[LINK_DMUGEN, 'linkDmUgen'], [LINK_TEAM, 'linkTeam']],
  },
];
function champCard(x) {
  // Built like every other compact card (logo on top, title, two lines), so it has their height.
  const [m1, m2] = x.meta.map((k) => esc(tr(k)));
  return `<button class="card card--compact card--champ" type="button" data-champ="${x.id}">
    <div class="card__media is-logo">
      <img src="${esc(x.logo)}" alt="" loading="lazy" />
      <div class="card__date"><b>${esc(tr(x.tag))}</b></div>
    </div>
    <div class="card__body">
      <h3 class="card__title">${esc(tr(x.title))}</h3>
      <div class="card__meta">
        <span>📅 <em>${m1}</em></span>
        <span>${x.id === 'dm' ? '🇩🇰' : '🇪🇺'} <em>${m2}</em></span>
      </div>
    </div>
  </button>`;
}
function openChamp(id) {
  const x = CHAMP_INFO.find((c) => c.id === id);
  if (!x) return;
  $('#detail-body').innerHTML = `
    <div class="d__hero is-logo d__hero--champ"><img src="${esc(x.logo)}" alt="${esc(tr(x.tag))}" /></div>
    <div class="d__body">
      <h2 class="d__title" id="d-title">${esc(tr(x.title))}</h2>
      ${tr(x.body).split('\n\n').map((p) => `<p class="d__lead">${esc(p)}</p>`).join('')}
      <dl class="d__facts">${x.facts.map(([k, v]) => fact(tr(k), esc(tr(v)))).join('')}</dl>
      <div class="d__actions">${x.links
        .map(([u, l], i) => `<a class="btn ${i ? 'btn--ghost' : ''}" href="${esc(u)}" target="_blank" rel="noopener">${esc(tr(l))} ↗</a>`)
        .join('')}</div>
    </div>`;
  openSheet('detail');
  history.replaceState(null, '', '#t=champ:' + id);
}

function renderHome() {
  const el = $('#view-list');
  const known = homeCountries();
  const c = known.includes(state.home) ? state.home : '';
  const name = c ? cname({ country: c }) : '';
  const byDate = (a, b) => a.startDate.localeCompare(b.startDate);
  const tours = upcomingOf('tour').filter(tourLive);
  const rank = (t) => { const i = TOUR_FIRST.indexOf(t.id); return i < 0 ? TOUR_FIRST.length : i; };
  const ts = upcomingOf('tournament').sort(byDate);
  const clinics = upcomingOf('clinic').sort(byDate);
  const mine = (t) => inCountry(t, c);
  // In a country: only that country's own championships. All of Europe: all of them.
  const champs = ts.filter((t) => CHAMP_RX.test(t.name) && (!c || mine(t))).sort(byDate);
  const info = CHAMP_INFO.filter((x) => (!x.country || x.country === c) && (!x.until || x.until >= TODAY)).map(champCard);
  const champRail = homeRail(tr('homeChamps'), champs, '', '', info);
  const rails = c
    ? [
        homeRail(tr('homeT', { c: name }), ts.filter(mine), 'tournament', c),
        homeRail(tr('homeTours', { c: name }), tours.filter(mine).sort((a, b) => rank(a) - rank(b)), 'tour', c),
        champRail,
        homeRail(tr('homeClinics', { c: name }), clinics.filter(mine), 'clinic', c),
        homeRail(tr('homeOther'), ts.filter((t) => !mine(t)), 'tournament', ''),
      ]
    : [
        homeRail(tr('homeTE'), ts, 'tournament', ''),
        homeRail(tr('homeToursE'), tours.sort((a, b) => rank(a) - rank(b)), 'tour', ''),
        champRail,
        homeRail(tr('homeClinicsE'), clinics, 'clinic', ''),
      ];
  el.innerHTML = `<div class="home">${rails.join('')}</div>`;
  el.querySelectorAll('.rail').forEach(watchRail);

  // Hero: flag and greeting, plus the country picker.
  $('#eyebrow').textContent = tr('homeEyebrow');
  $('.hero__l1').textContent = c ? `${flag(c)} ${tr('homeIn', { c: name })}` : tr('homeEurope');
  $('.hero__title [data-i18n="title2"]').textContent = tr('homeLine2');
  const n = (k) => (k === 'tour' ? tours : upcomingOf(k)).filter((t) => !c || mine(t)).length;
  $('#stats').innerHTML = `<span><b>${n('tournament')}</b>${tr('statUpcoming')}</span><span><b>${n('tour')}</b>${tr('homeTours0')}</span>${n('clinic') ? `<span><b>${n('clinic')}</b>${tr('homeClinics0')}</span>` : ''}`;
}

/** The country picker in the footer: which country the home page is about. */
function fillHere() {
  const known = homeCountries();
  const c = known.includes(state.home) ? state.home : '';
  $('#here-label').textContent = c ? tr('homeNotHere', { c: cname({ country: c }) }) : tr('homePick');
  const sel = $('#here-country');
  const opts = known.map((k) => [k, cname({ country: k })]).sort((a, b) => a[1].localeCompare(b[1], LOCALE));
  sel.innerHTML = `<option value="">${esc(tr('homeAllEurope'))}</option>` + opts.map(([k, v]) => `<option value="${k}">${flag(k)} ${esc(v)}</option>`).join('');
  sel.value = c;
}

// ---------- list view ----------

function card(t, o = {}) {
  const d = parseDay(t.startDate);
  const dateBadge =
    t.datePrecision === 'month'
      ? `<b>${d.toLocaleDateString(LOCALE, { month: 'short' })}</b><small>${d.getFullYear()}</small>`
      : `<b>${d.getDate()}</b><small>${d.toLocaleDateString(LOCALE, { month: 'short' })}</small>`;
  const loc = place(t);
  return `
  <button class="card ${timing(t) === 'past' ? 'is-past' : ''}${o.compact ? ' card--compact' : ''}" data-id="${esc(t.id)}" type="button">
    <div class="card__media ${t.imageIsLogo ? 'is-logo' : ''}">
      ${media(t)}
      ${kindOf(t) === 'league' ? '' : `<div class="card__date">${dateBadge}</div>`}
      <div class="card__badges">${o.next ? `<span class="pill pill--next">${tr('nextStop')}</span>` : ''}${timingPill(t)}</div>
    </div>
    <div class="card__body">
      <h3 class="card__title">${esc(t.name)}</h3>
      <div class="card__meta">
        <span>📅 <em>${esc(dateRange(t))}</em></span>
        ${loc || t.countryName ? `<span>${flag(t.country) || '📍'} <em>${esc([loc, cname(t)].filter(Boolean).join(' · '))}</em></span>` : ''}
      </div>
      ${o.compact ? '' : `<div class="card__foot">
        ${regPill(t)}
        ${t.level ? `<span class="chip chip--level">${esc(t.level)}</span>` : ''}
        ${t.formats?.length ? `<span class="chip chip--fmt">${esc([...formatLabels(t).filter((l) => l !== 'DUPR' || !t.dupr), duprRange(t)].filter(Boolean).join(' · '))}</span>` : ''}
        ${t.tour && t.tour !== t.organizer ? `<span class="chip">${esc(t.tour)}</span>` : ''}
        <span class="card__src">${esc(viaLabel(t))}</span>
      </div>`}
    </div>
  </button>`;
}

function emptyState() {
  return `<div class="empty">
    <h2>${tr('noMatch')}</h2>
    <p>${tr('tryOther')}</p>
    <div class="empty__actions"><button class="btn btn--ghost" type="button" data-action="reset">${tr('clear')}</button>${state.kind === 'clinic' && clinicsEnabled ? `<button class="btn" type="button" data-action="add-clinic">${tr('addClinic')}</button>` : ''}</div>
  </div>`;
}

function renderList(items) {
  const el = $('#view-list');
  if (!items.length) return (el.innerHTML = emptyState());
  // Leagues run for months: one flat grid, no month headings.
  if (state.kind === 'league') return (el.innerHTML = `<div class="lgrid">${items.map((t) => leagueCard(t)).join('')}</div>`);
  if (state.kind === 'tour') {
    const rank = (t) => { const i = TOUR_FIRST.indexOf(t.id); return i < 0 ? TOUR_FIRST.length : i; };
    const rows = [...items].sort((a, b) => rank(a) - rank(b)); // stable: the rest keep their order
    el.innerHTML = `<div class="trows">${rows.map(tourRow).join('')}</div>`;
    el.querySelectorAll('.rail').forEach(watchRail);
    return;
  }
  const groups = new Map();
  for (const t of items) {
    const k = monthKey(t.startDate);
    groups.get(k)?.push(t) ?? groups.set(k, [t]);
  }
  el.innerHTML = [...groups]
    .map(
      ([k, ts]) => `<section class="month">
        <header class="month__head"><h2>${monthLabel(k)}</h2><span>${STR[LANG][{ league: 'nLeagues', clinic: 'nClinics' }[state.kind] || 'nTournaments'](ts.length)}</span></header>
        <div class="grid">${ts.map(card).join('')}</div>
      </section>`
    )
    .join('');
}

// ---------- calendar view ----------

/** On the Tours page, a stop's entry takes its tour's colour (from the tour's graphic); light colours get dark text. */
function evColor(t) {
  const tour = kindOf(t) === 'tour' ? t : state.kind === 'tour' && t.tourId ? byId(t.tourId) : null;
  const c = tour?.color;
  if (!/^#[0-9a-f]{6}$/i.test(c || '')) return '';
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3;
  return ` style="background:${c};color:${light ? 'var(--ink)' : '#fff'}"`;
}

function renderCalendar(items) {
  const el = $('#view-calendar');
  const dated = items.filter((t) => t.datePrecision === 'day');
  const undated = items.filter((t) => t.datePrecision !== 'day');
  const months = [...new Set(items.map((t) => monthKey(t.startDate)))].sort();
  if (!state.calMonth || (months.length && !months.includes(state.calMonth) && !state.month)) {
    state.calMonth = state.month || months.find((m) => m >= TODAY.slice(0, 7)) || months[0] || TODAY.slice(0, 7);
  }
  const key = state.calMonth;
  const [y, m] = key.split('-').map(Number);
  const first = new Date(y, m - 1, 1, 12);
  const startOffset = (first.getDay() + 6) % 7; // Monday first
  const gridStart = new Date(y, m - 1, 1 - startOffset, 12);
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart.getTime() + i * DAY);
    cells.push(d.toISOString().slice(0, 10));
    if (i >= 34 && d.getMonth() !== m - 1 && (i + 1) % 7 === 0) break;
  }
  const on = (day) => dated.filter((t) => t.startDate <= day && end(t) >= day);
  const prev = months.filter((x) => x < key).at(-1);
  const next = months.find((x) => x > key);

  const grid = cells
    .map((day) => {
      const evs = on(day);
      const out = day.slice(0, 7) !== key;
      const isMon = parseDay(day).getDay() === 1;
      const shown = evs.slice(0, 3);
      return `<div class="cal__cell ${out ? 'is-out' : ''} ${day === TODAY ? 'is-today' : ''}">
        <span class="cal__num">${parseDay(day).getDate()}</span>
        ${shown
          .map((t) => {
            const cont = t.startDate !== day && !isMon;
            return `<button class="cal__ev ${cont ? 'is-cont' : ''} ${regState(t) === 'open' ? 'is-open' : ''}"${evColor(t)} data-id="${esc(t.id)}" title="${esc(t.name)}">${cont ? '↳ ' : ''}${esc(t.name)}</button>`;
          })
          .join('')}
        ${evs.length > 3 ? `<span class="cal__more">${tr('more', { n: evs.length - 3 })}</span>` : ''}
      </div>`;
    })
    .join('');

  const monthItems = dated.filter((t) => t.startDate.slice(0, 7) <= key && end(t).slice(0, 7) >= key);
  const byDay = new Map();
  for (const t of monthItems) {
    const k = t.startDate < key + '-01' ? key + '-01' : t.startDate;
    byDay.get(k)?.push(t) ?? byDay.set(k, [t]);
  }
  const agenda = [...byDay]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(
      ([day, ts]) => `<div class="agenda__day">
        <div class="agenda__date"><b>${parseDay(day).getDate()}</b><small>${fmt(day, { weekday: 'short' })}</small></div>
        <div class="agenda__list">${ts
          .map((t) => `<button class="agenda__item" data-id="${esc(t.id)}"><strong>${esc(t.name)}</strong><span>${flag(t.country)} ${esc([t.city, cname(t)].filter(Boolean).join(', '))} · ${esc(dateRange(t))}</span></button>`)
          .join('')}</div>
      </div>`
    )
    .join('');

  const tbc = undated.filter((t) => monthKey(t.startDate) === key);
  el.innerHTML = `
    <div class="cal__head">
      <h2>${monthLabel(key)}</h2>
      <div class="cal__nav">
        <button class="iconbtn" data-cal="${prev || ''}" ${prev ? '' : 'disabled'} aria-label="${tr('prevMonth')}">‹</button>
        <button class="iconbtn" data-cal="${next || ''}" ${next ? '' : 'disabled'} aria-label="${tr('nextMonth')}">›</button>
      </div>
    </div>
    <div class="cal__grid">
      ${[1, 2, 3, 4, 5, 6, 7].map((d) => `<div class="cal__dow">${esc(fmt(`2024-01-0${d}`, { weekday: 'short' }))}</div>`).join('')}
      ${grid}
    </div>
    <div class="cal__agenda">${agenda || `<p class="empty">${tr('noDated')}</p>`}</div>
    ${tbc.length ? `<div class="cal__undated"><h3>${tr('tbcMonth')}</h3><div class="agenda__list">${tbc.map((t) => `<button class="agenda__item" data-id="${esc(t.id)}"><strong>${esc(t.name)}</strong><span>${flag(t.country)} ${esc(t.city || tr('locTbc'))}</span></button>`).join('')}</div></div>` : ''}
  `;
}

// ---------- map view ----------

const TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const TILE_ATTR = 'Tiles &copy; Esri — Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

let map, layer;
function pinIcon(t) {
  return L.divIcon({ className: '', html: `<div class="pin"></div>`, iconSize: [30, 30], iconAnchor: [15, 30], popupAnchor: [0, -28] });
}

function renderMap(items) {
  const side = $('#map-side');
  if (!window.L) {
    $('#map').innerHTML = `<div class="empty"><p>${tr('mapFail')}</p></div>`;
    return;
  }
  if (!map) {
    map = L.map('map', { scrollWheelZoom: true, zoomControl: true, zoomSnap: 0.25, zoomDelta: 0.5 }).setView([50.5, 10], 4);
    L.tileLayer(TILE_URL, { maxZoom: 16, attribution: TILE_ATTR }).addTo(map);
    layer = L.layerGroup().addTo(map);
  }
  layer.clearLayers();
  const located = items.filter((t) => t.lat != null);
  const unlocated = items.filter((t) => t.lat == null);
  const markers = new Map();
  // Same coordinates (e.g. three events at one venue) share one pin with a list popup.
  const byPos = new Map();
  for (const t of located) {
    const k = `${t.lat.toFixed(4)},${t.lng.toFixed(4)}`;
    byPos.get(k)?.push(t) ?? byPos.set(k, [t]);
  }
  for (const ts of byPos.values()) {
    const t = ts[0];
    const one = ts.length === 1;
    const pic = (x) => (x.image ? `<div class="pop__img${x.imageIsLogo ? ' is-logo' : ''}"><img src="${esc(x.image)}" alt="" loading="lazy" referrerpolicy="no-referrer"></div>` : '');
    const html = ts
      .map((x) => `<div class="pop${one ? '' : ' pop--row'}">${pic(x)}<div class="pop__body"><strong>${esc(x.name)}</strong>${esc(dateRange(x))}<br>${esc([x.venue, x.city].filter(Boolean).join(', '))}<br><button data-id="${esc(x.id)}">${tr('details')}</button></div></div>`)
      .join('');
    const mk = L.marker([t.lat, t.lng], { icon: pinIcon(t), title: ts.map((x) => x.name).join(' · ') }).bindPopup(html, { maxWidth: 260, minWidth: one && t.image ? 240 : 50, className: one && t.image ? 'has-img' : '' });
    mk.addTo(layer);
    ts.forEach((x) => markers.set(x.id, mk));
  }
  map.invalidateSize();
  if (located.length) map.fitBounds(L.latLngBounds(located.map((t) => [t.lat, t.lng])).pad(0.08), { maxZoom: 8 });

  side.innerHTML = `
    <p class="mapview__note">${tr('onMap', { n: located.length })}${unlocated.length ? ` · ${tr('noLoc', { n: unlocated.length })}` : ''}.</p>
    ${items
      .map(
        (t) => `<button class="mini" data-focus="${esc(t.id)}">
          <div class="mini__img">${media(t)}</div>
          <div><strong>${esc(t.name)}</strong><small>${esc(dateRange(t))}<br>${flag(t.country)} ${esc([t.city, cname(t)].filter(Boolean).join(', ') || tr('locTbc'))}</small></div>
        </button>`
      )
      .join('')}`;
  side.onclick = (e) => {
    const b = e.target.closest('[data-focus]');
    if (!b) return;
    const mk = markers.get(b.dataset.focus);
    if (mk) {
      map.setView(mk.getLatLng(), Math.max(map.getZoom(), 9));
      mk.openPopup();
      $$('.mini', side).forEach((x) => x.classList.toggle('is-active', x === b));
      if (innerWidth < 960) $('#map').scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else openDetail(b.dataset.focus);
  };
}

// ---------- detail sheet ----------

let lastFocus = null;
let detailMap = null;

function openSheet(id) {
  lastFocus = document.activeElement;
  const sheet = $('#' + id);
  sheet.hidden = false;
  document.body.style.overflow = 'hidden';
  $('.sheet__panel', sheet).focus();
}
function closeSheets() {
  $$('.sheet').forEach((s) => (s.hidden = true));
  document.body.style.overflow = '';
  if (detailMap) {
    detailMap.remove();
    detailMap = null;
  }
  lastFocus?.focus?.();
  if (location.hash.startsWith('#t=')) history.replaceState(null, '', location.pathname + location.search);
}

// ---------- registration reminders ----------

const remindersOn = clinicsEnabled && (REMINDERS_LIVE || new URLSearchParams(location.search).get('remind') === '1');
const future = (s) => !!s && new Date(s).getTime() > Date.now();
/** Which reminders make sense now; the database checks the same rules again. */
function remindOptions(t) {
  if (!remindersOn || kindOf(t) !== 'tournament' || t.submitted || t.datePrecision !== 'day' || timing(t) === 'past') return null;
  const r = t.registration || {};
  const opens = future(r.opens) || (!r.opens && r.status === 'upcoming');
  const closes = future(r.closes);
  return opens || closes ? { opens, closes, r } : null;
}

function remindForm(t) {
  const o = remindOptions(t);
  if (!o) return '';
  const when = (s) => (s ? ` <small>(${esc(fmtDateTime(s))})</small>` : '');
  return `<form class="remind" data-remind="${esc(t.id)}" hidden novalidate>
    <h3 class="d__sub">🔔 ${tr('remindMe')}</h3>
    <p class="remind__lead">${tr('remindLead')}</p>
    ${o.opens ? `<label class="remind__opt"><input type="checkbox" name="opens" checked /> ${tr('remindOpens')}${when(o.r.opens)}</label>` : ''}
    ${o.closes ? `<label class="remind__opt"><input type="checkbox" name="closes" ${o.opens ? '' : 'checked'} /> ${tr('remindCloses')}${when(o.r.closes)}</label>` : ''}
    <div class="remind__row">
      <input type="email" name="email" required autocomplete="email" inputmode="email" placeholder="${esc(tr('remindEmail'))}" aria-label="${esc(tr('remindEmail'))}" />
      <button type="submit" class="btn">${tr('remindSend')}</button>
    </div>
    <input class="hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" />
    <p class="remind__msg" role="status"></p>
    <p class="remind__fine">${tr('remindFine')}</p>
  </form>`;
}

async function submitRemind(form) {
  const msg = $('.remind__msg', form);
  const f = new FormData(form);
  const email = String(f.get('email') || '').trim();
  const opens = !!f.get('opens'), closes = !!f.get('closes');
  msg.className = 'remind__msg is-error';
  if (!opens && !closes) return (msg.textContent = tr('remindPick'));
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return (msg.textContent = tr('remindBadEmail'));
  const btn = $('[type=submit]', form);
  btn.disabled = true;
  msg.textContent = '';
  try {
    await rpc('subscribe_reminder', { p_email: email, p_event_id: form.dataset.remind, p_opens: opens, p_closes: closes, p_lang: LANG, p_website: String(f.get('website') || '') });
    form.replaceChildren(Object.assign(document.createElement('h3'), { className: 'd__sub', textContent: '✉️ ' + tr('remindDone') }), Object.assign(document.createElement('p'), { className: 'remind__lead', textContent: tr('remindDoneText') }));
  } catch (e) {
    msg.textContent = tr(/bad_email/.test(e.message) ? 'remindBadEmail' : /busy/.test(e.message) ? 'remindBusy' : 'remindFail');
    btn.disabled = false;
  }
}

/** The "Add to calendar" menu: Google for one event, .ics for one event or every coming stop of a tour. */
function calMenu(t) {
  const isTour = kindOf(t) === 'tour';
  const items = isTour ? stopsOf(t).filter(canCalendar) : canCalendar(t) ? [t] : [];
  if (!items.length) return '';
  return `<details class="cal">
    <summary class="btn btn--ghost">📅 ${tr('addCal')}</summary>
    <div class="cal__menu">
      ${isTour ? '' : `<a href="${esc(googleUrl(t, STR[LANG]))}" target="_blank" rel="noopener">${tr('calGoogle')} ↗</a>`}
      <button type="button" data-ics="${esc(t.id)}">${tr(isTour ? 'calIcsTour' : 'calIcs')}</button>
    </div>
  </details>`;
}

function fact(label, value) {
  return value ? `<div class="d__fact"><dt>${label}</dt><dd>${value}</dd></div>` : '';
}

function openTourDetail(t) {
  const stops = stopsOf(t);
  $('#detail-body').innerHTML = `
    <div class="d__hero ${t.imageIsLogo ? 'is-logo' : ''}"${t.image && !t.imageIsLogo ? ` style="--bg:url('${esc(t.image)}')"` : ''}>${media(t)}</div>
    <div class="d__body">
      <div class="d__badges">${timingPill(t)}${formatChips(t)}</div>
      <h2 class="d__title" id="d-title">${esc(t.name)}</h2>
      <p class="d__when">${esc(dateRange(t))} · ${esc(STR[LANG].nStops(stops.length))}</p>
      ${seasonBar(t)}
      <dl class="d__facts">
        ${fact(tr(t.countries.length > 1 ? 'dCountries' : 'dCountry'), countryLine(t))}
        ${fact(tr('dOrganizer'), esc(t.organizer))}
        ${fact(tr('dSource'), [t.source, ...t.alsoListedOn].map((x) => esc(x.name)).join(', '))}
      </dl>
      <h3 class="d__sub">${esc(tr('dStops'))}</h3>
      <ol class="stops">${stops
        .map(
          (s) => `<li><button type="button" class="stop ${timing(s) === 'past' ? 'is-past' : ''}" data-stop="${esc(s.id)}">
            <span class="stop__date">${esc(dateRange(s))}</span>
            <span class="stop__name">${esc(s.name)}</span>
            <span class="stop__where">${[flag(s.country), esc([s.city, cname(s)].filter(Boolean).join(', '))].filter(Boolean).join(' ')}</span>
            <span class="stop__pills">${timingPill(s)}${regPill(s)}</span>
          </button></li>`
        )
        .join('')}</ol>
      <div class="d__actions">${t.url ? `<a class="btn" href="${esc(t.url)}" target="_blank" rel="noopener">${tr('viewTour')} ↗</a>` : ''}${calMenu(t)}</div>
    </div>`;
  openSheet('detail');
  history.replaceState(null, '', '#t=' + encodeURIComponent(t.id));
}

function openDetail(id) {
  if (id.startsWith('champ:')) return openChamp(id.slice(6));
  const t = byId(id);
  if (!t) return;
  if (kindOf(t) === 'tour') return openTourDetail(t);
  const r = t.registration || {};
  const loc = [t.venue, t.address && t.address !== t.venue ? t.address.replace(t.venue + ', ', '') : null, t.city && !(t.address || '').includes(t.city) ? t.city : null]
    .filter(Boolean)
    .join(', ');
  const isRaqtLink = /raqt\.com/.test(t.url);
  const cta = t.submitted ? tr('goSignup') : regState(t) === 'open' ? tr('register') : tr('viewT');
  $('#detail-body').innerHTML = `
    <div class="d__hero ${t.imageIsLogo ? 'is-logo' : ''}"${t.image && !t.imageIsLogo ? ` style="--bg:url('${esc(t.image)}')"` : ''}>${media(t)}</div>
    <div class="d__body">
      <div class="d__badges">${timingPill(t)}${regPill(t)}${t.level ? `<span class="chip chip--level">${esc(t.level)}</span>` : ''}${formatChips(t)}</div>
      <h2 class="d__title" id="d-title">${esc(t.name)}</h2>
      <p class="d__when">${esc(dateRange(t))}</p>
      <dl class="d__facts">
        ${fact(tr('dCountry'), t.countryName ? `${flag(t.country)} ${esc(cname(t))}` : '')}
        ${fact(tr('dLocation'), esc(loc))}
        ${fact(tr('dTour'), t.tourId && byId(t.tourId) ? `<button type="button" class="linkish" data-stop="${esc(t.tourId)}">${esc(byId(t.tourId).name)} →</button>` : esc(t.tour))}
        ${fact(tr('dOrganizer'), esc(t.organizer))}
        ${fact(tr('dOpens'), r.opens ? esc(fmtDateTime(r.opens)) : '')}
        ${fact(tr('dDeadline'), r.closes ? esc(fmtDateTime(r.closes)) : '')}
        ${fact(tr('dSource'), t.submitted ? esc(t.source.name) : `<a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.source.name)}</a>`)}
      </dl>
      ${t.description ? `<p class="d__desc">${esc(t.description)}</p>` : ''}
      <div class="d__actions">
        <a class="btn ${regState(t) === 'open' ? 'btn--ball' : ''}" href="${esc(t.url)}" target="_blank" rel="noopener">${cta}${isRaqtLink ? tr('onRaqt') : ''} ↗</a>
        ${remindOptions(t) ? `<button type="button" class="btn btn--ghost" data-remind-open>🔔 ${tr('remindMe')}</button>` : ''}
        ${calMenu(t)}
      </div>
      ${remindForm(t)}
      ${t.note ? `<p class="d__note">ℹ︎ ${esc(t.note)}</p>` : ''}
      ${t.alsoListedOn.length ? `<p class="d__also">${tr('alsoListed')} ${t.alsoListedOn.map((a) => `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.name)}</a>`).join(', ')}.</p>` : ''}
      ${t.stale ? `<p class="d__note">⚠︎ ${tr('stale')}</p>` : ''}
    </div>`;
  openSheet('detail');
  history.replaceState(null, '', '#t=' + encodeURIComponent(t.id));
}

// ---------- add a clinic ----------

function showClinicForm(keep = false) {
  renderClinicForm($('#clinic-form-body'), { tr, locale: LOCALE, today: TODAY, keep });
}

// ---------- sources sheet ----------

const STATUS_LABEL = { ok: ['open', 'stOk'], empty: ['tbc', 'stEmpty'], blocked: ['closed', 'stBlocked'], unsupported: ['closed', 'stUnsupported'], error: ['live', 'stError'], 'needs-adapter': ['upcoming', 'stNeeds'] };

function renderSources() {
  const s = state.sources;
  if (!s) return;
  $('#sources-body').innerHTML = `
    <div class="s__body">
      <h2 id="s-title">${tr('dataSources')}</h2>
      <p class="s__lead">${esc(tr('sLead', { d: fmtDateTime(s.generatedAt) }))}</p>
      ${s.sources
        .map((x) => {
          const [cls, key] = STATUS_LABEL[x.status] || ['tbc', x.status];
          const label = esc(tr(key));
          return `<div class="src">
            <div class="src__head"><a href="${esc(x.homepage)}" target="_blank" rel="noopener">${esc(x.name)} ↗</a><span class="pill pill--${cls}">${label}${x.count ? ` · ${x.count}` : ''}</span></div>
            <p>${esc(x.method)}</p>
            ${x.limitation ? `<p class="lim">${esc(x.limitation)}</p>` : ''}
            ${x.error && !x.limitation ? `<p class="lim">${esc(x.error)}</p>` : ''}
            <small>${esc(tr('checked', { d: fmtDateTime(x.checkedAt) }))}</small>
          </div>`;
        })
        .join('')}
      ${s.candidates?.length ? `<div class="src">
        <div class="src__head"><strong>${tr('notInvestigated')}</strong></div>
        <p>${tr('candidatesLead')}</p>
        <ul class="cands">${s.candidates.map((c) => `<li>${flag(c.country)} <a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.name)}</a></li>`).join('')}</ul>
      </div>` : ''}
    </div>`;
}

// ---------- controls & state ----------

function fillSelect(sel, options) {
  const first = sel.options[0].outerHTML;
  sel.innerHTML = first + options.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
}

function buildFilters() {
  const visible = state.all.filter((t) => kindOf(t) === state.kind && (state.past || timing(t) !== 'past'));
  const codes = [...new Set(visible.flatMap((t) => (t.countries?.length ? t.countries : [t.country])).filter(Boolean))];
  const countries = codes.map((c) => [c, countryLabel(c)]).sort((a, b) => a[1].localeCompare(b[1], LOCALE));
  fillSelect($('#f-country'), countries.map(([c, n]) => [c, `${flag(c)} ${n} (${visible.filter((t) => inCountry(t, c)).length})`]));
  const months = [...new Set(visible.map((t) => monthKey(t.startDate)))].sort();
  fillSelect($('#f-month'), months.map((m) => [m, monthLabel(m)]));
  $('#f-country').value = state.country;
  $('#f-month').value = state.month;
}

function syncUrl() {
  const p = new URLSearchParams();
  for (const k of ['q', 'country', 'month', 'fmt']) if (state[k]) p.set(k, state[k]);
  if (state.past) p.set('past', '1');
  if (state.view !== 'list') p.set('view', state.view);
  if (state.kind !== 'home') p.set('kind', state.kind);
  if (new URLSearchParams(location.search).has('lang')) p.set('lang', LANG);
  const qs = p.toString();
  history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
}

function readUrl() {
  const p = new URLSearchParams(location.search);
  for (const k of ['q', 'country', 'month', 'fmt']) state[k] = p.get(k) || '';
  state.past = p.get('past') === '1';
  state.view = ['list', 'calendar', 'map'].includes(p.get('view')) ? p.get('view') : 'list';
  state.kind = ['tournament', 'tour', 'clinic'].includes(p.get('kind')) ? p.get('kind') : 'home';
}

function render() {
  const isHome = state.kind === 'home';
  $('#filters').hidden = isHome;
  $('#search').hidden = isHome;
  fillHere();
  if (isHome) {
    $$('.kinds button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.kind === 'home')));
    $('#clinic-cta').hidden = true;
    $('#view-list').hidden = false;
    $('#view-calendar').hidden = $('#view-map').hidden = true;
    renderHome();
    return syncUrl();
  }
  $('#eyebrow').textContent = tr('eyebrow');
  $('.hero__title [data-i18n="title2"]').textContent = tr('title2');
  const items = filtered();
  const upcomingAll = state.all.filter((t) => timing(t) !== 'past');
  const upcoming = upcomingAll.filter((t) => kindOf(t) === state.kind);
  $('.hero__l1').textContent = tr({ league: 'title1League', tour: 'title1Tour', clinic: 'title1Clinic' }[state.kind] || 'title1');
  $$('.kinds button').forEach((b) => {
    b.setAttribute('aria-selected', String(b.dataset.kind === state.kind));
  });
  $('#clinic-cta').hidden = !(clinicsEnabled && state.kind === 'clinic');
  const countries = new Set(upcoming.flatMap((t) => (t.countries?.length ? t.countries : [t.country])).filter(Boolean)).size;
  $('#stats').innerHTML = `<span><b>${upcoming.length}</b>${tr({ league: 'statLeagues', tour: 'statTours', clinic: 'statClinics' }[state.kind] || 'statUpcoming')}</span><span><b>${countries}</b>${tr('statCountries')}</span>`;

  for (const [id, key] of [['#f-country', 'country'], ['#f-month', 'month'], ['#f-fmt', 'fmt']]) $(id).classList.toggle('is-set', !!state[key]);
  $('#f-reset').hidden = !(state.q || state.country || state.month || state.fmt || state.past);

  $('.brand').addEventListener('click', (e) => {
    e.preventDefault();
    if (state.kind === 'home') return;
    state.kind = 'home';
    state.country = state.month = state.q = '';
    $('#q').value = '';
    buildFilters();
    render();
  });
  $$('.seg button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === state.view)));
  $('#view-list').hidden = state.view !== 'list';
  $('#view-calendar').hidden = state.view !== 'calendar';
  $('#view-map').hidden = state.view !== 'map';

  if (state.view === 'list') renderList(items);
  if (state.view === 'calendar') renderCalendar(asStops(items));
  if (state.view === 'map') renderMap(asStops(items));
  syncUrl();
}

function reset() {
  Object.assign(state, { q: '', country: '', month: '', fmt: '', past: false });
  $('#q').value = '';
  $('#f-fmt').value = '';
  $('#f-past').checked = false;
  buildFilters();
  render();
}

function bind() {
  let qTimer;
  $('#q').addEventListener('input', (e) => {
    clearTimeout(qTimer);
    qTimer = setTimeout(() => {
      state.q = e.target.value;
      render();
    }, 120);
  });
  for (const [id, key] of [['#f-country', 'country'], ['#f-month', 'month'], ['#f-fmt', 'fmt']]) {
    $(id).addEventListener('change', (e) => {
      state[key] = e.target.value;
      if (key === 'month' && e.target.value) state.calMonth = e.target.value;
      render();
    });
  }
  $('#f-past').addEventListener('change', (e) => {
    state.past = e.target.checked;
    buildFilters();
    render();
  });
  $('#f-reset').addEventListener('click', reset);
  $('#here-country').addEventListener('change', (e) => {
    state.home = e.target.value;
    try {
      localStorage.setItem('homeCountry', state.home);
    } catch {}
    if (state.kind !== 'home') {
      state.kind = 'home';
      state.country = state.month = state.q = '';
      $('#q').value = '';
      buildFilters();
    }
    render();
    scrollTo({ top: 0, behavior: 'smooth' });
  });
  $$('[data-lang]').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));
  $$('.kinds button').forEach((b) =>
    b.addEventListener('click', () => {
      if (state.kind === b.dataset.kind) return;
      state.kind = b.dataset.kind;
      state.country = state.month = '';
      state.calMonth = null;
      buildFilters();
      render();
    })
  );
  $$('.seg button').forEach((b) =>
    b.addEventListener('click', () => {
      state.view = b.dataset.view;
      render();
    })
  );

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-close]')) return closeSheets();
    const open = t.closest('[data-open]');
    if (open) {
      renderSources();
      return openSheet(open.dataset.open);
    }
    const rb = t.closest('[data-rail]');
    if (rb) {
      const track = rb.parentElement.querySelector('.rail__track');
      return track.scrollBy({ left: Number(rb.dataset.rail) * track.clientWidth * 0.85, behavior: 'smooth' });
    }
    const see = t.closest('[data-see]');
    if (see) {
      state.kind = see.dataset.see;
      state.month = '';
      state.calMonth = null;
      state.view = 'list';
      buildFilters();
      state.country = see.dataset.seeCountry;
      buildFilters();
      render();
      return scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (t.closest('[data-action="reset"]')) return reset();
    if (t.closest('[data-action="add-clinic"]')) {
      showClinicForm();
      return openSheet('clinic-form');
    }
    const cal = t.closest('[data-cal]');
    if (cal && cal.dataset.cal) {
      state.calMonth = cal.dataset.cal;
      return render();
    }
    if (t.closest('[data-remind-open]')) {
      const form = $('#detail .remind');
      form.hidden = !form.hidden;
      if (!form.hidden) $('[name=email]', form).focus();
      return;
    }
    const ics = t.closest('[data-ics]');
    if (ics) {
      const x = byId(ics.dataset.ics);
      if (x) downloadIcs(kindOf(x) === 'tour' ? stopsOf(x).filter(canCalendar) : [x], x.name, STR[LANG]);
      ics.closest('details')?.removeAttribute('open');
      return;
    }
    const stop = t.closest('[data-stop]');
    if (stop) return openDetail(stop.dataset.stop);
    const champ = t.closest('[data-champ]');
    if (champ) return openChamp(champ.dataset.champ);
    const item = t.closest('[data-id]');
    if (item && !t.closest('#detail')) openDetail(item.dataset.id);
  });
  document.addEventListener('submit', (e) => {
    const form = e.target.closest('.remind');
    if (!form) return;
    e.preventDefault();
    submitRemind(form);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $$('.sheet').some((s) => !s.hidden)) closeSheets();
  });
}

async function init() {
  applyStatic();
  readUrl();
  state.home = guessCountry();
  $('#q').value = state.q;
  $('#f-fmt').value = state.fmt;
  $('#f-past').checked = state.past;
  bind();
  try {
    const [t, s] = await Promise.all([fetch('data/tournaments.json').then((r) => r.json()), fetch('data/sources.json').then((r) => r.json()).catch(() => null)]);
    state.all = [...t.tournaments, ...(t.tours || [])];
    state.index = new Map(state.all.map((x) => [x.id, x]));
    state.sources = s;
    // The calendar must work even when the clinic database doesn't answer.
    if (clinicsEnabled)
      loadClinics(t.tournaments, tr)
        .then((own) => {
          if (!own.length) return;
          state.all = [...state.all, ...own].sort((a, b) => a.startDate.localeCompare(b.startDate));
          for (const x of own) state.index.set(x.id, x);
          buildFilters();
          render();
          const m = location.hash.match(/^#t=(organizer.+)$/);
          if (m && $('#detail').hidden) openDetail(decodeURIComponent(m[1]));
        })
        .catch((e) => console.warn('clinics unavailable:', e.message));
    state.generatedAt = t.generatedAt;
    $('#updated').textContent = tr('lastUpdated', { d: fmtDateTime(t.generatedAt) });
  } catch (err) {
    $('#view-list').innerHTML = `<div class="empty"><h2>${tr('loadFail')}</h2><p>Run <code>npm run scrape</code> to generate data/tournaments.json.</p></div>`;
    return;
  }
  buildFilters();
  render();
  const m = location.hash.match(/^#t=(.+)$/);
  if (m) openDetail(decodeURIComponent(m[1]));
}

init();
