// Organiser-submitted clinics: the form, and the calls to the database.
import { CLINICS_URL, CLINICS_KEY } from './config.js';

export const clinicsEnabled = !!(CLINICS_URL && CLINICS_KEY);

const COUNTRIES = 'AD AL AT BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GE GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS SE SI SK SM TR UA VA XK'.split(' ');
const MAX_IMAGE_CHARS = 290_000;

/** Call one of the database functions in supabase/setup.sql. Throws Error(code) when it says no. */
export async function rpc(fn, args = {}) {
  const res = await fetch(`${CLINICS_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: CLINICS_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(data?.message || `HTTP ${res.status}`);
  return data;
}

/** Approved clinics in the same shape as data/tournaments.json. `known` lends coordinates for towns we already have. */
export async function loadClinics(known, tr) {
  const rows = await rpc('list_clinics');
  return rows.map((r) => {
    const near = known.find((t) => t.lat != null && t.country === r.country && (t.city || '').toLowerCase() === r.city.toLowerCase());
    return {
      id: `organizer:${r.id}`,
      kind: 'clinic',
      submitted: true,
      name: r.name,
      image: r.image,
      imageIsLogo: false,
      startDate: r.start_date,
      endDate: r.end_date,
      datePrecision: 'day',
      venue: r.venue,
      address: null,
      city: r.city,
      country: r.country,
      countryName: new Intl.DisplayNames(['en'], { type: 'region' }).of(r.country),
      lat: near?.lat ?? null,
      lng: near?.lng ?? null,
      geoPrecision: near ? 'city' : null,
      organizer: r.organizer,
      tour: null,
      get level() {
        return tr('lv_' + r.level);
      },
      formats: [],
      dupr: null,
      registration: { status: null, opens: null, closes: null },
      note: null,
      description: r.description,
      url: r.url,
      get source() {
        return { id: 'organizer', name: tr('byOrganizer') };
      },
      alsoListedOn: [],
    };
  });
}

/** Shrink a picture in the browser to a small JPEG. Re-encoding also strips GPS and camera data. */
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  for (const [width, quality] of [[960, 0.8], [960, 0.6], [720, 0.6], [480, 0.6]]) {
    const scale = Math.min(1, width / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * scale));
    c.height = Math.max(1, Math.round(bmp.height * scale));
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const out = c.toDataURL('image/jpeg', quality);
    if (out.length <= MAX_IMAGE_CHARS) return out;
  }
  throw new Error('image');
}

export function renderClinicForm(root, { tr, locale, today, keep }) {
  const prev = keep ? root.querySelector('form') : null;
  if (keep && !prev) return; // already sent: leave the thank-you message
  const old = prev ? Object.fromEntries(new FormData(prev)) : {};
  const oldFiles = prev?.elements.image.files;
  const names = new Intl.DisplayNames([locale], { type: 'region' });
  const countries = COUNTRIES.map((c) => [c, names.of(c)]).sort((a, b) => a[1].localeCompare(b[1], locale));
  const field = (label, input, hint = '') => `<label class="f"><span class="f__label">${tr(label)}</span>${input}${hint ? `<small>${tr(hint)}</small>` : ''}</label>`;
  root.innerHTML = `
    <form class="s__body cform">
      <h2 id="c-title">${tr('addClinic')}</h2>
      <p class="s__lead">${tr('cfLead')}</p>
      ${field('cfName', '<input name="name" required minlength="4" maxlength="120" />')}
      <div class="f-row">
        ${field('cfStart', `<input name="start" type="date" required min="${today}" />`)}
        ${field('cfEnd', `<input name="end" type="date" min="${today}" />`, 'cfEndHint')}
      </div>
      ${field('cfVenue', '<input name="venue" required minlength="2" maxlength="120" />')}
      <div class="f-row">
        ${field('cfCity', '<input name="city" required minlength="2" maxlength="80" />')}
        ${field('dCountry', `<select name="country" required><option value="">${tr('cfChoose')}</option>${countries.map(([c, n]) => `<option value="${c}">${n}</option>`).join('')}</select>`)}
      </div>
      ${field('dOrganizer', '<input name="organizer" required minlength="2" maxlength="120" autocomplete="organization" />')}
      ${field('cfLevel', `<select name="level">${['all', 'beginner', 'intermediate', 'advanced'].map((l) => `<option value="${l}">${tr('lv_' + l)}</option>`).join('')}</select>`)}
      ${field('cfDesc', '<textarea name="description" rows="4" maxlength="1000"></textarea>')}
      ${field('cfUrl', '<input name="url" type="url" required maxlength="500" pattern="https?://.+" placeholder="https://" />')}
      ${field('cfImage', '<input name="image" type="file" accept="image/*" />')}
      ${field('cfEmail', '<input name="email" type="email" required maxlength="200" autocomplete="email" />', 'cfEmailHint')}
      <label class="f-hp" aria-hidden="true">Website <input name="website" tabindex="-1" autocomplete="off" /></label>
      <p class="f-error" role="alert" hidden></p>
      <div class="d__actions"><button class="btn btn--ball" type="submit">${tr('cfSend')}</button></div>
    </form>`;

  const form = root.querySelector('form');
  for (const [k, v] of Object.entries(old)) if (typeof v === 'string' && form.elements[k]) form.elements[k].value = v;
  if (oldFiles?.length) form.elements.image.files = oldFiles;
  const { start, end } = form.elements;
  start.addEventListener('change', () => (end.min = start.value || today));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type=submit]');
    const err = form.querySelector('.f-error');
    const d = Object.fromEntries(new FormData(form));
    err.hidden = true;
    btn.disabled = true;
    btn.textContent = tr('cfSending');
    try {
      const image = d.image?.size ? await shrink(d.image).catch(() => { throw new Error('image'); }) : null;
      await rpc('submit_clinic', {
        p_name: d.name, p_start: d.start, p_end: d.end || d.start, p_venue: d.venue, p_city: d.city, p_country: d.country,
        p_organizer: d.organizer, p_level: d.level, p_description: d.description, p_url: d.url, p_image: image,
        p_email: d.email, p_website: d.website,
      });
      root.innerHTML = `<div class="s__body cform__done" tabindex="-1"><h2 id="c-title">${tr('cfDone')}</h2><p class="s__lead">${tr('cfDoneText')}</p><button class="btn" type="button" data-close>${tr('close')}</button></div>`;
      root.firstElementChild.focus();
    } catch (x) {
      const key = { image: 'cfErrImage', busy: 'cfErrBusy', date_past: 'cfErrDate', date_far: 'cfErrDate' }[x.message] || (/"clinics_check"/.test(x.message) ? 'cfErrLong' : 'cfErr');
      err.textContent = tr(key);
      err.hidden = false;
      btn.disabled = false;
      btn.textContent = tr('cfSend');
    }
  });
}
