// Tjek efter import, med opdigtede tal
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const src = ['calc.js', 'importtjek.js'].map((f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n');
const day = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
let n = 0;
const tx = (account_id, d, tx_type, amount, x = {}) => ({ id: ++n, account_id, booking_date: d, tx_type, amount, isin: null, security: null, quantity: null, note: null, ...x });
function run(data, code = 'importIssues().map(i=>i.key.split("-")[0])') {
  const c = vm.createContext({ console, kr: (v) => Math.round(v) + ' kr.', PD: (k, d) => d, DATA: { secs: {}, txs: [], ...data } });
  vm.runInContext(src + ';accounts=DATA.accounts;secs=DATA.secs;txs=DATA.txs;', c);
  return JSON.parse(JSON.stringify(vm.runInContext(code, c)));
}
const A = { id: 'a', name: 'Depot', account_type: 'frie_midler', nordnet_match: '111111' };
const K = { id: 'k', name: 'ASK', account_type: 'aktiesparekonto', nordnet_match: '222222' };
const xfer = [tx('a', day(1), 'HÆVNING', -59000, { note: 'Internal to 222222' }), tx('k', day(1), 'INDSÆTTELSE', 59000, { note: 'Internal from 111111' })];

test('overførsel uden dækkende indbetaling giver minus på depotet, men ikke fejl i overførslen', () => {
  assert.deepEqual(run({ accounts: [A, K], txs: xfer }), ['minus']);
  assert.match(run({ accounts: [A, K], txs: xfer }, 'cashIssues()[0].body'), /59000 kr\. til ASK .*indbetaling/);
  assert.deepEqual(run({ accounts: [A, K], txs: [tx('a', day(1), 'INDBETALING', 59000), ...xfer] }), []);
});
test('overførsel, der kun findes på den ene konto', () => {
  assert.deepEqual(run({ accounts: [A, K], txs: [tx('a', day(3), 'INDBETALING', 59000), xfer[0]] }), ['overf']);
});
test('en skattebetaling delt i to rækker er ikke en fejl', () => {
  assert.deepEqual(run({ accounts: [A, K], txs: [tx('a', day(3), 'INDBETALING', 800), tx('a', day(2), 'HÆVNING', -800, { note: 'Internal to 222222' }),
    tx('k', day(2), 'SKATTEINDBETALING ASK', 748.9, { note: 'Internal from 111111' }), tx('k', day(2), 'INDSÆTTELSE', 51.1, { note: 'Internal from 111111' })] }), []);
});
test('salg uden køb, manglende kurs og skattekategori, og fond uden for listen på ASK', () => {
  const buy = (acc, isin) => tx(acc, day(4), 'KØBT', -100, { isin, security: isin, quantity: 1 });
  const base = { accounts: [A, K], txs: [tx('a', day(9), 'INDBETALING', 900), tx('k', day(9), 'INDBETALING', 900)] };
  assert.deepEqual(run({ ...base, txs: [...base.txs, buy('a', 'X'), tx('a', day(2), 'SOLGT', 300, { isin: 'X', security: 'X', quantity: 3 })] }), ['salg']);
  assert.deepEqual(run({ ...base, secs: { E: { isin: 'E', kind: 'etf' } }, txs: [...base.txs, buy('k', 'E')] }), ['kurs', 'skat']);
  assert.deepEqual(run({ ...base, secs: { E: { isin: 'E', kind: 'etf', price: 100, skattekategori: 'kapitalindkomst' } }, txs: [...base.txs, buy('k', 'E')] }), ['ask']);
});
test('kun nye papirer og fonde uden skattekategori slås op', () => {
  const sec = (isin, x) => [isin, { isin, price: 100, kind: 'aktie', region: 'USA', ...x }];
  const txs = ['N', 'G', 'F', 'V'].map((i) => tx('a', day(4), 'KØBT', -100, { isin: i, security: i, quantity: 1 }));
  const secs = Object.fromEntries([sec('N'), sec('G'), sec('F', { kind: 'etf', sector: 'Industri' }), sec('V', { kind: null, price: 0 })]);
  assert.deepEqual(run({ accounts: [A], secs, txs }, 'lookupIsins(["N"])').sort(), ['F', 'N']);
});
