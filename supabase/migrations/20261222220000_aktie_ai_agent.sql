-- AI-agent til papirhandel: tilstand (én række) og dagbog. Kun falske penge.
create table if not exists public.aktie_ai_agent (
  id int primary key check (id = 1),
  state jsonb,
  busy jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists public.aktie_ai_log (
  d date primary key,
  equity numeric,
  handler jsonb,
  ordrer jsonb,
  afvist jsonb,
  syn text,
  noter text,
  usd numeric,
  fejl text
);
alter table public.aktie_ai_agent enable row level security;
alter table public.aktie_ai_log enable row level security;
create policy "finance read aktie_ai_agent" on public.aktie_ai_agent for select to authenticated using (public.can_see_finance());
create policy "finance read aktie_ai_log" on public.aktie_ai_log for select to authenticated using (public.can_see_finance());
-- Hver handelsdag efter kurshentningen (05:30 UTC) og før børserne åbner
select cron.schedule('aktie-ai-agent','*/15 6-8 * * 2-6',$$select net.http_post(
  url:='https://vydqkefzithnugprzreo.supabase.co/functions/v1/aktie-ai-agent',
  headers:=jsonb_build_object('Content-Type','application/json','x-cron-secret',(select secret from public.aktie_cron_secret where id=1)),
  body:='{}'::jsonb, timeout_milliseconds:=120000)$$);
