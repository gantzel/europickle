// "Add to calendar": a Google Calendar link for one event, and an .ics file
// (Apple Calendar, Outlook, most others) that can hold several events:
// the tournament itself, plus its registration opening and deadline when those are known
// and still ahead. Everything is built in the browser; nothing is sent anywhere.

const pad = (n) => String(n).padStart(2, '0');
const day = (s) => s.slice(0, 10).replaceAll('-', '');
const nextDay = (s) => {
  const d = new Date(s.slice(0, 10) + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10).replaceAll('-', '');
};
const utc = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
const hasTime = (s) => /T\d{2}:\d{2}/.test(s || '');
const ahead = (s) => !!s && new Date(hasTime(s) ? s : s + 'T23:59:59').getTime() > Date.now();

/** Text values in .ics escape backslash, semicolon, comma and newlines. */
const icsText = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Lines longer than 75 bytes are folded: CRLF plus one space. */
function fold(line) {
  const out = [];
  let cur = '';
  for (const ch of line) {
    if (new TextEncoder().encode(cur + ch).length > 74) {
      out.push(cur);
      cur = ' ' + ch;
    } else cur += ch;
  }
  out.push(cur);
  return out.join('\r\n');
}

/** Only events with exact days can go in a calendar. */
export const canCalendar = (t) => t.datePrecision === 'day' && (t.endDate || t.startDate) >= new Date().toISOString().slice(0, 10);

const where = (t) => [t.venue, t.address && t.address !== t.venue ? t.address : null, t.city, t.countryName].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ');

/** The calendar entries for one tournament: the event, and its registration dates that are still ahead. */
function entries(t, L) {
  const r = t.registration || {};
  const list = [{ uid: t.id, summary: t.name, start: t.startDate, end: t.endDate || t.startDate, allDay: true, location: where(t), url: t.url }];
  for (const [key, when, label] of [['opens', r.opens, L.calOpens], ['closes', r.closes, L.calCloses]]) {
    if (!ahead(when)) continue;
    list.push({ uid: `${t.id}#${key}`, summary: `${label}: ${t.name}`, start: when, allDay: !hasTime(when), url: t.url, alarm: true });
  }
  return list;
}

function vevent(e, stamp) {
  const lines = ['BEGIN:VEVENT', `UID:${icsText(e.uid)}@europickle`, `DTSTAMP:${stamp}`];
  if (e.allDay) lines.push(`DTSTART;VALUE=DATE:${day(e.start)}`, `DTEND;VALUE=DATE:${nextDay(e.end || e.start)}`);
  else {
    const s = new Date(e.start);
    lines.push(`DTSTART:${utc(s)}`, `DTEND:${utc(new Date(s.getTime() + 30 * 60_000))}`);
  }
  lines.push(`SUMMARY:${icsText(e.summary)}`);
  if (e.location) lines.push(`LOCATION:${icsText(e.location)}`);
  if (e.url) lines.push(`URL:${e.url}`, `DESCRIPTION:${icsText(e.url)}`);
  if (e.alarm) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(e.summary)}`, 'TRIGGER:-P1D', 'END:VALARM');
  lines.push('END:VEVENT');
  return lines;
}

/** Download an .ics file for these tournaments (one, or all stops of a tour). */
export function downloadIcs(tournaments, filename, L) {
  const stamp = utc(new Date());
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//EuroPickle//Pickleball calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const t of tournaments) for (const e of entries(t, L)) lines.push(...vevent(e, stamp));
  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.map(fold).join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${filename.replace(/[^\p{L}\d]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) || 'europickle'}.ics` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** A registration date in the reader's own time zone. */
const localWhen = (s) =>
  hasTime(s) ? new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : new Date(s + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** Google Calendar's own "new event" link: one all-day event. */
export function googleUrl(t, L) {
  const r = t.registration || {};
  const notes = [t.url, ahead(r.closes) ? `${L.calCloses}: ${localWhen(r.closes)}` : null].filter(Boolean).join('\n');
  const p = new URLSearchParams({ action: 'TEMPLATE', text: t.name, dates: `${day(t.startDate)}/${nextDay(t.endDate || t.startDate)}`, details: notes, location: where(t) });
  return `https://calendar.google.com/calendar/render?${p}`;
}
