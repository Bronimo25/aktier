import { createClient } from 'jsr:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const SYSTEM = `Du er en nüchtern dansk porteføljeanalytiker, der hjælper en privatinvestor med at forstå sin portefølje. Du får et RESUMÉ af beholdningen (ikke rå transaktioner). Skat, kurser og afkast er allerede beregnet i appen – genberegn dem ikke og opfind ingen tal.

Svar KUN med gyldig JSON uden markdown og uden tekst udenom, præcis i dette format:
{"resume":"2-3 sætninger på dansk","fordeling":["kort punkt", ...],"risici":["kort punkt", ...],"forslag":[{"titel":"kort","begrundelse":"1-3 sætninger","prioritet":"høj|mellem|lav"}],"spredning":{"kommentar":"2-4 sætninger på dansk om udkastet til spredning og hvad du har ændret","justeringer":[{"noegle":"en nøgle fra tilladte_noegler","andel_pct":40,"begrundelse":"kort"}],"fjern":[{"noegle":"en nøgle fra udkast","begrundelse":"kort"}]}}

Krav: 3-5 forslag, 2-5 punkter i fordeling og i risici. Vær konkret (nævn papirer og kontotyper). Brug ikke dobbelte anførselstegn inde i tekstværdier. Husk danske skatteregler: aktiesparekonto 17 % lagerskat, frie midler aktier 27/42 % ved realisation, ETF/investeringsforeninger på frie midler ofte lagerbeskattet, aldersopsparing/ratepension 15,3 % PAL, tab på aktiesparekonto kan kun modregnes i kontoen. Nævn at flytning mellem konti kan udløse beskatning. Forslagene er input til overvejelse, ikke personlig rådgivning. Ingen sikre kursforudsigelser.

SPREDNING: Resuméet kan indeholde 'spredningsforslag' – et regelbaseret udkast til køb af ETF'er (udkast), observationer, nøgletal, ledig plads på aktiesparekonti (loft) og tilladte_noegler. Gennemgå udkastet kritisk mod de faktiske beholdninger og justér det: (1) Foreslå aldrig noget, der står som paa_positivliste 'nej' til en aktiesparekonto; er det 'ikke tjekket', skal begrundelsen sige at det skal tjekkes på minask.dk. (2) Beløbet skal kunne være på aktiesparekontiene; er den ledige plads mindre end beløbet, så sig det i kommentaren. (3) Undgå dobbelt eksponering mod det, porteføljen allerede er tung i (fx teknologi, USA, Danmark, tema-ETF'er). (4) Brug kun nøgler fra tilladte_noegler. 'justeringer' angiver ny samlet andel_pct (1-80) for en nøgle (eksisterende eller ny); udelad nøgler, der ikke skal ændres. 'fjern' udelader nøgler fra udkastet. Er udkastet fint, så lad justeringer og fjern være tomme og sig det i kommentaren. Er spredningsforslag ikke med, så udelad feltet 'spredning'.`;

// Tolerant JSON-udtræk: fjerner kodehegn, tager første {...}, og lukker et afkortet svar.
function extractJson(text: string): any | null {
  let t = text.replace(/```(?:json)?/gi, '');
  const a = t.indexOf('{');
  if (a < 0) return null;
  t = t.slice(a);
  const b = t.lastIndexOf('}');
  if (b > 0) { try { return JSON.parse(t.slice(0, b + 1)); } catch { /* prøv reparation */ } }
  // Reparér afkortet JSON: luk streng og åbne parenteser.
  let inStr = false, esc = false;
  const stack: string[] = [];
  let lastGood = -1;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{' || c === '[') stack.push(c === '{' ? '}' : ']');
    else if (c === '}' || c === ']') { stack.pop(); lastGood = i; }
    else if (c === ',' && stack.length) lastGood = i - 1;
  }
  // Skær tilbage til sidste komplette værdi og luk de åbne niveauer.
  const cands = [t.length, lastGood + 1];
  for (const end of cands) {
    if (end <= 0) continue;
    let s = t.slice(0, end).replace(/[,:\s]+$/, '');
    let inS = false, e = false; const st: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (inS) { if (e) e = false; else if (c === '\\') e = true; else if (c === '"') inS = false; continue; }
      if (c === '"') inS = true;
      else if (c === '{') st.push('}'); else if (c === '[') st.push(']');
      else if (c === '}' || c === ']') st.pop();
    }
    if (inS) s += '"';
    s = s.replace(/,\s*$/, '') + st.reverse().join('');
    try { const o = JSON.parse(s); if (o && typeof o === 'object') return o; } catch { /* næste */ }
  }
  return null;
}

async function ask(key: string, summary: unknown, extra: string) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'claude-sonnet-5-6',
      max_tokens: 16000, // tænkning tæller med
      output_config: { effort: 'medium' },
      system: SYSTEM + extra,
      messages: [{ role: 'user', content: 'Her er resuméet af porteføljen (DKK):\n' + JSON.stringify(summary) }],
    }),
  });
  const out = await r.json();
  return { r, out };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: u } = await sb.auth.getUser();
    if (!u?.user) return json({ error: 'unauthorized' }, 401);
    // Samme adgang som til tallene: kun konti med økonomi-adgang
    const { data: ok } = await sb.rpc('can_see_finance');
    if (ok !== true) return json({ error: 'forbidden' }, 403);

    // Egen nøgle til aktie-appen, adskilt fra de øvrige apps
    const key = Deno.env.get('AKTIE_ANTHROPIC_API_KEY');
    if (!key) return json({ error: 'no_key' }, 200);

    const raw = await req.text();
    if (raw.length > 40000) return json({ error: 'too_large' }, 413);
    const body = JSON.parse(raw || '{}');
    if (!body.summary) return json({ error: 'missing_summary' }, 400);

    let lastText = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      const extra = attempt === 0 ? '' : '\n\nVIGTIGT: Dit forrige svar kunne ikke læses som JSON. Svar nu KORT: højst 3 forslag, højst 3 punkter pr. liste, korte begrundelser, og kun gyldig JSON.';
      const { r, out } = await ask(key, body.summary, extra);
      if (!r.ok) return json({ error: 'anthropic', status: r.status, message: out?.error?.message ?? null }, 200);
      const text: string = (out.content || []).map((c: any) => c.text || '').join('');
      lastText = text;
      const result = extractJson(text);
      if (result && typeof result === 'object' && (result.resume || result.forslag)) {
        if (out.stop_reason === 'max_tokens') (result as any)._afkortet = true;
        return json({ result });
      }
    }
    return json({ error: 'parse', raw: lastText.slice(0, 2000) }, 200);
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
