// Ordreregler i orders.js, med opdigtede tal. Kør: cd tests && node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('../orders.js', import.meta.url), 'utf8');
const c = vm.createContext({});
vm.runInContext(SRC, c);
const check = (o, cfg, ctx) => JSON.parse(JSON.stringify(vm.runInContext('checkOrder', c)(o, cfg, ctx)));
const now = Date.now();
const order = { side: 'buy', quantity: 10, amount: 2000, instrumentType: 'stock', accountId: 'a', createdAt: new Date(now - 3600e3).toISOString(), status: 'approved', approvedAt: new Date(now).toISOString() };
const cfg = { allowedAccounts: ['a'] };

test('godkendt aktieordre inden for grænser er ok', () => assert.equal(check(order, cfg, { now }).ok, true));
test('uden godkendelse sendes intet som standard', () => {
  const r = check({ ...order, status: 'ny', approvedAt: null }, cfg, { now });
  assert.deepEqual(r.why, ['Mangler godkendelse']);
});
test('ETF afvises', () => assert.ok(check({ ...order, instrumentType: 'etf' }, cfg, { now }).why.some((w) => w.includes('ETF'))));
test('beløbsgrænser og dækning', () => {
  assert.equal(check({ ...order, amount: 6000 }, cfg, { now }).ok, false);
  assert.equal(check(order, cfg, { now, spentToday: 9000 }).ok, false);
  assert.equal(check(order, cfg, { now, cash: 100 }).ok, false);
});
test('ikke-tilladt depot og udløbet forslag afvises', () => {
  assert.equal(check({ ...order, accountId: 'b' }, cfg, { now }).ok, false);
  assert.equal(check({ ...order, createdAt: new Date(now - 48 * 3600e3).toISOString() }, cfg, { now }).ok, false);
});
test('autonomi kræver eksplicit opt-in pr. depot', () => {
  const o = { ...order, status: 'ny', approvedAt: null };
  assert.equal(check(o, { ...cfg, mode: 'autonomous' }, { now }).ok, false);
  assert.equal(check(o, { ...cfg, mode: 'autonomous', autonomousAccounts: ['a'] }, { now }).ok, true);
});
