-- Alle valg gemmes, så de kan analyseres bagud.
-- AI-agenterne: præcis hvad modellen fik at se, hvad den søgte på og læste, og hvad hvert trin svarede og brugte.
create table if not exists public.aktie_ai_grundlag (
  agent text not null,
  d date not null,
  prompt text,
  trin jsonb,
  primary key (agent, d)
);
alter table public.aktie_ai_grundlag enable row level security;
revoke all on public.aktie_ai_grundlag from anon, authenticated;
grant select on public.aktie_ai_grundlag to authenticated;
create policy "finance read aktie_ai_grundlag" on public.aktie_ai_grundlag for select to authenticated using (public.can_see_finance());

-- Regelagenterne: én række pr. agent og dag fra live-start. Appen kan tilføje, men hverken rette eller slette,
-- så historien står fast, også når regler eller kurser ændres senere. version følger PAPER_VERSION i paper.js.
create table if not exists public.aktie_paper_log (
  live date not null,
  version int not null,
  agent text not null,
  d date not null,
  equity numeric not null,
  handler jsonb not null default '[]',
  udbytte jsonb not null default '[]',
  regler jsonb not null,
  gemt timestamptz not null default now(),
  primary key (live, version, agent, d)
);
alter table public.aktie_paper_log enable row level security;
revoke all on public.aktie_paper_log from anon, authenticated;
grant select, insert on public.aktie_paper_log to authenticated;
create policy "finance read aktie_paper_log" on public.aktie_paper_log for select to authenticated using (public.can_see_finance());
create policy "finance insert aktie_paper_log" on public.aktie_paper_log for insert to authenticated with check (public.can_see_finance());
