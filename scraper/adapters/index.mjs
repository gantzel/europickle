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
import englandLeague from './england-league.mjs';
import pickleballEngland from './pickleball-england.mjs';
import scotland from './pickleball-scotland.mjs';
import { epf, ireland, malta, switzerland, serbia, germany } from './tribe-events.mjs';
import pickleballfans from './pickleballfans.mjs';
import theApp from './the-app.mjs';
import pickleballGlobal from './pickleball-global.mjs';
import pickleballTournaments from './pickleballtournaments.mjs';
import ppaTour from './ppa-tour.mjs';
import pickleballDach from './pickleball-dach.mjs';
import pickleballParis from './pickleball-paris.mjs';
import nordic from './nordic-pb-league.mjs';
import tennisDk from './tennis-dk.mjs';
import {
  austria, france, sweden, slovakia, georgia,
  netherlands, belgium, norway, finland, portugal, italy, croatia, hungary, czechia, wales, turkiye, danskePickleballers,
} from './restricted.mjs';

export default [
  // platforms & tours
  raqt,
  rta,
  tournated,
  picklebook,
  pickleballfans,
  theApp,
  pickleballGlobal,
  pickleballTournaments,
  ppaTour, // registers on PickleballTournaments.com, which comes first and wins
  pickleballDach, // curated DACH list: after the platforms, so their own records win
  pickleballParis, // one organiser's own event page
  // national federations
  pickleballEngland,
  englandLeague,
  scotland,
  germany,
  ireland,
  malta,
  switzerland,
  serbia,
  tennisDk,
  nordic,
  epf,
  // investigated, not collectable
  austria,
  france,
  sweden,
  slovakia,
  georgia,
  netherlands,
  belgium,
  norway,
  finland,
  portugal,
  italy,
  croatia,
  hungary,
  czechia,
  wales,
  turkiye,
  danskePickleballers,
];

// Federations on EPF's member list that have not been investigated yet. (All 12 from the first list were checked on 17 Dec 2026.)
export const CANDIDATE_SOURCES = [];
