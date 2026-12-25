// Agenter: papirhandel, live-view og regler. Egen side, men samme login og database som forsiden.
const sb=window.supabase.createClient('https://vydqkefzithnugprzreo.supabase.co','sb_publishable_ubP8EKZk5cqaVYPHC4970Q_oTpKVAor',{auth:{experimental:{passkey:true}}});
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=0)=>n==null||isNaN(n)?'–':Number(n).toLocaleString('da-DK',{minimumFractionDigits:d,maximumFractionDigits:d});
const kr=n=>fmt(n)+' kr.',pct=n=>n==null||!isFinite(n)?'–':fmt(n*100,1)+' %',cls=n=>n>0?'pos':n<0?'neg':'';
const BENCH='IE00B4L5Y983',TABS={paper:'Overblik',agent:'Agenter',trades:'Handler',exam:'Eksamen',advice:'Råd',rules:'Indstillinger'};
// accounts, secs, txs, hist og rules kommer fra calc.js
let PS={},booted=false,userId=null,chart=null,ohlc={},universe=[],ais={},trials=[],names={},results=null,picked=null,ready=false,per='live';
const PD=(k,d)=>PS[k]!=null&&PS[k]!==''?+PS[k]:d;
const nam=i=>{if(names[i])return names[i];const s=secs[i]||{};return s.display_name||s.name||i};
const cv=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/* Samme accentfarve som valgt på forsiden */
try{const c=localStorage.getItem('aktier.accent');if(/^#[0-9a-f]{6}$/i.test(c||''))document.documentElement.style.setProperty('--accent',c)}catch{}
let tab='paper';
$('mnav').innerHTML=$('tabs').innerHTML;
const render=()=>{if(ready)({paper:renderPaper,agent:renderAgent,trades:renderTrades,exam:renderExam,advice:renderAdvice,rules:renderRules}[tab])()};
function show(t){tab=t;document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active',p.id==='p-'+t));
  document.querySelectorAll('#tabs button,#mnav button').forEach(b=>b.classList.toggle('active',b.dataset.t===(t==='exam'?'agent':t)));$('crumb').textContent=TABS[t];render()}
const route=()=>{const[t,k]=location.hash.slice(1).split('/');if(t==='agent'&&Object.hasOwn(AG,k||''))picked=k;show(TABS[t]?t:t==='live'?'rules':'paper')};
window.addEventListener('hashchange',()=>{route();scrollTo(0,0)});
window.addEventListener('bronimo:theme',()=>{if(tab==='paper'||tab==='agent')render()});
$('tabs').onclick=$('mnav').onclick=e=>{const b=e.target.closest('button');if(b)location.hash=b.dataset.t};

sb.auth.onAuthStateChange((ev,session)=>{
  $('auth').classList.remove('wait');
  if(session){userId=session.user.id;$('auth').style.display='none';$('app').style.display='';if(!booted){booted=true;boot()}}
  else{booted=false;$('app').style.display='none';$('auth').style.display=''}});

async function fetchAll(table,cols,order){let out=[],from=0;
  for(;;){let q=sb.from(table).select(cols);order.split(',').forEach(o=>q=q.order(o));const{data,error}=await q.range(from,from+999);
    if(error)throw error;out=out.concat(data);if(data.length<1000)break;from+=1000}return out}
async function loadHist(){
  // Samme lokale kopi som forsiden, hvis den er under et døgn gammel
  try{const old=typeof Store!=="undefined"&&await Store.get('hist');if(old&&old.user===userId&&Date.now()-old.full<864e5)return old.rows}catch{}
  const rows=(await fetchAll('aktie_price_history','isin,price_date,price','isin,price_date')).map(r=>[r.isin,r.price_date,+r.price]);
  try{if(typeof Store!=="undefined")Store.set('hist',{user:userId,full:Date.now(),rows})}catch{}return rows}
/* Åbning, højeste og laveste. Findes kolonnerne ikke endnu, venter kursmønster-agenten. */
async function loadOhlc(){const o={};let from=0;
  try{for(;;){const{data,error}=await sb.from('aktie_price_history').select('isin,price_date,open,high,low').not('open','is',null).order('isin').order('price_date').range(from,from+999);if(error)throw error;
    data.forEach(r=>{(o[r.isin]=o[r.isin]||{})[r.price_date]=[+r.open,+r.high,+r.low]});if(data.length<1000)break;from+=1000}}catch(e){console.warn('ohlc',e);return{}}return o}
/* Aktielisten til papirhandel (C25 og store udenlandske), adskilt fra porteføljen */
async function loadUniverse(){const{data,error}=await sb.from('aktie_paper_universe').select('symbol,name,bars,divs,regnskab,updated_at').order('symbol');if(error){console.warn('aktieliste',error);return[]}return data}
/* AI-agenten kører på serveren og skriver selv sin dagbog. Her læses den kun. */
async function loadAi(){try{const[log,laer,st]=await Promise.all([fetchAll('aktie_ai_log','*','d,agent'),fetchAll('aktie_ai_laering','*','solgt,symbol,agent'),sb.from('aktie_ai_agent').select('id,agent,aktiv,model,state,updated_at,venter:busy->>batch').order('id')]);if(st.error)throw st.error;
  return Object.fromEntries(st.data.filter(r=>AI[r.agent]).map(r=>[r.agent,{...r,log:log.filter(l=>l.agent===r.agent),laer:laer.filter(l=>l.agent===r.agent)}]))}catch(e){console.warn('ai-agent',e);return{}}}
/* Loggen over forsøg. Findes tabellen ikke, vises siden uden den. */
async function loadTrials(){const{data,error}=await sb.from('aktie_forsoeg').select('*').order('id');if(error){console.warn('forsøg',error);return null}return data}
async function addTrial(row){const{data,error}=await sb.from('aktie_forsoeg').insert({d:today(),...row}).select();if(error){BronimoSheet.toast('Loggen kunne ikke gemmes: '+error.message,5000);return false}
  trials=[...(trials||[]),...data];if(results)results.exam=null;return true}
async function saveState(k){const{error}=await sb.from('aktie_state').upsert({key:k,value:PS[k]===undefined?null:PS[k],updated_at:new Date().toISOString()});
  BronimoSheet.toast(error?'Kunne ikke gemme: '+error.message:'Gemt',4000)}

let lastLoad=0,loading=null;
const load=()=>loading||(loading=fetchData().finally(()=>{loading=null}));
async function fetchData(){
  const uid=userId,at=Date.now();
  const[a,s,t,r,st,h,o,un,x,tr]=await Promise.all([fetchAll('aktie_accounts','*','created_at'),fetchAll('aktie_securities','*','isin'),fetchAll('aktie_transactions','*','booking_date,nordnet_id'),fetchAll('aktie_rules','*','key'),
    sb.from('aktie_state').select('key,value').then(r=>{if(r.error)throw r.error;return r.data}),loadHist(),loadOhlc(),loadUniverse(),loadAi(),loadTrials()]);
  if(uid!==userId)return;
  // Mangler en del, siden allerede har, beholdes de gamle tal samlet til næste forsøg
  if(universe.length&&!un.length||Object.keys(ais).length&&!Object.keys(x).length)throw new Error('ikke alt blev hentet');
  accounts=a;secs=Object.fromEntries(s.map(x=>[x.isin,x]));txs=t;rules=groupRules(r);PS=Object.fromEntries(st.map(r=>[r.key,r.value]));
  hist={};h.forEach(r=>(hist[r[0]]=hist[r[0]]||[]).push({d:r[1],p:+r[2]}));ohlc=o;universe=un;ais=x;trials=tr;results=null;clearCalc();lastLoad=at;ready=true}
async function boot(){
  try{
    await load();
    // Første gang: et år tilbage som afprøvning, og live-start fra i dag
    if(ready&&!PS.paper){PS.paper=freshPaper();saveState('paper')}
  }catch(e){console.error(e);$('status').textContent='Kunne ikke hente data: '+(e.message||e)}
  route()}
/* Kommer du tilbage til siden efter mere end 10 minutter, hentes nye tal, ligesom på forsiden. Skriver du i et felt, tegnes siden først om bagefter. */
async function refresh(){
  if(document.visibilityState!=='visible'||!booted||!ready||Date.now()-lastLoad<6e5)return;
  try{await load()}catch(e){console.warn('opdatering',e);return}
  const f=document.activeElement;if(f&&/INPUT|SELECT|TEXTAREA/.test(f.tagName)&&f.closest('.panel'))f.addEventListener('blur',()=>setTimeout(render,0),{once:true});else render()}
document.addEventListener('visibilitychange',refresh);window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});

/* ---------- Papirhandel ---------- */
const AI={ai:{name:'AI-agent',text:'Læser kurser, nyheder og regnskaber hver handelsdag og beslutter selv. Falske penge, højst 10 % i hver aktie og højst 5 ordrer om dagen.'},
  kritiker:{name:'AI med kritiker',text:'Som AI-agenten, men før den handler, finder en anden AI de bedste grunde til at lade være. Først derefter beslutter den. Samme grænser og falske penge.'}},AG={...PAPER_AGENTS,...AI};
const AI_MODELS={'claude-haiku-5-5':'Haiku: billigst og hurtigst','claude-sonnet-5-6':'Sonnet: mellem','claude-opus-5-6':'Opus: stærkest og dyrest'},aiModel=m=>(AI_MODELS[m]||'').split(':')[0];
const addDays=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
const today=()=>isoDay(new Date());
const freshPaper=()=>{const d=new Date();d.setFullYear(d.getFullYear()-1);return{start:isoDay(d),live:today()}};
const PF={pCap:'capital',pStart:'start',pMax:'maxPct',pHold:'maxHoldings',pFee:'fee',pMinFee:'minFee',pFx:'fx',pSpread:'spread'};
const PFN={capital:'startkapital',start:'afprøvning fra',maxPct:'maks. pr. papir',maxHoldings:'maks. antal',fee:'kurtage',minFee:'min. kurtage',fx:'valutaveksling',spread:'spread'};
$('pSave').onclick=()=>{const o={live:today()};for(const i in PF)o[PF[i]]=PF[i]==='start'?$(i).value:$(i).value===''?null:+$(i).value;if(!o.start)o.start=freshPaper().start;logRestart(paperCfg(o));PS.paper=paperCfg(o);results=null;saveState('paper');renderRules()};
$('pReset').onclick=()=>{logRestart(paperCfg(freshPaper()));PS.paper=freshPaper();results=null;saveState('paper');renderRules()};
/* En ny start tæller som et forsøg, så man ikke kan starte forfra, til det ser godt ud. Det gamle resultat skrives med. */
function logRestart(n){const c=paperCfg(PS.paper),L=Object.values(PF).filter(k=>c[k]!==n[k]).map(k=>`${PFN[k]} ${c[k]??'–'} til ${n[k]??'–'}`),keep=per;per='live';let got='';
  try{if(!results)runAll();got=EXAM_RULES.map(view).filter(v=>v.ret!=null).map(v=>`${AG[v.k].name} ${sg(v.ret)}`).join(', ')}catch(e){console.warn('forsøg',e)}per=keep;
  addTrial({slags:'indstilling',titel:'Regelagenterne startet forfra',detalje:`${L.length?'Ændret: '+L.join(', ')+'. ':'Samme indstillinger. '}Målt fra ${dk(c.live)}${got?': '+got:', uden resultat endnu'}.`,udfald:'beholdt',taeller:true})}
const dk=d=>d?new Date(d+'T12:00:00').toLocaleDateString('da-DK',{day:'numeric',month:'short',year:'numeric'}):'–';
const market=(U,before)=>paperMarket(U.hist,U.ohlc,U.kinds,before,U.symbols,U.divs);
const pack=(M,R)=>{const ref=Object.values(R).find(r=>r.ok);return{M,R,ref,upTo:ref&&ref.equity[ref.equity.length-1].d}};
function runAll(){
  const U=paperUniverse(Object.values(secs),hist,ohlc,universe);names=U.names;
  const upTo=paperReady(universe,today()),M=market(U,upTo?addDays(upTo,1):today()),R={};for(const k in PAPER_AGENTS)R[k]=paperLive(k,M,PS.paper);
  for(const k in ais)if(ais[k].state)R[k]=aiResult(ais[k],PS.paper);
  results=pack(M,R);results.U=U;saveLog(R)}
/* Afprøvningen på gamle kurser er sit eget forløb og regnes kun ud, når den vises */
function trial(){if(!results)runAll();if(results.trial)return results.trial;const M=market(results.U,paperCfg(PS.paper).live||today()),R={};for(const k in PAPER_AGENTS)R[k]=paperTrial(k,M,PS.paper);return results.trial=pack(M,R)}
const data=()=>per==='all'?trial():results;
/* Regelagenternes handler gemmes fast. Dage, der allerede er gemt, bliver ikke ændret. */
async function saveLog(R){try{const rows=paperLog(R,universe,today());if(!rows.length)return;const{data,error}=await sb.from('aktie_paper_log').select('agent,d').eq('live',rows[0].live).eq('version',PAPER_VERSION).order('d',{ascending:false}).limit(1000);if(error)throw error;
  const have=new Set(data.map(r=>r.agent+r.d)),add=rows.filter(r=>!have.has(r.agent+r.d));for(let i=0;i<add.length;i+=500){const{error:e}=await sb.from('aktie_paper_log').upsert(add.slice(i,i+500),{onConflict:'live,version,agent,d',ignoreDuplicates:true});if(e)throw e}}catch(e){console.warn('gem handler',e)}}
/* ---------- Fælles tal for alle agenter ---------- */
const SIDE=s=>s==='buy'||s==='koeb'?'Køb':'Salg',sidePill=s=>`<span class="pill ${SIDE(s)==='Køb'?'buy':'sell'}">${SIDE(s)}</span>`;
const go=k=>`<a class="ag" href="#agent/${k}">${esc(AG[k].name)}</a>`,r3=v=>Math.round(v*1000)/1000||0,pp=v=>v==null?'':`${r3(v)>0?'+':''}${fmt(r3(v)*100,1)} point`,sg=v=>v==null?'–':(r3(v)>0?'+':'')+pct(r3(v));
const short=d=>d?new Date(d+'T12:00:00').toLocaleDateString('da-DK',{day:'numeric',month:'short'}):'–';
const okAgents=()=>{const{R}=data();return Object.keys(AG).filter(k=>R[k]&&(AI[k]||R[k].ok))};
/* Kurven fra startdagens lukkekurs, hvor alle har kontanter. Indekset måles fra samme dag. */
function series(P,at){if(!at)return P;const i=P.findIndex(e=>e.d>=at);return i<0?P.slice(-1):P.slice(i)}
const startDay=()=>per==='live'?paperCfg(PS.paper).live:data().ref&&data().ref.equity[0].d;
function view(k){
  const X=data(),r=X.R[k];if(AI[k]&&per==='all')return{k,none:'Kun fremad'};
  const P=series(r.equity,startDay()),n=P.length,ret=n>1?P[n-1].v/P[0].v-1:null;let top=0,dd=0;for(const e of P){top=Math.max(top,e.v);dd=Math.min(dd,e.v/top-1)}
  const T=priced(k,X).trades,S=T.filter(t=>t.pnl!=null);
  return{k,P,ret,dd,day:n>1?P[n-1].v/P[n-2].v-1:null,T,fees:T.reduce((s,t)=>s+t.fee,0),won:S.filter(t=>t.pnl>0).length,sold:S.length}}
function indexView(){const b=data().M.S[BENCH];if(!b)return null;const all=b.d.map((d,i)=>({d,v:b.p[i]})),P=series(all,startDay()),n=P.length;return{P,ret:n>1?P[n-1].v/P[0].v-1:null,day:n>1?P[n-1].v/P[n-2].v-1:null}}
/* Handler og åbne positioner med antal og kurser i kroner. AI-agenternes beløb er sat til samme startkapital som de andres. */
function priced(k,X=results){const r=X.R[k];if(r.priced)return r.priced;const f=r.scale||1,S=X.M.S;
  return r.priced=paperPrices(r.trades.map(t=>({...t,k,isin:t.isin||t.symbol,side:SIDE(t.side)==='Køb'?'buy':'sell',value:t.value*f,fee:t.fee*f,pnl:t.pnl==null?null:t.pnl*f})),(id,d)=>{const s=S[id],n=s&&s.at[d];return n==null?null:s.p[n]})}
function holds(k){const r=results.R[k],f=r.scale||1,s=AI[k]?ais[k].state:null,{pos}=priced(k);
  const L=s?Object.entries(s.pos||{}).map(([isin,p])=>({isin,since:p.since,value:p.qty*p.mark*f,gain:(p.qty*p.mark-p.cost)*f})).sort((a,b)=>b.value-a.value):r.positions;
  return{L:L.map(h=>{const p=pos[h.isin];return p?{...h,k,qty:p.qty,buyPx:p.avg,now:h.value/p.qty}:{...h,k}}),cash:s?s.cash*f:Math.max(0,r.cash)}}
const stk=n=>n==null?'–':fmt(n,n<10?2:n%1<.05?0:1),kurs=n=>n==null?'–':fmt(n,2);
function chips(k){const a=ais[k],r=results.R[k],b=a?a.state.brake:r.brake;return(a?a.aktiv?a.venter?'<span class="chip">analyserer nu</span>':'':'<span class="chip mut">pause</span>':'')+(b?'<span class="chip neg">nødbremse</span>':'')}
/* AI-agenterne kører kl. 6 UTC tirsdag til lørdag */
function nextRun(){const n=new Date(),x=new Date(n);x.setUTCHours(6,0,0,0);while(x<=n||[0,1].includes(x.getUTCDay()))x.setUTCDate(x.getUTCDate()+1);const d=isoDay(x);return(d===isoDay(n)?'i dag':d===addDays(isoDay(n),1)?'i morgen':x.toLocaleDateString('da-DK',{weekday:'long'}))+' kl. '+x.toLocaleTimeString('da-DK',{hour:'2-digit',minute:'2-digit'})}
const stat=(l,v,k='',s='')=>`<div class="st"><div class="l">${l}</div><div class="v ${k}">${v}</div>${s?`<div class="s">${s}</div>`:''}</div>`;
/* Hver agent har sit eget mærke, så den kan kendes uden at læse navnet */
const ICON={moenster:[45,'M7 4v3M7 15v4M5 7h4v8H5zM16 5v4M16 16v4M14 9h4v7h-4z'],trend:[235,'M4 17l5-5 4 3 7-8M15 7h5v5'],dip:[290,'M4 6l6 9 3-4 3 3M20 8v8M17 13l3 3 3-3'],momentum:[95,'M13 3L5 14h6l-1 7 8-11h-6z'],
  rebalancering:[265,'M12 4v16M8 20h8M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z'],maaned:[200,'M5 6h14v14H5zM5 10h14M9 4v4M15 4v4'],ai:[315,'M12 3l2 6 6 2-6 2-2 7-2-7-6-2 6-2z'],kritiker:[350,'M4 5h16v11h-9l-4 4v-4H4zM12 8v3M12 13.2v.1']};
const av=(k,c='')=>`<span class="av ${c}" style="--h:${ICON[k][0]}" title="${esc(AG[k].name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k][1]}"/></svg></span>`;
const links=o=>(o.src||[]).filter(u=>/^https?:\/\//.test(u)).map(u=>{let h=u;try{h=new URL(u).hostname.replace('www.','')}catch{}return`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(h)}</a>`}).join(' · ');
const spend=L=>{const m=today().slice(0,7);return L.flatMap(a=>a.log).filter(l=>l.d.startsWith(m)).reduce((s,l)=>s+(+l.usd||0),0)};
const perSwitch=()=>`<div class="seg" role="group" aria-label="Periode"><button type="button" data-per="live" aria-pressed="${per==='live'}">Siden ${short(paperCfg(PS.paper).live)}</button><button type="button" data-per="all" aria-pressed="${per==='all'}">Afprøvning</button></div>`;
/* Vises øverst, så afprøvningen ikke kan forveksles med det, agenterne ejer nu */
const perNote=()=>{if(per!=='all')return'';const{ref}=trial(),live=paperCfg(PS.paper).live;return`<div class="tip warn"><div><b>Afprøvning, ikke agenternes rigtige handler</b>Sådan ville reglerne have klaret sig ${ref?`fra ${dk(ref.equity[0].d)} til ${dk(ref.upTo||ref.equity[ref.equity.length-1].d)}`:'på gamle kurser'}. Intet herfra er ført videre: alle startede forfra den ${dk(live)}. Tallene ser for gode ud, fordi vi i dag ved, hvilke selskaber der er blevet store.</div></div>`};

/* ---------- Købt og på vej ----------
   Kurserne kommer om morgenen dagen efter. Ordrer handles til lukkekursen på den første handelsdag efter den seneste kursdag. */
const dayName=d=>new Date(d+'T12:00:00').toLocaleDateString('da-DK',{weekday:'short',day:'numeric',month:'short'});
const clock=(d,h,m)=>new Date(`${d}T${h}:${m}:00Z`).toLocaleTimeString('da-DK',{hour:'2-digit',minute:'2-digit'});
function flowDates(){let trade=addDays(results.upTo,1);while([0,6].includes(new Date(trade+'T12:00:00Z').getUTCDay()))trade=addDays(trade,1);
  const show=addDays(trade,1),t=today(),rel=d=>d===t?'i dag':d===addDays(t,1)?'i morgen':dayName(d);
  // Er morgenen passeret, uden at kurserne kom, loves der ikke et tidspunkt
  return{trade,when:rel(trade),show:show<t||(show===t&&new Date().toISOString().slice(11,16)>'06:00')?'når kurserne er hentet':`${rel(show)} kl. ${clock(show,'05','30')}`,done:trade<=t}}
/* Bestilte handler for én agent med omtrentligt beløb */
function onWay(k){const r=results.R[k];if(!AI[k])return r.pending.map(o=>({...o,k}));
  const s=ais[k].state,f=r.scale||1,E=(s.cash+Object.values(s.pos||{}).reduce((t,p)=>t+p.qty*p.mark,0))*f;
  return(s.pend||[]).map(o=>{const p=(s.pos||{})[o.symbol],buy=o.side==='koeb';return{...o,k,isin:o.symbol,side:buy?'buy':'sell',est:buy?E*o.andel/100:p?p.qty*p.mark*f*o.andel/100:null}})}
function decides(k){const a=ais[k],F=flowDates();return a?a.aktiv?a.venter?'Analyserer lige nu':`Beslutter ${nextRun()}`:'På pause: beslutter ikke noget nyt':`Beslutter ${F.show==='når kurserne er hentet'?F.show:'igen '+F.show}`}
function flowHtml(){
  const F=flowDates(),live=paperCfg(PS.paper).live,item=(o,v)=>`<li>${sidePill(o.side)}<span class="fn">${esc(nam(o.isin))}</span><span class="fv">${v}</span></li>`;
  const list=(L,v,k)=>`<ul class="fl">${L.slice(0,3).map(o=>item(o,v(o))).join('')}</ul>${L.length>3?`<a class="more" href="#agent/${k}">+${L.length-3} mere</a>`:''}`;
  const rows=okAgents().map(k=>{const T=priced(k).trades.filter(t=>t.d>=live),d=T.length?T[T.length-1].d:null,last=T.filter(t=>t.d===d),N=onWay(k);
    return{k,d,n:N.length,h:`<div class="fr"><div class="fa">${av(k,'sm')}${go(k)}${chips(k)}</div>
      <div class="fc"><h4>Senest handlet${d?` <span>${dayName(d)}</span>`:''}</h4>${last.length?list(last,o=>kr(o.value)+(o.pnl==null?'':` <em class="${cls(o.pnl)}">${o.pnl>0?'+':''}${kr(o.pnl)}</em>`),k):`<p class="muted">Ingen handler siden ${short(live)}</p>`}</div>
      <div class="fc"><h4>På vej <span>lukkekurs ${F.when}</span></h4>${N.length?list(N,o=>o.est?'ca. '+kr(o.est):'',k):'<p class="muted">Intet bestilt</p>'}</div>
      <div class="fc nx"><h4>Derefter</h4><p>${decides(k)}</p></div></div>`}});
  // Flest på vej øverst. Agenter uden noget at vise samles i én linje.
  rows.sort((a,b)=>b.n-a.n);const show=rows.filter(r=>r.n||r.d),idle=rows.filter(r=>!r.n&&!r.d);
  const n=rows.reduce((s,r)=>s+r.n,0);
  return`<p class="note">${n?F.done?`<b>${n} handler ${F.when==='i dag'?'sker til dagens lukkekurs':'afventer kurser fra '+dayName(F.trade)}.</b> Du kan se dem som købt eller solgt ${F.show}.`:`<b>${n} handler er bestilt til lukkekursen ${F.when}.</b> Du kan se dem som købt eller solgt ${F.show}.`:'<b>Ingen handler er bestilt.</b>'} Hvad der købes derefter, er ikke besluttet endnu.</p>${show.map(r=>r.h).join('')}${idle.length?`<div class="fi"><b>Intet købt, solgt eller bestilt siden ${short(live)}</b><ul>${idle.map(r=>`<li>${go(r.k)} <span class="muted">${decides(r.k)}</span></li>`).join('')}</ul></div>`:''}<p class="muted">Beløb på vej er et skøn. Er en børs lukket den dag, handles der på dens næste åbne dag.</p>`}

/* ---------- Overblik ---------- */
function renderPaper(){
  $('health').innerHTML=paperHealth({list:universe,ais:Object.values(ais).filter(a=>a.state).map(a=>({...a,name:AI[a.agent].name})),now:new Date(lastLoad)}).map(w=>`<div class="tip bad"><div><b>Noget er gået i stå</b>${esc(w)}</div></div>`).join('');
  if(!results)runAll();const{R}=results,ref=results.ref,old=per==='all';if(!ref){$('status').textContent=Object.values(R)[0].why;return}
  const cfg=paperCfg(PS.paper),live=cfg.live,last=results.upTo,V=okAgents().map(view),ix=indexView(),I=ix&&ix.ret,D=V.filter(x=>x.ret!=null).sort((a,b)=>b.ret-a.ret),days=Math.max(0,ref.equity.filter(e=>e.d>=live).length-1);
  $('status').textContent=`Kurser fra ${short(last)} · næste AI-analyse ${nextRun()}`;
  const{next}=allTrades(),A=Object.values(ais),best=D[0];
  $('heroTop').innerHTML=best?`<div class="ht"><a class="who" href="#agent/${best.k}">${av(best.k)}<span><small>${old?'Klarede sig bedst':'Fører lige nu'}</small><b>${esc(AG[best.k].name)}</b></span></a></div><div class="big ${cls(r3(best.ret))}">${sg(best.ret)}</div><div class="muted">${I==null?'':pp(best.ret-I)+' mod verdensindekset'}</div>`:`<div class="big word">Klar til start</div><div class="muted">Stillingen kommer, når den første handelsdag er omme.</div>`;
  $('kpis').style.setProperty('--n',old?2:3);
  $('kpis').innerHTML=stat('Verdensindeks',sg(I),cls(r3(I)),'uden omkostninger')
    +stat(old?'Slog indekset':'Slår indekset',I==null||!D.length?'–':`${D.filter(x=>x.ret>I).length} af ${D.length}`,'','efter omkostninger')
    +(old?'':stat('På vej',next.length,'',next.length===1?'bestilt handel':'bestilte handler'));
  $('perTop').innerHTML=perNote();for(const i of['flowBox','ownBox'])$(i).style.display=old?'none':'';
  $('perBar').innerHTML=perSwitch();
  $('perNote').innerHTML=old?'':!days?`<p class="note">Alle startede med ${kr(cfg.capital)} og ingen aktier den ${dk(live)}. Stillingen kommer, når den første handelsdag er omme.</p>`:days<60?`<p class="note">Alle startede med ${kr(cfg.capital)} og ingen aktier. Målingen har kørt ${days} handelsdag${days===1?'':'e'} siden ${dk(live)}. Det er for tidligt at kåre en vinder.</p>`:'';
  // Stillingen: søjle fra nul, og en streg der, hvor indekset ligger
  const vals=[...D.map(x=>x.ret),I||0,0],lo=Math.min(...vals),hi=Math.max(...vals),span=hi-lo||.01,X=v=>(v-lo)/span*100,mark=I==null?'':`<i class="ix" style="left:${X(I)}%"></i>`;
  const row=(x,n)=>{const a=Math.min(X(0),X(x.ret)),w=Math.abs(X(x.ret)-X(0));
    return`<a class="lr" href="#agent/${x.k}"><span class="rk">${n+1}</span><span class="nm">${av(x.k,'sm')}<b>${esc(AG[x.k].name)}</b>${chips(x.k)}</span><span class="bar"><i class="${x.ret<0?'dn':'up'}" style="left:${a}%;width:max(3px,${w}%)"></i>${mark}</span>${spark(x.P,x.ret)||'<span class="spark"></span>'}<span class="rt"><b class="${cls(r3(x.ret))}">${sg(x.ret)}</b><small>${I==null?'':pp(x.ret-I)+'<span class="wd"> mod indeks</span>'}</small></span><span class="mt">${x.T.length} handler · ${kr(x.fees)} i omkostninger</span></a>`};
  const wait=Object.keys(AG).filter(k=>PAPER_AGENTS[k]||ais[k]).filter(k=>!D.some(x=>x.k===k)).map(k=>{const v=V.find(x=>x.k===k);return`<a class="lr off" href="#agent/${k}"><span class="rk">–</span><span class="nm">${av(k,'sm')}<b>${esc(AG[k].name)}</b>${R[k]?chips(k):''}</span><span class="why muted">${v&&v.none||old&&AI[k]?'Kan kun måles fremad':data().R[k]&&data().R[k].why?esc(data().R[k].why):'Venter på den første hele handelsdag'}</span></a>`}).join('');
  $('board').innerHTML=D.map(row).join('')+wait+(I==null?'':`<div class="lr idx"><span class="rk"></span><span class="nm">Verdensindeks (IWDA)</span><span class="bar">${mark}</span>${spark(ix.P,I)||'<span class="spark"></span>'}<span class="rt"><b>${sg(I)}</b></span></div>`);
  drawChart('chPaper','chBox',best?best.k:null);
  $('aiNow').innerHTML=A.filter(a=>R[a.agent]).map(aiCard).join('');$('aiNow').style.display=A.length&&!old?'':'none';if(!old){
  $('flow').innerHTML=flowHtml();
  const own=new Map;for(const k of okAgents())for(const h of holds(k).L){if(h.isin===BENCH)continue;const o=own.get(h.isin)||own.set(h.isin,{isin:h.isin,v:0,g:0,ks:[]}).get(h.isin);o.v+=h.value;o.g+=h.gain;o.ks.push(k)}
  const O=[...own.values()].sort((a,b)=>b.ks.length-a.ks.length||b.v-a.v).slice(0,8),mx=Math.max(1,...O.map(o=>o.ks.length));
  $('oOwn').innerHTML=O.map(o=>`<div class="hr"><div class="h1"><b>${esc(nam(o.isin))}</b><span>${o.ks.length} agent${o.ks.length===1?'':'er'}</span></div><div class="wb"><i style="width:${o.ks.length/mx*100}%"></i></div><div class="muted">${o.ks.map(go).join(', ')}</div></div>`).join('')||'<p class="muted">Ingen ejer aktier endnu.</p>'}
  $('pNote').innerHTML=`<b>Alle agenter startede den ${dk(live)} med ${kr(cfg.capital)} og ingen aktier.</b> Det er den ærlige måling, for ingen kendte kurserne på forhånd. Den skal bruge flere måneder, før den siger noget.<br><br><b>Afprøvningen på gamle kurser er holdt helt for sig.</b> Den viser, hvad reglerne ville have gjort før den dag, og intet er ført videre fra den. Den ser for god ud, fordi agenterne vælger mellem jeres egne papirer og selskaber, vi i dag ved er blevet store.<br><br>
    <b>AI-agenterne kan kun måles fremad.</b> En AI kan kende gamle kurser i forvejen, så de har ingen afprøvning bagud. De følger ikke indstillingerne for papirhandel.<br><br>
    De andre agenter følger faste regler uden AI. De ser dagens lukkekurs og handler til den næste. Kurtage, minimumskurtage, valutaveksling og et skønnet spread er trukket fra. Udbytte fra aktierne på listen er lagt til før skat, den dag aktien handles uden ret til det. Skat er ikke med. Det er ikke investeringsrådgivning.<br><br>
    <b>Fælles sikring:</b> Aktier, der svinger mere end 25 % om året, får mindre plads. Falder en portefølje 5 % på en uge eller 10 % på en måned, må agenten ikke købe i mindst 5 handelsdage. Det gælder ikke rebalancering og månedsspar, som er målestok.`}
function aiCard(a){const l=a.log.filter(x=>x.syn||x.fejl).pop(),k=a.agent,O=l&&l.ordrer||[];
  return`<div class="box aic"><div class="ah">${av(k)}<h2>${esc(AI[k].name)}</h2>${chips(k)||'<span class="chip">tændt</span>'}</div>${l?`<p class="muted">Analyse af kurserne fra ${short(l.d)}${aiModel(l.model)?' · '+aiModel(l.model):''}</p><p class="syn">${l.fejl?'Ingen beslutning: '+esc(l.fejl):esc(l.syn)}</p>${O.length?`<div class="ords">${O.map(o=>`<span class="ord">${sidePill(o.side)}${esc(nam(o.symbol))} <em>${fmt(o.andel,o.andel%1?1:0)} %</em></span>`).join('')}</div>`:'<p class="muted">Ingen nye ordrer.</p>'}`:'<p class="muted">Første analyse er på vej.</p>'}<a class="more" href="#agent/${k}">Begrundelser og dagbog</a></div>`}
/* Én linje, som kan foldes ud: handler, bestilte ordrer og åbne positioner ser ens ud alle steder.
   Ved salg på en smal skærm vises resultatet i stedet for beløbet. */
const plus=v=>`${v>0?'+':''}${kr(v)}`,chg=(a,b)=>a&&b?a/b-1:null;
const line=o=>`<details class="tl${o.side&&SIDE(o.side)==='Salg'&&o.gain!=null?' sell':''}"><summary>${o.k?av(o.k,'sm'):''}${o.side?sidePill(o.side):''}<span class="tn">${esc(nam(o.isin))}</span>${o.k?`<span class="ta">${esc(AG[o.k].name)}</span>`:''}<span class="tv">${o.value}</span>${o.gain==null?o.wide?'<span class="tg"></span>':'':`<span class="tg ${cls(o.gain)}">${plus(o.gain)}</span>`}</summary>
  <div class="tx">${o.facts.length?`<dl class="fx">${o.facts.map(([l,v,c])=>`<div><dt>${l}</dt><dd class="${c||''}">${v}</dd></div>`).join('')}</dl>`:''}${o.why?`<p>${esc(o.why)}</p>`:''}${o.src?`<p class="muted">Kilder: ${o.src}</p>`:''}${o.k?`<p>${go(o.k)}</p>`:''}</div></details>`;
const res=(v,p)=>plus(v)+(p==null?'':`<small>${sg(p)} i kurs</small>`);
const trade=t=>line({k:t.k,side:t.side,isin:t.isin||t.symbol,value:kr(t.value),gain:t.pnl,wide:true,why:t.reason,
  facts:[...(t.qty?[['Antal',stk(t.qty)],['Købskurs',kurs(t.buyPx)]]:[]),...(t.sellPx?[['Salgskurs',kurs(t.sellPx)]]:[]),['Beløb',kr(t.value)],['Omkostning',kr(t.fee)],...(t.pnl==null?[]:[['Resultat',res(t.pnl,chg(t.sellPx,t.buyPx)),cls(t.pnl)]])]});
const order=o=>line({k:o.k,side:o.side,isin:o.isin,value:o.est?'ca. '+kr(o.est):'',why:o.reason,src:links(o),facts:[]});
const position=(h,more=[])=>line({k:h.k,isin:h.isin,value:kr(h.value),gain:h.gain,wide:true,facts:[...more,['Købt',short(h.since)],['Antal',stk(h.qty)],['Købskurs',kurs(h.buyPx)],['Kurs nu',kurs(h.now)],['Gevinst',res(h.gain,chg(h.now,h.buyPx)),cls(h.gain)]]});
/* Handler samlet under den dag, de skete */
function byDay(L){let d=null;return L.map(t=>{const h=t.d===d?'':`<div class="day">${dk(d=t.d)}</div>`;return h+trade(t)}).join('')}
const moreDays=(L,n,max)=>byDay(L.slice(0,n))+(L.length>n?`<details class="rest"><summary>Vis ${Math.min(L.length,max)-n} mere</summary>${byDay(L.slice(n,max))}</details>`:'')+(L.length>max?`<p class="muted">Viser de seneste ${max} af ${L.length}.</p>`:'');
const chartOpts=main=>{const mut=cv('--muted');return{responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:'index',intersect:false},
    plugins:{legend:{position:'bottom',labels:{usePointStyle:true,pointStyle:'line',color:mut,filter:i=>i.text===main||i.text.startsWith('Verdens')}},tooltip:{itemSort:(a,b)=>b.parsed.y-a.parsed.y,callbacks:{title:t=>dk(t[0].label),label:x=>x.dataset.label+': '+kr(x.parsed.y)}}},
    scales:{x:{ticks:{maxTicksLimit:6,maxRotation:0,autoSkipPadding:14,color:mut,callback(v){return new Date(this.getLabelForValue(v)+'T12:00:00').toLocaleDateString('da-DK',this.chart.data.labels.length<90?{day:'numeric',month:'short'}:{month:'short',year:'2-digit'})}},grid:{display:false}},y:{ticks:{callback:v=>fmt(v),color:mut,maxTicksLimit:6},grid:{color:cv('--line')}}}}};
/* Alle sættes til samme beløb ved periodens start. Den valgte er farvet, indekset stiplet, resten grå. */
function drawChart(id,box,main){
  if(chart){chart.destroy();chart=null}const cap=paperCfg(PS.paper).capital,ix=indexView(),V=okAgents().map(view).filter(x=>x.P&&x.P.length>1),mut=cv('--muted');
  const L=[...new Set([...V.flatMap(x=>x.P.map(e=>e.d)),...(ix&&V.length?ix.P.map(e=>e.d):[])])].sort();$(box).style.display=L.length<2?'none':'';if(L.length<2)return;
  const put=P=>{let i=-1;return L.map(d=>{while(i+1<P.length&&P[i+1].d<=d)i++;return i<0?null:cap*P[i].v/P[0].v})},dot=L.length<12?3:0,acc=cv('--accent'),fade=c=>{const a=c.chart.chartArea;if(!a)return'transparent';const g=c.chart.ctx.createLinearGradient(0,a.top,0,a.bottom);g.addColorStop(0,acc+'40');g.addColorStop(1,acc+'00');return g};
  const ds=V.sort((a,b)=>(b.k===main)-(a.k===main)).map(x=>({label:AG[x.k].name,data:put(x.P),borderColor:x.k===main?cv('--accent'):`color-mix(in srgb,${mut} 40%,transparent)`,backgroundColor:x.k===main?fade:'transparent',fill:x.k===main?'start':false,pointBackgroundColor:cv('--accent'),cubicInterpolationMode:'monotone',pointRadius:x.k===main?dot:0,borderWidth:x.k===main?2.5:1,order:x.k===main?0:2}));
  if(ix)ds.push({label:'Verdensindeks (IWDA)',data:put(ix.P),borderColor:cv('--ink'),borderDash:[6,4],pointRadius:0,borderWidth:1.5,order:1});
  chart=new Chart($(id),{type:'line',data:{labels:L,datasets:ds},options:chartOpts(main&&AG[main].name)})}

/* ---------- Tænd, sluk og model ---------- */
function switchRow(a){const last=a.log.filter(l=>l.syn).pop();
  return`<div class="sw"><div><b>${esc(AI[a.agent].name)}</b> <span class="chip${a.aktiv?'':' mut'}">${a.aktiv?'tændt':'på pause'}</span><div class="muted">${last?'Seneste analyse: kurser fra '+short(last.d):'Ingen analyse endnu'} · ca. ${fmt(spend([a]),2)} dollar denne måned</div></div><label>Model <select data-model="${a.agent}">${Object.entries(AI_MODELS).map(([k,v])=>`<option value="${k}"${k===a.model?' selected':''}>${v}</option>`).join('')}</select></label><button type="button" class="${a.aktiv?'secondary':''}" data-ai="${a.agent}">${a.aktiv?'Sæt på pause':'Tænd'}</button></div>`}
async function saveAi(a,v,done){const k=Object.keys(v)[0],{data,error}=await sb.from('aktie_ai_agent').update(v).eq('id',a.id).select(k);
  if(error||!data.length)BronimoSheet.toast('Kunne ikke gemme: '+(error?error.message:'ingen adgang'),4000);else{a[k]=data[0][k];BronimoSheet.toast(AI[a.agent].name+' '+done(a),4000)}
  render()}
document.addEventListener('change',e=>{const s=e.target.closest('[data-model]');if(!s)return;s.disabled=true;const a=ais[s.dataset.model],was=a.model;saveAi(a,{model:s.value},a=>'bruger '+aiModel(a.model)+' fra næste analyse').then(()=>{if(a.model!==was)addTrial({slags:'model',agent:a.agent,titel:`${AI[a.agent].name}: ${aiModel(was)||was} skiftet til ${aiModel(a.model)}`,detalje:'Eksamen begynder forfra fra første analyse med den nye model.',udfald:'maales',taeller:true})})});
document.addEventListener('click',e=>{const b=e.target.closest('[data-ai]'),p=e.target.closest('[data-per]');if(p){per=p.dataset.per;render()}
  if(b){const a=ais[b.dataset.ai],on=!a.aktiv;b.disabled=true;saveAi(a,{aktiv:on},a=>a.aktiv?'er tændt':'er på pause')}});

/* ---------- Én agent ---------- */
const brakeTip=b=>`<div class="tip bad"><div><b>Nødbremsen er slået til</b>Porteføljen er ${esc(b.why)}. Agenten må ikke købe i mindst ${b.left} handelsdag${b.left===1?'':'e'} mere, men den må gerne sælge.</div></div>`;
/* Regnskaber inden for to uger blandt agentens aktier */
const soonText=L=>{const t=today(),x=new Date();x.setDate(x.getDate()+14);const lim=isoDay(x),S=universe.filter(u=>L.includes(u.symbol)&&u.regnskab&&u.regnskab.d>=t&&u.regnskab.d<=lim).sort((a,b)=>a.regnskab.d<b.regnskab.d?-1:1);
  return S.length?`<p class="muted">Regnskab inden for to uger: ${S.map(u=>`${esc(u.name)} ${short(u.regnskab.d)}${u.regnskab.est?' (skøn)':''}`).join(', ')}</p>`:''};
function renderAgent(){
  if(!results)runAll();const K=Object.keys(AG).filter(k=>results.R[k]);if(!results.R[picked])picked=K[0];const k=picked,A=AG[k],ai=AI[k]&&ais[k],keep=per;if(ai)per='live';const old=per==='all',r=data().R[k];
  $('agPick').innerHTML=K.map(x=>`<a href="#agent/${x}" class="${x===k?'on':''}"${x===k?' aria-current="page"':''}>${av(x,'sm')}${esc(AG[x].name)}</a>`).join('');
  const on=$('agPick').querySelector('.on');if(on)$('agPick').scrollLeft=on.offsetLeft-$('agPick').offsetLeft-20;
  $('crumb').textContent=$('agName').textContent=A.name;$('agText').textContent=A.text;$('agAv').innerHTML=av(k,'xl');$('agPer').innerHTML=ai?'':perSwitch();
  if(!AI[k]&&!r.ok){$('agBox').style.display='none';$('agNote').innerHTML=perNote();$('pDetail').innerHTML=`<div class="box"><p>${esc(r.why)}.</p></div>`;return}
  const v=view(k),ix=indexView(),I=ix&&ix.ret,H=old?{L:[],cash:r.stats.end}:holds(k),tot=H.cash+H.L.reduce((s,h)=>s+h.value,0);
  $('agBox').style.display='';drawChart('chAgent','agChBox',k);$('agNote').innerHTML=perNote();per=keep;
  $('agTop').innerHTML=v.ret==null?'<div class="big word">Klar til start</div><div class="muted">Venter på den første handelsdag</div>':`<div class="muted">Afkast efter omkostninger</div><div class="big ${cls(r3(v.ret))}">${sg(v.ret)}</div><div class="muted">${I==null?'':pp(v.ret-I)+' mod verdensindekset'}</div>`;
  $('agKpis').style.setProperty('--n',4);
  $('agKpis').innerHTML=stat(old?'Værdi til sidst':'Værdi nu',kr(tot),'',`${kr(v.P[0].v)} ved start`)+stat('Største fald',pct(v.dd),'','fra top til bund')
    +stat('Handler',v.T.length,'',v.sold?`${v.won} af ${v.sold} salg med gevinst`:'ingen salg endnu')+stat('Omkostninger',kr(v.fees),'','kurtage, valuta, spread');
  if(old){$('pDetail').innerHTML=tradeBox('Handler i afprøvningen',v.T);return}
  const f=r.scale||1,next=onWay(k),F=flowDates(),B=ai?ai.state.brake:r.brake;
  let h=(B?brakeTip(B):'')+(ai?`<div class="box">${switchRow(ai)}</div>`:'');
  h+=`<div class="grid2"><div class="box"><h2>På vej</h2><p class="muted">${next.length?`Handles til lukkekursen ${F.when} og vises her ${F.show}. `:''}${decides(k)}.</p>${next.map(o=>order({...o,k:null})).join('')||'<p class="muted">Intet bestilt lige nu.</p>'}</div>`;
  const w=x=>fmt(tot?x/tot*100:0,1)+' %';
  h+=`<div class="box"><h2>Beholdning</h2>${H.L.map(x=>position({...x,k:null},[['Andel',w(x.value)]])).join('')}<div class="fact cash"><span>Kontanter <span class="muted">${w(H.cash)}</span></span><span>${kr(H.cash)}</span></div><p class="muted">Modtaget udbytte: ${kr(r.stats.divs)}</p>${soonText(H.L.map(x=>x.isin))}</div></div>`;
  if(ai)h+=diary(k,ai,f);
  $('pDetail').innerHTML=h+tradeBox('Gennemførte handler',v.T)}
function tradeBox(title,all){const T=[...all].reverse().map(t=>({...t,k:null}));
  return`<div class="box"><h2>${title}</h2>${T.length?moreDays(T,8,100):'<p class="muted">Ingen handler i perioden endnu.</p>'}</div>`}
function diary(k,ai,f){
  const T=[...ai.log].reverse().filter(l=>l.syn||l.fejl),sev={lav:'svag',mellem:'middel',hoej:'stærk'};
  const crit=l=>{const c=l.kritik;if(!c||!(c.forslag||[]).length)return'';const end=new Map((l.ordrer||[]).map(o=>[o.symbol+o.side,o]));
    return`<details><summary>Kritikerens indvendinger</summary>${c.samlet?`<p>${esc(c.samlet)}</p>`:''}<ul>${c.forslag.map(o=>{const p=(c.punkter||[]).find(x=>x.symbol===o.symbol),e=end.get(o.symbol+o.side),q=v=>fmt(v,v%1?1:0)+' %';
      return`<li><b>${SIDE(o.side)} ${esc(nam(o.symbol))} ${q(o.andel)}</b>${l.fejl||!l.syn?'':e?e.andel===o.andel?' blev fastholdt':` blev ændret til ${q(e.andel)}`:' blev droppet'}.${p?` ${esc(p.imod)} <span class="muted">(${sev[p.alvor]||'middel'} indvending)</span>${links(p)?`<br><span class="muted">Kilder: ${links(p)}</span>`:''}`:''}</li>`}).join('')}</ul></details>`};
  const day=l=>`<div class="dy"><div class="dd"><b>${dk(l.d)}</b>${aiModel(l.model)?` <span class="muted">${aiModel(l.model)}</span>`:''}</div><p>${l.fejl?`<span class="muted">Ingen beslutning den dag: ${esc(l.fejl)}</span>`:esc(l.syn)}</p>${(l.ordrer||[]).length?`<div class="ords">${l.ordrer.map(o=>`<span class="ord">${sidePill(o.side)}${esc(nam(o.symbol))}</span>`).join('')}</div>`:l.fejl?'':'<p class="muted">Ingen nye ordrer.</p>'}${crit(l)}</div>`;
  return`<div class="box"><h2>Dagbog</h2>${T.slice(0,3).map(day).join('')||'<p class="muted">Første analyse er på vej.</p>'}${T.length>3?`<details class="rest"><summary>Ældre dage</summary>${T.slice(3,60).map(day).join('')}</details>`:''}</div>
    <div class="box"><h2>Det har den lært</h2>${[...ai.laer].reverse().slice(0,30).map(x=>`<div class="dy"><div class="dd"><b>${esc(nam(x.symbol))}</b> <span class="muted">solgt ${short(x.solgt)}</span> <span class="${cls(x.resultat)}">${kr(x.resultat*f)}</span></div><p>${esc(x.troede)} ${esc(x.skete)}<br><b>Fremover:</b> ${esc(x.fremover)}</p></div>`).join('')||'<p class="muted">Ingen erfaringer endnu. Den skriver en, hver gang en position er solgt, og læser de seneste 60 hver morgen.</p>'}</div>`}

/* ---------- Alle agenters handler samlet ---------- */
function allTrades(){
  if(!results)runAll();const out=[],next=[],R=results.R;
  for(const k in PAPER_AGENTS)if(R[k].ok){out.push(...priced(k).trades);next.push(...onWay(k))}
  for(const k in ais)if(R[k]){out.push(...priced(k).trades);
    next.push(...onWay(k))}
  return{out:out.sort((a,b)=>a.d<b.d?1:a.d>b.d?-1:0),next}}
function renderTrades(){
  const{out,next}=allTrades(),live=paperCfg(PS.paper).live,sel=$('tAgent'),was=sel.value,all=$('tPer').value==='all';
  $('tPer').options[0].text='Siden '+short(live);for(const i of['tNextBox','tOpenBox'])$(i).style.display=all?'none':'';
  const keep=per;per=all?'all':'live';$('tNote').innerHTML=perNote();per=keep;
  sel.innerHTML='<option value="">Alle</option>'+Object.keys(AG).filter(k=>PAPER_AGENTS[k]||results.R[k]).map(k=>`<option value="${k}">${esc(AG[k].name)}</option>`).join('');sel.value=was;
  const mine=x=>!sel.value||x.k===sel.value,q=x=>!$('tSide').value||x.side===$('tSide').value,base=(all?Object.keys(PAPER_AGENTS).filter(k=>trial().R[k].ok).flatMap(k=>priced(k,trial()).trades).sort((a,b)=>a.d<b.d?1:a.d>b.d?-1:0):out).filter(mine),L=base.filter(q),N=next.filter(x=>mine(x)&&q(x)),done=base.filter(t=>t.pnl!=null),sum=done.reduce((s,t)=>s+t.pnl,0);
  $('tKpis').style.setProperty('--n',all?3:4);$('tKpis').classList.toggle('n4',!all);$('tKpis').innerHTML=stat('Handler',base.length,'',all?'i afprøvningen':'siden '+short(live))+(all?'':stat('På vej',next.filter(mine).length,'','bestilt, ikke handlet endnu'))+stat('Resultat af salg',done.length?kr(sum):'–',cls(done.length?sum:0),done.length?`${done.filter(t=>t.pnl>0).length} af ${done.length} med gevinst`:'Ingen salg endnu')+stat('Omkostninger',kr(base.reduce((s,t)=>s+t.fee,0)),'','kurtage, valuta og spread');
  const F=flowDates();$('tNext').innerHTML=(N.length?`<p class="muted">Handles til lukkekursen ${F.when} og flytter ned i listen herunder ${F.show}.</p>`:'')+N.map(order).join('')||'<p class="muted">Intet bestilt lige nu.</p>';
  const H=Object.keys(AG).filter(k=>results.R[k]&&(AI[k]||results.R[k].ok)&&mine({k})).flatMap(k=>holds(k).L).sort((a,b)=>b.value-a.value);
  $('tOpen').innerHTML=H.length?H.slice(0,10).map(h=>position(h)).join('')+(H.length>10?`<details class="rest"><summary>Vis ${H.length-10} mere</summary>${H.slice(10).map(h=>position(h)).join('')}</details>`:''):'<p class="muted">Ingen åbne positioner.</p>';
  $('tList').innerHTML=L.length?`<p class="muted"><span class="mob">Ved køb ser du beløbet, ved salg resultatet. </span>Tryk på en handel for at se antal, kurser og begrundelse.</p>`+moreDays(L,20,200):`<p class="muted">Ingen handler${all?'':` siden ${short(live)} endnu`}.</p>`}
$('tAgent').onchange=$('tPer').onchange=$('tSide').onchange=renderTrades;

/* ---------- Eksamen og log over forsøg ---------- */
const GATE={time:['Målt længe nok',v=>`${v} af ${EXAM.fullDays} handelsdage`,'',`Mindst ${EXAM.fullDays} handelsdage, ca. et år`],sells:['Nok afsluttede handler',v=>`${v} af ${EXAM.minSells} salg`,'',`Mindst ${EXAM.minSells} salg`],
  index:['Slår verdensindekset',v=>pp(v),'Efter omkostninger'],double:['Også med dobbelte omkostninger',v=>pp(v),'Forskel til indekset, når kurtage, veksling og spread koster det dobbelte','Skal slå indekset, når kurtage, veksling og spread koster det dobbelte'],
  robust:['Også når reglen ændres lidt',v=>`${v.won} af ${v.of} varianter`,`Hvert tal i reglen flyttes 20 % op og ned. Mindst ${EXAM.robust*100} % af varianterne skal slå indekset`,`Kun regelagenter: hvert tal i reglen flyttes 20 % op og ned, og mindst ${EXAM.robust*100} % af varianterne skal slå indekset`],
  single:['Også uden sin bedste aktie',v=>pp(v.diff),'Forskel til indekset, når gevinsten fra den bedste aktie trækkes fra','Kun AI-agenter: skal slå indekset, når gevinsten fra den bedste aktie trækkes fra'],
  fall:['Falder ikke meget mere end indekset',v=>`${pct(v.own)} mod ${pct(v.index)}`,`Største fald må højst være ${EXAM.fallSlack*100} procentpoint dybere`]};
const STAT={ok:['Opfyldt',''],no:['Ikke opfyldt',' neg'],early:['For tidligt',' mut']},VERD={ok:['Bestået',''],no:['Består ikke lige nu',' neg'],early:['For tidligt at bedømme',' mut']};
const xChip=([t,c])=>`<span class="chip${c}">${t}</span>`,tries=()=>(trials||[]).filter(t=>t.taeller).length;
const gateList=(e,k)=>`<ul class="xg">${e.gates.map(g=>{const[n,f,sub]=GATE[g.id],x=[g.id!=='robust'||!g.val||!g.val.lost.length?'':'Klarede ikke: '+g.val.lost.join(', '),g.id==='single'&&g.val&&g.val.isin?'Bedste aktie: '+nam(g.val.isin):''].filter(Boolean).join(' · ');
  return`<li><span>${n}</span>${xChip(STAT[g.status])}<small>${g.val==null?sub:`<b>${f(g.val)}</b>${sub?' · '+sub:''}`}${x?' · '+esc(x):''}</small></li>`}).join('')}</ul>`;
function examOf(k){
  const r=results.R[k],live=paperCfg(PS.paper).live,b=results.M.S[BENCH];if(!r||!b)return null;const a=ais[k],from=examFrom(k,live,trials||[],a&&a.log),n=tries();
  if(!a){if(!r.ok)return null;return{from,...examRule(k,r,b,r.cfg,(key,c,t)=>paperLive(key,results.M,c,t),from,n)}}
  // AI-agenterne kan ikke køres om. Omkostningerne trækkes fra én gang til, og den bedste aktie tages ud.
  const T=priced(k).trades.filter(t=>t.d>=from),S=T.filter(t=>t.pnl!=null),f=r.scale||1,divs=a.log.filter(l=>l.d>=from).flatMap(l=>l.udbytte||[]).map(x=>({isin:x.symbol,value:x.value*f}));
  return{from,...examJudge({P:examCut(r.equity,from),index:b,sells:S.length,fees:T.reduce((s,t)=>s+t.fee,0),best:examBest(S,holds(k).L,divs),trials:n})}}
function renderPractice(){const O=results.practice;$('xOld').innerHTML=O?EXAM_RULES.map(k=>O[k]?`<details class="xa"><summary><b>${esc(AG[k].name)}</b><span class="xp">${sg(O[k].ret)} mod indeks ${sg(O[k].ix)}</span>${O[k].early?xChip(STAT.early):xChip(O[k].verdict==='ok'?['Klarer øvelsen','']:['Klarer den ikke',' neg'])}</summary>${gateList(O[k],k)}</details>`:'').join(''):'<button type="button" class="secondary" id="xRun">Vis øvelsen</button>';}
function renderExam(){
  if(!results)runAll();const keep=per;per='live';const K=[...EXAM_RULES,...Object.keys(AI)],X=results.exam||(results.exam=Object.fromEntries(K.map(k=>[k,examOf(k)]))),L=K.filter(k=>X[k]);per=keep;
  const live=paperCfg(PS.paper).live,when=n=>new Date(addDays(live,Math.round(n*365/252))+'T12:00:00').toLocaleDateString('da-DK',{month:'short',year:'numeric'}),n=tries();
  // Agenter, der er for unge til at blive bedømt, deler én status. Kravene står kun ét sted, til der er noget at vise pr. agent.
  const wait=L.filter(k=>X[k].early),judged=L.filter(k=>!X[k].early),moved=k=>X[k].from>live?`Målt forfra fra ${dk(X[k].from)}, fordi agenten blev ændret`:'',far=Math.max(0,...wait.map(k=>X[k].days));
  $('xWait').style.display=wait.length?'':'none';$('xBox').style.display=judged.length?'':'none';$('xReq').style.display=wait.length?'':'none';
  $('xWait').innerHTML=`<div class="big word">${judged.length?`${wait.length} venter på bedømmelse`:'For tidligt at bedømme'}</div><div class="muted">${far} af ${EXAM.fullDays} handelsdage er målt${judged.length?'':` siden ${short(live).replace(/\.$/,'')}`}. Indtil første bedømmelse siger tallene mest om held.</div>
    <div class="road"><i style="width:${Math.min(100,far/EXAM.fullDays*100)}%"></i><u></u></div><div class="miles"><span><b>${short(live)}</b>start</span><span><b>${when(EXAM.minDays)}</b>første bedømmelse</span><span><b>${when(EXAM.fullDays)}</b>kan tidligst bestå</span></div>
    <div class="xr h"><span></span><span></span><span>Målt</span><span>Salg</span></div>${wait.map(k=>`<div class="xr">${av(k,'sm')}<span><b>${esc(AG[k].name)}</b>${moved(k)?`<small>${moved(k)}</small>`:''}</span><span>${X[k].days} dag${X[k].days===1?'':'e'}</span><span>${X[k].gates.find(g=>g.id==='sells').val} af ${EXAM.minSells}</span></div>`).join('')}<p class="muted xend">Rebalancerings-agenten og Månedsspar-agenten er målestok og går ikke til eksamen.</p>`;
  $('xGoals').innerHTML=`<ul class="goals">${Object.values(GATE).map(([t,,sub,goal])=>`<li>${t}<small>${goal||sub}</small></li>`).join('')}</ul><p class="note" style="margin:1rem 0 0"><b>En bestået eksamen giver ikke lov til at handle.</b> Den er kun jeres grundlag for at overveje det. Hver rigtig ordre skal stadig godkendes.</p>`;
  $('xList').innerHTML=`<p class="note"><b>${judged.filter(k=>X[k].verdict==='ok').length} af ${L.length} har bestået.</b> En bestået eksamen giver ikke lov til at handle. Hver rigtig ordre skal stadig godkendes.</p>`+judged.map(k=>{const e=X[k];
    return`<details class="xa"><summary><b>${esc(AG[k].name)}</b><span class="xp"><span class="wb"><i style="width:${Math.min(100,e.days/EXAM.fullDays*100)}%"></i></span>${e.days<EXAM.fullDays?`${e.days} af ${EXAM.fullDays}`:e.days} handelsdage</span>${xChip(VERD[e.verdict])}</summary>${moved(k)?`<p class="muted">${moved(k)}.</p>`:''}${gateList(e,k)}${e.luck==null?'':`<p class="note"><b>Held-tjek:</b> Med ${n} forsøg er der ca. ${fmt(e.luck*100)} % chance for, at mindst ét ville se så godt ud ved rent held.${e.luck>.05?' Så resultatet er ikke et bevis.':''}</p>`}</details>`}).join('');
  $('xWhy').innerHTML=`<p><b>Tid:</b> Intet bliver bedømt før ${EXAM.minDays} handelsdage, ca. et halvt år, og ingen kan bestå før ${EXAM.fullDays}, ca. et år. En måned siger næsten intet om, hvorvidt det er dygtighed eller held.</p>
    <p><b>Regelagenter:</b> De kan spilles igennem igen. Derfor prøves de med dobbelte omkostninger og med hvert tal i reglen flyttet lidt. Virker en regel kun med ét bestemt tal, er den nok tilpasset fortiden.</p>
    <p><b>AI-agenter:</b> De kan ikke køres om, for en AI svarer forskelligt og kan kende gamle kurser. I stedet trækkes deres omkostninger fra én gang til, og de skal klare sig uden gevinsten fra deres bedste aktie, så ét heldigt køb ikke er nok.</p>
    <p><b>Held-tjek:</b> Et år er kort, og med mange forsøg vil et af dem let se godt ud. Derfor vises chancen for held ud fra antallet i loggen. Den er et groft skøn og ikke et krav, for det kan tage mange år at udelukke held helt.</p>
    <p><b>Ændringer:</b> Bliver en regel, indstilling eller model ændret, begynder eksamen forfra for den agent, og ændringen kommer i loggen.</p>`;
  renderPractice();
  const out={maales:['Måles nu',''],beholdt:['Beholdt',' mut'],fejlet:['Virkede ikke',' neg'],droppet:['Droppet',' amb'],ide:['Idé',' mut']},chip=u=>xChip(out[u]||[esc(u),' mut']),who=t=>t.agent&&AG[t.agent]&&t.slags!=='agent'?esc(AG[t.agent].name)+' · ':'';
  const KIND={agent:'agenter',regel:'regelændringer',indstilling:'nye indstillinger',model:'modelskift',ide:'idéer'},full=(t,day)=>`<div class="lg"><b>${esc(t.titel)}</b><div>${t.detalje?esc(t.detalje):''}</div><div class="muted">${who(t)}${day?dk(t.d)+' · ':''}${t.taeller?'tæller som forsøg':'tæller ikke som forsøg'}</div></div>`;
  // Ens linjer fra samme dag samles til én, som kan foldes ud
  const row=G=>`<details class="tl"><summary><span class="tn">${G.length>1?`${G.length} ${KIND[G[0].slags]||'forsøg'}`:esc(G[0].titel)}</span><span class="ta">${dk(G[0].d)}</span>${chip(G[0].udfald)}</summary><div class="tx">${G.length>1?`<div class="muted">${dk(G[0].d)}</div>`:''}${G.map(t=>full(t,G.length<2)).join('')}</div></details>`;
  const T=trialGroups(trials||[]);$('xN').textContent=trials?`${n} forsøg`:'';$('xLog').innerHTML=trials?T.slice(0,8).map(row).join('')+(T.length>8?`<details class="rest"><summary>Vis ${T.length-8} mere</summary>${T.slice(8).map(row).join('')}</details>`:''):'<p class="muted">Loggen kunne ikke hentes.</p>'}
document.addEventListener('click',e=>{const b=e.target.closest('#xRun');if(!b)return;b.disabled=true;b.textContent='Regner…';setTimeout(()=>{const X=trial(),ix=X.M.S[BENCH],c=paperCfg(PS.paper);
  results.practice=ix?Object.fromEntries(EXAM_RULES.map(k=>[k,X.R[k].ok?examRule(k,X.R[k],ix,c,(key,v,t)=>paperTrial(key,X.M,v,t),X.R[k].equity[0].d,1,true):null])):{};renderPractice()},30)});
$('xForm').onsubmit=async e=>{e.preventDefault();const o=$('xOut').value,b=e.target.querySelector('button');b.disabled=true;
  if(await addTrial({slags:'ide',titel:$('xTitle').value.trim(),detalje:$('xText').value.trim()||null,udfald:o,taeller:o==='fejlet'||o==='beholdt'})){e.target.reset();BronimoSheet.toast('Gemt i loggen',3000);renderExam()}b.disabled=false};

/* ---------- Råd om de rigtige beholdninger ---------- */
function renderAdvice(){
  const hs=compute({full:true}).holdings,c=handelCfg(PS.handel,accounts),kid=new Set(accounts.filter(a=>a.child).map(a=>a.id)),T={stock:'Stor enkeltaktie',sector:'Stor sektor',currency:'Stor valuta'};
  const L=riskCheck(hs.filter(h=>!kid.has(h.account_id)),c),p=v=>fmt(v,1)+' %';
  $('aRisk').innerHTML=(L.length?L.map(x=>`<div class="tip ${x.pct>x.max*1.5?'bad':'warn'}"><div><b>${T[x.type]}: ${esc(x.name)}</b>Fylder ${p(x.pct)} mod din grænse på ${p(x.max)}. Skal den ned på grænsen, svarer det til at flytte ca. ${kr(x.cut)} til noget andet.</div></div>`).join(''):'<div class="tip ok"><div><b>Inden for grænserne</b>Ingen enkeltaktie, sektor eller valuta fylder for meget.</div></div>')
    +'<p class="muted">Børnenes konti er ikke med. Grænserne for aktier og sektorer sættes under «Indstillinger»; valutagrænsen er 40 %. Valuta ses kun på enkeltaktier, ud fra børsen de handles på, og kroner og euro tæller ikke med. Salg kan udløse skat.</p>';
  $('aTax').innerHTML=placement(hs)}

/* ---------- Regler og grænser for rigtige ordreforslag ---------- */
function renderRules(){
  const c=handelCfg(PS.handel,accounts),p=paperCfg(PS.paper);for(const i in PF)$(i).value=p[PF[i]]??'';
  $('aiBox').style.display=Object.keys(ais).length?'':'none';$('aiSwitch').innerHTML=Object.values(ais).map(switchRow).join('');
  [['hMaxOrder',c.maxPerOrder],['hMaxDay',c.maxPerDay],['hStockPct',c.maxStockPct],['hSectorPct',c.maxSectorPct],['hRebal',c.rebalancePp]].forEach(([i,v])=>{$(i).value=v});
  $('hAccs').innerHTML=accounts.filter(a=>!a.name.startsWith('__')).map(a=>`<label style="display:block"><input type="checkbox" data-h="${a.id}"${c.allowedAccounts.includes(a.id)?' checked':''}> ${esc(a.name)}${a.child?' <span class="chip mut">barn</span>':''}</label>`).join('')||'<p class="muted">Ingen konti.</p>'}
$('hSave').onclick=()=>{PS.handel={maxPerOrder:+$('hMaxOrder').value,maxPerDay:+$('hMaxDay').value,maxStockPct:+$('hStockPct').value,maxSectorPct:+$('hSectorPct').value,rebalancePp:+$('hRebal').value,
  allowedAccounts:[...document.querySelectorAll('[data-h]')].filter(x=>x.checked).map(x=>x.dataset.h)};saveState('handel');renderRules()};
$('hReset').onclick=()=>{delete PS.handel;saveState('handel');renderRules()};
