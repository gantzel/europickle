// Source registry. To add a source:
//   1. Create adapters/<id>.mjs exporting { id, name, homepage, method, fetch(ctx) }
//      (WordPress + The Events Calendar sites: one line with tribeEvents({...}))
//   2. fetch() returns { tournaments: Draft[], status?, limitation? }
//   3. Add it below. Order = merge priority when the same event appears twice
//      (earlier sources win for conflicting fields; later ones only fill gaps).
//
// Draft fields (all optional except name/startDate/url):
//   sourceId, name, url, image, imageIsLogo, startDate, endDate (YYYY-MM-DD),
//   datePrecision ('day'|'month'), venue, address, city, country (ISO-2),
//   countryHint (ISO-2[] to constrain geocoding), lat, lng, mapUrl, organizer,
//   tour, level, courts, duprRated, registrationStatus ('open'|'closed'|'upcoming'),
//   registrationOpens, registrationCloses, note
//
// Never fill a field the source does not state. Leave it null; the UI hides it.

import raqt from './raqt.mjs';
import rta from './rta.mjs';
import tournated from './tournated.mjs';
import picklebook from './picklebook.mjs';
import pickleballEngland from './pickleball-england.mjs';
import scotland from './pickleball-scotland.mjs';
import { epf, ireland, malta, switzerland, serbia } from './tribe-events.mjs';
import nordic from './nordic-pb-league.mjs';
import tennisDk from './tennis-dk.mjs';
import { pickleballGlobal, pickleballTournaments, austria, france, sweden, slovakia, georgia } from './restricted.mjs';

export default [
  // platforms & tours
  raqt,
  rta,
  tournated,
  picklebook,
  // national federations
  pickleballEngland,
  scotland,
  ireland,
  malta,
  switzerland,
  serbia,
  tennisDk,
  nordic,
  epf,
  // investigated, not collectable
  pickleballTournaments,
  pickleballGlobal,
  austria,
  france,
  sweden,
  slovakia,
  georgia,
];

// Federations on EPF's member list that have not been investigated yet.
export const CANDIDATE_SOURCES = [
  { country: 'DE', name: 'Deutscher Pickleball Verband', url: 'https://deutscher-pickleball-verband.de/' },
  { country: 'NL', name: 'Pickleball Holland', url: 'https://pickleballholland.nl' },
  { country: 'BE', name: 'Pickleball Belgium', url: 'https://www.pickleballbelgium.be/en/' },
  { country: 'NO', name: 'Pickleball Norge', url: 'https://www.pickleballnorge.com/' },
  { country: 'FI', name: 'Pickleball Suomi', url: 'https://pbsuomi.fi/' },
  { country: 'PT', name: 'AP Pickle', url: 'https://appickle.org' },
  { country: 'IT', name: 'FITP Pickleball', url: 'https://www.fitp.it/pickleball' },
  { country: 'HR', name: 'Pickleball Croatia', url: 'https://pickleballcroatia.com/' },
  { country: 'HU', name: 'Pickleball Hungary', url: 'https://pickleball.hu/' },
  { country: 'CZ', name: 'Czech Pickleball', url: 'http://www.piklebal.cz' },
  { country: 'GB', name: 'Pickleball Wales', url: 'https://www.pickleballwales.org/' },
  { country: 'TR', name: 'Pickleball Türkiye', url: 'https://pickleballturkiye.com/' },
];
