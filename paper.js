// Papirhandel: agenter handler med falske penge på rigtige kurser. Ingen DOM, intet netværk og ingen AI-kald.
// Forløbet afspilles fra startdatoen hver gang, så resultatet kun afhænger af kurser og indstillinger.
// Signal på dagens lukkekurs, handel til papirets næste lukkekurs. Skat er ikke med.
const PAPER_BENCH='IE00B4L5Y983';
const PAPER_DEFAULTS={capital:100000,start:null,live:null,fee:0.1,minFee:29,fx:0.25,spread:0.1,maxPct:10,maxHoldings:10};
// Hæv tallet, når en regel ændres. Så gemmes de nye handler for sig, og de gamle står urørt i aktie_paper_log.
const PAPER_VERSION=3;
const PAPER_AGENTS={
  moenster:{name:'Kursmønster-agent',text:'Køber enkeltaktier efter hammer, bullish engulfing eller morning star, når RSI har været under 45, og kursen er over 200-dages gennemsnit. Sælger ved bearish engulfing eller evening star, +12 %, −8 % eller efter 30 handelsdage.'},
  trend:{name:'Trend-agent',text:'Køber papirer, der ligger over deres 200-dages gennemsnit, og sælger, når de falder under det. En margin på 1 % holder antallet af handler nede.'},
  dip:{name:'Dip-køber',text:'Køber enkeltaktier, der er faldet mindst 7 % på 5 dage, men stadig ligger over 200-dages gennemsnit. Sælger ved +10 %, −8 % eller efter 60 handelsdage. Appen har ingen regnskabstal, så «kvalitet» betyder her kun langsigtet optrend.'},
  momentum:{name:'Momentum-agent',text:'Rangerer hver måned alle papirer efter gennemsnittet af 3, 6 og 12 måneders afkast og holder de 5 stærkeste med positivt afkast.'},
  rebalancering:{name:'Rebalancerings-agent',text:'Fordeler op til 40 % ligeligt på 10 aktier, højst 10 % i hver, og resten i verdensindekset (IWDA). Vælger ved start de 10 aktier, der har svinget mindst det seneste år. Tjekker hver måned og handler, når en andel er over 5 procentpoint eller en fjerdedel ved siden af målet.'},
  maaned:{name:'Månedsspar-agent',text:'Køber verdensindekset (IWDA) for en tolvtedel af startkapitalen hver måned, til pengene er brugt. Den sælger aldrig og er målestok for de aktive agenter.'}};
/* Reglernes tal samlet ét sted. Eksamen (exam.js) flytter dem 20 % op og ned for at se, om en regel kun virker med netop disse tal. */
const PAPER_TUNE={
  moenster:{rsi:45,take:12,stop:8,bars:30,sma:200},
  trend:{sma:200,band:1},
  dip:{fall:7,days:5,take:10,stop:8,bars:60,sma:200},
  momentum:{top:5,look:1}};
function paperCfg(s){const n=(v,d,lo,hi)=>{const x=+v;return v!=null&&v!==''&&isFinite(x)&&x>=lo&&x<=hi?x:d},D=PAPER_DEFAULTS,o=s||{},day=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')?v:null;
  return{capital:n(o.capital,D.capital,1000,1e8),start:day(o.start),live:day(o.live),fee:n(o.fee,D.fee,0,5),minFee:n(o.minFee,D.minFee,0,500),fx:n(o.fx,D.fx,0,5),spread:n(o.spread,D.spread,0,5),maxPct:n(o.maxPct,D.maxPct,1,100),maxHoldings:Math.round(n(o.maxHoldings,D.maxHoldings,1,50))}}
/* Kurtage med minimum pr. handel, halvt spread og valutaveksling for papirer i fremmed valuta. Kurtage og veksling: Nordnets priser ifølge kurtage.dk, oktober 2026. Spread er et skøn. */
const paperFee=(v,cur,cfg)=>v>0?Math.max(v*cfg.fee/100,cfg.minFee)+v*cfg.spread/200+(cur&&cur!=='DKK'?v*cfg.fx/100:0):0;
/* Det største køb, der kan betales inklusive omkostninger */
const paperMax=(cash,cur,cfg)=>{const x=cfg.spread/200+(cur&&cur!=='DKK'?cfg.fx/100:0);return Math.max(0,Math.min(cash/(1+cfg.fee/100+x),(cash-cfg.minFee)/(1+x)))};
const PAPER_CUR={CO:'DKK',ST:'SEK',OL:'NOK',HE:'EUR',DE:'EUR',F:'EUR',AS:'EUR',PA:'EUR',MI:'EUR',MC:'EUR',BR:'EUR',L:'GBP',SW:'CHF',TO:'CAD',V:'CAD'};
/* Handelsvaluta ud fra Yahoo-symbolet. Ukendt børs regnes som fremmed valuta. */
const paperCurOf=sym=>!sym?null:!sym.includes('.')?'USD':PAPER_CUR[sym.split('.').pop()]||'?';
function paperSma(p,n){const out=new Array(p.length).fill(null);let s=0;for(let i=0;i<p.length;i++){s+=p[i];if(i>=n)s-=p[i-n];if(i>=n-1)out[i]=s/n}return out}
/* Kursens gennemsnit over n dage. 200 dage er regnet på forhånd, andre længder gemmes første gang. */
const paperAvg=(s,n)=>n===200?s.a200:(s.avg=s.avg||{})[n]||(s.avg[n]=paperSma(s.p,n));
function paperRsi(p,n=14){const out=new Array(p.length).fill(null);let u=0,d=0;
  for(let i=1;i<p.length;i++){const c=p[i]-p[i-1],a=Math.max(c,0),b=Math.max(-c,0);
    if(i<=n){u+=a/n;d+=b/n}else{u=(u*(n-1)+a)/n;d=(d*(n-1)+b)/n}
    if(i>=n)out[i]=u+d===0?50:100*u/(u+d)}return out}
/* Udsving pr. år i % ud fra de seneste 60 dage, dag for dag */
function paperVol(p,n=60){const out=new Array(p.length).fill(null),q=p.map((v,i)=>i?Math.log(v/p[i-1])**2:0);let s=0;for(let i=1;i<p.length;i++){s+=q[i];if(i>n)s-=q[i-n];if(i>=n)out[i]=Math.sqrt(Math.max(s,0)/n*252)*100}return out}
/* Størrelse efter udsving: fuld plads op til 25 % udsving, derefter mindre, dog mindst 30 % af den fulde. Samme regel som AI-agenternes engine.js. */
const paperSize=v=>v>0?Math.max(.3,Math.min(1,25/v)):1;
/* Nødbremse: 5 % ned på 5 handelsdage eller 10 % på 21 stopper nye køb, til der er gået 5 handelsdage uden et nyt udslag. Samme regel som engine.js. */
function paperBrake(eq,old){const v=eq[eq.length-1],fall=n=>v/Math.max(...eq.slice(-n-1))-1,a=fall(5),b=fall(21);
  if(a<=-.05||b<=-.1)return{left:5,why:b<=-.1?`faldet ${(-b*100).toFixed(1).replace('.',',')} % på en måned`:`faldet ${(-a*100).toFixed(1).replace('.',',')} % på en uge`};
  return old&&old.left>1?{...old,left:old.left-1}:null}
/* De to agenter, der bare følger en fast plan, har hverken nødbremse eller størrelse efter udsving. De er målestok for de andre. */
const PAPER_PLAIN=['rebalancering','maaned'];
/* Mønster på dag k. o/h/l kan mangle; så er svaret null */
function paperPattern(s,k){
  if(k<6)return null;const B=i=>s.o[i]==null||s.h[i]==null||s.l[i]==null?null:{o:s.o[i],h:s.h[i],l:s.l[i],c:s.p[i],body:Math.abs(s.p[i]-s.o[i]),r:s.h[i]-s.l[i]};
  const a=B(k-2),b=B(k-1),c=B(k);if(!b||!c||!(c.r>0))return null;
  const before=s.p[k-1]/s.p[k-6]-1,up=c.c>c.o,bUp=b.c>b.o;
  if(before<0){
    const low=Math.min(c.o,c.c)-c.l,high=c.h-Math.max(c.o,c.c);
    if(c.body>0&&low>=2*c.body&&high<=c.body*.5&&c.body<=c.r*.35)return{dir:1,name:'Hammer'};
    if(up&&!bUp&&b.body>0&&c.o<=b.c&&c.c>=b.o&&c.body>b.body)return{dir:1,name:'Bullish engulfing'};
    if(a&&a.c<a.o&&a.body>=a.r*.5&&b.body<=a.body*.35&&Math.max(b.o,b.c)<=a.c+a.body*.25&&up&&c.c>=(a.o+a.c)/2)return{dir:1,name:'Morning star'}}
  if(before>0){
    if(!up&&c.body>0&&bUp&&b.body>0&&c.o>=b.c&&c.c<=b.o&&c.body>b.body)return{dir:-1,name:'Bearish engulfing'};
    if(a&&a.c>a.o&&a.body>=a.r*.5&&b.body<=a.body*.35&&Math.min(b.o,b.c)>=a.c-a.body*.25&&c.c<c.o&&c.c<=(a.o+a.c)/2)return{dir:-1,name:'Evening star'}}
  return null}
/* hist: {isin:[{d,p}]}, ohlc: {isin:{dato:[åbning,højeste,laveste]}}, kinds: {isin:type}. before: kun kurser FØR denne dato (dagens kurs er ikke færdig).
   Weekendpunkter (kommer af «Opdatér kurser» i weekenden) og næsten værdiløse papirer under 5 øre er sorteret fra. */
function paperMarket(hist,ohlc,kinds,before,symbols,divs){
  const S={};let candles=0;const wd=d=>new Date(d+'T00:00:00Z').getUTCDay()%6!==0;
  for(const i in hist){let h=hist[i].filter(x=>x.p>=.05&&wd(x.d)&&(!before||x.d<before)).sort((a,b)=>a.d<b.d?-1:1);
    // Ældre historik er månedlig. Brug kun det daglige stykke, ellers bliver gennemsnittene forkerte.
    let c=h.length-1;while(c>0&&(Date.parse(h[c].d)-Date.parse(h[c-1].d))/864e5<=12)c--;h=h.slice(Math.max(c,0));if(h.length<30)continue;
    const p=h.map(x=>x.p),q=(ohlc||{})[i]||{},pick=j=>h.map(x=>q[x.d]&&q[x.d][j]>0?+q[x.d][j]:null),o=pick(0);candles+=o.filter(x=>x!=null).length;
    S[i]={d:h.map(x=>x.d),p,o,h:pick(1),l:pick(2),at:Object.fromEntries(h.map((x,k)=>[x.d,k])),a200:paperSma(p,200),vol:paperVol(p),rsi:paperRsi(p),kind:(kinds||{})[i]||null,cur:paperCurOf((symbols||{})[i]),div:(divs||{})[i]||[]}}
  const ids=Object.keys(S);return{S,ids,own:ids.filter(i=>i!==PAPER_BENCH),dates:[...new Set(ids.flatMap(i=>S[i].d))].sort(),candles}}
/* Aktielisten til papirhandel lægges oven i egne papirer. Fonde udelades, fordi deres kurser er ustabile hos kursudbyderen. */
function paperUniverse(own,ownHist,ownOhlc,list){
  const hist={},ohlc={...ownOhlc},kinds={},divs={},symbols={},names={},have=new Set();
  for(const s of own){if(s.kind==='fond'||!ownHist[s.isin])continue;hist[s.isin]=ownHist[s.isin];kinds[s.isin]=s.kind;symbols[s.isin]=s.symbol}
  for(const u of list){if(!(u.bars||[]).length)continue;const mine=own.find(s=>s.symbol===u.symbol);if(mine)delete hist[mine.isin];
    hist[u.symbol]=u.bars.map(b=>({d:b[0],p:b[4]}));ohlc[u.symbol]=Object.fromEntries(u.bars.filter(b=>b[1]!=null).map(b=>[b[0],[b[1],b[2],b[3]]]));kinds[u.symbol]='aktie';symbols[u.symbol]=u.symbol;names[u.symbol]=u.name;divs[u.symbol]=u.divs||[]}
  return{divs,hist,ohlc,kinds,symbols,names}}
const paperPc=(v,d=1)=>(v>0?'+':'')+v.toFixed(d).replace('.',',').replace('-','−')+' %';
/* Hver agent får dagens situation og svarer med ordrer til næste handelsdag */
const PAPER_RULES={
  exits(x,out,take,stop,maxBars){for(const i in x.pos){const q=x.pos[i],k=x.k(i);if(k==null)continue;const g=(x.S[i].p[k]/q.px-1)*100;
    if(g<=stop)out.push({isin:i,side:'sell',reason:`Stop-loss: ${paperPc(g)} siden køb (grænse ${paperPc(stop,0)})`});
    else if(g>=take)out.push({isin:i,side:'sell',reason:`Gevinst taget: ${paperPc(g)} siden køb (mål ${paperPc(take,0)})`});
    else if(q.bars>=maxBars)out.push({isin:i,side:'sell',reason:`Tidsgrænse: ${maxBars} handelsdage uden at ramme mål eller stop`})}},
  dip(x){const out=[],T=x.t;this.exits(x,out,T.take,-T.stop,T.bars);
    for(const i of x.stocks){const s=x.S[i],k=x.k(i);const a=paperAvg(s,T.sma);if(k==null||k<T.days||a[k]==null||x.pos[i]||x.cool(i))continue;const f=(s.p[k]/s.p[k-T.days]-1)*100;
      if(f<=-T.fall&&s.p[k]>a[k])out.push({isin:i,side:'buy',rank:-f,reason:`Fald på ${paperPc(f)} over ${T.days} dage, men stadig over ${T.sma}-dages gennemsnit`})}return out},
  moenster(x){const out=[],T=x.t;this.exits(x,out,T.take,-T.stop,T.bars);
    for(const i of x.stocks){const s=x.S[i],k=x.k(i),a=paperAvg(s,T.sma);if(k==null||a[k]==null)continue;const m=paperPattern(s,k);if(!m)continue;
      if(m.dir<0&&x.pos[i]&&!out.some(o=>o.isin===i))out.push({isin:i,side:'sell',reason:`${m.name} (vendemønster nedad)`});
      const r=Math.min(...s.rsi.slice(k-2,k+1));
      if(m.dir>0&&!x.pos[i]&&!x.cool(i)&&r<T.rsi&&s.p[k]>a[k])out.push({isin:i,side:'buy',rank:T.rsi-r,reason:`${m.name} efter fald. RSI var nede på ${Math.round(r)}, og kursen er over ${T.sma}-dages gennemsnit`})}return out},
  trend(x){const out=[],T=x.t;for(const i of x.own){const s=x.S[i],k=x.k(i),a=paperAvg(s,T.sma);if(k==null||a[k]==null)continue;const g=(s.p[k]/a[k]-1)*100;
      if(x.pos[i]&&g<-T.band)out.push({isin:i,side:'sell',reason:`Kursen er ${paperPc(g)} i forhold til ${T.sma}-dages gennemsnit`});
      else if(!x.pos[i]&&g>T.band)out.push({isin:i,side:'buy',rank:g,reason:`Kursen er ${paperPc(g)} over ${T.sma}-dages gennemsnit`})}return out},
  momentum(x){if(!x.newMonth)return[];const T=x.t,L=[63,126,252].map(n=>Math.round(n*T.look)),r=[];for(const i of x.own){const s=x.S[i],k=x.k(i);if(k==null||k<L[2])continue;const sc=L.reduce((t,n)=>t+s.p[k]/s.p[k-n]-1,0)/3*100;if(sc>0)r.push([i,sc])}
    const top=r.sort((a,b)=>b[1]-a[1]).slice(0,T.top),out=[];
    for(const i in x.pos)if(!top.some(t=>t[0]===i))out.push({isin:i,side:'sell',reason:`Ikke længere blandt de ${T.top} stærkeste`});
    top.forEach(([i,sc],n)=>{if(!x.pos[i])out.push({isin:i,side:'buy',rank:sc,value:x.eq/T.top,reason:`Nr. ${n+1} i styrke: ${paperPc(sc)} i snit over 3, 6 og 12 måneder`})});return out},
  rebalancering(x){if(!x.newMonth)return[];
    if(!x.mem.target){const vol=i=>{const s=x.S[i],k=x.k(i);let v=0;for(let j=k-251;j<=k;j++)v+=Math.log(s.p[j]/s.p[j-1])**2;return v},st=x.stocks.filter(i=>x.k(i)>=252).map(i=>[i,vol(i)]).sort((a,b)=>a[1]-b[1]).slice(0,10).map(a=>a[0]);x.mem.target={[PAPER_BENCH]:1};const w=Math.min(.1,.4/st.length);st.forEach(i=>{x.mem.target[i]=w;x.mem.target[PAPER_BENCH]-=w})}
    const out=[];for(const i in x.mem.target){const t=x.mem.target[i],w=(x.pos[i]?x.pos[i].qty*x.last[i]:0)/x.eq,df=w-t;if(x.k(i)==null)continue;
      if(!x.pos[i]||(Math.abs(df)>.05||Math.abs(df)>t*.25)&&Math.abs(df)*x.eq>=500)out.push({isin:i,side:df>0?'sell':'buy',rank:t,value:Math.abs(df)*x.eq,reason:x.pos[i]?`Andel ${paperPc(w*100).replace('+','')} mod mål ${paperPc(t*100).replace('+','')}`:`Køb til målandel ${paperPc(t*100).replace('+','')}`})}return out},
  maaned(x){return x.newMonth&&x.cash>=500?[{isin:PAPER_BENCH,side:'buy',value:x.cfg.capital/12,reason:'Fast månedskøb'}]:[]}};
function paperRun(key,M,cfgIn,tune){
  const cfg=paperCfg(cfgIn),no=why=>({ok:false,why,cfg});
  if(!M.dates.length)return no('Der er ingen daglige kurser endnu');
  if((key==='rebalancering'||key==='maaned')&&!M.S[PAPER_BENCH])return no('Venter på kurser for verdensindekset');
  if(key==='moenster'&&!M.candles)return no('Venter på åbnings-, højeste og laveste kurser');
  const start=cfg.start||M.dates[Math.max(0,M.dates.length-252)],dates=M.dates.filter(d=>d>=start);
  // Startdagens kurser er ikke færdige endnu: kun kontanter, ingen signaler
  if(!dates.length)return{ok:true,cfg,start,brake:null,equity:[{d:M.dates[M.dates.length-1],v:cfg.capital}],trades:[],divs:[],cash:cfg.capital,pending:[],positions:[],stats:{divs:0,end:cfg.capital,ret:0,live:null,maxDD:0,trades:0,winRate:null,fees:0}};
  const S=M.S,stocks=M.own.filter(i=>S[i].kind==='aktie'),pos={},last={},sold={},mem={},trades=[],equity=[],free=PAPER_PLAIN.includes(key);let brk=null;
  for(const i of M.ids){const h=S[i];for(let k=0;k<h.d.length&&h.d[k]<start;k++)last[i]=h.p[k]}
  let cash=cfg.capital,pend=[],fees=0,prevM='',prevD='';const divs=[];const eqNow=()=>{let e=cash;for(const i in pos)e+=pos[i].qty*last[i];return e};
  dates.forEach((d,n)=>{
    // 0) udbytte til dem, der ejede aktien dagen før
    for(const i in pos)for(const[x,a]of S[i].div)if(x>prevD&&x<=d){const v=pos[i].qty*a;cash+=v;divs.push({d,isin:i,value:v})}
    prevD=d;
    // 1) gårsdagens ordrer til dagens lukkekurs, salg først
    const E=eqNow(),wait=[];pend.sort((a,b)=>(a.side==='sell'?0:1)-(b.side==='sell'?0:1)||(b.rank||0)-(a.rank||0));
    for(const o of pend){const k=S[o.isin].at[d];if(k==null){wait.push(o);continue}const px=S[o.isin].p[k],q=pos[o.isin];
      if(o.side==='sell'){if(!q)continue;const qty=o.value?Math.min(q.qty,o.value/px):q.qty,v=qty*px,f=paperFee(v,S[o.isin].cur,cfg),cost=q.cost*qty/q.qty;cash+=v-f;fees+=f;
        trades.push({d,isin:o.isin,side:'sell',qty,px,value:v,fee:f,reason:o.reason,pnl:v-f-cost});q.qty-=qty;q.cost-=cost;if(q.qty<1e-9){delete pos[o.isin];sold[o.isin]=n}}
      else{if(!q&&!free&&Object.keys(pos).length>=cfg.maxHoldings)continue;const c=S[o.isin].cur,v=Math.min(o.value||E*cfg.maxPct/100,paperMax(cash,c,cfg));if(v<Math.min(500,(o.value||500)*.5))continue;const f=paperFee(v,c,cfg);cash-=v+f;fees+=f;
        const p=q||(pos[o.isin]={qty:0,cost:0,since:d,bars:0,px});p.qty+=v/px;p.cost+=v+f;trades.push({d,isin:o.isin,side:'buy',qty:v/px,px,value:v,fee:f,reason:o.reason,pnl:null})}}
    pend=wait;
    // 2) værdi ved dagens slutning
    for(const i of M.ids){const k=S[i].at[d];if(k!=null){last[i]=S[i].p[k];if(pos[i])pos[i].bars++}}
    const eq=eqNow();equity.push({d,v:eq});
    if(!free){brk=paperBrake(equity.slice(-22).map(e=>e.v),brk);if(brk)pend=pend.filter(o=>o.side!=='buy')}
    // 3) nye signaler
    const x={d,S,cfg,t:{...PAPER_TUNE[key],...tune},own:M.own,stocks,pos,last,mem,cash,eq,newMonth:d.slice(0,7)!==prevM||(!brk&&!!mem.wait),k:i=>S[i].at[d]??null,cool:i=>sold[i]!=null&&n-sold[i]<10};prevM=d.slice(0,7);if(x.newMonth)mem.wait=!!brk; // månedens køb venter, til nødbremsen slipper
    for(const o of PAPER_RULES[key](x)){if(pend.some(y=>y.isin===o.isin))continue;
      if(!free&&o.side==='buy'){if(brk)continue;const w=paperSize(S[o.isin].vol[S[o.isin].at[d]]);o.value=(o.value||eq*cfg.maxPct/100)*w}pend.push(o)}});
  const end=equity[equity.length-1].v;let peak=cfg.capital,dd=0;for(const e of equity){peak=Math.max(peak,e.v);dd=Math.min(dd,e.v/peak-1)}
  // Afkast siden agenterne gik i gang: den del, hvor reglerne ikke kunne kende kurserne på forhånd
  let live=null;if(cfg.live){const b=equity.filter(e=>e.d<cfg.live).pop();if(equity[equity.length-1].d>=cfg.live)live=end/(b?b.v:cfg.capital)-1}
  // Kun de ventende ordrer, der er plads og penge til ved de seneste kurser. Resten bliver sprunget over ved handlen.
  let c1=cash,n1=Object.keys(pos).length;const todo=[...pend].sort((a,b)=>(a.side==='sell'?0:1)-(b.side==='sell'?0:1)||(b.rank||0)-(a.rank||0)).filter(o=>{const q=pos[o.isin],cur=S[o.isin].cur;
    if(o.side==='sell'){if(!q)return false;const all=q.qty*last[o.isin],v=o.value?Math.min(all,o.value):all;c1+=v-paperFee(v,cur,cfg);if(v>=all-1e-6)n1--;o.est=v;return true}
    if(!q&&!free&&n1>=cfg.maxHoldings)return false;const v=Math.min(o.value||end*cfg.maxPct/100,paperMax(c1,cur,cfg));if(v<Math.min(500,(o.value||500)*.5))return false;c1-=v+paperFee(v,cur,cfg);if(!q)n1++;o.est=v;return true});
  const closed=trades.filter(t=>t.side==='sell'),divSum=divs.reduce((s,x)=>s+x.value,0);
  return{ok:true,cfg,start,brake:brk,equity,trades,divs,cash,pending:todo,positions:Object.entries(pos).map(([isin,q])=>({isin,value:q.qty*last[isin],gain:q.qty*last[isin]-q.cost,since:q.since})).sort((a,b)=>b.value-a.value),
    stats:{divs:divSum,end,ret:end/cfg.capital-1,live,maxDD:dd,trades:trades.length,winRate:closed.length?closed.filter(t=>t.pnl>0).length/closed.length:null,fees}}}

/* To adskilte forløb med hver sin startkapital. 'live' begynder på live-datoen med kontanter og ingen beholdning, ligesom AI-agenterne.
   'trial' er afprøvningen på gamle kurser og slutter dagen før. Den får et marked uden kurser fra live-datoen og frem. */
const paperLive=(key,M,s,tune)=>{const c=paperCfg(s);return paperRun(key,M,{...c,start:c.live||c.start},tune)};
const paperTrial=(key,M,s,tune)=>paperRun(key,M,{...paperCfg(s),live:null},tune);

/* Antal, købskurs og salgskurs på handlerne. Købskursen er gennemsnittet af købene uden omkostninger.
   Mangler kursen på handlen (AI-agenterne), slås dagens lukkekurs op. Returnerer også de positioner, der er åbne til sidst. */
function paperPrices(trades,priceAt){
  const pos={};
  const out=trades.map(t=>{const id=t.isin||t.symbol,px=t.px||priceAt(id,t.d);if(!px)return t;
    const qty=t.qty||t.value/px,p=pos[id]||(pos[id]={qty:0,avg:0});
    if(t.side==='buy'||t.side==='koeb'){p.avg=(p.avg*p.qty+qty*px)/(p.qty+qty);p.qty+=qty;return{...t,qty,px,buyPx:px,sellPx:null}}
    const buyPx=p.avg||null;p.qty-=qty;if(p.qty<1e-6)delete pos[id];return{...t,qty,px,buyPx,sellPx:px}});
  return{trades:out,pos}}

/* Seneste dag, hvor mindst halvdelen af aktielisten har kurser fra den dag eller senere. Nyere dage venter, så en halv nat ikke giver forkerte handler. */
function paperReady(list,before){const L=list.map(u=>(u.bars||[]).map(b=>b[0]).filter(d=>d<before).pop()).filter(Boolean).sort().reverse();return L[Math.ceil(L.length/2)-1]||''}

/* Rækker til aktie_paper_log: én pr. agent og dag fra live-start til og med den seneste dag, aktielisten har færdige kurser for.
   Senere dage kan mangle kurser og må ikke gemmes, for rækkerne kan ikke rettes. */
function paperLog(R,list,before){
  const upTo=paperReady(list,before),out=[];
  for(const agent in R){const r=R[agent];if(!r.ok||!r.cfg.live)continue;const at=(L,d)=>L.filter(t=>t.d===d).map(({d,...t})=>t);
    for(const e of r.equity)if(e.d>=r.cfg.live&&e.d<=upTo)out.push({live:r.cfg.live,version:PAPER_VERSION,agent,d:e.d,equity:Math.round(e.v*100)/100,handler:at(r.trades,e.d),udbytte:at(r.divs,e.d),regler:r.cfg})}
  return out}

/* ---------- Risiko-vagt: ser på de rigtige beholdninger, kun råd ---------- */
function riskCheck(holdings,lim){
  const by={},sec={},cur={},add=(o,k,v)=>{o[k]=(o[k]||0)+v};let T=0;
  for(const h of holdings){if(!(h.value>0))continue;T+=h.value;const s=h.sec||{};if(s.kind==='aktie'){const o=by[h.isin]||(by[h.isin]={name:h.name,v:0});o.v+=h.value;
      const c=paperCurOf(s.symbol);if(c&&c!=='?'&&c!=='DKK'&&c!=='EUR')add(cur,c,h.value)}
    const w=s.sector_weights,tw=w&&Object.values(w).reduce((a,b)=>a+(+b||0),0);
    if(tw)for(const k in w)add(sec,k,h.value*(+w[k]||0)/tw);else if(s.sector)add(sec,s.sector,h.value)}
  const out=[],over=(type,name,v,max)=>{const p=v/T*100;if(p>max)out.push({type,name,pct:p,max,cut:v-T*max/100})};if(!T)return out;
  for(const i in by)over('stock',by[i].name,by[i].v,lim.maxStockPct);for(const k in sec)over('sector',k,sec[k],lim.maxSectorPct);for(const k in cur)over('currency',k,cur[k],lim.maxCurrencyPct||40);
  return out.sort((a,b)=>b.pct/b.max-a.pct/a.max)}

/* AI-agentens dagbog fra serveren, skaleret til samme startkapital som de andre */
function aiResult(ai,cfg){
  const c=paperCfg(cfg),E=ai.log.filter(l=>l.equity!=null),b0=E.length?+E[0].equity:1,f=c.capital/b0,trades=ai.log.flatMap(l=>l.handler||[]),eq=E.map(l=>({d:l.d,v:+l.equity*f}));
  let top=0,dd=0;for(const e of eq){top=Math.max(top,e.v);dd=Math.min(dd,e.v/top-1)}
  const before=eq.filter(e=>c.live&&e.d<c.live).pop()||eq[0],end=eq[eq.length-1],won=trades.filter(t=>t.pnl!=null);
  return{ok:false,scale:f,equity:eq,trades,stats:{live:eq.length>1&&end!==before?end.v/before.v-1:null,maxDD:dd,trades:trades.length,winRate:won.length?won.filter(t=>t.pnl>0).length/won.length:null,fees:trades.reduce((s,t)=>s+t.fee,0)*f,divs:ai.log.flatMap(l=>l.udbytte||[]).reduce((s,x)=>s+x.value,0)*f}}}

/* Er noget gået i stå? Svarer med en liste af advarsler. Kurser hentes tirsdag-lørdag kl. 05.30 UTC, og AI-agenten er færdig senest kl. 9 UTC.
   now er tidspunktet, hvor data blev hentet. Ellers ser en side, der har ligget åben natten over, sine egne gamle kurser som en fejl. */
function paperHealth({list,ais,now}){
  const out=[],t=now.getTime(),H=36e5,due=(h,m)=>{const x=new Date(t);x.setUTCHours(h,m,0,0);while(x.getTime()>t||[0,1].includes(x.getUTCDay()))x.setUTCDate(x.getUTCDate()-1);return x.getTime()};
  const dt=s=>new Date(s).toLocaleString('da-DK',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}),L=list.filter(u=>(u.bars||[]).length);
  if(!L.length)return['Der er ingen kurser til agenterne. De handler ikke, før kurserne er tilbage.'];
  const newest=L.map(u=>u.updated_at).sort().pop(),dates=L.map(u=>u.bars[u.bars.length-1][0]).sort(),top=dates[dates.length-1],day=now.toISOString().slice(0,10);
  if(Date.parse(newest)<due(6,30)-H)out.push(`Kurserne er ikke hentet siden ${dt(newest)}. Agenterne handler ikke, før de er tilbage.`);
  else{const old=L.filter(u=>Date.parse(top)-Date.parse(u.bars[u.bars.length-1][0])>7*864e5||Date.parse(newest)-Date.parse(u.updated_at)>3*864e5);
    if(old.length)out.push(`${old.length===1?'En aktie':old.length+' aktier'} får ikke nye kurser: ${old.slice(0,5).map(u=>u.name).join(', ')}${old.length>5?' m.fl.':''}.`)}
  for(const ai of ais||[]){const last=[...ai.log].reverse().find(l=>l.fejl||l.syn),full=paperReady(L,day);
    if(ai.venter&&t-Date.parse(ai.updated_at)>4*H)out.push(`${ai.name} har ventet på svar siden ${dt(ai.updated_at)}.`);
    else if(!ai.aktiv)continue;
    else if(!ai.venter&&ai.state.last<full&&t-Date.parse(newest)>3.75*H)out.push(`${ai.name} har ikke kørt efter de seneste kurser.`);
    else if(last&&last.fejl)out.push(`${ai.name} tog ingen beslutning ved seneste kørsel: ${last.fejl}`)}
  return out}
