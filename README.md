# aktier
Aktie command center – aktier.bronimo.dk (GitHub Pages, ingen build)

- `calc.js`: alle beregninger, uden DOM og netværk. `app.js`: visning og data. `store.js`: lokal kopi af data.
- `agenter.html` + `agenter.js`: egen side til papirhandel og agenter. `paper.js`: agenternes regler og regnskab. `orders.js`: grænser for rigtige ordrer.
- Papirhandelens aktier ligger i tabellen `aktie_paper_universe` (kurser og udbytter i DKK, skrevet forfra hver nat af `aktie-paper-cron`, verify_jwt=false).
- AI-agenterne (`ai` og `kritiker`) er `supabase/functions/aktie-ai-agent` (verify_jwt=false, `x-cron-secret`, nøglen `AKTIE_ANTHROPIC_API_KEY`). `engine.js` er dens regnskab og grænser. Tilstand i `aktie_ai_agent`, dagbog i `aktie_ai_log`, faste erfaringer fra solgte positioner i `aktie_ai_laering`. Jobbet `aktie-ai-agent` kalder den hvert tiende minut kl. 6-13.50 UTC tirsdag-lørdag: første kald sender en batch, de næste henter svaret. `aktiv=false` i `aktie_ai_agent` sætter en agent på pause; appen må kun ændre den kolonne.
- `placement.js` og `style.css` deles af de to sider.
- `vendor/`: supabase-js og Chart.js med fast version. Skift filnavn i `index.html` og `sw.js` ved opdatering.
- `supabase/`: edge-funktioner og migrationer. De udrulles særskilt; merge udruller kun hjemmesiden.
  `aktie-prices-cron` og `aktie-paper-cron` udrulles med verify_jwt=false, de andre med true.
- Tests: `cd tests && node --test`
- Nordnets «Resultat» står i papirets egen valuta. Brug beløbene i kroner.
