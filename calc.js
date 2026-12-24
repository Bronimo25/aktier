// Beregninger for Aktier: ingen DOM og ingen netværk, så de kan testes alene (se tests/).
// Indlæses før app.js; de to filer deler navne, fordi de er almindelige scripts.
const ACC_TYPES={aktiesparekonto:'Aktiesparekonto',frie_midler:'Frie midler',ratepension:'Ratepension',aldersopsparing:'Aldersopsparing',selskab:'Selskabsdepot',boerneopsparing:'Børneopsparing',andet:'Andet'};
const KINDS={aktie:'Aktie',etf:'ETF',fond:'Fond',obligation:'Obligation',andet:'Andet'};
let accounts=[],secs={},txs=[],charts={},hist={},detail=null;
const nm=(isin,fb)=>((secs[isin]||{}).display_name)||fb;
const isoDay=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
function priceAt(isin,dEnd,fb){const h=hist[isin];if(h){let r=null;for(const x of h){if(x.d<=dEnd)r=x.p;else break}if(r!=null)return r}return fb||0}

/* ---------- Beregninger ---------- */
const typ=(t,note)=>{const u=(t||'').toUpperCase();
  if(u.includes('INDSÆTTELSE')||u.includes('HÆVNING'))return/^internal/i.test(note||'')?'xfer':(u.includes('HÆVNING')?'wd':'dep');
  if(u.startsWith('KØB'))return'buy';if(u.includes('SOLGT')||u.includes('SALG'))return'sell';
  if(u.includes('UDBYTTE'))return'div';if(u.includes('INDBETALING'))return'dep';if(u.includes('UDBETALING'))return'wd';
  if(u.startsWith('DECIMALER OVERF')||u.startsWith('INDLØSNING OVERF'))return'redeem';
  if(u.includes('LIKVID'))return'other';
  if(u.includes('INDLÆG'))return'in';if(u.includes('OVERF')||u.includes('UDTRÆK'))return'out';
  if(u.includes('AFGIFT')||u.includes('GEBYR')||u.includes('KURTAGE')||u.includes('RENTE')||u.includes('SKAT'))return'fee';return'other'};
let period={from:null,to:null,label:'Hele perioden'};
const inPeriodSel=d=>!d||((!period.from||d>=period.from)&&(!period.to||d<=period.to));
/* Resultatet genbruges, til data eller periode ændres (kald clearCalc efter ændringer i txs, secs, hist eller accounts) */
let calcCache=new Map();
const clearCalc=()=>{calcCache=new Map()};
function compute(opts={}){const k=[opts.acc||'',opts.isin||'',opts.full?'':period.from+'|'+period.to].join('#');let r=calcCache.get(k);if(!r){r=computeRaw(opts);calcCache.set(k,r)}return r}
/* opts.full: regn hele historikken uanset valgt periode (skat, lofter, mål) */
function computeRaw(opts){
  const inPeriod=d=>opts.full||inPeriodSel(d);
  const pos={},acc={},divByYear={},realByYear={},feeByYear={},bySec={},run={nd:0,div:0,real:0,cash:0,flow:0},S={};
  const A=id=>acc[id]||(acc[id]={deposits:0,withdrawals:0,transfers:0,realized:0,div:0,fees:0});
  const P=(t)=>{const key=t.account_id+'|'+(t.isin||t.security);return pos[key]||(pos[key]={account_id:t.account_id,isin:t.isin,name:t.security,qty:0,cost:0,lastPrice:null,lastDate:null})};
  const SC=t=>{const k=t.isin||t.security;return bySec[k]||(bySec[k]={isin:t.isin,name:t.security,div:0,real:0,bought:0,sold:0,trades:0,first:t.booking_date,last:t.booking_date})};
  const ord={out:0,sell:1,buy:2,in:3,redeem:4};
  const src=txs.filter(t=>(!opts.acc||t.account_id===opts.acc)&&(!opts.isin||t.isin===opts.isin));
  const list=[...src].sort((a,b)=>(a.booking_date||'').localeCompare(b.booking_date||'')||((ord[typ(a.tx_type)]??4)-(ord[typ(b.tx_type)]??4)));
  const inQty={};list.forEach(t=>{if(typ(t.tx_type)==='in'){const k=t.account_id+'|'+t.booking_date;inQty[k]=(inQty[k]||0)+Math.abs(+t.quantity||0)}});
  const pool={},late={},over=[];
  const doOut=(t,p,q,day)=>{const avg=p.qty>0?p.cost/p.qty:0;const m=Math.min(q,p.qty);pool[day]=(pool[day]||0)+avg*m;p.qty-=m;p.cost-=avg*m;if(p.qty<1e-9){p.qty=0;p.cost=0}};
  const step=t=>{
    const ty=typ(t.tx_type,t.note),a=A(t.account_id),inR=inPeriod(t.booking_date),f=inR?a:{},amt=+t.amount||0,q=Math.abs(+t.quantity||0),day=t.account_id+'|'+t.booking_date,y=(t.booking_date||'').slice(0,4);
    /* Rækker for selve papiret (ombytning, indløsning) viser kun beløbet; pengene kommer på en egen LIKVID-række */
    if(ty!=='in'&&ty!=='out'&&ty!=='redeem')run.cash+=amt;
    if(ty==='dep'){run.nd+=amt;run.flow+=amt;if(inR)f.deposits+=amt}else if(ty==='wd'){run.nd+=amt;run.flow+=amt;if(inR)f.withdrawals+=-amt}else if(ty==='xfer'){run.flow+=amt;if(inR)f.transfers+=amt}
    else if(ty==='fee'){if(inR){f.fees+=amt;feeByYear[y]=(feeByYear[y]||0)+amt}}
    else if(ty==='div'){run.div+=amt;if(t.isin||t.security){const sc=SC(t);sc.div+=amt;sc.last=t.booking_date}if(inR){f.div+=amt;divByYear[y]=(divByYear[y]||0)+amt}}
    else if(ty==='out'&&q){const p=P(t);if(q>p.qty+1e-9&&!t._late){(late[t.booking_date]=late[t.booking_date]||[]).push(t);return}doOut(t,p,q,day)}
    else if(ty==='in'&&q){const p=P(t);const share=inQty[day]?q/inQty[day]:0;p.qty+=q;p.cost+=(pool[day]||0)*share}
    else if((ty==='buy'||ty==='sell'||ty==='redeem')&&(t.isin||t.security)){
      const p=P(t),sc=SC(t);if(ty!=='redeem')sc.trades++;sc.last=t.booking_date;
      if(q&&ty!=='redeem'){p.lastPrice=Math.abs(amt)/q;p.lastDate=t.booking_date}
      if(ty==='buy'){p.qty+=q;p.cost+=Math.abs(amt);sc.bought+=Math.abs(amt)}
      else{const avg=p.qty>0?p.cost/p.qty:0;const sold=Math.min(q,p.qty);if(ty==='sell'&&q>p.qty+1e-6)over.push({account_id:t.account_id,isin:t.isin,name:t.security,d:t.booking_date,q,had:p.qty});
        // Nordnets «Resultat» står i papirets egen valuta, så gevinsten regnes af beløbene i kroner (gennemsnitsmetoden)
        const r=Math.abs(amt)-avg*sold;
        sc.real+=r;sc.sold+=Math.abs(amt);run.real+=r;if(inR){f.realized+=r;realByYear[y]=(realByYear[y]||0)+r}
        p.qty-=sold;p.cost-=avg*sold;if(p.qty<1e-9){p.qty=0;p.cost=0}}
    }
  };
  const lastT={},lastT0={},D=[];
  const snap=t=>{const m=(t.booking_date||'').slice(0,7);if(!m)return;let cost=0;const qty={},cst={};
    Object.values(pos).forEach(p=>{cost+=p.cost;if(p.isin&&p.qty>1e-9){qty[p.isin]=(qty[p.isin]||0)+p.qty;cst[p.isin]=(cst[p.isin]||0)+p.cost;if(p.lastPrice!=null)lastT[p.isin]=p.lastPrice}});
    /* Et papir fra en ombytning er ikke handlet endnu: brug anskaffelseskursen i stedet for 0 */
    for(const i in qty)if(lastT[i]==null&&!hist[i])lastT0[i]=cst[i]/qty[i];
    S[m]={cost,nd:run.nd,div:run.div,real:run.real,cash:run.cash,flow:run.flow,qty,last:{...lastT0,...lastT},cst};
    const e={d:t.booking_date,cost,nd:run.nd,cash:run.cash,flow:run.flow,qty,last:{...lastT0,...lastT},cst};if(D.length&&D[D.length-1].d===e.d)D[D.length-1]=e;else D.push(e)};
  list.forEach(t=>{step(t);snap(t)});
  Object.values(late).flat().forEach(t=>{const p=P(t);doOut(t,p,Math.abs(+t.quantity||0),t.account_id+'|'+t.booking_date)});
  const holdings=Object.values(pos).filter(p=>p.qty>1e-9&&p.isin&&(p.cost>0.5||(secs[p.isin]||{}).price!=null)).map(p=>{
    const s=(p.isin&&secs[p.isin])||{};const price=(s.price!=null&&s.price!==''?+s.price:p.lastPrice);
    const noPrice=price==null;const value=noPrice?p.cost:p.qty*price;return{...p,ticker:p.name,name:nm(p.isin,p.name),price,noPrice,priceManual:s.price!=null,value,gain:value-p.cost,sec:s}});
  /* Rester, der hverken har kurs eller anskaffelsessum (fx udløbne retter), tæller ikke med i kurverne */
  const held=new Set(holdings.map(h=>h.isin)),endQ=(S[Object.keys(S).sort().pop()]||{}).qty||{};
  const dust=new Set(Object.keys(endQ).filter(i=>!held.has(i)));
  D.forEach(e=>{e.qty=Object.fromEntries(Object.entries(e.qty).filter(([i])=>!dust.has(i)))});
  holdings.forEach(h=>{const a=A(h.account_id);a.value=(a.value||0)+h.value;a.cost=(a.cost||0)+h.cost});
  // månedsserie: værdi/anskaffelse/indskud over tid
  const series=[];const months=Object.keys(S).sort();
  if(months.length){let[y,m]=months[0].split('-').map(Number);const now=new Date(),ey=now.getFullYear(),em=now.getMonth()+1;let cur=S[months[0]];
    while(y<ey||(y===ey&&m<=em)){const key=y+'-'+String(m).padStart(2,'0');if(S[key])cur=S[key];let value=0,qsum=0,unk=0,ctot=0;
      for(const[isin,q]of Object.entries(cur.qty)){if(dust.has(isin))continue;value+=q*priceAt(isin,key+'-31',cur.last[isin]);qsum+=q;
        const c=(cur.cst||{})[isin]||0;ctot+=c;if(!hist[isin]||hist[isin][0].d>key+'-31')unk+=c}
      series.push({m:key,cost:cur.cost,netDep:cur.nd,div:cur.div,real:cur.real,cash:cur.cash,flow:cur.flow,value,qty:qsum,sure:ctot<1||unk/ctot<.1});m++;if(m>12){m=1;y++}}
    if(series.length)series[series.length-1].value=holdings.reduce((x,h)=>x+h.value,0)}
  return{holdings,acc,divByYear,realByYear,feeByYear,bySec,series,daily:D,over}}

function dailyOk(){const c=new Date(Date.now()-30*864e5).toISOString().slice(0,10);return Object.values(hist).some(h=>h.filter(x=>x.d>=c).length>=5)}
function shortReturn(R,from=period.from){
  const D=R.daily||[];if(!D.length)return null;
  const ref=new Date(from+'T12:00:00');ref.setDate(ref.getDate()-1);const refD=isoDay(ref);
  const last=D[D.length-1];let prev=null;for(const e of D){if(e.d<=refD)prev=e;else break}
  const now=R.holdings.reduce((x,h)=>x+h.value,0)+last.cash;
  let w0=0,f0=0;
  if(prev){f0=prev.flow;w0=prev.cash;
    for(const[isin,q]of Object.entries(prev.qty)){const h=hist[isin]||[];let hp=null;for(const x of h){if(x.d<=refD)hp=x;else break}
      const stale=!hp||(Date.parse(refD)-Date.parse(hp.d))>10*864e5;
      const cur=(secs[isin]||{}).price;
      w0+=q*(stale?(cur!=null&&cur!==''?+cur:(prev.last[isin]||0)):hp.p)}}
  const F=last.flow-f0,gain=now-w0-F,den=w0+F/2;
  return{gain,twr:den>1?gain/den:0}}
/* Ændring siden sidste lukkekurs */
const dayChange=()=>shortReturn(compute({full:true}),isoDay(new Date()));
/* Første måned, hvorfra mindst 90 % af anskaffelsessummen har rigtige kurser i alle følgende måneder */
function sureFrom(ser){let k=ser.length;while(k>0&&ser[k-1].sure)k--;return ser[k]?ser[k].m:null}
function periodReturn(ser,R){
  if(period.short&&R)return shortReturn(R);
  const inP=ser.filter(s=>inMonth(s.m));if(!inP.length)return null;
  const prev=ser[ser.indexOf(inP[0])-1]||null;
  let gain=0,tw=1,prevW=prev?prev.value+prev.cash:0,prevF=prev?prev.flow:0;
  for(const s of inP){const W=s.value+s.cash,F=s.flow-prevF,g=W-prevW-F,den=prevW+F/2;gain+=g;if(den>1)tw*=1+g/den;prevW=W;prevF=s.flow}
  return{gain,twr:tw-1}}
/* Dag for dag fra en dato: værdi, anskaffelse, indskud og optjent afkast (værdi + kontanter − indskud). Sidste punkt er værdien nu. */
function dailySeries(R,from){
  const D=R.daily||[],ds=new Set();if(!D.length)return[];
  const isins=new Set(D.flatMap(e=>Object.keys(e.qty)));
  isins.forEach(i=>(hist[i]||[]).forEach(x=>{if(x.d>=from&&x.d>=D[0].d&&new Date(x.d+'T12:00:00').getDay()%6)ds.add(x.d)}));
  const at={},px={};let k=0;
  const out=[...ds].sort().map(d=>{while(k+1<D.length&&D[k+1].d<=d)k++;const e=D[k];let value=0;
    for(const[i,q]of Object.entries(e.qty)){const l=hist[i]||[];let n=at[i]||0;while(n<l.length&&l[n].d<=d)px[i]=l[n++].p;at[i]=n;value+=q*(px[i]!=null?px[i]:e.last[i]||0)}
    return{d,value,cost:e.cost,netDep:e.nd,gain:value+e.cash-e.flow}});
  const e=D[D.length-1],value=R.holdings.reduce((s,h)=>s+h.value,0),t=isoDay(new Date());
  if(out.length&&out[out.length-1].d===t)out.pop();
  if(out.length)out.push({d:t,value,cost:e.cost,netDep:e.nd,gain:value+e.cash-e.flow});
  return out}
/* Kursændring fra sidste lukkekurs før datoen til nu. Er den lukkekurs mere end 10 dage gammel, er svaret ukendt. */
function priceChange(isin,from){
  const ref=new Date(from+'T12:00:00');ref.setDate(ref.getDate()-1);const refD=isoDay(ref),l=hist[isin]||[];let p=null;
  for(const x of l){if(x.d<=refD)p=x;else break}
  const s=(secs[isin]||{}).price,now=s!=null&&s!==''?+s:l.length?l[l.length-1].p:null;
  return!p||!p.p||now==null||(Date.parse(refD)-Date.parse(p.d))>10*864e5?null:now/p.p-1}
/* Porteføljen mod et indeks, måned for måned (start = 100). Kun måneder med rigtige kurser for næsten alle papirer. */
function indexPath(ser,isin){
  const bh=(hist[isin]||[]).slice().sort((a,b)=>a.d.localeCompare(b.d)),bp=m=>{let r=null;for(const x of bh){if(x.d<=m+'-31')r=x.p;else break}return r};
  const sf=sureFrom(ser),inP=ser.filter(s=>inMonth(s.m)&&sf&&s.m>=sf),cut=ser.some(s=>inMonth(s.m)&&(!sf||s.m<sf));
  if(bh.length<2)return{why:'hist'};if(!inP.length)return{why:'own'};
  const prev=ser[ser.indexOf(inP[0])-1]||null;let prevW=prev?prev.value+prev.cash:0,prevF=prev?prev.flow:0,idx=100;
  const ms=[],all=[];if(prev){ms.push(prev.m);all.push(100)}
  for(const s of inP){const W=s.value+s.cash,F=s.flow-prevF,g=W-prevW-F,den=prevW+F/2;if(den>1)idx*=1+g/den;prevW=W;prevF=s.flow;ms.push(s.m);all.push(idx)}
  const k=ms.findIndex(m=>bp(m)!=null);if(k<0||k>=ms.length-1)return{why:'idx'};
  const labs=ms.slice(k),b0=bp(ms[k]),o0=all[k],own=all.slice(k).map(v=>+(100*v/o0).toFixed(2)),ref=labs.map(m=>+(100*(bp(m)||b0)/b0).toFixed(2));
  return{labs,own,ref,o:own[own.length-1]/100-1,r:ref[ref.length-1]/100-1,cut,late:k>0}}
/* Lille kurve uden akser. Tallet ved siden af siger det samme. */
function spark(P,k){if(!P||P.length<3)return'';const v=P.map(e=>e.v),a=Math.min(...v),z=Math.max(...v)-a||1,step=Math.max(1,Math.ceil(v.length/60)),pts=v.map((y,i)=>[i,y]).filter((q,i)=>i%step===0||i===v.length-1).map(([i,y])=>`${(i/(v.length-1)*96+2).toFixed(1)},${(26-(y-a)/z*24).toFixed(1)}`).join(' ');
  return`<svg class="spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="var(${k>=0?'--pos':'--neg'})" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`}
const taxPaid=(accId,yr)=>-txs.filter(t=>t.account_id===accId&&(t.booking_date||'').startsWith(String(yr))&&/^AFKASTSKAT/i.test(t.tx_type||'')).reduce((s,t)=>s+(+t.amount||0),0);
function yearGain(ser,yr){const y=String(yr),inY=ser.filter(s=>s.m.startsWith(y));if(!inY.length)return 0;
  const prev=ser[ser.indexOf(inY[0])-1]||null;let g=0,prevW=prev?prev.value+prev.cash:0,prevF=prev?prev.flow:0;
  for(const s of inY){const W=s.value+s.cash,F=s.flow-prevF;g+=W-prevW-F;prevW=W;prevF=s.flow}return g}
function taxEstimate(yr){
  const lav=RV('aktie_sats_lav',yr)/100,hoj=RV('aktie_sats_hoj',yr)/100,prog=RV('aktie_progression',yr),ask=RV('ask_sats',yr)/100,pal=RV('pal_sats',yr)/100,fr=RV('personfradrag',yr),kap=PD('kapRate',37)/100;
  const owners={};const O=n=>owners[n]||(owners[n]={name:n,child:false,akt:0,kap:0,ask:0,pal:0,det:[],unk:0});
  accounts.forEach(a=>{const o=O(a.owner||'Ukendt');if(a.child)o.child=true;const R=compute({acc:a.id,full:true});
    if(a.account_type==='aktiesparekonto'){const g=yearGain(R.series,yr)+taxPaid(a.id,yr);o.ask+=g;o.det.push([a.name,'Afkast på aktiesparekonto (lager), før afregnet afkastskat',g])}
    else if(a.account_type==='aldersopsparing'||a.account_type==='ratepension'){const g=yearGain(R.series,yr)+taxPaid(a.id,yr);o.pal+=g;o.det.push([a.name,'Afkast på pension (PAL), før afregnet afkastskat',g])}
    else if(a.account_type==='frie_midler'){
      Object.values(R.bySec).filter(b=>b.isin).forEach(b=>{const sec=secs[b.isin]||{},c=compute({acc:a.id,isin:b.isin,full:true});
        if(sec.kind==='etf'||sec.kind==='fond'){const g=yearGain(c.series,yr);if(Math.abs(g)<1)return;
          if(sec.skattekategori==='kapitalindkomst'){o.kap+=g;o.det.push([nm(b.isin,b.name),`${a.name}: ${KINDS[sec.kind]} uden for positivlisten, lagerbeskattet som kapitalindkomst`,g])}
          else{o.akt+=g;if(!sec.skattekategori)o.unk++;o.det.push([nm(b.isin,b.name),`${a.name}: ${KINDS[sec.kind]} lagerbeskattet som aktieindkomst${sec.skattekategori?'':' (positivliste ikke registreret, antaget på listen)'}`,g])}}
        else{const g=(c.realByYear[String(yr)]||0)+(c.divByYear[String(yr)]||0);if(Math.abs(g)<1)return;o.akt+=g;o.det.push([nm(b.isin,b.name),`${a.name}: realiseret gevinst/tab og udbytte (beskattes ved salg)`,g])}})}});
  Object.values(owners).forEach(o=>{
    const rem=o.child?fr:0;let kapBase=Math.max(0,o.kap),aktBase=Math.max(0,o.akt);
    let fradragLeft=rem;const kapUsed=Math.min(kapBase,fradragLeft);kapBase-=kapUsed;fradragLeft-=kapUsed;
    o.taxKap=kapBase*kap;
    o.taxAkt=lav*Math.min(aktBase,prog)+hoj*Math.max(0,aktBase-prog-fradragLeft);
    o.taxAsk=ask*Math.max(0,o.ask);o.taxPal=pal*Math.max(0,o.pal);o.total=o.taxKap+o.taxAkt+o.taxAsk+o.taxPal;o.fradragBrugt=kapUsed});
  return Object.values(owners)}
/* ---------- Import ---------- */
function decode(buf){const u=new Uint8Array(buf);
  if(u[0]===0xFF&&u[1]===0xFE)return new TextDecoder('utf-16le').decode(buf);
  if(u[0]===0xFE&&u[1]===0xFF)return new TextDecoder('utf-16be').decode(buf);
  return new TextDecoder('utf-8').decode(buf)}
const num=s=>{if(s==null)return null;s=String(s).replace(/\s|\u00a0/g,'').replace('−','-');if(!s||s==='-')return null;
  if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');const n=parseFloat(s);return isNaN(n)?null:n};
const dt=s=>{if(!s)return null;const m=String(s).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);if(m)return m[0];
  const d=String(s).trim().match(/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})/);return d?`${d[3]}-${d[2].padStart(2,'0')}-${d[1].padStart(2,'0')}`:null};
function parseNordnet(text){
  const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim());
  const delim=lines[0].includes('\t')?'\t':lines[0].includes(';')?';':',';
  const split=l=>l.split(delim).map(c=>c.replace(/^"|"$/g,'').trim());
  const head=split(lines[0]).map(h=>h.toLowerCase());
  const idx=(...names)=>{for(const n of names){const i=head.findIndex(h=>h===n);if(i>=0)return i}return -1};
  const c={id:idx('id'),book:idx('bogføringsdag','bogforingsdag'),trade:idx('handelsdag'),depot:idx('depot'),type:idx('transaktionstype'),
    sec:idx('værdipapirer','vaerdipapirer'),sectype:idx('værdipapirtype','vaerdipapirtype'),isin:idx('isin'),qty:idx('antal'),price:idx('kurs'),
    fees:idx('samlede afgifter'),cur:idx('valuta'),amt:idx('beløb','belob'),cost:idx('indkøbsværdi','indkobsvaerdi'),res:idx('resultat'),text:idx('transaktionstekst')};
  if(c.book<0||c.type<0||c.amt<0)throw new Error('Kolonnerne blev ikke genkendt. Er det en Nordnet-transaktionseksport (Bogføringsdag, Transaktionstype, Beløb …)?');
  return lines.slice(1).map(l=>{const r=split(l);const g=i=>i>=0?r[i]:null;
    const row={depot:g(c.depot)||'',nordnet_id:g(c.id),booking_date:dt(g(c.book)),trade_date:dt(g(c.trade)),tx_type:g(c.type),security:g(c.sec),
      sectype:g(c.sectype),isin:g(c.isin)||null,quantity:num(g(c.qty)),price:num(g(c.price)),fees:num(g(c.fees)),currency:g(c.cur),
      amount:num(g(c.amt)),purchase_value:num(g(c.cost)),result:num(g(c.res)),note:g(c.text)};
    if(!row.nordnet_id)row.nordnet_id='h:'+[row.booking_date,row.tx_type,row.isin,row.quantity,row.amount,row.depot,g(c.text)].join('|');
    return row}).filter(r=>r.booking_date)}
const inMonth=m=>(!period.from||m>=period.from.slice(0,7))&&(!period.to||m<=period.to.slice(0,7));
/* Aktiesparekonto: værdien 31/12 året før + årets nettoindskud må højst nå loftet. Indbetaling af selve afkastskatten tæller ikke med. */
function loftInfo(a,yr=new Date().getFullYear()){
  const mine=txs.filter(t=>t.account_id===a.id&&(t.booking_date||'').startsWith(String(yr))),ty=t=>(t.tx_type||'').toUpperCase();
  if(a.account_type==='aktiesparekonto'){
    const e=compute({acc:a.id,full:true}).series.find(s=>s.m===(yr-1)+'-12'),start=e?Math.max(0,e.value+e.cash):0;
    const net=mine.filter(t=>['dep','wd','xfer'].includes(typ(t.tx_type,t.note))&&!ty(t).includes('SKATTEINDBETALING')).reduce((s,t)=>s+(+t.amount||0),0);
    const loft=RV('ask_loft',yr),r=RR('ask_loft',yr),used=Math.max(0,start+net);
    return{title:'Indskudsloft '+yr,used,loft,rem:loft-used,start,net,year:r?r.year:yr,src:r&&r.source_url,conf:r&&r.confidence,
      note:`Kontoens værdi 31/12 ${yr-1} (${kr(start)}) plus indskud minus hævninger i ${yr} (${kr(net)}). Gevinster i løbet af året tæller først med ved årsskiftet. Tjek det præcise tal hos Nordnet, før du indskyder op til loftet.`}}
  if(a.account_type==='aldersopsparing'){
    const dep=mine.filter(t=>(ty(t)==='INDBETALING'||ty(t)==='INDSÆTTELSE')&&+t.amount>0).reduce((s,t)=>s+(+t.amount||0),0);
    const key=a.near_pension?'ald_loft_naer':'ald_loft_basis',loft=RV(key,yr),r=RR(key,yr);
    return{title:`Indbetalingsloft ${yr}`,used:dep,loft,rem:loft-dep,year:r?r.year:yr,src:r&&r.source_url,conf:r&&r.confidence,
      note:`Årligt loft ${a.near_pension?'for højst 7 år til folkepensionsalderen':'for mere end 7 år til folkepensionsalderen'}. Ændr under «Konti & værdipapirer» (kolonnen «≤ 7 år til pension»). Højere loft gælder ikke ved 10-års-reglen. Indbetalt i år ifølge importerede transaktioner.`}}
  return null}
/* Kontoens plads næste år, hvis værdien står stille til nytår. Kun når næste års loft er kendt. */
function loftNext(a){const yr=new Date().getFullYear()+1,r=(rules.ask_loft||[]).find(x=>+x.year===yr);if(!r||a.account_type!=='aktiesparekonto')return null;
  const e=compute({acc:a.id,full:true}).series.slice(-1)[0],v=e?Math.max(0,e.value+e.cash):0;return{year:yr,loft:+r.value,rem:+r.value-v}}
const DEF_RULES={ask_loft:174200,ald_loft_basis:9900,ald_loft_naer:64200,ratepension_loft:68700,personfradrag:54100,aktie_progression:79400,aktie_sats_lav:27,aktie_sats_hoj:42,ask_sats:17,pal_sats:15.3};
/* rules[key] = satser sorteret efter år. Uden sats for året bruges den nærmeste før, ellers den første efter. */
let rules={};
const groupRules=rows=>{const m={};rows.forEach(r=>(m[r.key]=m[r.key]||[]).push(r));Object.values(m).forEach(l=>l.sort((a,b)=>a.year-b.year));return m};
const RR=(k,yr=new Date().getFullYear())=>{const l=rules[k];if(!l||!l.length)return null;return[...l].reverse().find(r=>+r.year<=yr)||l[0]};
const RV=(k,yr)=>{const r=RR(k,yr);return r&&isFinite(+r.value)?+r.value:DEF_RULES[k]};
/* Frister ved årsskiftet, slået op ét år ad gangen. Mangler året, siger appen det i stedet for at gætte.
   ald: penge skal stå på pensionsdepotet hos Nordnet. salg: sidste dag, der er sikker på de børser, der står i teksten. */
const YEAR_END={2026:{checked:'2026-12-24',
  ald:{at:'2026-12-30T16:00',src:'https://www.nordnet.dk/kampagner/arsskiftet',srcName:'Nordnets datoer ved årsskiftet',
    text:'Pengene skal stå på pensionsdepotet hos Nordnet senest onsdag 30. december kl. 16.00 for at tælle i 2026. Det gælder både fra en anden bank og fra et aktiedepot hos Nordnet. Nordnet skriver fristen for pensionsdepoter under ét og nævner ikke aldersopsparing for sig, så overfør gerne før.'},
  salg:{at:'2026-12-30',src:'https://www.nasdaq.com/european-market-activity/trading-hours',srcName:'Nasdaqs lukkedage',
    text:'Handelsdagen afgør skatteåret, ikke dagen, hvor pengene afregnes. København har åbent 28.-30. december og lukket 31. december. Stockholm har kort dag 30. december, og Xetra i Frankfurt lukker kl. 14 den dag. USA har åbent også 31. december ifølge flere kalendere, men det er ikke bekræftet hos børsen selv. Andre børser er ikke tjekket.'}}};
/* Fristen for 'ald' eller 'salg' set fra now: days er hele dage tilbage, past når den er overskredet. null = ikke slået op for året. */
function deadline(kind,now=new Date()){const x=(YEAR_END[now.getFullYear()]||{})[kind];if(!x)return null;
  const day=x.at.slice(0,10),end=new Date(x.at.length>10?x.at:day+'T23:59:59');
  return{...x,day,time:x.at.slice(11),days:Math.round((Date.parse(day)-Date.parse(isoDay(now)))/864e5),past:now>end}}
const pc=v=>String(v).replace('.',',');
const accType=id=>(accounts.find(a=>a.id===id)||{}).account_type;
