// Eksamen i exam.js, med opdigtede kurser. Kør: cd tests && node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const c = vm.createContext({});
for (const n of ['paper.js', 'exam.js']) vm.runInContext(readFileSync(new URL('../' + n, import.meta.url), 'utf8'), c);
const f = (name) => vm.runInContext(name, c), plain = (x) => JSON.parse(JSON.stringify(x));
const day = (n) => new Date(Date.UTC(2025, 0, 6 + Math.floor(n / 5) * 7 + (n % 5))).toISOString().slice(0, 10);
const line = (n, g) => Array.from({ length: n }, (_, i) => ({ d: day(i), v: g(i) }));
const index = (n, g) => ({ d: Array.from({ length: n }, (_, i) => day(i)), p: Array.from({ length: n }, (_, i) => g(i)) });
const judge = (x, practice) => plain(f('examJudge')({ sells: 40, fees: 0, trials: 5, ...x }, practice));
const st = (e) => Object.fromEntries(e.gates.map((g) => [g.id, g.status]));

test('for få dage: intet krav bliver bedømt, heller ikke når tallene er dårlige', () => {
  const e = judge({ P: line(126, (i) => 1000 - i), index: index(126, (i) => 100 + i) });
  assert.equal(e.days, 125); assert.equal(e.verdict, 'early'); assert.equal(e.luck, null);
  assert.ok(e.gates.filter((g) => !['time', 'sells'].includes(g.id)).every((g) => g.status === 'early' && g.val === null));
});
test('tom kurve og én dag giver ingen fejl', () => {
  for (const n of [0, 1]) assert.equal(judge({ P: line(n, () => 1000), index: index(5, () => 100) }).verdict, 'early');
});
test('kan dumpe efter et halvt år, men først bestå efter et helt og med nok salg', () => {
  const good = (n, sells) => judge({ P: line(n, (i) => 1000 + i), index: index(n, (i) => 100 + i * 0.05), sells });
  assert.equal(good(200, 40).verdict, 'early'); assert.equal(good(253, 40).verdict, 'ok'); assert.equal(good(253, 29).verdict, 'early');
  assert.equal(judge({ P: line(127, () => 1000), index: index(127, (i) => 100 + i) }).verdict, 'no');
});
test('AI: dobbelte omkostninger og uden den bedste aktie', () => {
  const x = { P: line(253, (i) => 1000 + i * 0.5), index: index(253, (i) => 100 + i * 0.03) };
  assert.equal(st(judge(x)).double, 'ok'); assert.equal(st(judge({ ...x, fees: 100 })).double, 'no');
  assert.equal(st(judge({ ...x, best: { isin: 'A', v: 20 } })).single, 'ok'); assert.equal(st(judge({ ...x, best: { isin: 'A', v: 100 } })).single, 'no');
  assert.deepEqual(plain(f('examBest')([{ isin: 'A', pnl: 5 }, { isin: 'B', pnl: 7 }], [{ isin: 'A', gain: 4 }], [{ isin: 'B', value: 1 }])), { isin: 'A', v: 9 });
});
test('varianter: mindst 80 % skal slå indekset', () => {
  const v = (w) => Array.from({ length: 10 }, (_, i) => ({ label: 'v' + i, ret: i < w ? 1 : -1 })), x = { P: line(253, (i) => 1000 + i), index: index(253, () => 100), double: 0.1 };
  assert.equal(st(judge({ ...x, variants: v(8) })).robust, 'ok'); assert.equal(st(judge({ ...x, variants: v(7) })).robust, 'no');
  for (const k of f('EXAM_RULES')) { const V = plain(f('examVariants')(k)); assert.ok(V.length >= 4); for (const q of V) assert.notEqual(q.tune[q.name], f('PAPER_TUNE')[k][q.name]); }
});
test('held-tjek: flere forsøg giver større chance for held', () => {
  assert.ok(Math.abs(f('examTail')(1.96) - 0.025) < 1e-4); assert.ok(Math.abs(f('examTail')(-1) - 0.8413) < 1e-4);
  const P = line(253, (i) => 1000 + i * 0.4 + 9 * Math.sin(i * 1.3)), I = line(253, () => 100), a = f('examLuck')(P, I, 1), b = f('examLuck')(P, I, 20);
  assert.ok(a > 0 && a < b && b <= 1);
});
test('eksamen begynder forfra ved ændret regel eller model', () => {
  const g = f('examFrom'), live = '2026-12-22';
  assert.equal(g('dip', live, [{ d: '2026-12-23', agent: null, nulstiller: false }]), live);
  assert.equal(g('dip', live, [{ d: '2027-02-01', agent: null, nulstiller: true }, { d: '2027-03-01', agent: 'trend', nulstiller: true }]), '2027-02-01');
  const L = [['2026-12-22', 'a'], ['2027-01-05', 'a'], ['2027-01-06', 'b'], ['2027-01-07', 'b']].map(([d, model]) => ({ d, model, syn: 'x' }));
  assert.equal(g('ai', live, [{ d: '2027-02-01', agent: null, nulstiller: true }], L), '2027-01-06');
});
test('regelagent: gennemregninger springes over, så længe det er for tidligt', () => {
  const ser = (h) => Array.from({ length: 420 }, (_, i) => ({ d: day(i), p: h(i) })), M = f('paperMarket')({ A: ser((i) => 100 + i * 0.3 + 9 * Math.sin(i / 9)), IE00B4L5Y983: ser((i) => 100 + i * 0.05) }, null, { A: 'aktie' });
  const go = (n) => { const cfg = f('paperCfg')({ live: day(n), minFee: 0 }); let runs = 0; const e = f('examRule')('trend', f('paperLive')('trend', M, cfg), M.S.IE00B4L5Y983, cfg, (k, s, t) => { runs++; return f('paperLive')(k, M, s, t); }, cfg.live, 3); return [runs, plain(e)]; };
  assert.equal(go(400)[0], 0); const [runs, e] = go(260); assert.equal(runs, 5); assert.equal(st(e).robust !== 'early', true);
});
test('dobbelte omkostninger holder sig inden for det, indstillingerne tillader', () => {
  const d = plain(f('paperCfg')(f('examDouble')(f('paperCfg')({ fee: 4, minFee: 300 })))); assert.equal(d.fee, 5); assert.equal(d.minFee, 500); assert.equal(d.fx, 0.5);
});
test('loggen samler ens forsøg fra samme dag, nyeste dag først', () => {
  const t = (d, slags, udfald, titel) => ({ d, slags, udfald, titel });
  const G = plain(f('trialGroups')([t('2026-12-23', 'regel', 'beholdt', 'a'), t('2026-12-22', 'agent', 'maales', 'b'), t('2026-12-22', 'agent', 'maales', 'c'), t('2026-12-22', 'ide', 'droppet', 'd'), t('2026-12-22', 'ide', 'ide', 'e')]));
  assert.deepEqual(G.map((g) => g.map((x) => x.titel)), [['a'], ['e'], ['d'], ['c', 'b']]);
  assert.deepEqual(plain(f('trialGroups')([])), []);
});
