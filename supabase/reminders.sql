-- EuroPickle: registration reminders by email.
-- Run once in Supabase → SQL Editor, after setup.sql. Safe to run again (it keeps existing reminders).
--
-- Uses the same Vault secret as the clinics: resend_api_key. Optional: mail_from, the sender
-- once a domain is verified at Resend (e.g. "EuroPickle <hej@your-domain>"). Without it mail goes
-- from onboarding@resend.dev, which Resend only delivers to the Resend account's own address.
--
-- How it works
--   1. A reader asks for a reminder on a tournament (subscribe_reminder). Nothing is sent but a
--      confirmation mail: a reminder only starts once the reader clicks the link (double opt-in).
--   2. Twice a day the database reads the site's public data/registration.json (pg_net) into
--      reg_events, so mails only ever carry facts the site already shows, never text from the form.
--   3. Every hour, confirmed reminders that are due are mailed in one batch:
--        opens   when the registration opening date has passed, or, without a date, once the
--                source reports registration as open;
--        closes  3 days before the registration deadline.
--   4. Every mail has a one-click unsubscribe link that deletes all of that address's reminders.
--      Reminders are deleted when the tournament is over; unconfirmed ones after 7 days.
--
-- Security model: as for clinics, the tables are closed; the public key can only call
-- subscribe_reminder, confirm_reminder and unsubscribe_reminder.

create extension if not exists pg_net;
create extension if not exists pg_cron;

create table if not exists public.reg_events (
  id               text primary key,
  name             text not null,
  url              text not null,
  start_date       date not null,
  end_date         date not null,
  opens            timestamptz,
  closes           timestamptz,
  closes_has_time  boolean not null default false,
  status           text,
  updated_at       timestamptz not null default now()
);

create table if not exists public.reminders (
  id               uuid primary key default gen_random_uuid(),
  token            uuid not null unique default gen_random_uuid(),
  email            text not null check (email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' and char_length(email) <= 200),
  event_id         text not null,
  lang             text not null default 'en' check (lang in ('da', 'en')),
  want_opens       boolean not null default false,
  want_closes      boolean not null default false,
  created_at       timestamptz not null default now(),
  confirm_sent_at  timestamptz,
  confirmed_at     timestamptz,
  opens_sent_at    timestamptz,
  closes_sent_at   timestamptz,
  unique (email, event_id)
);
create index if not exists reminders_email on public.reminders (email);

create table if not exists public.reg_fetches (
  request_id  bigint primary key,
  created_at  timestamptz not null default now()
);

alter table public.reg_events enable row level security;
alter table public.reminders enable row level security;
alter table public.reg_fetches enable row level security;
revoke all on public.reg_events, public.reminders, public.reg_fetches from anon, authenticated;

-- ---------- helpers (not callable from the site) ----------

create or replace function public.rem_clean(s text)
returns text language sql immutable set search_path = ''
as $$ select left(regexp_replace(coalesce(s, ''), '[[:cntrl:]]+', ' ', 'g'), 200) $$;

create or replace function public.rem_when(ts timestamptz, with_time boolean, lang text)
returns text language sql stable set search_path = ''
as $$
  select case
    when ts is null then null
    when lang = 'da' then to_char(ts at time zone 'Europe/Copenhagen', 'FMDD.MM.YYYY')
      || case when with_time then ' kl. ' || to_char(ts at time zone 'Europe/Copenhagen', 'HH24:MI') || ' (dansk tid)' else '' end
    else to_char(ts at time zone 'Europe/Copenhagen', 'FMDD Mon YYYY')
      || case when with_time then ', ' || to_char(ts at time zone 'Europe/Copenhagen', 'HH24:MI') || ' (Central European Time)' else '' end
  end
$$;

create or replace function public.rem_dates(e public.reg_events, lang text)
returns text language sql stable set search_path = ''
as $$
  select case when e.start_date = e.end_date then public.rem_when(e.start_date::timestamptz, false, lang)
              else public.rem_when(e.start_date::timestamptz, false, lang) || ' – ' || public.rem_when(e.end_date::timestamptz, false, lang) end
$$;

create or replace function public.rem_from()
returns text language sql stable security definer set search_path = ''
as $$
  select coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'mail_from'), 'EuroPickle <onboarding@resend.dev>')
$$;

/** One mail as Resend wants it, with a one-click unsubscribe header. */
create or replace function public.rem_message(p_to text, p_subject text, p_text text, p_token uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'from', public.rem_from(),
    'to', jsonb_build_array(p_to),
    'subject', public.rem_clean(p_subject),
    'text', p_text,
    'headers', jsonb_build_object('List-Unsubscribe', '<https://gantzel.github.io/europickle/paamind.html#u=' || p_token || '>'))
$$;

/** Send a list of mails in one request (Resend's batch endpoint takes up to 100). */
create or replace function public.rem_send(p_mails jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_key text;
begin
  if p_mails is null or jsonb_array_length(p_mails) = 0 then return; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key';
  if v_key is null then raise warning 'reminders: no resend_api_key'; return; end if;
  perform net.http_post(
    url     := 'https://api.resend.com/emails/batch',
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
    body    := p_mails,
    timeout_milliseconds := 20000);
end $$;

create or replace function public.rem_confirm_mail(r public.reminders, e public.reg_events)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select public.rem_message(r.email,
    case when r.lang = 'da' then 'Bekræft din påmindelse: ' else 'Confirm your reminder: ' end || e.name,
    case when r.lang = 'da' then concat_ws(E'\n',
      'Hej!', '',
      'Du har bedt EuroPickle om at minde dig om ' || public.rem_clean(e.name) || ' (' || public.rem_dates(e, 'da') || '):',
      case when r.want_opens then '- når tilmeldingen åbner' || coalesce(' (' || public.rem_when(e.opens, false, 'da') || ')', '') end,
      case when r.want_closes then '- 3 dage før tilmeldingsfristen (' || public.rem_when(e.closes, e.closes_has_time, 'da') || ')' end,
      '', 'Bekræft her:', 'https://gantzel.github.io/europickle/paamind.html#c=' || r.token, '',
      'Har du ikke bedt om det, så ignorér bare denne mail. Du hører ikke mere fra os.')
    else concat_ws(E'\n',
      'Hi!', '',
      'You asked EuroPickle to remind you about ' || public.rem_clean(e.name) || ' (' || public.rem_dates(e, 'en') || '):',
      case when r.want_opens then '- when registration opens' || coalesce(' (' || public.rem_when(e.opens, false, 'en') || ')', '') end,
      case when r.want_closes then '- 3 days before the registration deadline (' || public.rem_when(e.closes, e.closes_has_time, 'en') || ')' end,
      '', 'Confirm here:', 'https://gantzel.github.io/europickle/paamind.html#c=' || r.token, '',
      'If you didn''t ask for this, just ignore this email. You won''t hear from us again.')
    end, r.token)
$$;

-- ---------- what the site can call ----------

-- Ask for a reminder. Always answers 'ok' (never tells whether an address is already signed up).
create or replace function public.subscribe_reminder(
  p_email text, p_event_id text, p_opens boolean, p_closes boolean, p_lang text default 'en', p_website text default ''
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_lang  text := case when p_lang = 'da' then 'da' else 'en' end;
  e public.reg_events;
  r public.reminders;
  v_opens boolean;
  v_closes boolean;
begin
  if coalesce(p_website, '') <> '' then return 'ok'; end if; -- honeypot
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or char_length(v_email) > 200 then raise exception 'bad_email'; end if;

  select * into e from public.reg_events where id = p_event_id and end_date >= current_date;
  if not found then raise exception 'unknown_event'; end if;
  v_opens  := coalesce(p_opens, false) and ((e.opens is not null and e.opens > now()) or (e.opens is null and e.status = 'upcoming'));
  v_closes := coalesce(p_closes, false) and e.closes is not null and e.closes > now();
  if not (v_opens or v_closes) then raise exception 'nothing_to_remind'; end if;

  -- Keep the confirmation mails from being used to flood someone.
  if (select count(*) from public.reminders where created_at > now() - interval '1 hour') >= 60
     or (select count(*) from public.reminders where email = v_email and confirmed_at is null and created_at > now() - interval '1 day') >= 5 then
    raise exception 'busy';
  end if;

  insert into public.reminders (email, event_id, lang, want_opens, want_closes)
  values (v_email, e.id, v_lang, v_opens, v_closes)
  on conflict (email, event_id) do update
    set want_opens = excluded.want_opens, want_closes = excluded.want_closes, lang = excluded.lang
  returning * into r;

  -- A new or still unconfirmed reminder gets the confirmation link (at most every 10 minutes).
  if r.confirmed_at is null and (r.confirm_sent_at is null or r.confirm_sent_at < now() - interval '10 minutes') then
    perform public.rem_send(jsonb_build_array(public.rem_confirm_mail(r, e)));
    update public.reminders set confirm_sent_at = now() where id = r.id;
  end if;
  return 'ok';
end $$;

-- The link in the confirmation mail.
create or replace function public.confirm_reminder(p_token uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v jsonb;
begin
  update public.reminders set confirmed_at = coalesce(confirmed_at, now()) where token = p_token;
  if not found then return null; end if;
  select jsonb_build_object('name', e.name, 'url', e.url, 'start', e.start_date, 'end', e.end_date,
                            'opens', r.want_opens, 'closes', r.want_closes, 'lang', r.lang)
    into v
    from public.reminders r join public.reg_events e on e.id = r.event_id
   where r.token = p_token;
  return v;
end $$;

-- The link in every mail: deletes every reminder for that address.
create or replace function public.unsubscribe_reminder(p_token uuid)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare v_email text; n integer;
begin
  select email into v_email from public.reminders where token = p_token;
  if v_email is null then return 0; end if;
  delete from public.reminders where email = v_email;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- the scheduled jobs ----------

-- 1) Ask for the site's registration dates (pg_net answers asynchronously).
create or replace function public.reg_fetch()
returns void language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.reg_fetches (request_id)
  select net.http_get('https://gantzel.github.io/europickle/data/registration.json', timeout_milliseconds := 30000);
  delete from public.reg_fetches where created_at < now() - interval '2 days';
end $$;

-- 2) Read the latest answer into reg_events, then send what is due.
create or replace function public.reg_sync()
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_body jsonb;
  n integer := 0;
begin
  select content::jsonb into v_body
    from net._http_response h join public.reg_fetches f on f.request_id = h.id
   where h.status_code = 200
   order by f.created_at desc limit 1;
  if v_body is not null and jsonb_typeof(v_body -> 'events') = 'array' then
    insert into public.reg_events as t (id, name, url, start_date, end_date, opens, closes, closes_has_time, status, updated_at)
    select x ->> 'id', left(x ->> 'name', 200), left(x ->> 'url', 500), (x ->> 'start')::date, (x ->> 'end')::date,
           (x ->> 'opens')::timestamptz, (x ->> 'closes')::timestamptz, coalesce((x ->> 'closesHasTime')::boolean, false), x ->> 'status', now()
      from jsonb_array_elements(v_body -> 'events') x
     where x ->> 'url' ~* '^https?://'
    on conflict (id) do update set name = excluded.name, url = excluded.url, start_date = excluded.start_date, end_date = excluded.end_date,
      opens = excluded.opens, closes = excluded.closes, closes_has_time = excluded.closes_has_time, status = excluded.status, updated_at = now();
    get diagnostics n = row_count;
  end if;
  delete from public.reg_events where end_date < current_date - 1;
  perform public.process_reminders();
  return n;
end $$;

-- 3) Mail the confirmed reminders that are due, in one batch; tidy up.
create or replace function public.process_reminders()
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  rec record;
  mails jsonb := '[]'::jsonb;
  ids_opens uuid[] := '{}';
  ids_closes uuid[] := '{}';
begin
  delete from public.reminders r where r.confirmed_at is null and r.created_at < now() - interval '7 days';
  delete from public.reminders r where not exists (select 1 from public.reg_events e where e.id = r.event_id and e.end_date >= current_date);

  for rec in
    select r, e,
           (r.want_opens and r.opens_sent_at is null and (e.closes is null or e.closes > now())
             and case when e.opens is not null then e.opens <= now() else e.status = 'open' end) as due_opens,
           (r.want_closes and r.closes_sent_at is null and e.closes > now() and e.closes <= now() + interval '3 days') as due_closes
      from public.reminders r join public.reg_events e on e.id = r.event_id
     where r.confirmed_at is not null
     limit 400
  loop
    exit when jsonb_array_length(mails) >= 90; -- the rest go next hour (Resend batch and daily limits)
    if (rec).due_opens then
      mails := mails || jsonb_build_array(public.rem_message((rec.r).email,
        case when (rec.r).lang = 'da' then 'Tilmeldingen er åben: ' else 'Registration is open: ' end || (rec.e).name,
        case when (rec.r).lang = 'da' then concat_ws(E'\n',
          'Tilmeldingen til ' || public.rem_clean((rec.e).name) || ' (' || public.rem_dates(rec.e, 'da') || ') er åben.', '',
          'Tilmeld dig her:', (rec.e).url,
          case when (rec.e).closes is not null then E'\nTilmeldingsfrist: ' || public.rem_when((rec.e).closes, (rec.e).closes_has_time, 'da') end,
          '', '—', 'Sendt fra EuroPickle, fordi du bad om det. Afmeld alle påmindelser:', 'https://gantzel.github.io/europickle/paamind.html#u=' || (rec.r).token)
        else concat_ws(E'\n',
          'Registration for ' || public.rem_clean((rec.e).name) || ' (' || public.rem_dates(rec.e, 'en') || ') is open.', '',
          'Sign up here:', (rec.e).url,
          case when (rec.e).closes is not null then E'\nRegistration deadline: ' || public.rem_when((rec.e).closes, (rec.e).closes_has_time, 'en') end,
          '', '—', 'Sent by EuroPickle because you asked. Unsubscribe from all reminders:', 'https://gantzel.github.io/europickle/paamind.html#u=' || (rec.r).token)
        end, (rec.r).token));
      ids_opens := ids_opens || (rec.r).id;
    end if;
    if (rec).due_closes then
      mails := mails || jsonb_build_array(public.rem_message((rec.r).email,
        case when (rec.r).lang = 'da' then 'Tilmeldingsfristen nærmer sig: ' else 'Registration closes soon: ' end || (rec.e).name,
        case when (rec.r).lang = 'da' then concat_ws(E'\n',
          'Tilmeldingen til ' || public.rem_clean((rec.e).name) || ' (' || public.rem_dates(rec.e, 'da') || ') lukker ' || public.rem_when((rec.e).closes, (rec.e).closes_has_time, 'da') || '.', '',
          'Tilmeld dig her:', (rec.e).url,
          '', '—', 'Sendt fra EuroPickle, fordi du bad om det. Afmeld alle påmindelser:', 'https://gantzel.github.io/europickle/paamind.html#u=' || (rec.r).token)
        else concat_ws(E'\n',
          'Registration for ' || public.rem_clean((rec.e).name) || ' (' || public.rem_dates(rec.e, 'en') || ') closes ' || public.rem_when((rec.e).closes, (rec.e).closes_has_time, 'en') || '.', '',
          'Sign up here:', (rec.e).url,
          '', '—', 'Sent by EuroPickle because you asked. Unsubscribe from all reminders:', 'https://gantzel.github.io/europickle/paamind.html#u=' || (rec.r).token)
        end, (rec.r).token));
      ids_closes := ids_closes || (rec.r).id;
    end if;
  end loop;

  perform public.rem_send(mails);
  update public.reminders set opens_sent_at = now() where id = any(ids_opens);
  update public.reminders set closes_sent_at = now() where id = any(ids_closes);
  return jsonb_array_length(mails);
end $$;

-- Schedules (UTC). The site's data is rebuilt around 05:20.
select cron.unschedule(jobid) from cron.job where jobname in ('europickle-reg-fetch', 'europickle-reg-sync', 'europickle-reminders');
select cron.schedule('europickle-reg-fetch', '0 6,18 * * *', $$select public.reg_fetch()$$);
select cron.schedule('europickle-reg-sync', '5 6,18 * * *', $$select public.reg_sync()$$);
select cron.schedule('europickle-reminders', '20 * * * *', $$select public.process_reminders()$$);

-- Only the three site functions are callable with the public key.
revoke execute on function
  public.subscribe_reminder(text, text, boolean, boolean, text, text), public.confirm_reminder(uuid), public.unsubscribe_reminder(uuid),
  public.rem_clean(text), public.rem_when(timestamptz, boolean, text), public.rem_dates(public.reg_events, text), public.rem_from(),
  public.rem_message(text, text, text, uuid), public.rem_send(jsonb), public.rem_confirm_mail(public.reminders, public.reg_events),
  public.reg_fetch(), public.reg_sync(), public.process_reminders()
  from public, anon, authenticated;
grant execute on function
  public.subscribe_reminder(text, text, boolean, boolean, text, text), public.confirm_reminder(uuid), public.unsubscribe_reminder(uuid)
  to anon;

notify pgrst, 'reload schema';
