# Peak Fitness Alpin – behovsbild

Senast uppdaterad: 2026-12-10. Fullständig version med referensram och källor:
https://claude.ai/artifact/RDj1VfGQ4KRgDzzGdnst8A · UI-mockup: https://claude.ai/artifact/DHpUn4LUjB6UxbzddSEXR6

## Syfte
En modul i Peak Fitness för atleter i alpina discipliner. Den samlar dagbok, träningsplan och analys av åkarens utveckling. Målet är att det man tränar på går framåt, så att åkaren kör fortare.

Användare: åkaren, åkarens coach (klubb), fyscoach och en AI-coach som kompletterar.

## Behov
1. **Plan:** coachen lägger in planen, på samma sätt som i övriga Peak Fitness. Pass och övningar matchar fokusområdena.
2. **Dagbok:** snabb registrering med disciplin (SL, GS, SG, DH, fri åkning, teknik) och antal åk, gärna via röst. Helhetsbetyg och delbetyg ger både kvantitet och kvalitet. Variablerna för delbetygen bestäms senare.
3. **Mål:** långsiktigt mål och kortsiktigt mål för de närmaste veckorna. Fokusområden kommer från åkaren, coachen och AI:n och visas sida vid sida, med "håller med eller inte".
4. **Övningar:** kopplade till fokusområden. Coach och fyscoach lägger in övningar och AI:n föreslår kompletterande.
5. **Video:** åkaren laddar upp film (egen eller från coachen). Filmen kopplas till ett pass och ett fokusområde. Ny film på samma moment ger ny feedback.
6. **AI-coach:** analyserar åkningen och ger helhetsbetyg, fokuspunkter med sväng och tidpunkt, styrkor, poäng per delområde och övningar. Varje fokuspunkt kan markeras Stämmer, Fel eller Delvis. Förslagen stäms av med coachen. AI:n är ett stöd och har inte sista ordet. Funktionell förlaga: Alpine Mastery (alpine.masteryhub.se).

## Referensram för AI-analysen (sammanfattning)
Delområden: balans framåt/bakåt, ytterskida, kantning (lutning kontra vinkling), rotation och separation, tryck och vertikal rörelse, timing och rytm, linje och taktik, samt fartgrenar. Bygger på PSIA:s fem grunder, US Ski & Snowboards SkillsQuest, Alpine Canadas övningsbank och biomekanisk forskning (Supej, Spörri m.fl.). Huvudprincipen: minst energiförlust, alltså mer carving, mindre sladd och tidigare svängstart.

Vanlig mobilfilm räcker för ungefärliga vinklar, balans, rotation, timing och linje. Fart, krafter och verklig kantvinkel kräver sensorer.

## Byggordning (förslag)
1. AI-coach-prototyp som egen delmodul. Stillbilder tas ur filmen i webbläsaren och skickas till `/api/claude`, filmen sparas i Supabase Storage.
2. Dagbok och loggning.
3. Mål och fokusområden.
4. Plan och coachroll (delning åkare och coach).
5. Ihopkoppling och uppföljning över tid.

## Öppna frågor
- Variabler och skala för betygen per pass.
- Vilken teknikmodell som är referensram (Svenska Skidförbundets, klubbens eller den internationella).
- Åldrar och nivåer.
- Samtycke och lagring för film av minderåriga (GDPR).
- Helhetsbetyg 0–100 eller bara poäng per delområde.
- Instruktion till åkaren om filmvinkel och längd.
