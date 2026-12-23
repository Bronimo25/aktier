// Tjek efter en Nordnet-import: ingen DOM og ingen netværk (se tests/importtjek.test.mjs). Indlæses efter calc.js.
const dkDay=d=>{const[y,m,x]=d.split('-').map(Number);return`${x}/${m}-${y}`};
const daysAgo=n=>{const d=new Date();d.setDate(d.getDate()-n);return isoDay(d)};
/* Kontantsaldo pr. konto efter alle importerede transaktioner */
const cashOf=a=>{const s=compute({acc:a.id,full:true}).series;return s.length?s[s.length-1].cash:0};
/* Konti i minus. En stor intern overførsel uden en indbetaling, der dækker den, er den typiske årsag. */
function cashIssues(){return accounts.map(a=>({a,cash:cashOf(a)})).filter(x=>x.cash<-5).map(({a,cash})=>{
  const out=txs.filter(t=>t.account_id===a.id&&typ(t.tx_type,t.note)==='xfer'&&+t.amount<=cash*.9).sort((x,y)=>y.booking_date.localeCompare(x.booking_date))[0];
  const to=out&&accounts.find(b=>b.nordnet_match&&(out.note||'').includes(b.nordnet_match));
  return{key:'minus-'+a.id,sev:'bad',title:`${a.name}: kontantsaldoen er ${kr(cash)}`,
    body:out?`Overførslen på ${kr(-out.amount)}${to?' til '+to.name:''} den ${dkDay(out.booking_date)} er med, men den indbetaling, der skulle dække den, mangler. Nordnet bogfører den ofte først senere. Eksportér igen om et par dage, og importér filen. Indtil da er nettoindskuddet for lavt.`
      :'Der mangler sandsynligvis en indbetaling eller et salg i de importerede filer. Eksportér hele perioden igen fra Nordnet, og importér filen. Det, der allerede er med, springes over.'}})}
/* Interne overførsler, hvor den anden konto ikke har samme beløb samme dag */
function transferIssues(since){
  const by={};txs.forEach(t=>{const m=/^internal (?:from|to) (\d+)/i.exec(t.note||'');if(!m)return;
    const a=accounts.find(x=>x.id===t.account_id),b=accounts.find(x=>x.nordnet_match===m[1]);if(!a||!b||a===b||t.booking_date<since)return;
    const k=[a.id,b.id].sort().join('|')+'|'+t.booking_date;(by[k]=by[k]||{d:t.booking_date,net:0,a,b}).net+=+t.amount||0});
  return Object.entries(by).filter(([,x])=>Math.abs(x.net)>1).map(([k,x])=>{const[have,miss]=[x.a,x.b];return{key:'overf-'+k,sev:'warn',title:`Overførsel uden modpost: ${kr(Math.abs(x.net))} den ${dkDay(x.d)}`,
    body:`Beløbet står på ${have.name}, men ikke på ${miss.name}. Tjek, at begge depoter er med i filen fra Nordnet.`}})}
/* since: kun nye forhold for handler og overførsler, så gamle selskabsbegivenheder ikke giver støj */
function importIssues(since=daysAgo(90)){
  const R=compute({full:true}),out=[...cashIssues(),...transferIssues(since)],seen=new Set();
  R.over.filter(o=>o.d>=since).forEach(o=>out.push({key:'salg-'+o.account_id+o.isin+o.d,sev:'warn',title:`${nm(o.isin,o.name)}: solgt flere, end appen kender`,
    body:`Den ${dkDay(o.d)} blev der solgt ${pc(+o.q.toFixed(4))} stk., men der var kun ${pc(+o.had.toFixed(4))} på kontoen. Der mangler sandsynligvis et køb, så gevinsten bliver forkert.`}));
  R.holdings.forEach(h=>{const s=h.sec,fund=s.kind==='etf'||s.kind==='fond';
    if(h.cost>0.5&&s.price==null&&!seen.has('p'+h.isin)){seen.add('p'+h.isin);out.push({key:'kurs-'+h.isin,sev:'warn',title:`${h.name}: ingen kurs`,body:'Papiret vises til seneste handelskurs. Skriv Yahoo-symbolet eller kursen under «Konti & værdipapirer».'})}
    if(!s.kind&&!seen.has('t'+h.isin)){seen.add('t'+h.isin);out.push({key:'type-'+h.isin,sev:'warn',title:`${h.name}: typen er ukendt`,body:'Vælg aktie, ETF eller fond under «Konti & værdipapirer», ellers regnes skatten forkert.'})}
    if(fund&&!s.skattekategori&&!seen.has('s'+h.isin)){seen.add('s'+h.isin);out.push({key:'skat-'+h.isin,sev:'warn',title:`${h.name}: skattekategorien er ikke bekræftet`,body:'Slå papiret op på Skats positivliste, og vælg resultatet under «Konti & værdipapirer».',isin:h.isin})}
    if(fund&&s.skattekategori==='kapitalindkomst'&&accType(h.account_id)==='aktiesparekonto')out.push({key:'ask-'+h.account_id+h.isin,sev:'bad',title:`${h.name}: står ikke på positivlisten`,body:`Papiret ligger på ${(accounts.find(a=>a.id===h.account_id)||{}).name}, men må ikke ligge på en aktiesparekonto. Tjek listen og kontakt Nordnet.`,isin:h.isin})});
  return out}
/* Papirer, der skal slås op: nye fra importen og fonde uden skattekategori. Papirer uden værdi springes over. */
function lookupIsins(fresh=[]){
  const f=new Set(fresh),out=new Set();
  compute({full:true}).holdings.forEach(h=>{const s=h.sec,fund=s.kind==='etf'||s.kind==='fond';if(h.value<1)return;
    const gap=!s.kind||!s.region||(!s.sector&&!s.sector_weights)||(fund&&(!s.distribution||s.ter==null));
    if((fund&&!s.skattekategori)||!s.kind||(f.has(h.isin)&&gap))out.add(h.isin)});
  return[...out]}
