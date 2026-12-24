# aktier
Aktie command center – aktier.bronimo.dk (GitHub Pages, ingen build)

- `calc.js`: alle beregninger, uden DOM og netværk. `app.js`: visning og data. `store.js`: lokal kopi af data.
- `agenter.html` + `agenter.js`: egen side til papirhandel og agenter. `paper.js`: agenternes regler og regnskab. `orders.js`: grænser for rigtige ordrer.
- Lukkekursen for dagen før er ofte tom hos Yahoo om morgenen. `aktie-paper-cron/bars.js` udfylder den fra seneste kurs, og en ny dag tæller først, når mindst halvdelen af aktielisten har kurser (`ready`/`paperReady`).
- `exam.js`: faste krav til agenterne (siden Eksamen, `#exam`), kun på kurser fra live-datoen. Tabellen `aktie_forsoeg` er loggen over alle forsøg. Appen kan kun tilføje. Ændres en regel, så tilføj en række med `nulstiller=true`, så eksamen begynder forfra.
- Agentsidens faner: Overblik (`#paper`), én side pr. agent (`#agent/<navn>`), Handler (`#trades`), Råd (`#advice`) og Indstillinger (`#rules`). Eksamen (`#exam`) ligger under Agenter. Alle agenter starter på live-datoen med startkapitalen og ingen aktier (`paperLive`). Afprøvningen på gamle kurser er et helt adskilt forløb, der slutter dagen før (`paperTrial`).
- Papirhandelens aktier ligger i tabellen `aktie_paper_universe` (kurser og udbytter i DKK, skrevet forfra hver nat af `aktie-paper-cron`, verify_jwt=false).
  Kolonnen `regnskab` er næste regnskabsdato fra Yahoo.
- `aktie_paper_log` gemmer regelagenternes handler dag for dag fra live-start. Appen kan kun tilføje. Hæv `PAPER_VERSION` i `paper.js`, når en regel ændres.
- `aktie_ai_grundlag` gemmer, hvad AI-agenterne fik at se, søgte på, læste, svarede og brugte.
- `aktie_ai_agent.model` vælges på siden. En ny model skal ind i `PRICE` (engine.js), `AI_MODELS` (agenter.js) og tabellens check.
- AI-agenterne (`ai` og `kritiker`) er `supabase/functions/aktie-ai-agent` (verify_jwt=false, `x-cron-secret`, nøglen `AKTIE_ANTHROPIC_API_KEY`). `engine.js` er dens regnskab og grænser. Tilstand i `aktie_ai_agent`, dagbog i `aktie_ai_log`, faste erfaringer fra solgte positioner i `aktie_ai_laering`. Jobbet `aktie-ai-agent` kalder den hvert tiende minut kl. 6-13.50 UTC tirsdag-lørdag: første kald sender en batch, de næste henter svaret. `aktiv=false` i `aktie_ai_agent` sætter en agent på pause; appen må kun ændre den og `model`.
- Forsiden (`renderOverblik`): nøgletal, det vigtigste fra handlingsplanen, største positioner, konti mod verdensindekset og udvikling. Periodeknapperne styrer den samme vælger som øverst.
- «Inden nytår» (`renderYearEnd`) vises øverst på forsiden i november og december. Punkterne kommer fra `actionItems` (feltet `due`) og fjernes fra «Kræver opmærksomhed». Fristerne står i `YEAR_END` i `calc.js` og skal slås op hvert år.
- `calc.js`, `placement.js` og `style.css` deles af de to sider.
- `look.css`: det løftede udseende (hovedtal, nøgletalsstribe, agentmærker og foldbare rækker). Indlæses efter `style.css`, foreløbig kun på agentsiden. Handler, ordrer og positioner tegnes alle af `line()` i `agenter.js`.
- `vendor/`: supabase-js og Chart.js med fast version. Skift filnavn i `index.html` og `sw.js` ved opdatering.
- `supabase/`: edge-funktioner og migrationer. De udrulles særskilt; merge udruller kun hjemmesiden.
  `aktie-prices-cron`, `aktie-paper-cron` og `aktie-papirer` udrulles med verify_jwt=false, de andre med true.
- Efter en import (`afterImport` i `app.js`) henter appen selv kurser, slår nye papirer op, tjekker for fejl og laver en ny AI-analyse. Analysen springes over, hvis filen ikke gav nye transaktioner. `importtjek.js` er reglerne for fejl (minus på kontoen, overførsel uden modpost, salg uden køb, manglende kurs eller skattekategori).
- `supabase/functions/aktie-papirer` udfylder tomme felter på nye papirer: `abis.js` slår skattekategorien op i Skats egen Excel-liste (årets ark på skat.dk), AI med websøgning finder resten, og `rens.js` kontrollerer svaret. `{"dry":true}` viser svaret uden at gemme.
- Tests: `cd tests && node --test`
- Nordnets «Resultat» står i papirets egen valuta. Brug beløbene i kroner.
