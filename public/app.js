// EuroPickle frontend — vanilla JS, reads data/tournaments.json + data/sources.json.

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const TODAY = new Date().toISOString().slice(0, 10);
const DAY = 86_400_000;

const state = {
  all: [],
  sources: null,
  view: 'list',
  q: '',
  country: '',
  month: '',
  reg: '',
  fmt: '',
  source: '',
  past: false,
  calMonth: null, // 'YYYY-MM'
};

// ---------- formatting ----------

const parseDay = (s) => new Date(s + 'T12:00:00');
const fmt = (s, o) => parseDay(s).toLocaleDateString('en-GB', o);
const flag = (cc) => (cc && /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '');
const monthKey = (s) => s.slice(0, 7);
const monthLabel = (key) => parseDay(key + '-01').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

function dateRange(t) {
  if (t.datePrecision === 'month') return `${fmt(t.startDate, { month: 'long', year: 'numeric' })} · dates TBC`;
  const s = parseDay(t.startDate), e = parseDay(t.endDate || t.startDate);
  const sameDay = t.startDate === (t.endDate || t.startDate);
  if (sameDay) return fmt(t.startDate, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  if (s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear())
    return `${s.getDate()}–${e.getDate()} ${fmt(t.startDate, { month: 'short', year: 'numeric' })}`;
  return `${fmt(t.startDate, { day: 'numeric', month: 'short' })} – ${fmt(t.endDate, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

function fmtDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const hasTime = /T\d{2}:\d{2}/.test(iso);
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', ...(hasTime ? { hour: '2-digit', minute: '2-digit' } : {}) });
}

const place = (t) => [t.venue, t.city].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ');
const end = (t) => t.endDate || (t.datePrecision === 'month' ? monthEnd(t.startDate) : t.startDate);
const monthEnd = (s) => {
  const d = parseDay(s);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0, 12).toISOString().slice(0, 10);
};

/** Event timing: past | live | upcoming */
const timing = (t) => (end(t) < TODAY ? 'past' : t.startDate <= TODAY && t.datePrecision === 'day' ? 'live' : 'upcoming');

/** Registration state, recomputed from the stated window when we have one. */
function regState(t) {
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
    const extra = days != null && days <= 14 ? ` · ${days <= 1 ? 'closes today' : `${days} days left`}` : '';
    return `<span class="pill pill--open">Registration open${extra}</span>`;
  }
  if (s === 'upcoming') return `<span class="pill pill--upcoming">${r.opens ? `Opens ${fmt(r.opens.slice(0, 10), { day: 'numeric', month: 'short' })}` : 'Opens soon'}</span>`;
  if (s === 'closed') return `<span class="pill pill--closed">Registration closed</span>`;
  return '';
}

const timingPill = (t) => {
  const s = timing(t);
  if (s === 'live') return '<span class="pill pill--live">Happening now</span>';
  if (s === 'past') return '<span class="pill pill--closed">Finished</span>';
  if (t.datePrecision === 'month') return '<span class="pill pill--tbc">Dates TBC</span>';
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

const FORMAT_LABEL = { singles: 'Singles', doubles: 'Doubles', mixed: 'Mixed', senior: '50+', junior: 'Junior', dupr: 'DUPR' };
const formatLabels = (t) => (t.formats || []).map((f) => FORMAT_LABEL[f]).filter(Boolean);
const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
function duprRange(t) {
  const lo = t.dupr?.min || null;
  const hi = t.dupr?.max ?? null;
  if (lo && hi) return `DUPR ${r1(lo)}–${r1(hi)}`;
  if (hi) return `DUPR up to ${r1(hi)}`;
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

function filtered({ ignoreMonth = false } = {}) {
  const q = state.q.trim().toLowerCase();
  return state.all.filter((t) => {
    if (!state.past && timing(t) === 'past') return false;
    if (state.country && t.country !== state.country) return false;
    if (!ignoreMonth && state.month && !(t.startDate.slice(0, 7) <= state.month && end(t).slice(0, 7) >= state.month)) return false;
    if (state.reg && regState(t) !== state.reg) return false;
    if (state.fmt && !matchesFormat(t, state.fmt)) return false;
    if (state.source && t.source.id !== state.source && !t.alsoListedOn.some((a) => a.id === state.source)) return false;
    if (q) {
      const hay = [t.name, t.city, t.venue, t.address, t.countryName, t.tour, t.organizer, t.level, formatLabels(t).join(' '), t.source.name].join(' ').toLowerCase();
      if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

// ---------- list view ----------

function card(t) {
  const d = parseDay(t.startDate);
  const dateBadge =
    t.datePrecision === 'month'
      ? `<b>${d.toLocaleDateString('en-GB', { month: 'short' })}</b><small>${d.getFullYear()}</small>`
      : `<b>${d.getDate()}</b><small>${d.toLocaleDateString('en-GB', { month: 'short' })}</small>`;
  const loc = place(t);
  return `
  <button class="card ${timing(t) === 'past' ? 'is-past' : ''}" data-id="${esc(t.id)}" type="button">
    <div class="card__media ${t.imageIsLogo ? 'is-logo' : ''}">
      ${media(t)}
      <div class="card__date">${dateBadge}</div>
      <div class="card__badges">${timingPill(t)}</div>
    </div>
    <div class="card__body">
      <h3 class="card__title">${esc(t.name)}</h3>
      <div class="card__meta">
        <span>📅 <em>${esc(dateRange(t))}</em></span>
        ${loc || t.countryName ? `<span>${flag(t.country) || '📍'} <em>${esc([loc, t.countryName].filter(Boolean).join(' · '))}</em></span>` : ''}
      </div>
      <div class="card__foot">
        ${regPill(t)}
        ${t.level ? `<span class="chip chip--level">${esc(t.level)}</span>` : ''}
        ${t.formats?.length ? `<span class="chip chip--fmt">${esc([...formatLabels(t).filter((l) => l !== 'DUPR' || !t.dupr), duprRange(t)].filter(Boolean).join(' · '))}</span>` : ''}
        ${t.tour && t.tour !== t.organizer ? `<span class="chip">${esc(t.tour)}</span>` : ''}
        <span class="card__src">via ${esc(t.source.name)}${t.alsoListedOn.length ? ` +${t.alsoListedOn.length}` : ''}</span>
      </div>
    </div>
  </button>`;
}

function emptyState() {
  return `<div class="empty">
    <h2>No tournaments match</h2>
    <p>Try another country or month, or include past events.</p>
    <button class="btn btn--ghost" type="button" data-action="reset">Clear filters</button>
  </div>`;
}

function renderList(items) {
  const el = $('#view-list');
  if (!items.length) return (el.innerHTML = emptyState());
  const groups = new Map();
  for (const t of items) {
    const k = monthKey(t.startDate);
    groups.get(k)?.push(t) ?? groups.set(k, [t]);
  }
  el.innerHTML = [...groups]
    .map(
      ([k, ts]) => `<section class="month">
        <header class="month__head"><h2>${monthLabel(k)}</h2><span>${ts.length} tournament${ts.length > 1 ? 's' : ''}</span></header>
        <div class="grid">${ts.map(card).join('')}</div>
      </section>`
    )
    .join('');
}

// ---------- calendar view ----------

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
            return `<button class="cal__ev ${cont ? 'is-cont' : ''} ${regState(t) === 'open' ? 'is-open' : ''}" data-id="${esc(t.id)}" title="${esc(t.name)}">${cont ? '↳ ' : ''}${esc(t.name)}</button>`;
          })
          .join('')}
        ${evs.length > 3 ? `<span class="cal__more">+${evs.length - 3} more</span>` : ''}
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
          .map((t) => `<button class="agenda__item" data-id="${esc(t.id)}"><strong>${esc(t.name)}</strong><span>${flag(t.country)} ${esc([t.city, t.countryName].filter(Boolean).join(', '))} · ${esc(dateRange(t))}</span></button>`)
          .join('')}</div>
      </div>`
    )
    .join('');

  const tbc = undated.filter((t) => monthKey(t.startDate) === key);
  el.innerHTML = `
    <div class="cal__head">
      <h2>${monthLabel(key)}</h2>
      <div class="cal__nav">
        <button class="iconbtn" data-cal="${prev || ''}" ${prev ? '' : 'disabled'} aria-label="Previous month with tournaments">‹</button>
        <button class="iconbtn" data-cal="${next || ''}" ${next ? '' : 'disabled'} aria-label="Next month with tournaments">›</button>
      </div>
    </div>
    <div class="cal__grid">
      ${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<div class="cal__dow">${d}</div>`).join('')}
      ${grid}
    </div>
    <div class="cal__agenda">${agenda || '<p class="empty">No tournaments with confirmed dates this month.</p>'}</div>
    ${tbc.length ? `<div class="cal__undated"><h3>This month, dates to be confirmed</h3><div class="agenda__list">${tbc.map((t) => `<button class="agenda__item" data-id="${esc(t.id)}"><strong>${esc(t.name)}</strong><span>${flag(t.country)} ${esc(t.city || 'Location TBC')}</span></button>`).join('')}</div></div>` : ''}
  `;
}

// ---------- map view ----------

const TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const TILE_ATTR = 'Tiles &copy; Esri — Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

let map, layer;
function pinIcon(t) {
  const approx = t.geoPrecision === 'city';
  return L.divIcon({ className: '', html: `<div class="pin ${regState(t) === 'open' ? 'is-open' : ''} ${approx ? 'is-approx' : ''}"></div>`, iconSize: [30, 30], iconAnchor: [15, 30], popupAnchor: [0, -28] });
}

function renderMap(items) {
  const side = $('#map-side');
  if (!window.L) {
    $('#map').innerHTML = '<div class="empty"><p>The map library could not load (offline?).</p></div>';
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
    const html = ts
      .map((x) => `<div style="margin-bottom:8px"><strong>${esc(x.name)}</strong>${esc(dateRange(x))}<br>${esc([x.venue, x.city].filter(Boolean).join(', '))}<br><button data-id="${esc(x.id)}">Details</button></div>`)
      .join('');
    const mk = L.marker([t.lat, t.lng], { icon: pinIcon(t), title: ts.map((x) => x.name).join(' · ') }).bindPopup(html, { maxWidth: 260 });
    mk.addTo(layer);
    ts.forEach((x) => markers.set(x.id, mk));
  }
  map.invalidateSize();
  if (located.length) map.fitBounds(L.latLngBounds(located.map((t) => [t.lat, t.lng])).pad(0.08), { maxZoom: 8 });

  side.innerHTML = `
    <p class="mapview__note">${located.length} on the map${unlocated.length ? ` · ${unlocated.length} without a published location` : ''}. Dashed pins are city-level.</p>
    ${items
      .map(
        (t) => `<button class="mini" data-focus="${esc(t.id)}">
          <div class="mini__img">${media(t)}</div>
          <div><strong>${esc(t.name)}</strong><small>${esc(dateRange(t))}<br>${flag(t.country)} ${esc([t.city, t.countryName].filter(Boolean).join(', ') || 'Location TBC')}</small></div>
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

function fact(label, value) {
  return value ? `<div class="d__fact"><dt>${label}</dt><dd>${value}</dd></div>` : '';
}

function openDetail(id) {
  const t = state.all.find((x) => x.id === id);
  if (!t) return;
  const r = t.registration || {};
  const loc = [t.venue, t.address && t.address !== t.venue ? t.address.replace(t.venue + ', ', '') : null, t.city && !(t.address || '').includes(t.city) ? t.city : null]
    .filter(Boolean)
    .join(', ');
  const isRaqtLink = /raqt\.com/.test(t.url);
  const cta = regState(t) === 'open' ? 'Register' : 'View tournament';
  $('#detail-body').innerHTML = `
    <div class="d__hero ${t.imageIsLogo ? 'is-logo' : ''}">${media(t)}</div>
    <div class="d__body">
      <div class="d__badges">${timingPill(t)}${regPill(t)}${t.level ? `<span class="chip chip--level">${esc(t.level)}</span>` : ''}${formatChips(t)}</div>
      <h2 class="d__title" id="d-title">${esc(t.name)}</h2>
      <p class="d__when">${esc(dateRange(t))}</p>
      <dl class="d__facts">
        ${fact('Country', t.countryName ? `${flag(t.country)} ${esc(t.countryName)}` : '')}
        ${fact('Location', esc(loc))}
        ${fact('Tour', esc(t.tour))}
        ${fact('Organizer', esc(t.organizer))}
        ${fact('Registration opens', r.opens ? esc(fmtDateTime(r.opens)) : '')}
        ${fact('Registration deadline', r.closes ? esc(fmtDateTime(r.closes)) : '')}
        ${fact('Source', `<a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.source.name)}</a>`)}
      </dl>
      <div class="d__actions">
        <a class="btn ${regState(t) === 'open' ? 'btn--ball' : ''}" href="${esc(t.url)}" target="_blank" rel="noopener">${cta}${isRaqtLink ? ' on RAQT' : ''} ↗</a>
      </div>
      ${t.note ? `<p class="d__note">ℹ︎ ${esc(t.note)}</p>` : ''}
      ${t.alsoListedOn.length ? `<p class="d__also">Also listed on ${t.alsoListedOn.map((a) => `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.name)}</a>`).join(', ')}.</p>` : ''}
      ${t.stale ? '<p class="d__note">⚠︎ This source could not be refreshed on the last update; details may be out of date.</p>' : ''}
    </div>`;
  openSheet('detail');
  history.replaceState(null, '', '#t=' + encodeURIComponent(t.id));
}

// ---------- sources sheet ----------

const STATUS_LABEL = { ok: ['open', 'Live'], empty: ['tbc', 'No upcoming events'], blocked: ['closed', 'Not collectable'], unsupported: ['closed', 'Not collectable yet'], error: ['live', 'Error'], 'needs-adapter': ['upcoming', 'Needs adapter'] };

function renderSources() {
  const s = state.sources;
  if (!s) return;
  $('#sources-body').innerHTML = `
    <div class="s__body">
      <h2 id="s-title">Data sources</h2>
      <p class="s__lead">Each source has its own adapter. We prefer official APIs, respect robots.txt and rate limits, and never invent missing details — empty fields are simply hidden. Updated ${esc(fmtDateTime(s.generatedAt))}.</p>
      ${s.sources
        .map((x) => {
          const [cls, label] = STATUS_LABEL[x.status] || ['tbc', x.status];
          return `<div class="src">
            <div class="src__head"><a href="${esc(x.homepage)}" target="_blank" rel="noopener">${esc(x.name)} ↗</a><span class="pill pill--${cls}">${label}${x.count ? ` · ${x.count}` : ''}</span></div>
            <p>${esc(x.method)}</p>
            ${x.limitation ? `<p class="lim">${esc(x.limitation)}</p>` : ''}
            ${x.error && !x.limitation ? `<p class="lim">${esc(x.error)}</p>` : ''}
            <small>Checked ${esc(fmtDateTime(x.checkedAt))}</small>
          </div>`;
        })
        .join('')}
      ${s.candidates?.length ? `<div class="src">
        <div class="src__head"><strong>Not investigated yet</strong></div>
        <p>Member federations of the European Pickleball Federation whose sites haven't been checked for a calendar yet:</p>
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
  const visible = state.all.filter((t) => state.past || timing(t) !== 'past');
  const countries = [...new Map(visible.filter((t) => t.country).map((t) => [t.country, t.countryName])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  fillSelect($('#f-country'), countries.map(([c, n]) => [c, `${flag(c)} ${n} (${visible.filter((t) => t.country === c).length})`]));
  const months = [...new Set(visible.map((t) => monthKey(t.startDate)))].sort();
  fillSelect($('#f-month'), months.map((m) => [m, monthLabel(m)]));
  const srcs = [...new Map(state.all.flatMap((t) => [[t.source.id, t.source.name], ...t.alsoListedOn.map((a) => [a.id, a.name])])).entries()].sort((a, b) =>
    a[1].localeCompare(b[1], 'en', { sensitivity: 'base' })
  );
  fillSelect($('#f-source'), srcs.map(([id, n]) => [id, n]));
  $('#f-country').value = state.country;
  $('#f-month').value = state.month;
  $('#f-source').value = state.source;
}

function syncUrl() {
  const p = new URLSearchParams();
  for (const k of ['q', 'country', 'month', 'reg', 'fmt', 'source']) if (state[k]) p.set(k, state[k]);
  if (state.past) p.set('past', '1');
  if (state.view !== 'list') p.set('view', state.view);
  const qs = p.toString();
  history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
}

function readUrl() {
  const p = new URLSearchParams(location.search);
  for (const k of ['q', 'country', 'month', 'reg', 'fmt', 'source']) state[k] = p.get(k) || '';
  state.past = p.get('past') === '1';
  state.view = ['list', 'calendar', 'map'].includes(p.get('view')) ? p.get('view') : 'list';
}

function render() {
  const items = filtered();
  const upcoming = state.all.filter((t) => timing(t) !== 'past');
  const open = upcoming.filter((t) => regState(t) === 'open').length;
  const countries = new Set(upcoming.map((t) => t.country).filter(Boolean)).size;
  $('#stats').innerHTML = `<span><b>${upcoming.length}</b>upcoming tournaments</span><span><b>${countries}</b>countries</span><span><b>${open}</b>open for registration</span>`;

  for (const [id, key] of [['#f-country', 'country'], ['#f-month', 'month'], ['#f-reg', 'reg'], ['#f-fmt', 'fmt'], ['#f-source', 'source']]) $(id).classList.toggle('is-set', !!state[key]);
  $('#f-reset').hidden = !(state.q || state.country || state.month || state.reg || state.fmt || state.source || state.past);

  $$('.seg button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === state.view)));
  $('#view-list').hidden = state.view !== 'list';
  $('#view-calendar').hidden = state.view !== 'calendar';
  $('#view-map').hidden = state.view !== 'map';

  if (state.view === 'list') renderList(items);
  if (state.view === 'calendar') renderCalendar(items);
  if (state.view === 'map') renderMap(items);
  syncUrl();
}

function reset() {
  Object.assign(state, { q: '', country: '', month: '', reg: '', fmt: '', source: '', past: false });
  $('#q').value = '';
  $('#f-reg').value = '';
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
  for (const [id, key] of [['#f-country', 'country'], ['#f-month', 'month'], ['#f-reg', 'reg'], ['#f-fmt', 'fmt'], ['#f-source', 'source']]) {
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
    if (t.closest('[data-action="reset"]')) return reset();
    const cal = t.closest('[data-cal]');
    if (cal && cal.dataset.cal) {
      state.calMonth = cal.dataset.cal;
      return render();
    }
    const item = t.closest('[data-id]');
    if (item && !t.closest('#detail')) openDetail(item.dataset.id);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $$('.sheet').some((s) => !s.hidden)) closeSheets();
  });
}

async function init() {
  readUrl();
  $('#q').value = state.q;
  $('#f-reg').value = state.reg;
  $('#f-fmt').value = state.fmt;
  $('#f-past').checked = state.past;
  bind();
  try {
    const [t, s] = await Promise.all([fetch('data/tournaments.json').then((r) => r.json()), fetch('data/sources.json').then((r) => r.json()).catch(() => null)]);
    state.all = t.tournaments;
    state.sources = s;
    $('#updated').textContent = `Last updated ${fmtDateTime(t.generatedAt)}`;
  } catch (err) {
    $('#view-list').innerHTML = `<div class="empty"><h2>Couldn't load tournaments</h2><p>Run <code>npm run scrape</code> to generate data/tournaments.json.</p></div>`;
    return;
  }
  buildFilters();
  render();
  const m = location.hash.match(/^#t=(.+)$/);
  if (m) openDetail(decodeURIComponent(m[1]));
}

init();
