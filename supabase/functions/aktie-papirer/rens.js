// Kontrol af AI-svaret, før noget gemmes. Uden netværk, så den kan testes (tests/papirer.test.mjs).
export const SEKTORER = ['Energi', 'Finans', 'Sundhed', 'Industri', 'Ejendomme', 'Forsyning', 'Teknologi', 'Materialer', 'Dagligvarer', 'Kommunikation', 'Forbrug (cyklisk)'];
export const REGIONER = ['Global', 'USA', 'Europa', 'Danmark', 'Sverige', 'Norge', 'Finland', 'Tyskland', 'Storbritannien', 'Schweiz', 'Canada', 'Japan', 'Kina', 'Indien', 'Emerging markets', 'Asien'];
const KINDS = ['aktie', 'etf', 'fond', 'obligation'];

// Kun tomme felter udfyldes; det, der allerede er valgt, ændres aldrig. tax kommer fra Skats liste, ikke fra AI-svaret.
export function patchFor(row, a, tax) {
  const p = {}, empty = (k) => row[k] == null || row[k] === '';
  if (empty('kind') && KINDS.includes(a.kind)) p.kind = a.kind;
  if (empty('region') && REGIONER.includes(a.region)) p.region = a.region;
  const kind = p.kind || row.kind, fund = kind === 'etf' || kind === 'fond';
  if (empty('sector') && !row.sector_weights) {
    const w = Object.entries(a.sektorvaegte || {}).filter(([k, v]) => SEKTORER.includes(k) && typeof v === 'number' && v > 0 && v <= 100);
    const sum = w.reduce((s, [, v]) => s + v, 0);
    if (SEKTORER.includes(a.sektor)) { p.sector = a.sektor; p.sector_source = 'ai'; }
    else if (fund && w.length > 1 && sum >= 90 && sum <= 110) { p.sector_weights = Object.fromEntries(w); p.sector_source = 'ai'; }
  }
  if (fund) {
    if (empty('distribution') && ['akkumulerende', 'udbyttebetalende'].includes(a.distribution)) p.distribution = a.distribution;
    if (empty('ter') && typeof a.ter === 'number' && a.ter >= 0 && a.ter <= 5) p.ter = a.ter;
    if (empty('skattekategori') && tax) p.skattekategori = tax;
  }
  return p;
}
