// AI-agentens regnskab og grænser, med opdigtede kurser. Kør: cd tests && node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { accept, advance, equity, fee, fresh, market, table, usd } from '../supabase/functions/aktie-ai-agent/engine.js';

const day = (n) => new Date(Date.UTC(2026, 0, 5 + Math.floor(n / 5) * 7 + (n % 5))).toISOString().slice(0, 10);
const bars = (g, n = 300) => Array.from({ length: n }, (_, i) => [day(i), g(i), g(i), g(i), g(i)]);
const rows = (g = () => 100) => [{ symbol: 'A.CO', name: 'A', region: 'DK', bars: bars(g) }, { symbol: 'B', name: 'B', region: 'USA', bars: bars(() => 50) }];
const want = (x = {}) => ({ symbol: 'A.CO', side: 'koeb', andel: 10, begrundelse: 'x', kilder: [], ...x });

test('køb udføres første dag fra "from", og regnskabet går op efter salg', () => {
  const m = market(rows((i) => 100 + i), day(300)), s0 = fresh(day(290));
  const s1 = { ...s0, pend: accept(s0, m.M, [want()], day(292)).pend };
  const r = advance(s1, { ...m, days: m.days.filter((d) => d <= day(294)) });
  assert.equal(r.rows.flatMap((x) => x.trades)[0].d, day(292));
  assert.ok(Math.abs(r.state.pos['A.CO'].qty * 392 - 10000) < 1e-6);
  const s2 = { ...r.state, pend: accept(r.state, m.M, [want({ side: 'saelg', andel: 100 })], day(295)).pend }, z = advance(s2, m), t = z.rows.flatMap((x) => x.trades)[0];
  assert.ok(Math.abs(equity(z.state) - 100000 - t.pnl) < 1e-6);
  assert.deepEqual(z.state.pos, {});
});
test('grænser: ukendt aktie, for stor andel, salg uden beholdning og for mange ordrer', () => {
  const m = market(Array.from({ length: 8 }, (_, i) => ({ symbol: 'S' + i, name: 'S', region: 'USA', bars: bars(() => 10) })), day(300)), s = fresh(day(299));
  const a = accept(s, m.M, [want({ symbol: 'GME' }), want({ symbol: 'S0', side: 'saelg' }), ...[1, 2, 3, 4, 5, 6].map((i) => want({ symbol: 'S' + i, andel: 80 }))], day(300));
  assert.equal(a.orders.length, 5);
  assert.ok(a.orders.every((o) => o.andel === 10));
  assert.deepEqual(a.rejected.map((x) => x.why), ['ikke på listen', 'ejer den ikke', 'over 5 ordrer']);
  assert.deepEqual(accept(s, m.M, 'vrøvl', day(300)).orders, []);
});
test('gentagne køb kommer ikke over 10 %, og der lånes ikke', () => {
  const m = market(rows(), day(300)); let s = fresh(day(280));
  for (let i = 281; i < 290; i++) s = advance({ ...s, pend: accept(s, m.M, [want(), want({ symbol: 'B' })], day(i)).pend }, { ...m, days: [day(i)] }).state;
  const E = equity(s);
  assert.ok(Object.values(s.pos).every((p) => (p.qty * p.mark) / E < 0.1005));
  assert.ok(s.cash > 0);
});
test('aktiesplit ændrer ikke værdien', () => {
  const s = { ...fresh(day(298)), cash: 0, pos: { B: { qty: 10, cost: 900, since: day(200), mark: 100, md: day(298) } } };
  const r = advance(s, market(rows(), day(300)));
  assert.equal(equity(r.state), 1000);
  assert.equal(r.state.pos.B.qty, 20);
});
test('dagens kurs er ikke med, tabel og pris', () => {
  const m = market(rows(), day(299));
  assert.equal(m.days.at(-1), day(298));
  assert.equal(table(m.M).split('\n').length, 3);
  assert.equal(fee(1000, 'A.CO'), 29.5);
  assert.ok(Math.abs(usd({ input_tokens: 1e5, output_tokens: 1e4, server_tool_use: { web_search_requests: 5 } }) - 0.2) < 1e-9);
});
