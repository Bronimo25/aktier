// Opslag på nye papirer: kontrol af AI-svaret og læsning af Skats positivliste
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { patchFor } from '../supabase/functions/aktie-papirer/rens.js';
import { isinsFor, newestList, taxFor } from '../supabase/functions/aktie-papirer/abis.js';

const isin = 'IE00TEST0001';
const row = { isin, kind: null, region: null, sector: null, sector_weights: null, distribution: null, ter: null, skattekategori: null };
const svar = { kind: 'etf', region: 'Global', sektor: 'Industri', distribution: 'akkumulerende', ter: 0.25 };

test('tomme felter udfyldes, og skattekategorien kommer kun fra listen', () => {
  assert.deepEqual(patchFor(row, svar, 'aktiebaseret'), { kind: 'etf', region: 'Global', sector: 'Industri', sector_source: 'ai', distribution: 'akkumulerende', ter: 0.25, skattekategori: 'aktiebaseret' });
  assert.equal(patchFor(row, { ...svar, skattekategori: 'aktiebaseret' }, null).skattekategori, undefined);
  assert.equal(patchFor(row, { kind: 'aktie' }, 'kapitalindkomst').skattekategori, undefined);
});
test('valg, der allerede er gjort, ændres ikke, og ukendte værdier afvises', () => {
  assert.deepEqual(patchFor({ ...row, kind: 'etf', region: 'USA', sector: 'Teknologi', skattekategori: 'kapitalindkomst' }, { ...svar, ter: 40 }, 'aktiebaseret'), { distribution: 'akkumulerende' });
  assert.deepEqual(patchFor(row, { kind: 'krypto', region: 'Mars', sektor: 'Hest' }, null), {});
});
test('sektorvægte bruges kun, når de går op', () => {
  const v = (w) => patchFor(row, { kind: 'etf', sektorvaegte: w }, null).sector_weights;
  assert.deepEqual(v({ Teknologi: 60, Finans: 40 }), { Teknologi: 60, Finans: 40 });
  assert.equal(v({ Teknologi: 20, Finans: 10 }), undefined);
});
test('nyeste liste vælges, og kun fra skat.dk', () => {
  const a = (h) => `<a href="${h}">Liste</a>`;
  assert.equal(newestList(a('/media/a/januar-2026-abis-liste-2021-2026.xlsx') + a('/media/b/november-2026-abis-liste-2021-2026.xlsx') + a('https://ond.example/december-2026-abis.xlsx')), 'https://skat.dk/media/b/november-2026-abis-liste-2021-2026.xlsx');
  assert.equal(newestList('<a href="/andet.xlsx">x</a>'), null);
});

function zip(files) {
  const parts = [], dir = []; let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), d = deflateRawSync(Buffer.from(text)), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(d.length, 18); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, d); dir.push(c, n); at += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(dir), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, cd, e])).buffer;
}
test('listen læses fra årets ark', async () => {
  const buf = zip({
    'xl/workbook.xml': '<workbook><sheets><sheet name="Forside" sheetId="1" r:id="rId1"/><sheet name="2026" sheetId="2" r:id="rId2"/><sheet name="2025" sheetId="3" r:id="rId3"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId3" Target="worksheets/sheet3.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>Navn</t></si><si><t xml:space="preserve">IE00BM67HV82 </t></si><si><r><t>LU19000</t></r><r><t>66033</t></r></si></sst>',
    'xl/worksheets/sheet2.xml': '<c r="A1" s="3"/><c r="B1" t="s"><v>0</v></c><c r="B2" t="s"><v>1</v></c><c r="B3" t="inlineStr"><is><t>DK0065095094</t></is></c><c r="C3"><v>1</v></c>',
    'xl/worksheets/sheet3.xml': '<c r="B2" t="s"><v>2</v></c>',
  });
  assert.deepEqual([...await isinsFor(buf, 2026, 1)], ['IE00BM67HV82', 'DK0065095094']);
  assert.deepEqual([...await isinsFor(buf, 2025, 1)], ['LU1900066033']);
  assert.equal(await isinsFor(buf, 2027, 1), null);
  assert.equal(await isinsFor(buf, 2026), null, 'en for kort liste må ikke bruges');
});
test('manglende hit: udenlandsk fond er uden for listen, dansk fond er uafklaret', () => {
  const l = new Set(['IE1']);
  assert.deepEqual([taxFor(l, 'IE1'), taxFor(l, 'LU1'), taxFor(l, 'DK1'), taxFor(null, 'IE1')], ['aktiebaseret', 'kapitalindkomst', null, null]);
});
