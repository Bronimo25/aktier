// Regler for ordreforslag. Ingen DOM og intet netværk. Bruges af forslagsvisningen og (senere) edge function,
// før en ordre må sendes. Standard er altid godkendelse af hver ordre.
const ORDER_DEFAULTS={mode:'approval',maxPerOrder:5000,maxPerDay:10000,allowedAccounts:[],ttlHours:24};
function checkOrder(o,cfg,ctx){
  const c={...ORDER_DEFAULTS,...cfg},x={now:Date.now(),spentToday:0,cash:Infinity,...ctx},why=[];
  if(!['buy','sell'].includes(o.side))why.push('Ukendt side');
  if(!(o.quantity>0)||!(o.amount>0))why.push('Antal og beløb skal være positive');
  if(o.instrumentType!=='stock')why.push('Betaen handler kun aktier, ikke ETF/fonde');
  if(!c.allowedAccounts.includes(o.accountId))why.push('Depotet er ikke tilladt til handel');
  if(o.amount>c.maxPerOrder)why.push('Over beløbsgrænsen pr. ordre');
  if(x.spentToday+o.amount>c.maxPerDay)why.push('Over beløbsgrænsen pr. dag');
  if(o.side==='buy'&&o.amount>x.cash)why.push('Ikke dækning på kontoen');
  if(x.now-new Date(o.createdAt).getTime()>c.ttlHours*3600e3)why.push('Forslaget er udløbet');
  // Uden godkendelse sendes intet, medmindre depotet eksplicit er sat til autonomi.
  const approved=o.status==='approved'&&!!o.approvedAt;
  const auto=c.mode==='autonomous'&&c.autonomousAccounts&&c.autonomousAccounts.includes(o.accountId);
  if(!approved&&!auto)why.push('Mangler godkendelse');
  return{ok:why.length===0,why};
}

// Indstillinger fra appen (PS.handel). Sikre standarder: godkendelse af hver ordre, børnekonti fra,
// ingen autonomi. Gemte værdier renses, så en fejl i indtastningen ikke kan åbne for mere end tilsigtet.
const SIGNAL_DEFAULTS={maxStockPct:10,maxSectorPct:30,rebalancePp:5};
function handelCfg(saved,accounts){
  const s=saved||{},num=(v,d,lo,hi)=>{v=+v;return isFinite(v)&&v>=lo&&v<=hi?v:d};
  const accs=(accounts||[]).filter(a=>!String(a.name).startsWith('__'));
  const allowed=Array.isArray(s.allowedAccounts)?s.allowedAccounts.filter(id=>accs.some(a=>a.id===id)):accs.filter(a=>!a.child).map(a=>a.id);
  return{mode:'approval',autonomousAccounts:[],allowedAccounts:allowed,
    maxPerOrder:num(s.maxPerOrder,ORDER_DEFAULTS.maxPerOrder,0,1e6),maxPerDay:num(s.maxPerDay,ORDER_DEFAULTS.maxPerDay,0,1e7),
    ttlHours:ORDER_DEFAULTS.ttlHours,
    maxStockPct:num(s.maxStockPct,SIGNAL_DEFAULTS.maxStockPct,1,100),maxSectorPct:num(s.maxSectorPct,SIGNAL_DEFAULTS.maxSectorPct,1,100),rebalancePp:num(s.rebalancePp,SIGNAL_DEFAULTS.rebalancePp,1,50)}}
