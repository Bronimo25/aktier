# Nordnet MCP: live-view og agenter (plan)

Status 22/12-2026: Nordnets officielle MCP er i lukket beta (udvalgte kunder, bredere udrulning ventes først 2027). Rune har ikke adgang endnu, så alt nedenfor bygges, så CSV-importen fortsat er den fulde kilde, og MCP kan kobles på bagefter.
Offentligt kendt om betaen: som standard kun læseadgang (beholdninger, transaktioner, fordeling på sektor og region); handel skal slås til særskilt; kan køre med godkendelse af hver ordre eller autonomt; handel dækker kun aktier, ikke ETF'er/fonde. Auth, endpoints og grænser er ikke offentliggjort. Dem afklares, når Rune får adgang (tilmelding: mcp.beta@nordnet.dk).

## 1. Live-view (kun læsning)
En MCP-klient kan ikke køre i den statiske side, og tokens må ikke ligge i browseren. Derfor:

    Nordnet MCP  ->  edge function `aktie-live-sync` (Supabase, secret)  ->  tabeller  ->  appen
                                  ^ kald: pg_cron i åbningstiden + knappen «Opdatér nu»

- Funktionen henter beholdninger og transaktioner og skriver dem i `aktie_live_holdings` (snapshot pr. depot, `fetched_at`) og i `aktie_transactions` med `source='mcp'`. Dubletter mod CSV matches på depot + dato + ISIN + antal + beløb.
- Appen viser en «Live»-badge med tidspunkt for seneste synk. CSV-import er uændret og er fallback: er der ingen live-data (eller de er ældre end ~1 døgn), bruges CSV-tallene, og badgen viser «CSV».
- Afstemning: live-beholdning sammenlignes med beholdning beregnet ud fra transaktioner. Afvigelser vises som advarsel i stedet for at blive overskrevet stille.
- Kilden er bag en lille adapter (`source: 'csv' | 'mcp'`), så resten af appen ikke ved, hvor tallene kommer fra.

## 2. Analyseagenter (ingen handelsrettigheder)
Bygger videre på `aktie-analyse`. Agenterne læser kun fra databasen og skriver forslag, aldrig ordrer direkte:
- Rebalancering mod målfordeling (fanen «Plan & mål»).
- Kontoplacering (ETF på ASK/aldersopsparing, aktier på frie midler) og skat.
- Koncentration, sektor og udbytte.
Output er rækker i `aktie_proposals` (begrundelse, konto, ISIN, side, antal, anslået beløb, status `ny`).

## 2b. Best practice som regler (agenternes «regelbog»)
Agenterne er regelbaserede: faste, læsbare regler med tærskler i `aktie_rules`, og AI bruges kun til at forklare forslaget, ikke til at opfinde det. Hver regel har navn, begrundelse og kilde, og forslaget viser hvilken regel der udløste det. Første udkast (tærsklerne skal Rune godkende, og kilderne researches og linkes, før reglerne tændes):
- Diversifikation: høj andel i én aktie eller én sektor giver advarsel (udkast: enkeltaktie over 10 % af porteføljen, sektor over 30 %).
- Positionsstørrelse: nye køb dimensioneres efter en maksandel pr. position, ikke efter mavefornemmelse.
- Risikostyring: rebalancering mod målfordeling ved afvigelse over en tærskel (udkast: 5 procentpoint), ikke ved hver lille bevægelse; ingen «timing» eller jagt på kursudsving.
- Omkostninger: courtage og valutaomkostning vises pr. forslag; mange små handler frarådes.
- Skat pr. kontotype: ETF'er og aktier placeres på den konto, hvor skatten er lavest (ASK, aldersopsparing, frie midler); realisation på frie midler vurderes mod skat og progressionsgrænse.
- Ingen gearing og ingen derivater. Forslag gives kun med kontekst, ikke som personlig investeringsrådgivning.

## 2c. Teknisk analyse: kursmønstre (fx hammer, drop)
En agent leder efter klassiske mønstre i daglige kurser: hammer, bullish/bearish engulfing, morning/evening star, doji, store kursfald (drop) og gap, evt. sammen med glidende gennemsnit og RSI. Mønstrene er definerede i kode med faste kriterier, så det samme mønster altid giver samme svar.
- Data: mønstre kræver åbning, højeste, laveste og lukkekurs (OHLC). `aktie_price_history` har i dag kun lukkekurser, så `aktie-prices` skal udvides med OHLC fra Yahoo.
- Forbehold: mønstre er svage signaler, og forskningen er blandet. Hvert forslag viser mønster, dato, kriterier og en tydelig advarsel. Mønstre må ikke alene udløse et køb eller salg. De tæller kun som ét input sammen med reglerne i 2b (position, spredning, omkostning, skat).
- Mønstre bruges kun på enkeltaktier, som betaen alligevel kan handle, og som er på en tilladt konto.
- Handel: samme spor som alt andet. Agenten laver kun forslag, og du godkender hver ordre. Før noget tændes, kan mønstrene backtestes på historikken, så du kan se, om de overhovedet har virket på dine papirer.

## 2d. Papirhandel (`agenter.html`, egen side)
Seks agenter handler med falske penge på de kurser, appen allerede henter: kursmønster, trend, dip-køber, momentum, rebalancering og månedsspar. To agenter giver kun råd om de rigtige beholdninger: risiko-vagt og skatte-agent. Ingen AI-kald.

AI-agenten er den syvende, der handler. Claude Sonnet læser kurser, nyheder og regnskaber hver handelsdag og beslutter selv, med falske penge. Koden og ikke modellen håndhæver grænserne: kun aktier på listen, højst 10 % pr. aktie, 10 aktier og 5 ordrer om dagen, ingen gearing. Den måles kun fremad, fordi modellen kan kende gamle kurser. Den har ingen adgang til Nordnet eller de rigtige konti. Når en position er solgt, skriver den, hvad den troede, hvad der skete, og hvad den gør fremover. De seneste 60 erfaringer læses hver morgen.

Fælles sikring for alle agenter undtagen rebalancering og månedsspar: aktier med over 25 % udsving om året får mindre plads (ned til 3 %), og en nødbremse stopper nye køb i mindst 5 handelsdage, når porteføljen falder 5 % på en uge eller 10 % på en måned. Reglen skal også gælde, før der foreslås rigtige ordrer.

«AI med kritiker» er en ekstra AI-agent med egen portefølje og samme grænser. Den laver et udkast, en anden AI finder de bedste grunde til at lade være, og så beslutter den. Sammenligningen med AI-agenten viser, om kritikken gør en forskel. Begge kan sættes på pause på siden.

Udbytte lægges til hos alle agenter før skat den dag, aktien handles uden ret til det, så de kan sammenlignes med IWDA, der geninvesterer. `paperHealth` i `paper.js` viser en advarsel øverst på siden, hvis kurser eller AI-agent går i stå.
- `paper.js` afspiller hele forløbet fra startdatoen, når siden åbnes. Der gemmes kun indstillinger (`aktie_state`, nøgle `paper`), ingen handler.
- Signal på dagens lukkekurs, handel til den næste. Dagens ufærdige kurs og den ældre månedlige historik bruges ikke.
- Kurtage med minimum, valutaveksling og et skønnet spread er trukket fra. Udbytte og skat er ikke med.
- Fra `live` starter alle agenter med kontanter og ingen aktier, og det er den ærlige måling. Tiden før er et adskilt forløb: en afprøvning på gamle kurser af papirer, ejerne selv har valgt, og den ser derfor for god ud.
- Kursmønster-agenten kræver migrationen `20261222200000_aktie_ohlc.sql` og de nye versioner af `aktie-prices` og `aktie-prices-cron`, i den rækkefølge. Tryk derefter «Opdatér kurser» én gang.
- Daytrading er sat på pause efter Runes ønske.

## 3. Handel: godkendelse som standard
1. Standard er `approval`: agenten laver kun ordreforslag. Rune ser dem under «Handlinger» og trykker Godkend/Afvis. Først ved godkendelse sendes ordren (via MCP-handelsværktøjet, når det er slået til).
2. Hårde regler, der gælder altid og tjekkes på serveren før en ordre sendes (se `orders.js`): kun aktier (ETF/fond afvises), kun depoter Rune har tilladt, beløbsgrænse pr. ordre og pr. dag, ingen køb uden dækning, forslag udløber efter 24 t.
3. `autonomous` er et eksplicit opt-in pr. depot med egne beløbsgrænser og en nødstop-knap. Det bygges ikke, før Rune har sagt ja til det specifikt.
4. Alle forslag, godkendelser og ordrer logges (tabel `aktie_order_log`).

## 4. Rækkefølge
1. (denne PR) Plan + `orders.js` med regler og tests.
2. Tabeller (`aktie_live_holdings`, `aktie_proposals`, `aktie_order_log`) og adapter i appen med Live/CSV-badge.
3. `aktie-live-sync`, når betaadgang og auth er kendt.
4. Analyseagenter -> forslag + godkendelses-UI.
5. Handel via godkendelse. Autonomi først efter særskilt ja.

## Indstillinger i appen
Agentsiden har fanen «Regler & grænser»: beløb pr. ordre og pr. dag (standard 5.000 og 10.000 kr.), tærskler for agenterne og afkrydsning af, hvilke konti der må handles på (børnekonti er fra som standard). Gemmes i `aktie_state` (nøgle `handel`). Autonomi kan ikke slås til her.

## Åbne punkter (Rune)
- Tilmeld betaen: mcp.beta@nordnet.dk.
