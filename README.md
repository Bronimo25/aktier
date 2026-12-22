# aktier
Aktie command center – aktier.bronimo.dk (GitHub Pages, ingen build)

- `calc.js`: alle beregninger, uden DOM og netværk. `app.js`: visning og data. `store.js`: lokal kopi af data.
- `vendor/`: supabase-js og Chart.js med fast version. Skift filnavn i `index.html` og `sw.js` ved opdatering.
- `supabase/`: edge-funktioner og migrationer. De udrulles særskilt; merge udruller kun hjemmesiden.
  `aktie-prices-cron` udrulles med verify_jwt=false, de andre med true.
- Tests: `cd tests && node --test`
- Nordnets «Resultat» står i papirets egen valuta. Brug beløbene i kroner.
