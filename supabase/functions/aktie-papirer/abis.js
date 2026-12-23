// Skats positivliste (ABIS): finder Excel-filen på skat.dk og slår ISIN-koder op i arket for et bestemt år.
export const LIST_PAGE = 'https://skat.dk/erhverv/ekapital/vaerdipapirer/beviser-og-aktier-i-investeringsforeninger-og-selskaber-ifpa';
const MONTHS = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'];

// Nyeste liste på siden, fx /media/xxxx/november-2026-abis-liste-2021-2026.xlsx
export function newestList(html) {
  const l = [...html.matchAll(/href="([^"]*abis[^"]*\.xlsx)[^"]*"/gi)].map((m) => new URL(m[1].replace(/&amp;/g, '&'), LIST_PAGE)).filter((u) => u.protocol === 'https:' && u.hostname.replace(/^www\./, '') === 'skat.dk').map((u) => {
    const d = u.pathname.toLowerCase().match(/([a-z]+)-(20\d\d)/);
    return { url: u.href, rank: d ? +d[2] * 12 + MONTHS.indexOf(d[1]) : 0 };
  });
  return l.sort((a, b) => b.rank - a.rank)[0]?.url ?? null;
}

async function unzip(buf) {
  const v = new DataView(buf), n = buf.byteLength, files = {};
  let e = n - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('listen er ikke en Excel-fil');
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    const len = v.getUint16(p + 28, true), name = new TextDecoder().decode(new Uint8Array(buf, p + 46, len));
    files[name] = { method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) };
    p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return async (name) => {
    const f = files[name];
    if (!f) return '';
    const from = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), raw = new Uint8Array(buf, from, f.size);
    if (f.method === 0) return new TextDecoder().decode(raw);
    return await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  };
}

// Set af ISIN-koder i årets ark, eller null, hvis arket ikke findes eller er for kort til at være hele listen.
export async function isinsFor(buf, year, min = 2000) {
  const read = await unzip(buf);
  const attr = (tag, k) => (tag.match(new RegExp(`(?:^|\\s)${k}="([^"]*)"`)) || [])[1];
  const sheet = [...(await read('xl/workbook.xml')).matchAll(/<(?:\w+:)?sheet\s[^>]*>/g)].map((m) => m[0]).find((t) => (attr(t, 'name') || '').trim() === String(year));
  if (!sheet) return null;
  const rel = [...(await read('xl/_rels/workbook.xml.rels')).matchAll(/<Relationship\s[^>]*>/g)].map((m) => m[0]).find((t) => attr(t, 'Id') === attr(sheet, 'r:id'));
  if (!rel) return null;
  const target = attr(rel, 'Target'), xml = await read(target.startsWith('/') ? target.slice(1) : 'xl/' + target);
  const ISIN = /^[A-Z]{2}[A-Z0-9]{9}\d$/, text = (s) => [...s.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => m[1]).join('').trim().toUpperCase();
  const shared = [...(await read('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => text(m[1]));
  const out = new Set();
  for (const m of xml.matchAll(/<c\s([^>]*)>([\s\S]*?)<\/c>/g)) {
    const t = attr(m[1], 't'), val = t === 's' ? shared[+(m[2].match(/<v>(\d+)<\/v>/) || [])[1]] : t === 'inlineStr' ? text(m[2]) : t === 'str' ? ((m[2].match(/<v>([^<]*)<\/v>/) || [])[1] || '').trim() : '';
    if (val && ISIN.test(val)) out.add(val);
  }
  return out.size >= min ? out : null;
}

// Danske udbyttebetalende fonde er aktiebaserede uden at stå på listen, så for DK-koder siger et manglende hit ikke noget.
export const taxFor = (list, isin) => !list ? null : list.has(isin) ? 'aktiebaseret' : isin.startsWith('DK') ? null : 'kapitalindkomst';
