import { createClient } from 'jsr:@supabase/supabase-js@2';

const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; aktier/1.0)' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });

// Hverdage 09-19 dansk tid. Børserne lukker kl. 17-17.30; hentningen kl. 18 (vinter) eller 19 (sommer) gemmer lukkekursen.
function inMarketHours(d = new Date()) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Copenhagen', weekday: 'short', hour: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const wd = p.find((x) => x.type === 'weekday')!.value;
  const h = parseInt(p.find((x) => x.type === 'hour')!.value, 10);
  return !['Sat', 'Sun'].includes(wd) && h >= 9 && h <= 19;
}

async function quote(symbol: string) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`, { headers: UA });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const res = (await r.json())?.chart?.result?.[0], m = res?.meta;
  if (!m || m.regularMarketPrice == null) throw new Error('ingen kurs');
  const q = res.indicators?.quote?.[0] || {};
  const bars = ((res.timestamp || []) as number[]).map((t, i) => ({ d: new Date(t * 1000).toISOString().slice(0, 10), c: q.close?.[i], o: q.open?.[i], h: q.high?.[i], l: q.low?.[i] })).filter((b) => b.c != null);
  return { price: m.regularMarketPrice as number, currency: m.currency as string, bars };
}
function unit(c: string): [number, string] {
  if (c === 'GBp' || c === 'GBX') return [0.01, 'GBP'];
  if (c === 'ILA') return [0.01, 'ILS'];
  return [1, c];
}
type Fx = { last: number; days: { d: string; c: number }[] };
const fxCache: Record<string, Fx | null> = {};
async function fx(c: string): Promise<Fx | null> {
  if (c === 'DKK') return { last: 1, days: [] };
  if (!(c in fxCache)) { try { const q = await quote(`${c}DKK=X`); fxCache[c] = { last: q.price, days: q.bars }; } catch { fxCache[c] = null; } }
  return fxCache[c];
}

Deno.serve(async (req) => {
  try {
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: sec } = await sb.from('aktie_cron_secret').select('secret').eq('id', 1).single();
    if (!sec || req.headers.get('x-cron-secret') !== sec.secret) return json({ error: 'unauthorized' }, 401);
    // Valutakurser må ikke hænge ved fra en tidligere kørsel i samme instans
    for (const k of Object.keys(fxCache)) delete fxCache[k];
    const body = await req.json().catch(() => ({}));
    if (!body.force && !inMarketHours()) return json({ skipped: 'uden for børstid' });

    const { data: rows } = await sb.from('aktie_securities').select('isin,symbol,price_source').not('symbol', 'is', null);
    const list = (rows || []).filter((r: any) => r.symbol && r.price_source !== 'manuel');
    const today = new Date().toISOString().slice(0, 10);
    const now = new Date().toISOString();
    let ok = 0; const fail: string[] = [];
    for (let i = 0; i < list.length; i += 6) {
      await Promise.all(list.slice(i, i + 6).map(async (r: any) => {
        try {
          const q = await quote(r.symbol);
          const [mult, cur] = unit(q.currency);
          const f = await fx(cur);
          if (!f) throw new Error('valuta ' + q.currency);
          const dkk = Math.round(q.price * mult * f.last * 10000) / 10000;
          const { error: e1 } = await sb.from('aktie_securities').update({ price: dkk, price_currency: 'DKK', price_date: today, price_source: r.price_source === 'benchmark' ? 'benchmark' : 'yahoo', updated_at: now }).eq('isin', r.isin);
          if (e1) throw e1;
          // De seneste dage skrives igen: amerikanske børser lukker først efter dagens sidste hentning.
          const fxOn = (d: string) => f.days.filter((x) => x.d <= d).pop()?.c ?? (cur === 'DKK' ? 1 : null);
          const hist: any[] = [];
          let todayBar: any = { open: null, high: null, low: null };
          for (const b of q.bars) {
            const k = b.d === today ? f.last : fxOn(b.d);
            if (k == null || b.d > today) continue;
            const v = (n: number | null | undefined) => (n == null ? null : Math.round(n * mult * k * 10000) / 10000);
            const ohl = { open: v(b.o), high: v(b.h), low: v(b.l) };
            if (b.d === today) todayBar = ohl; else hist.push({ isin: r.isin, price_date: b.d, price: v(b.c), ...ohl, source: 'yahoo' });
          }
          hist.push({ isin: r.isin, price_date: today, price: dkk, ...todayBar, source: 'yahoo' });
          const { error: e2 } = await sb.from('aktie_price_history').upsert(hist, { onConflict: 'isin,price_date' });
          if (e2) throw e2;
          ok++;
        } catch (e) { fail.push(`${r.symbol}: ${String((e as Error).message || e)}`); }
      }));
    }
    return json({ ok, failed: fail.length, fail: fail.slice(0, 10), at: now });
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
