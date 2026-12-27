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

## Idéer för senare: utveckling över tid (2026-12-19)

### Helheten (Eriks bild)
Målet är en sammanfattning av åkarens utveckling, inte enskilda analyser. AI-coachen väger ihop:
- **Fokus och mål:** coachens input om vad åkaren ska ha fokus på, och de kortsiktiga teknikmålen.
- **Alla åk i backen man tränar i:** utvecklingen över dagar och veckor.
- **Spökåk:** jämförelser mot andra åkare, mot referensåket eller mot eget bästa åk.
- **Tid:** relativ tid och mellantider (se nedan).

Svaret ska vara: lyckas åkaren nå sina mål, hur har tekniken utvecklats, och syns det i tiden? Djupanalysen och Spökåk är byggstenar till den här helheten.

### Två nivåer av analys
- **Djupanalys (byggd):** på begäran av åkaren eller coachen. En eller några filmer, för att lyfta fram och analysera specifika moment. Coachen rättar och AI-coachen lär sig.
- **Översikt över tid (idé):** läs in många åk under flera dagar, utan att varje film visas i Peak Fitness, och följ hur åkningen utvecklas mot det åkaren tränar på (fokus och målbild).

### Dartfish som källa
- Många tränare och lag filmar och tar tid i Dartfish. Dartfish har ett REST-API för molntjänsten dartfish.tv, som kräver ett dartfish.tv-konto; detaljer får man på begäran av Dartfish.
- Mål: hämta filmer, taggar och tider per åk, koppla dem till åkaren och analysera i bakgrunden.
- Att ta reda på: vad API:et ger (filmfiler eller bara metadata, tider, mellantider, taggar), behörighet per lag och kostnad.

### Målbild och idealåk
- Åkaren har en aktuell målsättning: fokus (t.ex. tidiga knävinklar) och gärna en målbild, till exempel en referensfilm eller ett eget bästa åk.
- Analysen bedömer varje åk mot målbilden och fokus, inte bara mot en allmän teknikmodell.
- Spökåk kan visa åket mot idealåket eller åkarens eget bästa åk i samma bana.

### Hur tiden kan göras jämförbar (förslag)
Råtid säger lite när banorna skiljer sig, så tiden behöver sättas i relation till något:
1. **Procent efter referens samma dag och bana:** bästa åk i gruppen, en utsedd referensåkare eller lagkamrater. Samma princip som FIS-poäng (procent efter vinnaren).
2. **Mot sig själv samma dag:** första åket mot de senare i samma bana. Visar inlärning inom passet.
3. **Mellantider och sektioner:** var tiden vinns eller tappas, kopplat till det tekniska fokuset (t.ex. svängarna i branten).
4. **Tävlingar:** FIS- och SSF-poäng är redan jämförbara mellan banor och går att följa som trend.

### Koppling teknik och tid
- För varje åk: teknikbetyget på åkarens fokusområde och den relativa tiden.
- Visa båda över tid i samma graf: blir fokusområdet bättre, och krymper samtidigt avståndet till referensen?
- AI-coachen kan då säga till exempel: "Knävinklarna kommer tidigare i 7 av 10 åk, och du är 1,2 % närmare referensen än förra veckan."

### Modulstruktur
Peak Fitness Alpin är en egen modul (`/alpin`) med verktyg:
- **Byggda (prototyp):** Videoanalys (djupanalys med AI-coach och coachens rättelser), Tidsjämförelse (2–3 åk samma dag med mellantider) och Spökåk.
- **Kommer:** Dagbok, Mål och fokus, Plan, Utvecklingsindex.

### Utvecklingsindex (idé)
Som Progress Score i Peak Fitness (0–100), men för alpint. Förslag på delar:
- teknikbetyget på åkarens fokusområden över tid (från analyserna och coachens bedömning)
- relativ tid mot referens samma dag (procent efter), trenden
- måluppfyllelse: kortsiktiga teknikmål som coachen bedömt som uppnådda
- träningsmängd: antal pass och åk (från dagboken)
