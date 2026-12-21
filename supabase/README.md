# Opsætning: "Opret din clinic"

Gøres én gang. Skriv aldrig Resend-nøglen eller din e-mail i filerne her, for repoet er offentligt.

1. **Resend (sender dig mails):** Opret en gratis konto på https://resend.com med den e-mail, der skal have besked om nye clinics. Opret en API-nøgle med adgangen "Sending access", og kopiér den. Uden eget domæne kan Resend kun sende til din egen konto-mail, og det er alt, vi har brug for.
2. **Supabase (databasen):** Opret en gratis konto på https://supabase.com og et nyt projekt. Vælg en region i EU, fx Irland (West EU).
3. **Gem de to hemmeligheder:** I Supabase under Integrations → Vault tilføjer du to secrets med præcis disse navne:
   - `resend_api_key`: nøglen fra Resend
   - `owner_email`: samme e-mail som din Resend-konto
4. **Opret databasen:** Åbn SQL Editor, indsæt hele indholdet af `setup.sql`, og tryk Run.
5. **Forbind siden:** Under Project Settings finder du projektets URL og dens "publishable key". De to er offentlige og skal stå i `public/config.js`. Brug aldrig en "secret" eller "service_role" nøgle der.

Når `config.js` er udfyldt og publiceret, kommer knappen frem på Clinics-siden.

## Godt at vide

- **Godkend eller afvis:** linket i mailen åbner en side med clinicen. Afvisning sletter alt om den. Det samme link kan senere bruges til at fjerne en godkendt clinic, så gem mailen.
- **Ingen mail?** Clinicen er gemt alligevel. Se tabellen `clinics` i Supabase; `status` kan ændres til `approved` direkte der.
- **Spam:** der er et skjult felt mod robotter og en grænse på 10 clinics i timen og 50 ventende ad gangen.

## Registration reminders (`reminders.sql`)

Readers can ask for an email when registration opens and/or 3 days before the deadline.
Run `reminders.sql` once in the SQL Editor (after `setup.sql`). It enables `pg_cron`, creates the
closed tables `reg_events` and `reminders`, and schedules three jobs (UTC): read the site's
`data/registration.json` at 06:00 and 18:00, sync it at :05, and mail due reminders every hour at :20.

- Double opt-in: the form only triggers a confirmation mail; nothing else is sent until the link is clicked.
- Mails only contain facts from `registration.json` (written by the daily scrape), never form input.
- Every mail has a one-click unsubscribe (`paamind.html#u=…`) that deletes all reminders for that address.
  Reminders are deleted when the tournament is over; unconfirmed ones after 7 days.
- The form stays hidden until `REMINDERS_LIVE = true` in `public/config.js` (`?remind=1` shows it for testing).

**Before switching it on:** Resend's test sender `onboarding@resend.dev` only delivers to the Resend
account's own address. Verify a domain at resend.com → Domains (a few DNS records), then add a Vault
secret `mail_from`, e.g. `EuroPickle <paamind@your-domain>` (ASCII local part). Resend's free plan allows 100 mails a day.
Only the `send`/`rsend` CNAMEs and the `resend._domainkey` TXT are needed; skip Resend's root MX if the domain
already receives mail elsewhere. Live since 2026-12-21 with a verified EU-region domain.
