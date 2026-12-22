-- Åbnings-, højeste og laveste kurs (DKK) til kursmønstre på agentsiden. Kun nye, valgfrie kolonner.
-- Skal køres FØR de nye versioner af aktie-prices og aktie-prices-cron udrulles.
alter table public.aktie_price_history
  add column if not exists open numeric,
  add column if not exists high numeric,
  add column if not exists low numeric;
