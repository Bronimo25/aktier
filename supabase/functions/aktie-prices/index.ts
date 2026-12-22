import { createClient } from 'jsr:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; aktier/1.0)' };

async function j(url: string) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return await r.json();
}

async function search(q: string) {
  const d = await j(`https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=6&newsCount=0`);
  return (d.quotes || []).filter((x: any) => x.symbol && ['EQUITY', 'ETF', 'MUTUALFUND'].includes(x.quoteType));
}

// 1) ISIN, 2) navn (kun hvis ISIN ikke findes)
async function symbolFor(isin: string, name: string | null): Promise<{ symbol: string; via: string } | null> {
  const a = await search(isin);
  if (a.length) return { symbol: a[0].symbol, via: 'isin' };
  if (name) {
    const b = await search(name);
    if (b.length) return { symbol: b[0].symbol, via: 'navn' };
  }
  return null;
}

type Pt = { m: string; d: string; p: number; o?: number | null; h?: number | null; l?: number | null };
type Ser = { currency: string; last: number; name: string | null; pts: Pt[] };

// range=max&interval=1mo giver månedlig historik; range=4y&interval=1d giver daglig (til 1 uge … 3 år og «I dag»)
async function series(symbol: string, range = 'max', interval = '1mo'): Promise<Ser | null> {
  const d = await j(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`);
  const r = d?.chart?.result?.[0];
  if (!r || r.meta?.regularMarketPrice == null) return null;
  const ts: number[] = r.timestamp || [];
  const cl: (number | null)[] = r.indicators?.quote?.[0]?.close || [];
  const qt = r.indicators?.quote?.[0] || {};
  const pts: Pt[] = [];
  ts.forEach((t, i) => {
    const c = cl[i];
    if (c == null) return;
    const iso = new Date(t * 1000).toISOString().slice(0, 10);
    pts.push({ m: iso.slice(0, 7), d: iso, p: c, o: qt.open?.[i], h: qt.high?.[i], l: qt.low?.[i] });
  });
  return { currency: r.meta.currency, last: r.meta.regularMarketPrice, name: r.meta.longName || r.meta.shortName || null, pts };
}

function unit(c: string): [number, string] {
  if (c === 'GBp' || c === 'GBX') return [0.01, 'GBP'];
  if (c === 'ILA') return [0.01, 'ILS'];
  return [1, c];
}

type Fx = { last: number; byMonth: Record<string, number>; days: Pt[] };
const fxCache: Record<string, Fx | null> = {};
async function fx(c: string): Promise<Fx | null> {
  if (c === 'DKK') return { last: 1, byMonth: {}, days: [] };
  if (!(c in fxCache)) {
    try {
      const [m, dd] = await Promise.all([series(`${c}DKK=X`), series(`${c}DKK=X`, '4y', '1d').catch(() => null)]);
      fxCache[c] = m ? { last: m.last, byMonth: Object.fromEntries(m.pts.map((x) => [x.m, x.p])), days: dd?.pts || [] } : null;
    } catch { fxCache[c] = null; }
  }
  return fxCache[c];
}
// seneste kendte kurs på eller før datoen (daglig), ellers månedskurs, ellers seneste
function fxAt(f: Fx, d: string): number {
  const a = f.days;
  let lo = 0, hi = a.length - 1, r = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (a[mid].d <= d) { r = mid; lo = mid + 1; } else hi = mid - 1; }
  if (r >= 0 && d >= a[0].d) return a[r].p;
  return f.byMonth[d.slice(0, 7)] ?? f.last;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const auth = req.headers.get('Authorization') ?? '';
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: auth } },
    });
    const { data: u } = await sb.auth.getUser();
    if (!u?.user) return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: CORS });
    const { data: fin } = await sb.rpc('can_see_finance');
    if (fin !== true) return new Response(JSON.stringify({ error: 'forbidden' }), { status: 403, headers: CORS });
    // Valutakurser må ikke hænge ved fra en tidligere kørsel i samme instans
    for (const k of Object.keys(fxCache)) delete fxCache[k];
    const body = await req.json().catch(() => ({}));
    const isins: string[] = (body.isins || []).filter((x: any) => typeof x === 'string' && /^[A-Z0-9]{12}$/.test(x)).slice(0, 80);
    const { data: known } = await sb.from('aktie_securities').select('isin,symbol,name,display_name').in('isin', isins);
    const info: Record<string, any> = Object.fromEntries((known || []).map((k: any) => [k.isin, k]));
    const results: any[] = [];
    const today = new Date().toISOString().slice(0, 10);
    for (const isin of isins) {
      try {
        let s: string | null = info[isin]?.symbol || null, via = 'gemt';
        if (!s) {
          const f0 = await symbolFor(isin, info[isin]?.display_name || info[isin]?.name || null);
          if (f0) { s = f0.symbol; via = f0.via; }
        }
        if (!s) { results.push({ isin, ok: false, reason: 'ikke fundet – angiv Yahoo-symbol manuelt' }); continue; }
        const [q, qd] = await Promise.all([series(s), series(s, '4y', '1d').catch(() => null)]);
        if (!q) { results.push({ isin, ok: false, reason: 'ingen kurs for ' + s, symbol: s }); continue; }
        const [mult, cur] = unit(q.currency);
        const f = await fx(cur);
        if (!f) { results.push({ isin, ok: false, reason: 'valuta ' + q.currency, symbol: s }); continue; }
        const dkk = q.last * mult * f.last;
        const byDate = new Map<string, { isin: string; price_date: string; price: number; open: number | null; high: number | null; low: number | null; source: string }>();
        const round = (v: number) => Math.round(v * 10000) / 10000;
        for (const x of q.pts) {
          byDate.set(x.d, { isin, price_date: x.d, price: round(x.p * mult * (f.byMonth[x.m] ?? f.last)), open: null, high: null, low: null, source: 'yahoo' });
        }
        // daglige lukkekurser (overskriver månedspunkter på samme dato)
        for (const x of qd?.pts || []) {
          // åbning, højeste og laveste (til kursmønstre) omregnes med samme valutakurs som lukkekursen
          const k = mult * (cur === 'DKK' ? 1 : fxAt(f, x.d)), v = (n?: number | null) => (n == null ? null : round(n * k));
          byDate.set(x.d, { isin, price_date: x.d, price: round(x.p * k), open: v(x.o), high: v(x.h), low: v(x.l), source: 'yahoo' });
        }
        byDate.set(today, { open: null, high: null, low: null, ...byDate.get(today), isin, price_date: today, price: round(dkk), source: 'yahoo' });
        const rows = [...byDate.values()];
        for (let i = 0; i < rows.length; i += 1000) {
          const { error: e2 } = await sb.from('aktie_price_history').upsert(rows.slice(i, i + 1000), { onConflict: 'isin,price_date' });
          if (e2) throw e2;
        }
        const { error } = await sb.from('aktie_securities').upsert({
          isin, symbol: s, price: round(dkk), price_currency: 'DKK',
          price_date: today, price_source: 'yahoo', updated_at: new Date().toISOString(),
        });
        if (q.name) await sb.from('aktie_securities').update({ display_name: q.name }).eq('isin', isin).is('display_name', null);
        results.push(error ? { isin, ok: false, reason: error.message } : { isin, ok: true, symbol: s, via, price: dkk, history: rows.length });
      } catch (e) {
        results.push({ isin, ok: false, reason: String((e as Error).message || e) });
      }
    }
    return new Response(JSON.stringify({ results }), { headers: { ...CORS, 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String((e as Error).message || e) }), { status: 500, headers: CORS });
  }
});
