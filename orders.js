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
