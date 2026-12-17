// Source registry. To add a source:
//   1. Create adapters/<id>.mjs exporting { id, name, homepage, method, fetch(ctx) }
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
import epf from './epf.mjs';
import pickleballEngland from './pickleball-england.mjs';
import nordic from './nordic-pb-league.mjs';
import tennisDk from './tennis-dk.mjs';
import { pickleballGlobal, pickleballTournaments } from './restricted.mjs';

export default [raqt, rta, epf, pickleballEngland, tennisDk, nordic, pickleballTournaments, pickleballGlobal];

// Discovered via EPF's "Tournaments by Country" page — candidates for future adapters.
export const CANDIDATE_SOURCES = [
  { country: 'AT', name: 'Pickleball Austria', url: 'https://www.playpickleball.at/upcoming-events/' },
  { country: 'CH', name: 'Swiss Pickleball', url: 'https://pickleballverband.ch/en/pickleball-tournaments/' },
  { country: 'FR', name: 'Pickleball France', url: 'https://www.pickleballfrance.org/page/2656197-les-tournois' },
  { country: 'IE', name: 'Pickleball Ireland', url: 'https://www.pickleballireland.org/competitions' },
  { country: 'SE', name: 'Svenska Pickleballförbundet', url: 'https://www.pickleballsweden.org/t%C3%A4vlingskalender' },
  { country: 'SK', name: 'Slovak Pickleball', url: 'https://www.slovakpickleball.com/kalend%C3%A1r' },
  { country: 'LV', name: 'Latvian Pickleball', url: 'https://www.piklbols.lv/turniri' },
  { country: 'GB', name: 'Pickleball Scotland', url: 'https://www.pickleballscotland.org/regional-club-events' },
  { country: 'RS', name: 'Pickleball Serbia', url: 'https://pickleballserbia.org/events-page/' },
  { country: 'MT', name: 'Pickleball Malta', url: 'https://pickleball-malta.com/index.php/events/' },
  { country: 'GE', name: 'Georgian Pickleball Federation', url: 'https://www.georgianpickleballfederation.org/upcoming-events' },
  { country: 'EU', name: 'PickleBook (used by EPF & Pickleball England for registrations)', url: 'https://www.picklebook.org/' },
];
