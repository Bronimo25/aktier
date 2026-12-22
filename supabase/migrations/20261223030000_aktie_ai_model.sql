-- Model pr. AI-agent, valgt på siden. Listen skal passe med PRICE i engine.js og AI_MODELS i agenter.js. Dagbogen husker, hvilken model der besluttede.
alter table public.aktie_ai_agent add column if not exists model text not null default 'claude-sonnet-5-6'
  check (model in ('claude-haiku-5-5', 'claude-sonnet-5-6', 'claude-opus-5-6'));
grant update (model) on public.aktie_ai_agent to authenticated;
alter table public.aktie_ai_log add column if not exists model text;
update public.aktie_ai_log set model = 'claude-sonnet-5-6' where model is null and usd > 0;
