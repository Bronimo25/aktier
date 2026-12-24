-- Log over alle forsøg med agenterne, også de idéer og regelændringer, der fejler eller aldrig bliver til noget.
-- Appen kan tilføje, men hverken rette eller slette. Får en idé et nyt udfald, skrives en ny række.
create table if not exists public.aktie_forsoeg (
  id bigint generated always as identity primary key,
  d date not null default current_date,
  slags text not null check (slags in ('agent','regel','indstilling','model','ide')),
  agent text,
  titel text not null check (length(titel) between 1 and 200),
  detalje text check (length(detalje) <= 2000),
  udfald text not null check (udfald in ('maales','beholdt','fejlet','droppet','ide')),
  -- taeller: er resultatet blevet set på rigtige kurser? Så tæller forsøget med, når held skal vurderes.
  taeller boolean not null default false,
  -- nulstiller: eksamen for agenten (eller alle regelagenter, når agent er tom) begynder forfra den dag.
  nulstiller boolean not null default false,
  gemt timestamptz not null default now()
);
alter table public.aktie_forsoeg enable row level security;
revoke all on public.aktie_forsoeg from anon, authenticated;
grant select, insert on public.aktie_forsoeg to authenticated;
create policy "finance read aktie_forsoeg" on public.aktie_forsoeg for select to authenticated using (public.can_see_finance());
create policy "finance insert aktie_forsoeg" on public.aktie_forsoeg for insert to authenticated with check (public.can_see_finance());

insert into public.aktie_forsoeg (d, slags, agent, titel, detalje, udfald, taeller) values
('2026-12-22','agent','moenster','Kursmønster-agent','Køber efter hammer, engulfing og morning star. Afprøvet på et år med gamle kurser før start.','maales',true),
('2026-12-22','agent','trend','Trend-agent','Køber over 200-dages gennemsnit. Afprøvet på et år med gamle kurser før start.','maales',true),
('2026-12-22','agent','dip','Dip-køber','Køber efter store fald. Afprøvet på et år med gamle kurser før start.','maales',true),
('2026-12-22','agent','momentum','Momentum-agent','Holder de 5 stærkeste aktier. Afprøvet på et år med gamle kurser før start.','maales',true),
('2026-12-22','agent','rebalancering','Rebalancerings-agent','Målestok: fast fordeling med mest verdensindeks.','maales',true),
('2026-12-22','agent','maaned','Månedsspar-agent','Målestok: køber verdensindekset for et fast beløb hver måned.','maales',true),
('2026-12-22','agent','ai','AI-agent','Læser nyheder og kurser og beslutter selv. Kan kun måles fremad.','maales',true),
('2026-12-22','agent','kritiker','AI med kritiker','Som AI-agenten, men en anden AI finder grunde til at lade være, før den handler.','maales',true),
('2026-12-22','regel',null,'Weekendkurser og næsten værdiløse aktier sorteret fra','Fejlrettelse efter første kig på de rigtige kurser.','beholdt',true),
('2026-12-22','regel','rebalancering','Højst 10 % i hver aktie','Rebalancering kunne før lægge op til 40 % i én aktie.','beholdt',true),
('2026-12-22','regel',null,'Flere aktier: C25 og 50 store udenlandske','Listen er valgt i dag blandt selskaber, der allerede er blevet store. Det får gamle kurser til at se for gode ud.','beholdt',true),
('2026-12-22','regel',null,'Udbytte regnet med','Gør sammenligningen med indekset mere fair.','beholdt',true),
('2026-12-22','regel',null,'Nødbremse og mindre plads til urolige aktier','Stopper køb efter store fald. Gælder også AI-agenterne, men ikke de to målestokke.','beholdt',true),
('2026-12-23','regel',null,'Manglende kurser om morgenen rettet','Kurserne fra dagen før manglede ofte. Reglerne er de samme.','beholdt',false),
('2026-12-23','regel',null,'Regelagenterne startet forfra fra 22. december','De havde taget aktier med fra afprøvningen. Reglerne er de samme.','beholdt',false),
('2026-12-22','ide',null,'Daytrading-agent','Sat på pause, før den blev prøvet.','droppet',false),
('2026-12-22','ide',null,'Agent, der vælger efter nøgletal og regnskaber','Fravalgt indtil videre, før den blev prøvet.','droppet',false),
('2026-12-22','ide',null,'AI-agent med Opus ved siden af','Foreslået, ikke bygget.','ide',false);
