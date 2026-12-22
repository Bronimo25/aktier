-- Aktier: satser pr. år, fælles plan, RSU-vestinger og kurser efter lukketid.
-- Skal køres sammen med udrulning af aktie-regler (v3), ellers retter den gamle version alle år på én gang.

-- 1) Satser pr. år, så sidste års skat stadig kan regnes, når årets satser slås op
alter table public.aktie_rules drop constraint aktie_rules_pkey;
alter table public.aktie_rules add primary key (key, year);
insert into public.aktie_rules (key, label, value, unit, year, source_url, source_note, confidence)
select r.key, r.label, v.value, r.unit, v.year, v.url, v.note, 'mellem'
from (values
  ('ask_loft', 2025, 166200, null, 'Loft 2025'),
  ('ald_loft_basis', 2025, 9400, null, 'Loft 2025'),
  ('ald_loft_naer', 2025, 61200, null, 'Loft 2025'),
  ('ratepension_loft', 2025, 65500, null, 'Loft 2025'),
  ('personfradrag', 2025, 51600, 'https://azets.dk/globalassets/dk-az/dokumenter/satser_2025.pdf', 'Personfradrag 2025'),
  ('aktie_progression', 2025, 67500, null, 'Grænse 2025, enlig'),
  ('ask_loft', 2027, 179300, 'https://minask.dk/aktiesparekonto/nye-graenser', 'Gældende lov. 257.300 kr. er politisk aftalt, men ikke vedtaget; lovforslag ventes i februar 2027.'),
  ('ald_loft_basis', 2027, 10200, 'https://www.nordnet.dk/blog/hvor-meget-kan-du-saette-ind-pa-din-pension-i-2027', 'Nordnet, 2027'),
  ('ald_loft_naer', 2027, 66000, 'https://www.nordnet.dk/blog/hvor-meget-kan-du-saette-ind-pa-din-pension-i-2027', 'Nordnet, 2027'),
  ('ratepension_loft', 2027, 70700, 'https://www.nordnet.dk/blog/hvor-meget-kan-du-saette-ind-pa-din-pension-i-2027', 'Nordnet, 2027'),
  ('personfradrag', 2027, 55700, 'https://thomasmoeller.dk/skattesatser-2027', 'Gældende lov'),
  ('aktie_progression', 2027, 89600, 'https://thomasmoeller.dk/skattesatser-2027', 'Gældende lov, enlig. 95.000 kr. er politisk aftalt, men ikke vedtaget.')
) as v(key, year, value, url, note)
join public.aktie_rules r on r.key = v.key and r.year = 2026
on conflict (key, year) do nothing;

-- 2) Fælles plan, mål, afkrydsninger og AI-analyser
create table if not exists public.aktie_state (
  key text primary key,
  value jsonb,
  updated_at timestamptz not null default now()
);
alter table public.aktie_state enable row level security;
create policy "finance all aktie_state" on public.aktie_state for all to authenticated
  using (public.can_see_finance()) with check (public.can_see_finance());

-- 3) RSU-vestinger
create table if not exists public.aktie_rsu (
  id uuid primary key default gen_random_uuid(),
  owner text,
  vest_date date not null,
  qty numeric not null check (qty > 0),
  price_usd numeric not null check (price_usd > 0),
  usd_dkk numeric not null check (usd_dkk > 0),
  withheld_dkk numeric,
  created_at timestamptz not null default now()
);
alter table public.aktie_rsu enable row level security;
create policy "finance all aktie_rsu" on public.aktie_rsu for all to authenticated
  using (public.can_see_finance()) with check (public.can_see_finance());

-- 4) En ekstra hentning efter lukketid (17.05 UTC = 18.05 om vinteren, 19.05 om sommeren), så dagens sidste kurs er lukkekursen
select cron.alter_job(jobid, schedule := '5 7-17 * * 1-5') from cron.job where jobname = 'aktie-prices-hourly';
