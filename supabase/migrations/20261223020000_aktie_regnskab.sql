-- Næste regnskab pr. aktie på papirhandlens liste: {d: dato, est: true hvis datoen er et skøn}. Skrives hver nat af aktie-paper-cron.
alter table public.aktie_paper_universe add column if not exists regnskab jsonb;
