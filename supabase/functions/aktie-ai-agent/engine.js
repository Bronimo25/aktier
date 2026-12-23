// AI-agentens regnskab: falske penge, ingen netværk. Testes i tests/ai-agent.test.mjs.
// Grænserne håndhæves her og ikke af modellen: kun aktier på listen, højst 10 % pr. aktie (mindre for urolige), 10 aktier og 5 ordrer pr. dag, ingen gearing,
// og ingen køb, mens nødbremsen er slået til.
export const LIM = { capital: 100000, maxPct: 10, maxPos: 10, maxOrders: 5, fee: 0.1, minFee: 29, fx: 0.25, spread: 0.1 };
const foreign = (s) => !s.endsWith('.CO');
export const fee = (v, s) => (v > 0 ? Math.max((v * LIM.fee) / 100, LIM.minFee) + (v * LIM.spread) / 200 + (foreign(s) ? (v * LIM.fx) / 100 : 0) : 0);
const afford = (cash, s) => { const x = LIM.spread / 200 + (foreign(s) ? LIM.fx / 100 : 0); return Math.max(0, Math.min(cash / (1 + LIM.fee / 100 + x), (cash - LIM.minFee) / (1 + x))); };

/* Udsving pr. år i % ud fra de seneste 60 dage */
export const vola = (p) => { const n = p.length - 1; let v = 0; for (let i = n - 59; i <= n; i++) v += Math.log(p[i] / p[i - 1]) ** 2; return Math.sqrt((v / 60) * 252) * 100; };
/* Størrelse efter udsving: fuld plads op til 25 % udsving, derefter mindre, dog mindst 3 %. Samme regel som i paper.js. */
export const cap = (v) => Math.round(Math.max(3, Math.min(LIM.maxPct, (LIM.maxPct * 25) / v)) * 10) / 10;
/* Nødbremse: 5 % ned på 5 handelsdage eller 10 % på 21 stopper nye køb, til der er gået 5 handelsdage uden et nyt udslag. Samme regel som i paper.js. */
export function brake(eq, old) {
  const v = eq.at(-1), fall = (n) => v / Math.max(...eq.slice(-n - 1)) - 1, a = fall(5), b = fall(21);
  if (a <= -0.05 || b <= -0.1) return { left: 5, why: b <= -0.1 ? `faldet ${(-b * 100).toFixed(1)} % på en måned` : `faldet ${(-a * 100).toFixed(1)} % på en uge` };
  return old && old.left > 1 ? { ...old, left: old.left - 1 } : null;
}

/* Seneste dag, hvor mindst halvdelen af aktierne har kurser fra den dag eller senere. Nyere dage venter, ellers ville handler i de andre aktier blive sprunget over. Samme regel som i paper.js. */
export const ready = (last) => [...last].sort().reverse()[Math.ceil(last.length / 2) - 1] || '';

/* rows: [{symbol, name, region, bars:[[dato,å,h,l,luk]], divs:[[dato,kr. pr. aktie]]}]. before: dagens ufærdige kurs er ikke med. */
export function market(rows, before) {
  const M = {}, days = new Set();
  for (const r of rows) {
    const b = (r.bars || []).filter((x) => x[0] < before); if (b.length < 260) continue;
    for (const x of b.slice(-60)) days.add(x[0]);
    M[r.symbol] = { name: r.name, region: r.region, d: b.map((x) => x[0]), p: b.map((x) => x[4]), at: Object.fromEntries(b.map((x) => [x[0], x[4]])), div: (r.divs || []).filter((x) => x[0] < before), er: r.regnskab?.d >= before ? r.regnskab : null };
    M[r.symbol].vol = vola(M[r.symbol].p); M[r.symbol].cap = cap(M[r.symbol].vol);
  }
  const to = ready(Object.values(M).map((x) => x.d.at(-1)));
  return { M, days: [...days].filter((d) => d <= to).sort() };
}
export const fresh = (d) => ({ cash: LIM.capital, pos: {}, pend: [], closed: [], start: d, last: d, notes: '' });
export const equity = (s) => s.cash + Object.values(s.pos).reduce((t, p) => t + p.qty * p.mark, 0);

/* Udfører ventende ordrer til lukkekursen og værdisætter, dag for dag efter state.last */
export function advance(state, { M, days }) {
  const s = structuredClone(state), out = [];
  // Er en gammel kurs ændret bagud (aktiesplit), rettes antallet, så værdien er den samme
  for (const [k, p] of Object.entries(s.pos)) { const now = M[k]?.at[p.md]; if (now && Math.abs(now / p.mark - 1) > 0.1) { p.qty *= p.mark / now; p.mark = now; } }
  for (const d of days.filter((x) => x > s.last)) {
    // Udbytte til dem, der ejede aktien dagen før
    const divs = [];
    for (const [k, p] of Object.entries(s.pos)) for (const [x, a] of M[k]?.div || []) if (x > s.last && x <= d) { const v = p.qty * a; s.cash += v; p.real = (p.real || 0) + v; divs.push({ symbol: k, value: v }); }
    const trades = [], wait = [], E = equity(s);
    for (const o of [...s.pend].sort((a, b) => (a.side === 'saelg' ? 0 : 1) - (b.side === 'saelg' ? 0 : 1))) {
      const px = M[o.symbol]?.at[d]; if (d < o.from || !px) { wait.push(o); continue; }
      const p = s.pos[o.symbol];
      if (o.side === 'saelg') {
        if (!p) continue; const qty = p.qty * Math.min(1, o.andel / 100), v = qty * px, f = fee(v, o.symbol), cost = (p.cost * qty) / p.qty;
        s.cash += v - f; p.qty -= qty; p.cost -= cost; p.real = (p.real || 0) + v - f - cost;
        // Lukkede positioner venter her, til agenten har skrevet, hvad den lærte
        if (o.andel >= 99.5) { (s.closed ||= []).push({ symbol: o.symbol, since: p.since, d, pnl: p.real, why: p.why || '', sold: o.reason }); delete s.pos[o.symbol]; }
        trades.push({ d, symbol: o.symbol, side: 'saelg', value: v, fee: f, pnl: v - f - cost, reason: o.reason });
      } else {
        if (s.brake) continue; // købet bortfalder
        if (!p && Object.keys(s.pos).length >= LIM.maxPos) continue;
        const room = (E * M[o.symbol].cap) / 100 - (p ? p.qty * px : 0), v = Math.min((E * o.andel) / 100, room, afford(s.cash, o.symbol)); if (v < 500) continue;
        const f = fee(v, o.symbol), q = p || (s.pos[o.symbol] = { qty: 0, cost: 0, since: d, mark: px, md: d, why: o.reason, real: 0 });
        s.cash -= v + f; q.qty += v / px; q.cost += v + f; trades.push({ d, symbol: o.symbol, side: 'koeb', value: v, fee: f, pnl: null, reason: o.reason });
      }
    }
    s.pend = wait;
    for (const [k, p] of Object.entries(s.pos)) { const px = M[k]?.at[d]; if (px) { p.mark = px; p.md = d; } }
    s.eq = [...(s.eq || []), equity(s)].slice(-22); s.brake = brake(s.eq, s.brake);
    s.last = d; out.push({ d, equity: equity(s), trades, divs });
  }
  return { state: s, rows: out };
}

/* Modellens svar er et ønske. Kun gyldige ordrer slipper igennem; resten returneres med en grund. */
export function accept(state, M, wanted, from) {
  const ok = [], no = [], seen = new Set();
  for (const w of Array.isArray(wanted) ? wanted : []) {
    const symbol = String(w?.symbol || ''), side = w?.side, andel = Number(w?.andel), bad = (why) => no.push({ symbol: symbol.slice(0, 20), why });
    if (!M[symbol]) { bad('ikke på listen'); continue; }
    if (seen.has(symbol)) { bad('to ordrer på samme aktie'); continue; }
    if (side !== 'koeb' && side !== 'saelg') { bad('ukendt handel'); continue; }
    if (!(andel > 0)) { bad('ugyldig andel'); continue; }
    if (side === 'saelg' && !state.pos[symbol]) { bad('ejer den ikke'); continue; }
    if (side === 'koeb' && state.brake) { bad('nødbremsen er slået til'); continue; }
    if (ok.length >= LIM.maxOrders) { bad('over 5 ordrer'); continue; }
    seen.add(symbol);
    const src = (Array.isArray(w.kilder) ? w.kilder : []).filter((u) => /^https?:\/\/\S+$/.test(u)).slice(0, 4);
    ok.push({ symbol, side, andel: Math.min(andel, side === 'koeb' ? M[symbol].cap : 100), from, reason: String(w.begrundelse || '').slice(0, 600), src });
  }
  return { orders: ok, rejected: no, pend: [...state.pend.filter((o) => !seen.has(o.symbol) && !(state.brake && o.side === 'koeb')), ...ok] };
}

/* Erfaringer gemmes kun for positioner, der faktisk er lukket. Mangler en, bliver der spurgt igen næste gang. */
export function learn(state, given) {
  const rows = [], left = [], t = (v) => String(v || '').trim().slice(0, 400), G = Array.isArray(given) ? given : [];
  for (const c of state.closed || []) {
    const g = G.find((x) => x?.symbol === c.symbol && t(x.fremover));
    if (g && !rows.some((r) => r.symbol === c.symbol)) rows.push({ symbol: c.symbol, koebt: c.since, solgt: c.d, resultat: c.pnl, troede: t(g.troede), skete: t(g.skete), fremover: t(g.fremover) }); else left.push(c);
  }
  return { rows, closed: left };
}

/* Kritikken renses: kun punkter om de foreslåede handler */
export function critique(x, orders) {
  const T = (v, n) => String(v || '').trim().slice(0, n);
  return { samlet: T(x?.samlet, 800), punkter: orders.flatMap((o) => {
    const p = (Array.isArray(x?.punkter) ? x.punkter : []).find((q) => q?.symbol === o.symbol); if (!p) return [];
    return [{ symbol: o.symbol, imod: T(p.imod, 600), alvor: ['lav', 'mellem', 'hoej'].includes(p.alvor) ? p.alvor : 'mellem', src: (Array.isArray(p.kilder) ? p.kilder : []).filter((u) => /^https?:\/\/\S+$/.test(u)).slice(0, 4) }];
  }) };
}

/* Det, der gemmes om hvert kald: søgninger, læste sider, svar og forbrug */
export function trace(trin, msg, tool, now, model) {
  const laest = {}, soegt = [];
  const walk = (x) => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (x.type === 'web_search_result' && x.url) laest[x.url] = String(x.title || '').slice(0, 200); else Object.values(x).forEach(walk); } };
  for (const c of msg.content || []) { if (c.type === 'server_tool_use' && c.name === 'web_search' && c.input?.query) soegt.push(c.input.query); walk(c); }
  const u = msg.usage || {};
  return { trin, kl: now, model, stop: msg.stop_reason, soegt, laest: Object.entries(laest).map(([url, titel]) => ({ url, titel })), svar: (msg.content || []).find((c) => c.type === 'tool_use' && c.name === tool)?.input || null,
    forbrug: { ind: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0), ud: u.output_tokens || 0, soegninger: u.server_tool_use?.web_search_requests || 0, usd: usd(u, model) } };
}

/* Tal pr. aktie til modellen */
export function table(M) {
  const L = ['symbol;navn;region;1d%;5d%;1m%;3m%;12m%;over 200d-snit%;fra 52u-top%;RSI14;udsving%/år;udbytte%/år;højst% af porteføljen;næste regnskab'];
  for (const [k, s] of Object.entries(M)) {
    const p = s.p, n = p.length - 1, r = (i) => ((p[n] / p[n - i] - 1) * 100).toFixed(1), y = p.slice(-252), a = p.slice(-200).reduce((t, v) => t + v, 0) / 200;
    let u = 0, d = 0; for (let i = n - 13; i <= n; i++) { const c = p[i] - p[i - 1]; if (c > 0) u += c; else d -= c; }
    L.push([k, s.name, s.region, r(1), r(5), r(21), r(63), r(252), ((p[n] / a - 1) * 100).toFixed(1), ((p[n] / Math.max(...y) - 1) * 100).toFixed(1), u + d ? Math.round((100 * u) / (u + d)) : 50, Math.round(s.vol), ((s.div.filter((x) => x[0] > s.d[n - 252]).reduce((t, x) => t + x[1], 0) / p[n]) * 100).toFixed(1), s.cap, s.er ? s.er.d + (s.er.est ? ' (skøn)' : '') : '?'].join(';'));
  }
  return L.join('\n');
}
/* Batchpris i dollar pr. mio. tokens (halv pris): ind, ud, læst fra cache. Haiku er dyrere, når et kald læser over 100.000 tokens. Websøgning $10 pr. 1.000. */
export const PRICE = { 'claude-haiku-5-5': [0.05, 0.25, 0.005], 'claude-sonnet-5-6': [1, 5, 0.05], 'claude-opus-5-6': [2, 10, 0.1] };
export const usd = (u, model) => {
  const [i, o, c] = PRICE[model] || PRICE['claude-sonnet-5-6'], n = (k) => u[k] || 0, long = model === 'claude-haiku-5-5' && n('input_tokens') + n('cache_creation_input_tokens') + n('cache_read_input_tokens') > 1e5 ? 5 : 1;
  return (long * (n('input_tokens') * i + n('cache_creation_input_tokens') * i * 1.25 + n('cache_read_input_tokens') * c + n('output_tokens') * o)) / 1e6 + (u.server_tool_use?.web_search_requests || 0) * 0.01;
};
