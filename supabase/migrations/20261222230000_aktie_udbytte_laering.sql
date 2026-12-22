-- Udbytte i papirhandlen og AI-agentens faste erfaringsliste
alter table public.aktie_paper_universe add column if not exists divs jsonb;
alter table public.aktie_ai_log add column if not exists udbytte jsonb;
create table if not exists public.aktie_ai_laering (
  symbol text not null,
  koebt date,
  solgt date not null,
  resultat numeric,
  troede text,
  skete text,
  fremover text,
  primary key (symbol, solgt)
);
alter table public.aktie_ai_laering enable row level security;
create policy "finance read aktie_ai_laering" on public.aktie_ai_laering for select to authenticated using (public.can_see_finance());
