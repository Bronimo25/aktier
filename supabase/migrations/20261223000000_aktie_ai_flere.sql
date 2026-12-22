-- Flere AI-agenter (1 = 'ai', 2 = 'kritiker'), hver med egen portefølje, dagbog og erfaringer. aktiv=false sætter agenten på pause.
alter table public.aktie_ai_agent drop constraint if exists aktie_ai_agent_id_check;
alter table public.aktie_ai_agent add column if not exists agent text unique;
alter table public.aktie_ai_agent add column if not exists aktiv boolean not null default true;
update public.aktie_ai_agent set agent = 'ai' where id = 1;
insert into public.aktie_ai_agent (id, agent) values (2, 'kritiker') on conflict (id) do nothing;
alter table public.aktie_ai_log add column if not exists agent text not null default 'ai';
alter table public.aktie_ai_log add column if not exists kritik jsonb;
alter table public.aktie_ai_log drop constraint aktie_ai_log_pkey, add primary key (agent, d);
alter table public.aktie_ai_laering add column if not exists agent text not null default 'ai';
alter table public.aktie_ai_laering drop constraint aktie_ai_laering_pkey, add primary key (agent, symbol, solgt);
-- Fra appen kan kun pauseknappen ændres. Alt andet skrives af serveren.
revoke all on public.aktie_ai_agent, public.aktie_ai_log, public.aktie_ai_laering from anon;
revoke insert, update, delete, truncate on public.aktie_ai_agent, public.aktie_ai_log, public.aktie_ai_laering from authenticated;
grant update (aktiv) on public.aktie_ai_agent to authenticated;
create policy "finance pause aktie_ai_agent" on public.aktie_ai_agent for update to authenticated using (public.can_see_finance()) with check (public.can_see_finance());
-- Kritikeren har tre trin pr. dag, så jobbet får et længere vindue
select cron.schedule('aktie-ai-agent','*/10 6-13 * * 2-6',$$select net.http_post(
  url:='https://vydqkefzithnugprzreo.supabase.co/functions/v1/aktie-ai-agent',
  headers:=jsonb_build_object('Content-Type','application/json','x-cron-secret',(select secret from public.aktie_cron_secret where id=1)),
  body:='{}'::jsonb, timeout_milliseconds:=120000)$$);
