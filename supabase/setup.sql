-- EuroPickle: organiser-submitted clinics, with owner approval.
-- Run once in Supabase → SQL Editor. Safe to run again (it keeps existing clinics).
--
-- Before running, store two secrets in Supabase → Integrations → Vault:
--   resend_api_key   the key from resend.com
--   owner_email      the address that receives approval mails (same as the Resend account)
-- They are never written in this file: the repository is public.
--
-- Security model: nobody can touch the table directly. The site's public key can
-- only call the four functions below. New clinics are always 'pending'; the review
-- token is only ever sent to the owner by email.

create extension if not exists pg_net;

create table if not exists public.clinics (
  id            uuid primary key default gen_random_uuid(),
  review_token  uuid not null unique default gen_random_uuid(),
  status        text not null default 'pending' check (status in ('pending', 'approved')),
  created_at    timestamptz not null default now(),
  name          text not null check (char_length(name) between 4 and 120),
  start_date    date not null,
  end_date      date not null check (end_date >= start_date and end_date <= start_date + 60),
  venue         text not null check (char_length(venue) between 2 and 120),
  city          text not null check (char_length(city) between 2 and 80),
  country       text not null check (country ~ '^[A-Z]{2}$'),
  organizer     text not null check (char_length(organizer) between 2 and 120),
  level         text not null check (level in ('all', 'beginner', 'intermediate', 'advanced')),
  description   text check (char_length(description) <= 1000),
  url           text not null check (url ~* '^https?://[^[:space:]]+$' and char_length(url) <= 500),
  image         text check (char_length(image) <= 300000 and image ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$'),
  contact_email text not null check (contact_email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' and char_length(contact_email) <= 200)
);

alter table public.clinics enable row level security;
revoke all on public.clinics from anon, authenticated;

-- 1) The form. Always creates a pending clinic.
create or replace function public.submit_clinic(
  p_name text, p_start date, p_end date, p_venue text, p_city text, p_country text,
  p_organizer text, p_level text, p_description text, p_url text, p_image text,
  p_email text, p_website text default ''
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  -- Honeypot: people never see this field, bots fill it in.
  if coalesce(p_website, '') <> '' then return; end if;

  if p_end < current_date then raise exception 'date_past'; end if;
  if p_start > current_date + 730 then raise exception 'date_far'; end if;

  -- Keep spam from flooding the owner's inbox.
  if (select count(*) from public.clinics where created_at > now() - interval '1 hour') >= 10
     or (select count(*) from public.clinics where status = 'pending') >= 50 then
    raise exception 'busy';
  end if;

  insert into public.clinics (name, start_date, end_date, venue, city, country, organizer, level, description, url, image, contact_email)
  values (trim(p_name), p_start, coalesce(p_end, p_start), trim(p_venue), trim(p_city), upper(trim(p_country)), trim(p_organizer), p_level,
          nullif(trim(p_description), ''), trim(p_url), nullif(p_image, ''), lower(trim(p_email)));
end $$;

-- 2) What the site shows: approved clinics only, never the email or the token.
create or replace function public.list_clinics()
returns table (id uuid, name text, start_date date, end_date date, venue text, city text, country text,
               organizer text, level text, description text, url text, image text)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.name, c.start_date, c.end_date, c.venue, c.city, c.country,
         c.organizer, c.level, c.description, c.url, c.image
  from public.clinics c
  where c.status = 'approved' and c.end_date >= current_date - 60
  order by c.start_date
  limit 200
$$;

-- 3) The review page (needs the token from the owner's email).
create or replace function public.get_clinic_for_review(p_token uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select to_jsonb(c) - 'review_token' from public.clinics c where c.review_token = p_token
$$;

-- 4) Approve, or reject. Rejecting deletes everything that was submitted,
--    and also works later on to take an approved clinic down again.
create or replace function public.decide_clinic(p_token uuid, p_decision text)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if p_decision = 'approve' then
    update public.clinics set status = 'approved' where review_token = p_token;
  elsif p_decision = 'reject' then
    delete from public.clinics where review_token = p_token;
  else
    raise exception 'bad_decision';
  end if;
  if not found then raise exception 'not_found'; end if;
  return p_decision;
end $$;

-- Email the owner about each new clinic. If mail fails, the clinic is still saved.
create or replace function public.notify_new_clinic()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_key text;
  v_to  text;
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key';
  select decrypted_secret into v_to  from vault.decrypted_secrets where name = 'owner_email';
  if v_key is null or v_to is null then return new; end if;

  perform net.http_post(
    url     := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
    body    := jsonb_build_object(
      'from', 'EuroPickle <onboarding@resend.dev>',
      'to', jsonb_build_array(v_to),
      'subject', 'Ny clinic til godkendelse: ' || regexp_replace(new.name, '[[:cntrl:]]', ' ', 'g'),
      'text', concat_ws(E'\n',
        new.name,
        to_char(new.start_date, 'DD.MM.YYYY') || ' - ' || to_char(new.end_date, 'DD.MM.YYYY'),
        new.venue || ', ' || new.city || ' (' || new.country || ')',
        'Arrangør: ' || new.organizer,
        '',
        'Se den, og godkend eller afvis her:',
        'https://gantzel.github.io/europickle/godkend.html#' || new.review_token)
    )
  );
  return new;
exception when others then
  raise warning 'clinic mail failed: %', sqlerrm;
  return new;
end $$;

drop trigger if exists clinics_notify on public.clinics;
create trigger clinics_notify after insert on public.clinics
  for each row execute function public.notify_new_clinic();

-- Only the four functions are callable with the public key.
revoke execute on function
  public.submit_clinic(text, date, date, text, text, text, text, text, text, text, text, text, text),
  public.list_clinics(), public.get_clinic_for_review(uuid), public.decide_clinic(uuid, text), public.notify_new_clinic()
  from public, anon, authenticated;
grant execute on function
  public.submit_clinic(text, date, date, text, text, text, text, text, text, text, text, text, text),
  public.list_clinics(), public.get_clinic_for_review(uuid), public.decide_clinic(uuid, text)
  to anon;

notify pgrst, 'reload schema';
