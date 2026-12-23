// Yahoos svar for én aktie gjort til daglige kurser og udbytter. Testes i tests/bars.test.mjs.
export function parse(x) {
  const q = x?.indicators?.quote?.[0], m = x?.meta;
  if (!q || !x.timestamp) throw new Error('ingen kurser');
  const day = (t) => new Date((t + (m.gmtoffset || 0)) * 1000).toISOString().slice(0, 10);
  const all = x.timestamp.map((t, i) => ({ d: day(t), o: q.open?.[i] ?? null, h: q.high?.[i] ?? null, l: q.low?.[i] ?? null, c: q.close?.[i] ?? null }));
  // Om morgenen er lukkekursen for dagen før ofte tom hos Yahoo, men den står som seneste kurs. Uden den bliver handlerne en dag forsinket.
  if (m.regularMarketPrice > 0 && m.regularMarketTime) {
    const d = day(m.regularMarketTime), last = all.at(-1);
    if (last?.d === d) { if (last.c == null) { last.c = m.regularMarketPrice; last.h ??= m.regularMarketDayHigh ?? null; last.l ??= m.regularMarketDayLow ?? null; } }
    else if (!last || d > last.d) all.push({ d, o: null, h: m.regularMarketDayHigh ?? null, l: m.regularMarketDayLow ?? null, c: m.regularMarketPrice });
    // Dagen før kan også være tom. Den findes som seneste kurs minus dagens ændring.
    const prev = all.at(-2), ch = m.fulldayChange ?? (m.regularMarketChangePercent == null ? null : m.regularMarketPrice * (1 - 1 / (1 + m.regularMarketChangePercent / 100)));
    if (prev && prev.c == null && ch != null && all.at(-1).d === d) prev.c = +(m.regularMarketPrice - ch).toPrecision(8);
  }
  const divs = Object.values(x.events?.dividends || {}).map((e) => ({ d: day(e.date), v: +e.amount })).filter((e) => e.v > 0).sort((a, b) => (a.d < b.d ? -1 : 1));
  return { currency: m.currency, bars: all.filter((b) => b.c != null), divs };
}
