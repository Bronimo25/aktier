-- Aktieliste til papirhandel, adskilt fra den rigtige portefølje. Kurserne ligger som én række pr. aktie:
-- bars = [[dato, åbning, højeste, laveste, luk], ...] i DKK, tre år, skrevet forfra hver nat.
create table if not exists public.aktie_paper_universe (
  symbol text primary key,
  name text not null,
  region text not null,
  bars jsonb,
  updated_at timestamptz
);
alter table public.aktie_paper_universe enable row level security;
create policy "finance read aktie_paper_universe" on public.aktie_paper_universe for select to authenticated
  using (public.can_see_finance());

-- C25 efter Nasdaqs liste (november 2026) og store selskaber fra USA og Europa valgt på tværs af sektorer.
insert into public.aktie_paper_universe (symbol, name, region) values
('AMBU-B.CO','Ambu B','Danmark'),('MAERSK-A.CO','A.P. Møller - Mærsk A','Danmark'),('MAERSK-B.CO','A.P. Møller - Mærsk B','Danmark'),
('ALSYDB.CO','AL Sydbank','Danmark'),('CARL-B.CO','Carlsberg B','Danmark'),('COLO-B.CO','Coloplast B','Danmark'),('DANSKE.CO','Danske Bank','Danmark'),
('DEMANT.CO','Demant','Danmark'),('DSV.CO','DSV','Danmark'),('FLS.CO','FLSmidth','Danmark'),('GMAB.CO','Genmab','Danmark'),('GN.CO','GN Store Nord','Danmark'),
('ISS.CO','ISS','Danmark'),('JYSK.CO','Jyske Bank','Danmark'),('NKT.CO','NKT','Danmark'),('NDA-DK.CO','Nordea','Danmark'),('NOVO-B.CO','Novo Nordisk B','Danmark'),
('NSIS-B.CO','Novonesis B','Danmark'),('ORSTED.CO','Ørsted','Danmark'),('PNDORA.CO','Pandora','Danmark'),('ROCK-B.CO','Rockwool B','Danmark'),
('RBREW.CO','Royal Unibrew','Danmark'),('TRYG.CO','Tryg','Danmark'),('VWS.CO','Vestas','Danmark'),('ZEAL.CO','Zealand Pharma','Danmark'),
('AAPL','Apple','USA'),('MSFT','Microsoft','USA'),('NVDA','Nvidia','USA'),('AMZN','Amazon','USA'),('GOOGL','Alphabet A','USA'),('META','Meta','USA'),
('AVGO','Broadcom','USA'),('TSLA','Tesla','USA'),('JPM','JPMorgan Chase','USA'),('V','Visa','USA'),('MA','Mastercard','USA'),('BAC','Bank of America','USA'),
('LLY','Eli Lilly','USA'),('JNJ','Johnson & Johnson','USA'),('UNH','UnitedHealth','USA'),('ABBV','AbbVie','USA'),('MRK','Merck & Co.','USA'),
('WMT','Walmart','USA'),('COST','Costco','USA'),('PG','Procter & Gamble','USA'),('KO','Coca-Cola','USA'),('PEP','PepsiCo','USA'),('MCD','McDonald''s','USA'),
('HD','Home Depot','USA'),('XOM','ExxonMobil','USA'),('CVX','Chevron','USA'),('CAT','Caterpillar','USA'),('GE','GE Aerospace','USA'),('NEE','NextEra Energy','USA'),
('LIN','Linde','USA'),('NFLX','Netflix','USA'),('DIS','Disney','USA'),('ORCL','Oracle','USA'),('AMD','AMD','USA'),
('ASML.AS','ASML','Europa'),('SAP.DE','SAP','Europa'),('SIE.DE','Siemens','Europa'),('ALV.DE','Allianz','Europa'),('MC.PA','LVMH','Europa'),
('OR.PA','L''Oréal','Europa'),('TTE.PA','TotalEnergies','Europa'),('SU.PA','Schneider Electric','Europa'),('AIR.PA','Airbus','Europa'),
('NESN.SW','Nestlé','Europa'),('NOVN.SW','Novartis','Europa'),('AZN.L','AstraZeneca','Europa'),('SHEL.L','Shell','Europa'),
('HSBA.L','HSBC','Europa'),('ULVR.L','Unilever','Europa'),('IBE.MC','Iberdrola','Europa')
on conflict (symbol) do nothing;

-- Tirsdag til lørdag kl. 05.30 UTC, når alle børser har lukket dagen før
select cron.schedule('aktie-paper-nightly', '30 5 * * 2-6', $$select net.http_post(
  url:='https://vydqkefzithnugprzreo.supabase.co/functions/v1/aktie-paper-cron',
  headers:=jsonb_build_object('Content-Type','application/json','x-cron-secret',(select secret from public.aktie_cron_secret where id=1)),
  body:='{}'::jsonb, timeout_milliseconds:=120000)$$);
