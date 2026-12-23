import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../supabase/functions/aktie-paper-cron/bars.js';

const T = (d, h = 8) => Date.parse(`${d}T0${h}:00:00Z`) / 1000;
const reply = (close, meta = {}, days = ['2026-12-21', '2026-12-22']) => ({ meta: { currency: 'DKK', gmtoffset: 3600, regularMarketPrice: 105, regularMarketTime: T('2026-12-22') + 28000, regularMarketDayHigh: 107, regularMarketDayLow: 99, ...meta },
  timestamp: days.map((d) => T(d)), indicators: { quote: [{ open: close, high: close, low: close, close }] } });

test('tom lukkekurs om morgenen udfyldes med seneste kurs', () => {
  assert.deepEqual(parse(reply([100, null])).bars.at(-1), { d: '2026-12-22', o: null, h: 107, l: 99, c: 105 });
});
test('mangler dagen helt, tilføjes den', () => {
  assert.equal(parse(reply([100], {}, ['2026-12-21'])).bars.at(-1).d, '2026-12-22');
});
test('en rigtig lukkekurs overskrives ikke, og ældre huller gættes ikke', () => {
  assert.equal(parse(reply([100, 104])).bars.at(-1).c, 104);
  assert.deepEqual(parse(reply([null, 104])).bars.map((b) => b.d), ['2026-12-22']);
});
test('er dagen før tom, mens børsen er åben, regnes den ud fra dagens ændring', () => {
  const D = ['2026-12-21', '2026-12-22', '2026-12-23'], m = { regularMarketPrice: 271.57, regularMarketTime: T('2026-12-23') + 20000 };
  assert.equal(parse(reply([269.62, null, 271.57], { ...m, fulldayChange: -1.26 }, D)).bars[1].c, 272.83);
  assert.ok(Math.abs(parse(reply([269.62, null, 271.57], { ...m, regularMarketChangePercent: -0.462 }, D)).bars[1].c - 272.83) < 0.01);
  assert.equal(parse(reply([269.62, null, 271.57], m, D)).bars.length, 2);
});
