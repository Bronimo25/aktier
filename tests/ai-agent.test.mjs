// AI-agentens regnskab og grænser, med opdigtede kurser. Kør: cd tests && node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { accept, advance, critique, equity, fee, fresh, learn, market, table, usd, trace, brake } from '../supabase/functions/aktie-ai-agent/engine.js';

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
  assert.ok(Math.abs(usd({ input_tokens: 1e5, output_tokens: 1e4, server_tool_use: { web_search_requests: 5 } }, 'claude-sonnet-5-6') - 0.2) < 1e-9);
  assert.ok(Math.abs(usd({ input_tokens: 1e5, output_tokens: 1e4 }, 'claude-opus-5-6') - 0.3) < 1e-9);
  assert.ok(Math.abs(usd({ input_tokens: 2e5, output_tokens: 1e4 }, 'claude-haiku-5-5') - 0.0625) < 1e-9);
});
test('udbytte og erfaring: resultatet tæller udbytte med, og kun lukkede positioner kan give en erfaring', () => {
  const R = rows(); R[0].divs = [[day(292), 9], [day(294), 2]];
  const m = market(R, day(300)), s0 = fresh(day(290)), cut = (n) => ({ ...m, days: m.days.filter((d) => d <= day(n)) });
  const a = advance({ ...s0, pend: accept(s0, m.M, [want()], day(292)).pend }, cut(295));
  assert.deepEqual(a.rows.flatMap((x) => x.divs), [{ symbol: 'A.CO', value: 200 }]);
  const z = advance({ ...a.state, pend: accept(a.state, m.M, [want({ side: 'saelg', andel: 100 })], day(296)).pend }, m).state;
  assert.equal(z.closed.length, 1);
  assert.ok(Math.abs(z.closed[0].pnl - (equity(z) - 100000)) < 1e-6);
  assert.equal(learn(z, []).closed.length, 1);
  const l = learn(z, [{ symbol: 'B', fremover: 'x' }, { symbol: 'A.CO', troede: 'a', skete: 'b', fremover: 'c' }]);
  assert.deepEqual([l.rows.length, l.rows[0].symbol, l.closed.length], [1, 'A.CO', 0]);
});
test('kritik: kun foreslåede aktier, kendt alvor og rigtige links', () => {
  const k = critique({ samlet: 'x', punkter: [{ symbol: 'GME', imod: 'nej', alvor: 'hoej' }, { symbol: 'A.CO', imod: 'dyr', alvor: 'vild', kilder: ['javascript:1', 'https://a.dk/b'] }] }, [{ symbol: 'A.CO' }, { symbol: 'B' }]);
  assert.deepEqual(k, { samlet: 'x', punkter: [{ symbol: 'A.CO', imod: 'dyr', alvor: 'mellem', src: ['https://a.dk/b'] }] });
});

test('spor: søgninger, læste sider, svar og forbrug', () => {
  const r = trace('udkast', { model: 'm', stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 2, server_tool_use: { web_search_requests: 1 } }, content: [
    { type: 'server_tool_use', name: 'web_search', input: { query: 'novo' } }, { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: 'https://a.dk', title: 'A', encrypted_content: 'x' }] },
    { type: 'tool_use', name: 'aflever', input: { ordrer: [] } }] }, 'aflever', 'nu', 'claude-sonnet-5-6');
  assert.deepEqual(r.soegt, ['novo']); assert.deepEqual(r.laest, [{ url: 'https://a.dk', titel: 'A' }]); assert.deepEqual(r.svar, { ordrer: [] });
  assert.equal(r.forbrug.ind, 10); assert.equal(r.forbrug.soegninger, 1);
});

test('nødbremse og størrelse efter udsving', () => {
  const wild = (i) => 100 * (i % 2 ? 1.04 : 1), m = market([{ ...rows(wild)[0], regnskab: { d: day(305), est: true } }, rows()[1]], day(300)), s = fresh(day(290));
  assert.equal(m.M.B.cap, 10); assert.ok(m.M['A.CO'].cap >= 3 && m.M['A.CO'].cap < 5);
  assert.equal(accept(s, m.M, [want()], day(300)).orders[0].andel, m.M['A.CO'].cap);
  assert.ok(table(m.M).includes(day(305) + ' (skøn)'));
  const hit = { ...s, brake: { left: 5, why: 'x' }, pend: [{ symbol: 'B', side: 'koeb', andel: 10, from: day(291) }] };
  assert.equal(accept(hit, m.M, [want()], day(300)).rejected[0].why, 'nødbremsen er slået til'); assert.deepEqual(accept(hit, m.M, [], day(300)).pend, []);
  assert.deepEqual(advance(hit, { ...m, days: [day(291)] }).state.pos, {});
  assert.equal(brake([100, 95], null).left, 5); assert.equal(brake([100, 100], { left: 1 }), null);
  // Et stort fald i en aktie, agenten ejer, slår bremsen til
  const c = market(rows((i) => (i < 295 ? 100 : 40)), day(300)), h = { ...fresh(day(293)), cash: 90000, pos: { 'A.CO': { qty: 100, cost: 10000, since: day(200), mark: 100, md: day(293) } } };
  assert.ok(advance(h, c).state.brake);
});

test('en dag, hvor kun få aktier har fået kurser, venter til resten er der', () => {
  const R = Array.from({ length: 5 }, (_, i) => ({ symbol: 'S' + i, name: 'S', region: 'USA', bars: bars(() => 10).filter((b) => i === 0 || b[0] < day(299)) }));
  const m = market(R, day(300)), s = fresh(day(297)), w = { ...s, pend: accept(s, m.M, [want({ symbol: 'S1' })], day(299)).pend };
  assert.equal(m.days.at(-1), day(298));
  const r = advance(w, m); assert.equal(r.state.last, day(298)); assert.equal(r.state.pend.length, 1);
  const full = advance(r.state, market(R.map((x) => ({ ...x, bars: bars(() => 10) })), day(300)));
  assert.equal(full.rows.at(-1).trades[0].d, day(299)); // handlet på den rigtige dag
});
