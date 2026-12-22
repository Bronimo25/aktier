import { createClient } from 'jsr:@supabase/supabase-js@2';

// Kurser og udbytter til papirhandel: tre års daglige kurser i DKK pr. aktie på listen aktie_paper_universe. Rører ikke den rigtige portefølje.
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; aktier/1.0)' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
type Bar = { d: string; o: number | null; h: number | null; l: number | null; c: number };

async function daily(symbol: string): Promise<{ currency: string; bars: Bar[]; divs: { d: string; v: number }[] }> {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=3y&interval=1d&events=div`, { headers: UA });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const x = (await r.json())?.chart?.result?.[0], q = x?.indicators?.quote?.[0];
  if (!q || !x.timestamp) throw new Error('ingen kurser');
  const day = (t: number) => new Date((t + (x.meta.gmtoffset || 0)) * 1000).toISOString().slice(0, 10);
  const bars = (x.timestamp as number[]).map((t, i) => ({ d: day(t), o: q.open?.[i] ?? null, h: q.high?.[i] ?? null, l: q.low?.[i] ?? null, c: q.close?.[i] })).filter((b) => b.c != null);
  const divs = Object.values(x.events?.dividends || {}).map((e: any) => ({ d: day(e.date), v: +e.amount })).filter((e) => e.v > 0).sort((a, b) => (a.d < b.d ? -1 : 1));
  return { currency: x.meta.currency, bars, divs };
}
// Næste regnskab pr. aktie. Yahoo kræver en cookie og en kode til dette opslag; begge gives til enhver besøgende.
async function earnings(symbols: string[]): Promise<Record<string, { d: string; est: boolean }>> {
  const H = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }, out: Record<string, { d: string; est: boolean }> = {};
  const c = await fetch('https://fc.yahoo.com/', { headers: H }), cookie = c.headers.getSetCookie().map((x) => x.split(';')[0]).join('; '); await c.body?.cancel();
  const k = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', { headers: { ...H, Cookie: cookie } }), crumb = await k.text();
  if (!k.ok || !crumb || crumb.length > 40) throw new Error('ingen adgang, HTTP ' + k.status);
  const r = await fetch(`https://query1.finance.yahoo.com/v7/finance/quote?symbols=${symbols.map(encodeURIComponent).join(',')}&crumb=${encodeURIComponent(crumb)}`, { headers: { ...H, Cookie: cookie } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const today = new Date().toISOString().slice(0, 10);
  for (const q of (await r.json())?.quoteResponse?.result || []) {
    const d = [q.earningsTimestampStart, q.earningsTimestamp].filter((t) => t > 0).map((t) => new Date(t * 1000).toISOString().slice(0, 10)).filter((x) => x >= today).sort()[0];
    if (d) out[q.symbol] = { d, est: !!q.isEarningsDateEstimate };
  }
  return out;
}
const unit = (c: string): [number, string] => (c === 'GBp' || c === 'GBX' ? [0.01, 'GBP'] : [1, c]);

Deno.serve(async (req) => {
  try {
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: sec } = await sb.from('aktie_cron_secret').select('secret').eq('id', 1).single();
    if (!sec || req.headers.get('x-cron-secret') !== sec.secret) return json({ error: 'unauthorized' }, 401);
    const { data: rows, error } = await sb.from('aktie_paper_universe').select('symbol').order('symbol');
    if (error) throw error;
    const list = (rows || []).map((r: any) => r.symbol as string), fail: string[] = [], fxc: Record<string, Promise<Bar[]>> = {};
    const fx = (c: string) => (fxc[c] ??= daily(`${c}DKK=X`).then((x) => x.bars));
    const sig = (v: number | null) => (v == null ? null : +v.toPrecision(6));
    let ok = 0;
    for (let i = 0; i < list.length; i += 6) {
      await Promise.all(list.slice(i, i + 6).map(async (symbol) => {
        try {
          const s = await daily(symbol), [m, cur] = unit(s.currency), f = cur === 'DKK' ? null : await fx(cur);
          let k = 0; const out: unknown[] = [];
          for (const b of s.bars) {
            // valutakursen på dagen, ellers den seneste før
            if (f) { while (k + 1 < f.length && f[k + 1].d <= b.d) k++; if (!f.length) throw new Error('valuta ' + cur); }
            const z = m * (f ? f[k].c : 1), v = (n: number | null) => sig(n == null ? null : n * z);
            out.push([b.d, v(b.o), v(b.h), v(b.l), v(b.c)]);
          }
          if (out.length < 30) throw new Error('for få kurser');
          // Udbytte pr. aktie på dagen, hvor aktien handles uden ret til det
          const divs = s.divs.map((e) => { const r = f ? (f.filter((q) => q.d <= e.d).pop() || f[0]).c : 1; return [e.d, sig(e.v * m * r)]; });
          const { error: e } = await sb.from('aktie_paper_universe').update({ bars: out, divs, updated_at: new Date().toISOString() }).eq('symbol', symbol);
          if (e) throw e;
          ok++;
        } catch (e) { fail.push(`${symbol}: ${String((e as Error).message || e)}`); }
      }));
    }
    // Fejler kalenderen, bliver de gamle datoer stående, og kurserne er stadig gemt
    let regnskab = 0;
    try {
      const E = await earnings(list);
      for (const s in E) { const { error: e } = await sb.from('aktie_paper_universe').update({ regnskab: E[s] }).eq('symbol', s); if (e) throw e; regnskab++; }
    } catch (e) { fail.push('regnskabskalender: ' + String((e as Error).message || e)); }
    return json({ ok, regnskab, failed: fail.length, fail });
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
