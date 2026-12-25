// Papirhandel i paper.js, med opdigtede kurser. Kør: cd tests && node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const c = vm.createContext({});
vm.runInContext(readFileSync(new URL('../paper.js', import.meta.url), 'utf8'), c);
const f = (name) => vm.runInContext(name, c);
const plain = (x) => JSON.parse(JSON.stringify(x));
const B = 'IE00B4L5Y983';
// Handelsdag nr. n: kun hverdage, fra mandag 6. januar 2025
const day = (n) => new Date(Date.UTC(2025, 0, 6 + Math.floor(n / 5) * 7 + (n % 5))).toISOString().slice(0, 10);
const ser = (g, n = 420) => Array.from({ length: n }, (_, i) => ({ d: day(i), p: g(i) }));
const run = (key, hist, cfg, x = {}) => plain(f('paperRun')(key, f('paperMarket')(hist, x.ohlc, x.kinds || { A: 'aktie', C: 'aktie' }, x.before), { start: day(260), fee: 0.1, minFee: 0, spread: 0, ...cfg }));
const dipSer = ser((i) => (i < 300 ? 100 + i * 0.5 : i < 305 ? 250 - (i - 299) * 5 : 225 - (i - 304) * 3));

test('dip-køber: køb dagen efter signalet, rigtig størrelse, stop-loss', () => {
  const r = run('dip', { A: dipSer }, {}), [b, s] = r.trades;
  assert.equal(b.side, 'buy');
  assert.ok(Math.abs(b.value - 10000) < 1 && Math.abs(b.fee - 10) < 0.1);
  const sig = dipSer.findIndex((x, i) => i > 299 && x.p / dipSer[i - 5].p - 1 <= -0.07);
  assert.equal(b.d, day(sig + 1));
  assert.match(s.reason, /^Stop-loss/);
});
test('ingen kig frem: senere kurser ændrer ikke tidligere handler', () => {
  const g = (i) => 100 + i * 0.1 + 15 * Math.sin(i / 11), h = { A: ser(g), C: ser((i) => 90 + 20 * Math.sin(i / 23)), [B]: ser((i) => 100 + i * 0.05) };
  for (const key of ['trend', 'dip', 'momentum', 'rebalancering', 'maaned']) {
    const all = run(key, h, {}), cut = run(key, h, {}, { before: day(360) });
    assert.deepEqual(all.trades.filter((t) => t.d < day(360)), cut.trades, key);
  }
});
test('regnskabet går op: kontanter + beholdning = kapital + resultat', () => {
  const h = { A: ser((i) => 100 + 20 * Math.sin(i / 11)), C: ser((i) => 90 + i * 0.1 + 20 * Math.sin(i / 23)), [B]: ser((i) => 100 + i * 0.05) };
  for (const key of ['trend', 'dip', 'momentum', 'rebalancering', 'maaned']) {
    const r = run(key, h, {}), real = r.trades.reduce((s, t) => s + (t.pnl || 0), 0), open = r.positions.reduce((s, p) => s + p.gain, 0);
    assert.ok(Math.abs(r.stats.end - (100000 + real + open)) < 0.01, key);
    assert.ok(r.cash > -0.01, key + ' låner ikke');
  }
});
test('trend: sælger under gennemsnittet. momentum: vælger den stigende', () => {
  const t = run('trend', { A: ser((i) => (i < 330 ? 100 + i : 430 - (i - 330) * 6)) }, {});
  assert.deepEqual(t.trades.map((x) => x.side), ['buy', 'sell']);
  const m = run('momentum', { A: ser((i) => 100 + i), C: ser((i) => 900 - i) }, {});
  assert.deepEqual(m.positions.map((p) => p.isin), ['A']);
});
test('månedsspar køber en tolvtedel pr. måned. rebalancering: højst 10 % i én aktie', () => {
  const h = { A: ser(() => 50), [B]: ser(() => 100) };
  const m = run('maaned', h, { fee: 0 });
  assert.ok(m.trades.length >= 4 && m.trades.every((t) => Math.abs(t.value - 100000 / 12) < 0.01));
  const r = run('rebalancering', h, { fee: 0 });
  assert.deepEqual(r.positions.map((p) => Math.round(p.value)), [90000, 10000]);
  assert.equal(r.trades.length, 2);
});
test('mønstre: hammer, engulfing, stjerner og ingen uden OHLC', () => {
  const bars = (l) => { const p = [110, 108, 106, 104, 102, ...l.map((x) => x[3])], z = Array(5).fill(null); return { p, o: [...z, ...l.map((x) => x[0])], h: [...z, ...l.map((x) => x[1])], l: [...z, ...l.map((x) => x[2])] }; };
  const P = (l) => (plain(f('paperPattern')(bars(l), 4 + l.length)) || {}).name;
  assert.equal(P([[102, 102, 99, 100], [99, 100.2, 95, 100]]), 'Hammer');
  assert.equal(P([[101, 101.5, 98, 99], [98.5, 103, 98, 102]]), 'Bullish engulfing');
  assert.equal(P([[102, 102.5, 95, 96], [95.5, 96, 94.5, 95], [96, 101, 95.8, 100.5]]), 'Morning star');
  assert.equal(P([[102, 103, 99, 100], [100, 103, 98, 101]]), undefined);
  assert.equal(run('moenster', { A: dipSer }, {}).ok, false);
});
test('månedlige kurser og dagens ufærdige kurs bruges ikke', () => {
  const old = Array.from({ length: 24 }, (_, i) => ({ d: new Date(Date.UTC(2022, i, 1)).toISOString().slice(0, 10), p: 5 }));
  const m = f('paperMarket')({ A: [...old, ...ser(() => 100)] }, null, {}, day(419));
  assert.equal(m.S.A.d[0], day(0));
  assert.equal(m.S.A.d.at(-1), day(418));
});
test('aktielisten erstatter samme aktie i porteføljen, og fonde udelades', () => {
  const own = [{ isin: 'DK1', symbol: 'X.CO', kind: 'aktie' }, { isin: 'F', symbol: '0P.CO', kind: 'fond' }, { isin: 'E', symbol: 'E.AS', kind: 'etf' }], h = { DK1: ser(() => 1), F: ser(() => 1), E: ser(() => 1) };
  const u = plain(f('paperUniverse')(own, h, {}, [{ symbol: 'X.CO', name: 'X', bars: [['2025-01-06', 1, 3, 1, 2]] }, { symbol: 'Y', name: 'Y', bars: null }]));
  assert.deepEqual(Object.keys(u.hist).sort(), ['E', 'X.CO']);
  assert.deepEqual(u.ohlc['X.CO']['2025-01-06'], [1, 3, 1]);
});
test('weekendpunkter og næsten værdiløse papirer sorteres fra', () => {
  const m = f('paperMarket')({ A: [...ser(() => 100), { d: '2025-02-01', p: 100 }], C: ser(() => 0.0001) }, null, {});
  assert.deepEqual(plain(m.ids), ['A']);
  assert.equal(m.S.A.d.length, 420);
});
test('afkast siden live-start og rensning af indstillinger', () => {
  const h = { A: ser(() => 50), [B]: ser((i) => 100 + i) };
  assert.equal(run('maaned', h, { live: day(500) }).stats.live, null);
  const r = run('maaned', h, { live: day(400) });
  assert.ok(r.stats.live > 0 && r.stats.live < r.stats.ret);
  const k = plain(f('paperCfg')({ capital: -1, maxPct: '', start: 'vrøvl' }));
  assert.deepEqual([k.capital, k.maxPct, k.start], [100000, 10, null]);
});
test('risiko-vagt: enkeltaktie, sektor og valuta', () => {
  const r = plain(f('riskCheck')([
    { isin: 'A', name: 'A', value: 50, sec: { kind: 'aktie', symbol: 'AAA', sector: 'Teknologi' } },
    { isin: 'W', name: 'W', value: 50, sec: { kind: 'etf', symbol: 'W.AS', sector_weights: { Teknologi: 20, Finans: 80 } } }], { maxStockPct: 10, maxSectorPct: 50 }));
  assert.deepEqual(r.map((x) => [x.type, x.name, Math.round(x.cut)]), [['stock', 'A', 40], ['currency', 'USD', 10], ['sector', 'Teknologi', 10]]);
});
test('kurtage: minimum, spread og valutaveksling', () => {
  const k = f('paperCfg')({}), fee = f('paperFee');
  assert.equal(fee(1000, 'DKK', k), 29.5);
  assert.equal(fee(100000, 'DKK', k), 150);
  assert.equal(fee(100000, 'USD', k), 400);
  for (const cash of [500, 20000, 1e6]) { const v = f('paperMax')(cash, 'USD', k); assert.ok(Math.abs(v + fee(v, 'USD', k) - cash) < 0.01); }
  assert.deepEqual(['NOVO-B.CO', 'AAPL', 'SAP.DE', 'X.ZZ'].map((s) => f('paperCurOf')(s)), ['DKK', 'USD', 'EUR', '?']);
});
test('bestilte handler viser kun dem, der er plads og penge til', () => {
  const ids = Array.from({ length: 15 }, (_, i) => 'S' + i), hist = Object.fromEntries(ids.map((k, i) => [k, ser((n) => 100 + n * (0.1 + i / 100))]));
  const r = run('trend', hist, { start: day(419), maxHoldings: 4 }, { kinds: Object.fromEntries(ids.map((k) => [k, 'aktie'])) });
  assert.equal(r.trades.length, 0);
  assert.equal(r.pending.length, 4);
});
test('udbytte går til den, der ejede aktien dagen før, og tæller i værdien', () => {
  const hist = { A: ser(() => 100, 300).map((x, i) => ({ ...x, p: i < 290 ? 100 + i * 0.1 : 129 })) }, go = (divs) => plain(f('paperRun')('trend', f('paperMarket')(hist, null, { A: 'aktie' }, null, null, divs), { start: day(260), fee: 0, minFee: 0, fx: 0, spread: 0 }));
  const a = go({}), d = a.trades[0].d, k = hist.A.findIndex((x) => x.d === d), b = go({ A: [[day(100), 5], [d, 5], [day(k + 2), 5]] });
  assert.equal(b.divs.length, 1);
  assert.equal(b.divs[0].d, day(k + 2));
  assert.ok(Math.abs(b.stats.end - a.stats.end - (a.trades[0].value / hist.A[k].p) * 5) < 1e-6);
});
test('alarm: gamle kurser, stille aktie og AI-agent, der hænger', () => {
  const h = (x, now) => plain(f('paperHealth')({ now: new Date(now), ...x })), u = (up, last = '2026-12-22', name = 'A') => ({ name, updated_at: up, bars: [['2026-12-21', 1, 1, 1, 1], [last, 1, 1, 1, 1]] });
  const ai = (x) => ({ name: 'AI-agent', aktiv: true, log: [{ d: '2026-12-22', syn: 'x' }], state: { last: '2026-12-22' }, venter: null, updated_at: '2026-12-23T06:45:00Z', ...x }), ok = [u('2026-12-23T05:30:20Z')];
  assert.deepEqual(h({ list: ok, ais: [ai()] }, '2026-12-23T12:00:00Z'), []);
  assert.deepEqual(h({ list: ok, ais: [ai({ state: { last: '2026-12-21' } })] }, '2026-12-23T06:10:00Z'), []);
  assert.match(h({ list: ok, ais: [ai({ state: { last: '2026-12-21' } })] }, '2026-12-23T12:00:00Z')[0], /ikke kørt/);
  assert.match(h({ list: ok, ais: [ai()] }, '2026-12-24T12:00:00Z')[0], /ikke hentet/);
  assert.deepEqual(h({ list: [u('2026-12-26T05:30:20Z')], ais: [ai()] }, '2026-12-28T12:00:00Z'), []);
  assert.match(h({ list: [...ok, u('2026-12-23T05:30:20Z', '2026-12-01', 'Stille')], ais: [ai()] }, '2026-12-23T12:00:00Z')[0], /Stille/);
  assert.match(h({ list: ok, ais: [ai({ venter: 'b' })] }, '2026-12-23T12:00:00Z')[0], /ventet/);
  assert.match(h({ list: ok, ais: [ai({ log: [{ d: '2026-12-22', fejl: 'Nej' }] })] }, '2026-12-23T12:00:00Z')[0], /Nej/);
  assert.deepEqual(h({ list: ok, ais: [ai({ aktiv: false, log: [{ d: '2026-12-22', fejl: 'Nej' }] })] }, '2026-12-23T12:00:00Z'), []);
  assert.equal(h({ list: [], ais: [] }, '2026-12-23T12:00:00Z').length, 1);
  // Delvis helligdag: kun et mindretal af børserne har åbent, så AI-agenten venter med rette. Har de fleste kurser, skal den have kørt.
  const bars = (n, a, b) => Array.from({ length: n }, () => ({ name: 'A', updated_at: '2026-12-23T05:30:20Z', bars: [[a, 1, 1, 1, 1], [b, 1, 1, 1, 1]] })), open = (n) => bars(n, '2026-12-21', '2026-12-22'), closed = (n) => bars(n, '2026-12-18', '2026-12-21');
  const late = ai({ state: { last: '2026-12-21' } });
  assert.deepEqual(h({ list: [...open(2), ...closed(3)], ais: [late] }, '2026-12-23T12:00:00Z'), []);
  assert.match(h({ list: [...open(3), ...closed(2)], ais: [late] }, '2026-12-23T12:00:00Z')[0], /ikke kørt/);
});

test('gemte rækker: kun fra live-start og kun dage med færdige kurser', () => {
  const M = f('paperMarket')({ A: dipSer }, {}, { A: 'aktie' }), live = day(301), r = f('paperRun')('dip', M, { start: day(260), live, fee: 0.1, minFee: 0, spread: 0 });
  const list = [{ bars: [[day(309)], [day(310)]] }, { bars: [[day(308)]] }], L = plain(f('paperLog')({ dip: r, x: { ok: false, cfg: {} } }, list, day(400)));
  assert.equal(L[0].d, live); assert.equal(L.at(-1).d, day(310)); assert.equal(L.length, 10);
  const buy = L.flatMap((x) => x.handler).find((t) => t.side === 'buy'); assert.ok(buy && buy.reason && !('d' in buy));
  assert.equal(L[0].version, f('PAPER_VERSION')); assert.equal(L[0].regler.live, live);
  assert.equal(plain(f('paperLog')({ dip: r }, list, day(310))).at(-1).d, day(309));
});

test('størrelse efter udsving: rolig aktie fuld plads, urolig mindre, aldrig under 30 %', () => {
  const s = f('paperSize'); assert.equal(s(20), 1); assert.equal(s(50), 0.5); assert.equal(s(500), 0.3); assert.equal(s(null), 1);
  const p = Array.from({ length: 80 }, (_, i) => (i % 2 ? 101 : 100)), v = f('paperVol')(p); assert.equal(v[59], null); assert.ok(Math.abs(v[79] - Math.log(1.01) * Math.sqrt(252) * 100) < 1e-6);
});
test('nødbremse: udløses, holder 5 dage og slipper igen', () => {
  const b = f('paperBrake'); assert.equal(b([100, 99, 96], null), null);
  let eq = [100, 95], x = b(eq, null); assert.equal(x.left, 5);
  let n = 0; while (x && n < 50) { eq.push(95); x = b(eq, x); n++; } assert.equal(n, 9); // 5 dage i vinduet og så 5 rolige, hvor den sidste slipper
  assert.match(b([100, 98, 96, 94.9, 93, 92, 91.5, 91, 89.5], null).why, /måned/);
});
test('nødbremsen stopper køb hos de aktive agenter, men ikke månedsspar', () => {
  const crash = ser((i) => (i < 300 ? 100 + i * 0.5 : 250 - (i - 299) * 4)), h = Object.fromEntries(['A', 'C', 'D', 'E', 'F', 'G'].map((k) => [k, crash])); h[B] = ser((i) => 100 - (i > 300 ? (i - 300) * 0.8 : 0), 380);
  const kinds = Object.fromEntries(Object.keys(h).map((k) => [k, 'aktie'])); kinds[B] = 'etf';
  const r = run('dip', h, { maxPct: 16 }, { kinds }), eq = r.equity; let brk = null; const on = {};
  eq.forEach((e, i) => { brk = f('paperBrake')(eq.slice(Math.max(0, i - 21), i + 1).map((q) => q.v), brk); if (brk && eq[i + 1]) on[eq[i + 1].d] = 1; });
  assert.ok(Object.keys(on).length > 3); assert.ok(r.trades.every((t) => t.side === 'sell' || !on[t.d]));
  assert.equal(run('maaned', h, {}, { kinds }).brake, null);
});

test('paperPrices: antal, gennemsnitlig købskurs og salgskurs, også uden gemt kurs', () => {
  const at = (id, d) => ({ '2026-01-01': 100, '2026-01-02': 200, '2026-01-05': 180 })[d];
  const r = plain(f('paperPrices')([
    { d: '2026-01-01', isin: 'A', side: 'buy', value: 1000 },
    { d: '2026-01-02', isin: 'A', side: 'buy', value: 2000 },
    { d: '2026-01-05', isin: 'A', side: 'sell', value: 900 },
    { d: '2026-01-06', isin: 'A', side: 'sell', value: 100 },
  ], at));
  assert.deepEqual([r.trades[1].qty, r.trades[1].buyPx, r.trades[1].sellPx], [10, 200, null]);
  assert.deepEqual([r.trades[2].qty, r.trades[2].buyPx, r.trades[2].sellPx], [5, 150, 180]);
  assert.equal(r.trades[3].qty, undefined); // ingen kurs den dag: vis intet i stedet for et gæt
  assert.deepEqual(r.pos.A, { qty: 15, avg: 150 });
});

test('paperRun: antal gange kurs giver beløbet på hver handel', () => {
  const r = run('trend', { A: ser((i) => 100 + 20 * Math.sin(i / 25)), C: ser((i) => 50 + i * 0.1), [B]: ser((i) => 100 + i * 0.05) }, {});
  assert.ok(r.trades.length > 2);
  for (const t of r.trades) assert.ok(Math.abs(t.qty * t.px - t.value) < 1e-6);
  const p = plain(f('paperPrices')(r.trades, () => null));
  for (const h of r.positions) assert.ok(p.pos[h.isin].qty > 0);
  assert.equal(Object.keys(p.pos).length, r.positions.length);
});

test('live starter med kontanter og uden aktier; afprøvningen er adskilt og slutter dagen før', () => {
  const h = { A: ser((i) => 100 + i), C: ser((i) => 90 + i * 0.5), [B]: ser((i) => 100 + i * 0.05) }, live = day(400), cfg = { start: day(260), live, minFee: 0 }, kinds = { A: 'aktie', C: 'aktie' };
  const M = f('paperMarket')(h, null, kinds), old = f('paperMarket')(h, null, kinds, live);
  for (const key of ['trend', 'dip', 'momentum', 'rebalancering', 'maaned']) {
    const r = plain(f('paperLive')(key, M, cfg)), t = plain(f('paperTrial')(key, old, cfg));
    assert.deepEqual(r.equity[0], { d: live, v: 100000 }, key);
    assert.ok(r.trades.every((x) => x.d > live) && r.positions.every((p) => p.since > live), key);
    assert.equal(t.equity.at(-1).d, day(399), key);
    assert.ok(t.trades.every((x) => x.d < live), key);
  }
  assert.ok(plain(f('paperLive')('trend', M, cfg)).trades.length && plain(f('paperTrial')('trend', old, cfg)).trades.length);
});
test('startdagens kurser mangler endnu: kun kontanter, ingen ordrer og intet gemt', () => {
  const M = f('paperMarket')({ A: ser((i) => 100 + i) }, null, { A: 'aktie' }), r = f('paperLive')('trend', M, { live: day(420) });
  assert.equal(r.ok, true); assert.equal(r.stats.end, 100000); assert.equal(r.pending.length + r.positions.length, 0);
  assert.deepEqual(plain(f('paperLog')({ trend: r }, [{ bars: [[day(419)]] }], day(430))), []);
});
