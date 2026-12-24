// Beregningerne i calc.js, med opdigtede tal. Kør: cd tests && node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('../calc.js', import.meta.url), 'utf8');
const Y = new Date().getFullYear();
let n = 0;
const tx = (account_id, booking_date, tx_type, amount, x = {}) => ({ id: String(++n), account_id, booking_date, tx_type, amount, isin: null, security: null, quantity: null, price: null, fees: null, result: null, note: null, ...x });
function app(data) {
  const c = vm.createContext({ console, kr: (v) => Math.round(v) + ' kr.', PD: (k, d) => d, DATA: { accounts: [], secs: {}, txs: [], hist: {}, rules: [], ...data } });
  vm.runInContext(SRC + ';accounts=DATA.accounts;secs=DATA.secs;txs=DATA.txs;hist=DATA.hist;rules=groupRules(DATA.rules);', c);
  return (code) => JSON.parse(JSON.stringify(vm.runInContext(code, c) ?? null));
}
const free = { id: 'a', name: 'Depot', account_type: 'frie_midler', owner: 'Test' };
const ask = { id: 'k', name: 'ASK', account_type: 'aktiesparekonto', owner: 'Test' };
const total = `(()=>{const R=compute(),s=k=>Object.values(R.acc).reduce((t,a)=>t+(a[k]||0),0),L=R.series.at(-1);
  return{afkast:s('value')-s('cost')+s('realized')+s('div')+s('fees'),kontrol:L.value+L.cash-L.flow,real:s('realized')}})()`;

test('gevinst på et papir i dollar regnes i kroner, ikke med Nordnets Resultat', () => {
  const run = app({ accounts: [free], secs: { US1: { isin: 'US1', kind: 'aktie' } }, txs: [
    tx('a', '2024-01-02', 'INDBETALING', 7000),
    tx('a', '2024-01-03', 'KØBT', -7000, { isin: 'US1', quantity: 10, price: 100 }),
    tx('a', '2024-06-03', 'SOLGT', 10500, { isin: 'US1', quantity: 10, price: 150, result: 500 })] });
  assert.equal(run(total).real, 3500);
});

test('afkast = værdi + kontanter − indskud, også med udbytte, gebyr, ombytning og indløsning', () => {
  const run = app({ accounts: [free], secs: { B: { isin: 'B', kind: 'aktie', price: 30 } }, txs: [
    tx('a', '2024-01-02', 'INDBETALING', 5000),
    tx('a', '2024-01-03', 'KØBT', -4000, { isin: 'A', quantity: 100, price: 40 }),
    tx('a', '2024-02-01', 'UDBYTTE', 100, { isin: 'A' }), tx('a', '2024-02-01', 'UDBYTTESKAT', -27, { isin: 'A' }), tx('a', '2024-02-02', 'DEPOTRENTE', -9),
    tx('a', '2024-03-01', 'BYTTE OVERF. VP', 0, { isin: 'A', quantity: 100 }), tx('a', '2024-03-01', 'BYTTE INDLÆG  VP', 0, { isin: 'B', quantity: 50.5 }),
    tx('a', '2024-03-04', 'DECIMALER OVERF. VP', 25, { isin: 'B', quantity: 0.5, result: -3 }), tx('a', '2024-03-04', 'DECIMALER LIKVID', 25, { isin: 'B', quantity: 0.5 }),
    tx('a', '2024-05-01', 'SOLGT', 600, { isin: 'B', quantity: 20, price: 30, result: 1 })] });
  const r = run(total);
  assert.ok(Math.abs(r.afkast - r.kontrol) < 1e-6, JSON.stringify(r));
});

test('loft på aktiesparekonto: værdi ved årsskiftet plus årets nettoindskud', () => {
  const run = app({ accounts: [ask], secs: { E: { isin: 'E', kind: 'etf', price: 200 } },
    hist: { E: [{ d: `${Y - 1}-12-30`, p: 150 }, { d: `${Y}-01-05`, p: 200 }] }, rules: [{ key: 'ask_loft', year: Y, value: 174200 }, { key: 'ask_loft', year: Y + 1, value: 179300 }],
    txs: [tx('k', `${Y - 1}-03-01`, 'INDSÆTTELSE', 50000), tx('k', `${Y - 1}-03-02`, 'KØBT', -50000, { isin: 'E', quantity: 500, price: 100 }),
      tx('k', `${Y}-01-02`, 'INDSÆTTELSE', 10000), tx('k', `${Y}-01-02`, 'SKATTEINDBETALING ASK', 900)] });
  assert.equal(run('loftInfo(accounts[0])').rem, 174200 - 75000 - 10000);
  assert.equal(run('loftNext(accounts[0])').rem, 179300 - (100000 + 10900));
});

test('skat for et tidligere år bruger det års satser og påvirkes ikke af periodevælgeren', () => {
  const run = app({ accounts: [free], secs: { A: { isin: 'A', kind: 'aktie' } },
    rules: [{ key: 'aktie_progression', year: 2025, value: 1000 }, { key: 'aktie_progression', year: 2026, value: 5000 }],
    txs: [tx('a', '2025-01-02', 'KØBT', -1000, { isin: 'A', quantity: 10 }), tx('a', '2025-06-02', 'SOLGT', 4000, { isin: 'A', quantity: 10 })] });
  const want = 0.27 * 1000 + 0.42 * 2000;
  assert.equal(run('taxEstimate(2025)[0].total'), want);
  assert.equal(run("period={from:'2026-06-01',to:null};taxEstimate(2025)[0].total"), want);
  assert.equal(run('taxEstimate(2026)[0].total'), 0);
});

test('satser: årets, ellers nærmeste før, ellers første', () => {
  const run = app({ rules: [{ key: 'ask_loft', year: 2027, value: 3 }, { key: 'ask_loft', year: 2025, value: 1 }] });
  assert.deepEqual(run("[2024,2025,2026,2027,2030].map(y=>RV('ask_loft',y))"), [1, 1, 1, 3, 3]);
});

test('import læser danske tal og datoer', () => {
  const run = app({});
  const r = run("parseNordnet('Id;Bogføringsdag;Depot;Transaktionstype;ISIN;Antal;Beløb\\n7;01-12-2026;99;KØBT;DK1;2;-1.234,50')");
  assert.equal(r[0].amount, -1234.5); assert.equal(r[0].booking_date, '2026-12-01');
});

const iso = (d) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
const days = (n, p) => Array.from({ length: n + 1 }, (_, i) => ({ d: iso(i - n), p: p(i, n) }));

test('dag for dag: indskud tæller ikke som afkast, og sidste punkt er værdien nu', () => {
  const run = app({ accounts: [free], secs: { A: { isin: 'A', kind: 'aktie', price: 120 } }, hist: { A: days(60, () => 100) }, txs: [
    tx('a', iso(-50), 'INDBETALING', 1000), tx('a', iso(-50), 'KØBT', -1000, { isin: 'A', quantity: 10 }),
    tx('a', iso(-20), 'INDBETALING', 2000), tx('a', iso(-20), 'KØBT', -2000, { isin: 'A', quantity: 20 })] });
  const s = run(`dailySeries(compute(),'${iso(-30)}')`);
  assert.equal(s[0].value, 1000); assert.equal(s[0].netDep, 1000); assert.equal(s[0].gain, 0);
  assert.deepEqual([s.at(-2).value, s.at(-2).cost, s.at(-2).gain], [3000, 3000, 0]);
  assert.deepEqual([s.at(-1).d, s.at(-1).value, s.at(-1).gain], [iso(0), 3600, 600]);
  assert.ok(s.every((x) => ![0, 6].includes(new Date(x.d + 'T12:00:00').getDay()) || x.d === iso(0)));
});

test('kursændring måles fra sidste lukkekurs før datoen og er ukendt, når kursen er for gammel', () => {
  const run = app({ secs: { A: { isin: 'A', price: 110 }, B: { isin: 'B', price: 5 } }, hist: { A: days(30, (i, n) => (i < n - 5 ? 80 : 100)), B: [{ d: iso(-60), p: 4 }] } });
  assert.ok(Math.abs(run(`priceChange('A','${iso(0)}')`) - 0.1) < 1e-9);
  assert.ok(Math.abs(run(`priceChange('A','${iso(-10)}')`) - 0.375) < 1e-9);
  assert.equal(run(`priceChange('B','${iso(0)}')`), null);
  assert.equal(run(`priceChange('X','${iso(0)}')`), null);
});

test('indeks: en portefølje, der kun ejer indekset, følger indekset', () => {
  const H = [['2025-01-31', 100], ['2025-02-28', 110], ['2025-03-31', 121]].map(([d, p]) => ({ d, p }));
  const run = app({ accounts: [free], secs: { W: { isin: 'W', kind: 'etf', price: 121 } }, hist: { W: H }, txs: [tx('a', '2025-01-31', 'INDBETALING', 1000), tx('a', '2025-01-31', 'KØBT', -1000, { isin: 'W', quantity: 10 })] });
  const x = run("indexPath(compute().series,'W')");
  assert.ok(Math.abs(x.o - 0.21) < 1e-3 && Math.abs(x.r - 0.21) < 1e-3, JSON.stringify([x.o, x.r]));
  assert.equal(run("indexPath(compute().series,'findes-ikke').why"), 'hist');
});

test('frister ved årsskiftet: dage tilbage, overskredet og ukendt år', () => {
  const run = app({});
  const d = (k, t) => run(`deadline('${k}',new Date('${t}'))`);
  assert.equal(d('ald', '2026-12-24T22:00').days, 6);
  assert.equal(d('ald', '2026-12-30T15:59').past, false);
  assert.equal(d('ald', '2026-12-30T16:01').past, true);
  assert.equal(d('salg', '2026-12-30T16:01').past, false);
  assert.equal(d('salg', '2026-12-31T09:00').past, true);
  assert.equal(d('salg', '2027-12-01T09:00'), null);
});
