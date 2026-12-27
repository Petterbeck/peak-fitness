# Peak Fitness — Setup & Konfiguration

Senast uppdaterad: 2026-09-14

## Översikt

Personlig träningsapp byggd som inlärningsprojekt. Plain HTML/JS, mobile-first, svenska.

- **Live URL:** https://peak-fitness-psi.vercel.app
- **GitHub-repo:** https://github.com/Petterbeck/peak-fitness (privat)
- **Hosting:** Vercel Hobby (auto-deploy från `main`, ~30 sek)
- **Databas + Auth:** Supabase (nya projektet i "Petterbeck"-org)

## Supabase

**Projekt-ID:** `nabylfjkuxoucliedhmz` (organisation: "Petterbeck", personal)

Detta är det NYA projektet (skapat 2026-09). Gamla `xywrlqqvdptafunsqebi` raderades av Supabase efter 90 dagars inaktivitet — hela databasen försvann, användarnas data räddades från lokala backup-filer och localStorage.

**Konfiguration finns i:**
- `supabase-config.js` — publik URL + anon key (OK att committa)
- Vercel env vars: `SUPABASE_SERVICE_ROLE_KEY` (hemlig, används av serverless functions)
- Alla `api/strava/*.js` + `api/claude.js` har hardcoded URL + anon key (inte optimalt men fungerar)

**Site URL i Supabase:** `https://peak-fitness-psi.vercel.app` (måste vara Vercel-URL, inte Netlify)

**Redirect URLs:**
- `https://peak-fitness-psi.vercel.app/**`
- `https://*.vercel.app/**`
- `http://localhost:8000/**`

**Tabeller (alla med RLS):** profiles, exercises, pass_types, planned_workouts, workout_history, training_forms, user_goals, routines, routine_logs, sleep_logs, nutrition_logs, strava_tokens, data_snapshots, shares.

**Vid schemaändringar:** kör `supabase-migrations.sql` i SQL-editorn i Supabase Dashboard INNAN test — annars sync-fel. Filen är idempotent.

## Auth-flöde

**Metod:** OTP-kod via e-post (inte magic link).

**Varför inte magic link?** Öppnas i webbläsare istället för PWA:n, så session delas inte till installerad app. OTP fungerar oavsett vilken enhet/app som öppnar mailet.

**Kodlängd:** Supabase-projekt skapade efter mitten av 2025 använder 8-siffriga koder som default (tidigare 6). Appen accepterar båda: regex `/^\d{6,8}$/` i `verifyOtpCode()`, `maxlength=8` på input, auto-verify vid både 6 och 8 siffror.

**Signup:** Öppen — vem som helst som anger email + verifierar OTP skapar automatiskt ett konto. Barnen loggar in med sina egna emails, får eget konto, kan sen återställa från backup-fil.

**"Confirm email"-setting i Supabase:** AV. Om den är PÅ skickar Supabase confirm-länk istället för OTP-kod.

## SMTP (mailutskick av OTP)

**Tjänst:** Brevo (fd Sendinblue), Free 300 mail/dag.

**Konfigurerad i:** Supabase Dashboard → Authentication → Emails → Custom SMTP

| Fält | Värde |
|------|-------|
| Host | `smtp-relay.brevo.com` |
| Port | `587` |
| Username | Brevos genererade `bXXXXXX@smtp-brevo.com` (INTE gmail) |
| Password | Brevo SMTP-nyckel (från Brevo → SMTP & API) |
| Sender email | `erikaxelpettersson@gmail.com` (Verified sender i Brevo) |
| Sender name | `Peak Fitness` |

**Varför inte Resend eller SendGrid?**
- **Resend:** Free-tier sandbox — kan bara skicka till kontoägarens egen email (erik@rentr.se). För restriktivt.
- **SendGrid:** Fri 60-dagars trial gick ut → "Maximum credits exceeded" trots att free-tier borde ge 100/dag. Kräver kortuppgifter för att låsa upp.
- **Brevo:** Free 300/dag, inget kort, inga trial-låsningar. Det som råkar fungera pragmatiskt.

**Domain-autentisering:** Ej gjort. `erikaxelpettersson@gmail.com` är verifierad som Single Sender i Brevo men gmail-domänen är inte DKIM/SPF-autentiserad via Brevo. Konsekvens: första OTP-mailet till en ny mottagare kan hamna i skräpposten → markera "inte skräppost" en gång, sen ok.

**Om spam-problem blir tjatiga senare:** verifiera egen domän i Brevo (kräver 3 DNS-poster hos domänleverantör, ~10 min).

**Email-template:** `Authentication → Emails → Magic link or OTP`. Body ska innehålla `{{ .Token }}`-placeholder. Templatet finns redigerat med Peak Fitness-branding.

## Datasäkerhet & backups

Efter att gamla Supabase-projektet försvann byggdes flera skydd:

1. **`syncToCloud()` raderar INTE längre cloud-rows vid lokala luckor.** Den gamla `deleteCloudOrphans`-koden flyttades till en separat "Städa moln"-knapp med bekräftelse-modal i Profil. Detta var orsaken till förlorade juli-pass tidigare.

2. **`data_snapshots`-tabellen** — `maybeCreateDailySnapshot()` sparar en full snapshot en gång/dag, `data_snapshots` behåller rullande 7 dagar. Kan återställas från Profil → Säkerhetskopia → Molnbackups.

3. **Lokal auto-backup** — sparas i localStorage-nyckeln `peak_autobackup`. Återställs från Profil → Säkerhetskopia → "Återställ senaste auto-backup (lokal)".

4. **Manuell export** — Profil → Säkerhetskopia → **Exportera data** genererar `peak-fitness-backup-YYYY-MM-DD.json`. Rekommendation: gör en manuell backup då och då och spara utanför enheten.

## PWA-installation

Login-sidan har en "Installera app"-knapp:

- **Android/Chrome:** använder `beforeinstallprompt`-eventet, en klick installerar direkt.
- **iOS Safari:** öppnar `#m-ios-install`-modal med grafisk guide (Dela-ikonen → "Lägg till på hemskärmen"). Modal har `z-index:200` för att ligga över auth-overlay.

**Detektion:** `isIosPlatform()`, `isPwaStandalone()`, `updatePwaButtonVisibility()`.

**Session-persistens i PWA:** Supabase-clientens `persistSession: true` gör att sessionen sparas i localStorage och överlever appstart. Vid utgången token → OTP igen.

## Vercel

**Projekt:** `peak-fitness-psi` (Vercel Hobby-plan)

**Env vars som måste finnas:**
- `SUPABASE_SERVICE_ROLE_KEY` — hemlig, används av API-functions för att bypassa RLS
- `ANTHROPIC_API_KEY` — för `/api/claude`
- `STRAVA_CLIENT_ID` + `STRAVA_CLIENT_SECRET` — för Strava OAuth

**AI-modell:** `claude-opus-5-5` (default i `api/claude.js`), effort `low`. Modellen tänker alltid — `max_tokens` inkluderar tänkandet, och svaret kan innehålla `thinking`-block före texten (frontend plockar bara `text`-block). Server-side fallback (`fallbacks: "default"`) är på om säkerhetsfiltret nekar ett anrop.

**Function timeouts** (i `vercel.json`):
- `/api/claude.js` — 60 sek (multimodal AI-anrop)
- `/api/transcribe.js` — 30 sek
- `/api/strava/*` — 10-20 sek

## Strava-integration

`/api/strava/connect` startar OAuth, `/api/strava/callback` sparar tokens i `strava_tokens`-tabellen (via service_role). `/api/strava/activities` + `/api/strava/import` refreshar tokens automatiskt.

**OBS 2026-09-14:** Strava-tokens försvann med gamla Supabase-projektet. Måste återkopplas i appen (Profil eller Träningsflik → "Logga in med Strava").

## Vanliga fel & fix

**"Fel: Error sending magic link email" (HTTP 500):**
- Kolla Supabase Auth-logs (`Logs → Auth logs`). Sök efter `error:`-fält i JSON:en.
- Vanliga orsaker: fel SMTP-nyckel, fel Username (måste vara Brevos `bXXXX@smtp-brevo.com`), Brevo-konto ej verifierat.

**Inloggning fungerar men data saknas:**
- Kolla Supabase Dashboard → Table Editor. Om tabellerna finns men är tomma → återställ från backup-fil.
- Om användaren har gammalt localStorage men nya Supabase → klicka "Synka till molnet" (INTE tvärtom!).

**PWA visar gammal version efter deploy:**
- Appen har ingen service worker, men en installerad PWA laddas sällan om — den väcks bara från bakgrunden.
- **Auto-uppdatering:** appen frågar `/api/version` (commit-SHA för aktuell Vercel-deploy) vid start, när den kommer tillbaka i förgrunden och var 15:e minut. Ny version + appen just återupptagen + inget pass pågår → laddar om direkt. Annars visas en "Uppdatera"-banner.
- `index.html` serveras med `Cache-Control: no-cache` (se `vercel.json`) så att en omladdning alltid hämtar senaste versionen.
- Fungerar ändå inte: stäng PWA:n helt och öppna igen, eller hard-reload i browser (Ctrl+Shift+R).

**Migrera till nytt Supabase-projekt (om det behövs igen):**
1. Skapa nytt projekt
2. Kör `supabase-migrations.sql` i SQL-editorn
3. Uppdatera URL + anon key i `supabase-config.js`, alla `api/strava/*.js`, `api/claude.js`
4. Uppdatera Vercel env vars: `SUPABASE_SERVICE_ROLE_KEY` (nytt värde)
5. Konfigurera Custom SMTP + email-templates
6. Återställ användarna via `Återställ från fil` i appen

## AI-coach Alpin (prototyp)

- **Sida:** `/alpin-ai` (`alpin-ai.html`), länkad från Coach-fliken. Fristående sida som delar inloggning med appen.
- **Flöde:** webbläsaren plockar ut 6–20 stillbilder ur filmen (max 90 s, 960 px, JPEG) och skickar bara bilderna till `/api/alpin-analys`. Filmen lämnar inte telefonen.
- **Server:** `api/alpin-analys.js` kontrollerar Supabase-JWT, bygger prompten från kunskapsbanken i `api/_alpin-kunskap.js` och anropar `claude-opus-5-5` med strukturerad JSON (`output_config.format`). Timeout 60 s (`vercel.json`).
- **Lagring:** analyser sparas i `localStorage` (`peak_alpin_analyser`) och i Supabase-tabellen `alpin_analyser` (kod för delning). Kräver att `docs/alpin/supabase-alpin.sql` (även avsnitt 15 i `supabase-migrations.sql`) har körts; utan den fungerar allt utom delning och rättelser i molnet.
- **Läsvy:** överst "Det viktigaste" (`huvudbudskap`, fokuspunkternas rubrik och cue, en övning). Resten fälls ut med "Visa hela analysen".
- **Rättelser (lär AI-coachen):** åkare och coach bedömer varje fokuspunkt (Stämmer/Delvis/Fel), skriver om den med egna ord, sätter fokus framåt och moment, lägger till ord i en ordlista och kommenterar. Allt går att skriva eller prata in (mikrofonknapp, `/api/transcribe`). Sparas via `alpin_spara_rattelse` i `alpin_rattelser`, en rad per analys och person.
- **Delning:** "Dela med coach" skickar en länk `/alpin-ai?a=KOD`. Coachen loggar in med sitt eget Peak Fitness-konto, ser analysen och rättar som coach. Åkaren ser coachens rättelse när länken öppnas igen.
- **Inlärning:** vid varje ny analys hämtar `api/alpin-analys.js` åkarens 15 senaste rättelser (`alpin_coachkontext`) och skickar med dem. Coachens fokus, ordlista och omskrivningar följs enligt avsnittet "Coachens rättelser" i `api/_alpin-kunskap.js`. Coachens senaste fokus fylls också i formuläret. Modellen tränas inte om; rättelserna följer med i varje anrop.
- **Kunskapsbank:** `docs/alpin/AI-KUNSKAPSBANK.md` är källan; håll `api/_alpin-kunskap.js` i takt med den.

## Spökåk Alpin (prototyp)

- **Sida:** `/alpin-ghost` (`alpin-ghost.html` + `alpin-ghost-worker.js`), länkad från Coach-fliken och AI-coachen. Kräver ingen inloggning eller server: allt räknas i webbläsaren.
- **Flöde:** välj åk A (huvudåk, dess kameravy används) och åk B (spöke). Synka (automatiskt eller för hand), välj avsnitt, skapa. Resultatet spelas upp bild för bild med slow motion och kan sparas som video (MediaRecorder).
- **Teknik:** OpenCV.js 4.10 (`@techstark/opencv-js` från jsDelivr, cirka 10 MB, laddas i en web worker). För varje bildpar: AKAZE-punkter, matchning och RANSAC-homografi från B till A, kedjad med A- och B-rörelsen från föregående bild när direkt matchning misslyckas. Spöket är de pixlar där vriden B-bild är tydligt mörkare än A (åkaren mot snö).
- **Automatisk synk:** jämför kameravyerna (A var 1,5 s, B var 0,5 s) och väljer förskjutningen där vyerna liknar varandra mest. Det ger ungefär samma position i banan, inte exakt samma tid efter start, så för en exakt tidsjämförelse ställer man båda på startgrinden.
- **Kända begränsningar:** stillastående personer i B kan synas som spöken; vida vyer med lite struktur (övre delen av backen) matchar sämre; filmerna bör tas från ungefär samma plats.

## Tidsjämförelse Alpin (prototyp)

- **Sida:** `/alpin-tid` (`alpin-tid.html`). Startsidan för modulen är `/alpin` (`alpin.html`), länkad från Coach-fliken.
- **Flöde:** 2–3 filmer från samma plats. Startpunkt, mellantider och mål markeras för hand i åk 1 och sedan samma portar i övriga åk (filmen hoppar till en uppskattad plats). Bildtakten mäts när filmen laddas, så "±1 bild" stegar rätt.
- **Tabell:** tid per sektion, bäst och sämst markerade, totalt och officiell tid om den har angetts.
- **AI:** de två sektioner där skillnaden är störst skickas till `/api/alpin-analys` med `mode: 'tid'`: 4 bilder från det snabbaste och 4 från det långsammaste åket per sektion, plus alla tider. Servern använder `TID_PROMPT` och `TID_SCHEMA` i `api/_alpin-kunskap.js` och tar med coachens rättelser.

## Git-flow

Erik är på Petterbeck-konto (Windows Credential Manager cachar det).

```bash
git add <file>
git commit -m "..."
git push
```

→ Vercel deployar från `main` inom ~30 sek → hård-refresha appen.

## Två världar: Fys och Alpin

Appen har en växel högst upp, **Fys | Alpin**. Appen minns vilken del du var i senast.

- **Fys:** som tidigare, med Hem, Planera, Min logg och Coach. Hem har ett kort som visar den alpina formen.
- **Alpin:** Hem, Plan, Logga, Verktyg och Coach.
  - **Hem:** utvecklingsindex från videoanalyserna, totalt och per område, coachens fokus, nästa skiddag och senaste skiddagen.
  - **Plan:** planerade skiddagar, och fyspass från Fys-planen i orange.
  - **Logga:** en skiddag med datum, disciplin, backe, antal åk, känsla, fokus och anteckning. Analyser som görs från dagen kopplas till den, eftersom `/alpin-ai?dag=YYYY-MM-DD` sparar `info.dag`.
  - **Verktyg:** Videoanalys, Tidsjämförelse och Spökåk.
- **Coach:** samma AI-coach i båda delarna. Den får alpin kontext, det vill säga index, fokus och senaste skiddagar.

`/alpin` skickar vidare till `/#alpin-verktyg`. Verktygens knapp "‹ Alpin" leder tillbaka in i appen, eller till skiddagen när sidan öppnades från en dag.

**Databas:** kör `docs/alpin/supabase-alpin-dagar.sql` (avsnitt 16 i `supabase-migrations.sql`). Utan den sparas skiddagarna bara i telefonen och skickas upp när tabellen finns.
