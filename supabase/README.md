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
