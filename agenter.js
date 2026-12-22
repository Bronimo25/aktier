// Agenter: papirhandel, live-view og regler. Egen side, men samme login og database som forsiden.
const sb=window.supabase.createClient('https://vydqkefzithnugprzreo.supabase.co','sb_publishable_ubP8EKZk5cqaVYPHC4970Q_oTpKVAor',{auth:{experimental:{passkey:true}}});
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=0)=>n==null||isNaN(n)?'–':Number(n).toLocaleString('da-DK',{minimumFractionDigits:d,maximumFractionDigits:d});
const kr=n=>fmt(n)+' kr.',pct=n=>n==null||!isFinite(n)?'–':fmt(n*100,1)+' %',cls=n=>n>0?'pos':n<0?'neg':'';
const BENCH='IE00B4L5Y983',TABS={paper:'Papirhandel',trades:'Handler',advice:'Råd',live:'Live-view',rules:'Regler & grænser'};
// accounts, secs, txs, hist og rules kommer fra calc.js
let PS={},booted=false,userId=null,chart=null,ohlc={},universe=[],ais={},names={},results=null,picked=null,ready=false;
const PD=(k,d)=>PS[k]!=null&&PS[k]!==''?+PS[k]:d;
const nam=i=>{if(names[i])return names[i];const s=secs[i]||{};return s.display_name||s.name||i};
const cv=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();

let tab='paper';
$('mtabs').innerHTML=Object.entries(TABS).map(([k,v])=>`<button data-t="${k}">${esc(v)}</button>`).join('')+'<a href="index.html">← Portefølje</a>';
function show(t){tab=t;document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active',p.id==='p-'+t));
  document.querySelectorAll('#tabs button,#mtabs button').forEach(b=>b.classList.toggle('active',b.dataset.t===t));$('crumb').textContent=TABS[t];
  if(ready)({paper:renderPaper,trades:renderTrades,advice:renderAdvice,rules:renderRules}[t]||(()=>{}))()}
const route=()=>{const t=location.hash.slice(1);show(TABS[t]?t:'paper')};
window.addEventListener('hashchange',route);
window.addEventListener('bronimo:theme',()=>{if(ready&&tab==='paper')renderPaper()});
$('tabs').onclick=$('mtabs').onclick=e=>{const b=e.target.closest('button');if(b)location.hash=b.dataset.t};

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
async function saveState(k){const{error}=await sb.from('aktie_state').upsert({key:k,value:PS[k]===undefined?null:PS[k],updated_at:new Date().toISOString()});
  BronimoSheet.toast(error?'Kunne ikke gemme: '+error.message:'Gemt',4000)}

async function boot(){
  try{
    const[a,s,t,r,st,h,o,un,x]=await Promise.all([fetchAll('aktie_accounts','*','created_at'),fetchAll('aktie_securities','*','isin'),fetchAll('aktie_transactions','*','booking_date,nordnet_id'),fetchAll('aktie_rules','*','key'),
      sb.from('aktie_state').select('key,value').then(r=>{if(r.error)throw r.error;return r.data}),loadHist(),loadOhlc(),loadUniverse(),loadAi()]);
    accounts=a;secs=Object.fromEntries(s.map(x=>[x.isin,x]));txs=t;rules=groupRules(r);PS=Object.fromEntries(st.map(r=>[r.key,r.value]));
    hist={};h.forEach(r=>(hist[r[0]]=hist[r[0]]||[]).push({d:r[1],p:+r[2]}));ohlc=o;universe=un;ais=x;clearCalc();ready=true;
    // Første gang: et år tilbage som afprøvning, og live-start fra i dag
    if(!PS.paper){PS.paper=freshPaper();saveState('paper')}
  }catch(e){console.error(e);$('status').textContent='Kunne ikke hente data: '+(e.message||e)}
  route()}

/* ---------- Papirhandel ---------- */
const AI={ai:{name:'AI-agent',text:'Læser kurser, nyheder og regnskaber hver handelsdag og beslutter selv. Falske penge, højst 10 % i hver aktie og højst 5 ordrer om dagen.'},
  kritiker:{name:'AI med kritiker',text:'Som AI-agenten, men før den handler, finder en anden AI de bedste grunde til at lade være. Først derefter beslutter den. Samme grænser og falske penge.'}},AG={...PAPER_AGENTS,...AI};
const AI_MODELS={'claude-haiku-5-5':'Haiku: billigst og hurtigst','claude-sonnet-5-6':'Sonnet: mellem','claude-opus-5-6':'Opus: stærkest og dyrest'},aiModel=m=>(AI_MODELS[m]||'').split(':')[0];
const today=()=>isoDay(new Date());
const freshPaper=()=>{const d=new Date();d.setFullYear(d.getFullYear()-1);return{start:isoDay(d),live:today()}};
const PF={pCap:'capital',pStart:'start',pMax:'maxPct',pHold:'maxHoldings',pFee:'fee',pMinFee:'minFee',pFx:'fx',pSpread:'spread'};
$('pSave').onclick=()=>{const o={live:today()};for(const i in PF)o[PF[i]]=PF[i]==='start'?$(i).value:$(i).value===''?null:+$(i).value;if(!o.start)o.start=freshPaper().start;PS.paper=paperCfg(o);results=null;saveState('paper');renderPaper()};
$('pReset').onclick=()=>{PS.paper=freshPaper();results=null;saveState('paper');renderPaper()};
const dk=d=>d?new Date(d+'T12:00:00').toLocaleDateString('da-DK',{day:'numeric',month:'short',year:'numeric'}):'–';
function runAll(){
  const U=paperUniverse(Object.values(secs),hist,ohlc,universe);names=U.names;
  const M=paperMarket(U.hist,U.ohlc,U.kinds,today(),U.symbols,U.divs),R={};for(const k in PAPER_AGENTS)R[k]=paperRun(k,M,PS.paper);
  for(const k in ais)if(ais[k].state)R[k]=aiResult(ais[k],PS.paper);
  const ref=Object.values(R).find(r=>r.ok),b=M.S[BENCH];let bench=[],bRet=null,bLive=null;
  if(ref&&b){let k=-1,b0=null,bl=null;bench=ref.equity.map(e=>{while(k+1<b.d.length&&b.d[k+1]<=e.d)k++;if(k<0)return null;if(b0==null)b0=b.p[k];if(ref.cfg.live&&e.d<ref.cfg.live)bl=b.p[k];return ref.cfg.capital*b.p[k]/b0});
    const p=b.p[k];if(b0){bRet=p/b0-1;if(ref.cfg.live&&ref.equity[ref.equity.length-1].d>=ref.cfg.live)bLive=p/(bl||b0)-1}}
  results={M,R,ref,bench,bRet,bLive};saveLog(R)}
/* Regelagenternes handler gemmes fast. Dage, der allerede er gemt, bliver ikke ændret. */
async function saveLog(R){try{const rows=paperLog(R,universe,today());if(!rows.length)return;const{data,error}=await sb.from('aktie_paper_log').select('agent,d').eq('live',rows[0].live).eq('version',PAPER_VERSION).order('d',{ascending:false}).limit(1000);if(error)throw error;
  const have=new Set(data.map(r=>r.agent+r.d)),add=rows.filter(r=>!have.has(r.agent+r.d));for(let i=0;i<add.length;i+=500){const{error:e}=await sb.from('aktie_paper_log').upsert(add.slice(i,i+500),{onConflict:'live,version,agent,d',ignoreDuplicates:true});if(e)throw e}}catch(e){console.warn('gem handler',e)}}
function renderPaper(){
  $('health').innerHTML=paperHealth({list:universe,ais:Object.values(ais).filter(a=>a.state).map(a=>({...a,name:AI[a.agent].name})),now:new Date()}).map(w=>`<div class="tip bad"><div><b>Noget er gået i stå</b>${esc(w)}</div></div>`).join('');
  if(!results)runAll();const{M,R,ref,bench,bRet,bLive}=results,c=paperCfg(PS.paper);
  for(const i in PF)if(document.activeElement!==$(i))$(i).value=c[PF[i]]??'';
  if(!ref){$('status').textContent=Object.values(R)[0].why;return}
  const last=ref.equity[ref.equity.length-1].d,L=Object.keys(PAPER_AGENTS).filter(k=>R[k].ok).sort((a,b)=>R[b].stats.ret-R[a].stats.ret);
  if(!picked||!R[picked])picked=L[0];
  $('status').textContent=`${dk(ref.start)} til ${dk(last)} · ${M.own.length} papirer og verdensindekset`;
  const card=(l,v,k='',s='')=>`<div class="card"><div class="l">${l}</div><div class="v ${k}">${v}</div>${s?`<div class="muted">${s}</div>`:''}</div>`;
  $('kpis').innerHTML=card('Bedste agent',pct(R[L[0]].stats.ret),cls(R[L[0]].stats.ret),PAPER_AGENTS[L[0]].name)+card('Verdensindeks',bRet==null?'–':pct(bRet),cls(bRet),'IWDA uden omkostninger')
    +card('Slår indekset',bRet==null?'–':`${L.filter(k=>R[k].stats.ret>bRet).length} af ${L.length}`,'','agenter, efter omkostninger')+card('Live siden',dk(c.live),'','Tæller fra næste handelsdag');
  const li=v=>v==null?'Afventer':pct(v);
  $('pAgents').innerHTML='<table><tr><th>Agent</th><th class="n">Afkast</th><th class="n">Siden live-start</th><th class="n">Største fald</th><th class="n">Handler</th><th class="n">Med gevinst</th><th class="n">Omkostninger</th></tr>'
    +[...L,...Object.keys(PAPER_AGENTS).filter(k=>!R[k].ok)].map(k=>{const r=R[k],s=r.stats,n=`<td><button type="button">${esc(PAPER_AGENTS[k].name)}</button>${r.brake?' <span class="chip mut">nødbremse</span>':''}</td>`;
      return`<tr data-a="${k}" class="${k===picked?'on':''}">${n}${r.ok?`<td class="n ${cls(s.ret)}">${pct(s.ret)}</td><td class="n ${cls(s.live)}">${li(s.live)}</td><td class="n">${pct(s.maxDD)}</td><td class="n">${s.trades}</td><td class="n">${s.winRate==null?'–':fmt(s.winRate*100)+' %'}</td><td class="n">${kr(s.fees)}</td>`:`<td colspan="6" class="muted">${esc(r.why)}</td>`}</tr>`}).join('')
    +Object.keys(ais).filter(k=>R[k]).map(k=>(s=>`<tr data-a="${k}" class="${picked===k?'on':''}"><td><button type="button">${AG[k].name}</button>${ais[k].aktiv?'':' <span class="chip mut">pause</span>'}${ais[k].state.brake?' <span class="chip mut">nødbremse</span>':''}</td><td class="n muted">Ny</td><td class="n ${cls(s.live)}">${li(s.live)}</td><td class="n">${pct(s.maxDD)}</td><td class="n">${s.trades}</td><td class="n">${s.winRate==null?'–':fmt(s.winRate*100)+' %'}</td><td class="n">${kr(s.fees)}</td></tr>`)(R[k].stats)).join('')
    +(bRet==null?'':`<tr><td class="muted">Verdensindeks (IWDA)</td><td class="n ${cls(bRet)}">${pct(bRet)}</td><td class="n ${cls(bLive)}">${li(bLive)}</td><td colspan="4"></td></tr>`)+'</table>';
  renderSwitch();drawChart();renderPicked();
  $('pNote').innerHTML=`<b>Tiden før ${dk(c.live)} er en afprøvning på gamle kurser.</b> Den ser for god ud, fordi agenterne vælger mellem jeres egne papirer og selskaber, vi i dag ved er blevet store. «Siden live-start» er den ærlige måling, for der kendte ingen kurserne på forhånd. Den skal bruge flere måneder, før den siger noget.<br><br>
    <b>AI-agenterne kan kun måles fremad.</b> En AI kan kende gamle kurser i forvejen, så de har ingen afprøvning bagud. Deres dagbog kan ikke regnes om, og de følger ikke indstillingerne herunder.<br><br>
    De andre agenter følger faste regler uden AI. De ser dagens lukkekurs og handler til den næste. Kurtage, minimumskurtage, valutaveksling og et skønnet spread er trukket fra. Udbytte fra aktierne på listen er lagt til før skat, den dag aktien handles uden ret til det. Skat er ikke med. Reglerne regnes igennem, når siden åbnes, så ingen dage bliver sprunget over. Det er ikke investeringsrådgivning.<br><br>
    <b>Fælles sikring:</b> Aktier, der svinger mere end 25 % om året, får mindre plads. Falder en portefølje 5 % på en uge eller 10 % på en måned, må agenten ikke købe i mindst 5 handelsdage. Det gælder ikke rebalancering og månedsspar, som er målestok.`}
$('pAgents').onclick=e=>{const t=e.target.closest('tr[data-a]');if(t){picked=t.dataset.a;renderPaper()}};
const chartOpts=main=>{const mut=cv('--muted');return{responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:'index',intersect:false},
    plugins:{legend:{position:'bottom',labels:{usePointStyle:true,pointStyle:'line',color:mut,filter:i=>i.text===main||i.text.startsWith('Verdens')}},tooltip:{itemSort:(a,b)=>b.parsed.y-a.parsed.y,callbacks:{title:t=>dk(t[0].label),label:x=>x.dataset.label+': '+kr(x.parsed.y)}}},
    scales:{x:{ticks:{maxTicksLimit:6,maxRotation:0,color:mut,callback(v){return new Date(this.getLabelForValue(v)+'T12:00:00').toLocaleDateString('da-DK',this.chart.data.labels.length<90?{day:'numeric',month:'short'}:{month:'short',year:'2-digit'})}},grid:{display:false}},y:{ticks:{callback:v=>fmt(v),color:mut},grid:{color:cv('--line')}}}}};
/* Tænd og sluk for AI-agenterne. På pause bruges ingen tokens, men beholdningen følger stadig kurserne. */
function renderSwitch(){
  const L=Object.values(ais),m=today().slice(0,7);$('aiBox').style.display=L.length?'':'none';
  $('aiSwitch').innerHTML=L.map(a=>{const last=a.log.filter(l=>l.syn).pop(),c=a.log.filter(l=>l.d.startsWith(m)).reduce((s,l)=>s+(+l.usd||0),0);
    return`<div class="row" style="justify-content:space-between;align-items:center;gap:.6rem 1rem;padding:.6rem 0"><div><b>${esc(AI[a.agent].name)}</b> <span class="chip${a.aktiv?'':' mut'}">${a.aktiv?'tændt':'på pause'}</span><div class="muted">${last?'Seneste analyse: kurser fra '+dk(last.d):'Ingen analyse endnu'} · ca. ${fmt(c,2)} dollar denne måned</div></div><label>Model <select data-model="${a.agent}">${Object.entries(AI_MODELS).map(([k,v])=>`<option value="${k}"${k===a.model?' selected':''}>${v}</option>`).join('')}</select></label><button type="button" class="${a.aktiv?'secondary':''}" data-ai="${a.agent}">${a.aktiv?'Sæt på pause':'Tænd'}</button></div>`}).join('')}
async function saveAi(a,v,done){const k=Object.keys(v)[0],{data,error}=await sb.from('aktie_ai_agent').update(v).eq('id',a.id).select(k);
  if(error||!data.length)BronimoSheet.toast('Kunne ikke gemme: '+(error?error.message:'ingen adgang'),4000);else{a[k]=data[0][k];BronimoSheet.toast(AI[a.agent].name+' '+done(a),4000)}
  renderPaper()}
$('aiSwitch').onchange=e=>{const s=e.target.closest('[data-model]');if(!s)return;s.disabled=true;saveAi(ais[s.dataset.model],{model:s.value},a=>'bruger '+aiModel(a.model)+' fra næste analyse')};
$('aiSwitch').onclick=e=>{const b=e.target.closest('[data-ai]');if(!b)return;const a=ais[b.dataset.ai],on=!a.aktiv;b.disabled=true;saveAi(a,{aktiv:on},a=>a.aktiv?'er tændt':'er på pause')};
function drawChart(){
  if(AI[picked])return drawAi(picked);
  $('chBox').style.display='';const{R,ref,bench}=results,mut=cv('--muted'),line=(k,on)=>({label:PAPER_AGENTS[k].name,data:R[k].equity.map(e=>e.v),borderColor:on?cv('--accent'):`color-mix(in srgb,${mut} 40%,transparent)`,pointRadius:0,borderWidth:on?2.5:1,order:on?0:2});
  $('chTitle').textContent=PAPER_AGENTS[picked].name+' mod indeks og de andre';if(chart)chart.destroy();
  const ds=Object.keys(PAPER_AGENTS).filter(k=>R[k].ok&&k!==picked).map(k=>line(k,false));if(R[picked].ok)ds.unshift(line(picked,true));
  ds.push({label:'Verdensindeks (IWDA)',data:bench,borderColor:cv('--ink'),borderDash:[6,4],pointRadius:0,borderWidth:1.5,order:1});
  chart=new Chart($('chPaper'),{type:'line',data:{labels:ref.equity.map(e=>e.d),datasets:ds},options:chartOpts(PAPER_AGENTS[picked].name)})}
function renderPicked(){
  if(AI[picked])return renderAi(picked);
  const r=results.R[picked],A=AG[picked];let h=`<h2>${esc(A.name)}</h2><p class="muted">${esc(A.text)}</p>`;
  if(r.brake)h+=brakeTip(r.brake);
  if(!r.ok){$('pDetail').innerHTML=h+`<p>${esc(r.why)}.</p>`;return}
  if(r.pending.length)h+='<h3>Næste handelsdag</h3><ul>'+r.pending.map(o=>`<li><b>${o.side==='buy'?'Køb':'Sælg'} ${esc(nam(o.isin))}:</b> ${esc(o.reason)}</li>`).join('')+'</ul>';
  h+=`<h3>Beholdning</h3><div class="scroll"><table><tr><th>Værdipapir</th><th>Købt</th><th class="n">Værdi</th><th class="n">Gevinst</th></tr>${r.positions.map(p=>`<tr><td>${esc(nam(p.isin))}</td><td>${dk(p.since)}</td><td class="n">${kr(p.value)}</td><td class="n ${cls(p.gain)}">${kr(p.gain)}</td></tr>`).join('')}<tr><td>Kontanter</td><td></td><td class="n">${kr(Math.max(0,r.cash))}</td><td></td></tr></table></div><p class="muted">Modtaget udbytte: ${kr(r.stats.divs)}</p>${soonText(r.positions.map(p=>p.isin))}`;
  h+=`<h3>Handler og begrundelser</h3>${r.trades.length?`<div class="scroll"><table><tr><th>Dato</th><th>Handel</th><th>Værdipapir</th><th class="n">Beløb</th><th class="n">Resultat</th><th>Begrundelse</th></tr>${r.trades.slice(-100).reverse().map(t=>`<tr><td style="white-space:nowrap">${dk(t.d)}</td><td>${t.side==='buy'?'Køb':'Salg'}</td><td>${esc(nam(t.isin))}</td><td class="n">${kr(t.value)}</td><td class="n ${cls(t.pnl)}">${t.pnl==null?'':kr(t.pnl)}</td><td>${esc(t.reason)}</td></tr>`).join('')}</table></div>${r.trades.length>100?`<p class="muted">Viser de seneste 100 af ${r.trades.length}.</p>`:''}`:'<p class="muted">Ingen handler endnu.</p>'}`;
  $('pDetail').innerHTML=h}

/* AI-agenten: egen start, vist fra den dag. De andre og indekset sættes til samme beløb samme dag. */
function drawAi(me){
  const r=results.R[me],D=r.equity.map(e=>e.d),cap=results.ref.cfg.capital,at=(P,k)=>{let i=-1;const v=D.map(d=>{while(i+1<P.length&&P[i+1][0]<=d)i++;return i<0?null:P[i][1]});return v[0]?v.map(x=>cap*x/v[0]):null};
  if(chart){chart.destroy();chart=null}$('chBox').style.display=D.length<2?'none':'';
  $('chTitle').textContent=D.length<2?AG[me].name+': kurven kommer efter den første hele handelsdag':AG[me].name+' mod indeks og de andre siden '+dk(D[0]);if(D.length<2)return;
  const mut=cv('--muted'),ds=[{label:AG[me].name,data:r.equity.map(e=>e.v),borderColor:cv('--accent'),pointRadius:0,borderWidth:2.5,order:0}],b=results.M.S[BENCH];
  for(const k in AG){const x=results.R[k],y=k!==me&&x&&(x.ok||AI[k])&&at(x.equity.map(e=>[e.d,e.v]));if(y)ds.push({label:AG[k].name,data:y,borderColor:`color-mix(in srgb,${mut} 40%,transparent)`,pointRadius:0,borderWidth:1,order:2})}
  const y=b&&at(b.d.map((d,i)=>[d,b.p[i]]));if(y)ds.push({label:'Verdensindeks (IWDA)',data:y,borderColor:cv('--ink'),borderDash:[6,4],pointRadius:0,borderWidth:1.5,order:1});
  chart=new Chart($('chPaper'),{type:'line',data:{labels:D,datasets:ds},options:chartOpts(AG[me].name)})}
const brakeTip=b=>`<div class="tip bad"><div><b>Nødbremsen er slået til</b>Porteføljen er ${esc(b.why)}. Agenten må ikke købe i mindst ${b.left} handelsdag${b.left===1?'':'e'} mere, men den må gerne sælge.</div></div>`;
/* Regnskaber inden for to uger blandt agentens aktier */
const soonText=L=>{const t=today(),x=new Date();x.setDate(x.getDate()+14);const lim=isoDay(x),S=universe.filter(u=>L.includes(u.symbol)&&u.regnskab&&u.regnskab.d>=t&&u.regnskab.d<=lim).sort((a,b)=>a.regnskab.d<b.regnskab.d?-1:1);
  return S.length?`<p class="muted">Regnskab inden for to uger: ${S.map(u=>`${esc(u.name)} ${dk(u.regnskab.d)}${u.regnskab.est?' (skøn)':''}`).join(', ')}</p>`:''};
function renderAi(me){
  const ai=ais[me],r=results.R[me],k=ai.state.pend||[],log=[...ai.log].reverse(),T=log.filter(l=>l.syn||l.fejl),f=r.scale,src=o=>(o.src||[]).filter(u=>/^https?:/.test(u)).map((u,i)=>{let h=u;try{h=new URL(u).hostname.replace('www.','')}catch{}return`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(h)}</a>`}).join(' · ');
  const sev={lav:'svag',mellem:'middel',hoej:'stærk'},crit=l=>{const c=l.kritik;if(!c||!(c.forslag||[]).length)return'';const end=new Map((l.ordrer||[]).map(o=>[o.symbol+o.side,o]));
    return`<details><summary>Kritikerens indvendinger</summary>${c.samlet?`<p>${esc(c.samlet)}</p>`:''}<ul>${c.forslag.map(o=>{const p=(c.punkter||[]).find(x=>x.symbol===o.symbol),e=end.get(o.symbol+o.side),q=v=>fmt(v)+' %';
      return`<li><b>${o.side==='koeb'?'Køb':'Salg'} ${esc(nam(o.symbol))} ${q(o.andel)}</b>${l.fejl||!l.syn?'':e?e.andel===o.andel?' blev fastholdt':` blev ændret til ${q(e.andel)}`:' blev droppet'}.${p?` ${esc(p.imod)} <span class="muted">(${sev[p.alvor]} indvending)</span>${src(p)?`<br><span class="muted">Kilder: ${src(p)}</span>`:''}`:''}</li>`}).join('')}</ul></details>`};
  const month=today().slice(0,7),cost=ai.log.filter(l=>l.d.startsWith(month)).reduce((s,l)=>s+(+l.usd||0),0);
  let h=`<h2>${AG[me].name}</h2><p class="muted">${esc(AG[me].text)}</p>`;
  if(ai.state.brake)h+=brakeTip(ai.state.brake);
  if(k.length)h+='<h3>Næste handelsdag</h3><ul>'+k.map(o=>`<li><b>${o.side==='koeb'?'Køb':'Sælg'} ${esc(nam(o.symbol))} (${fmt(o.andel)} % af ${o.side==='koeb'?'porteføljen':'positionen'}):</b> ${esc(o.reason)}${src(o)?`<br><span class="muted">Kilder: ${src(o)}</span>`:''}</li>`).join('')+'</ul>';
  h+=`<h3>Beholdning</h3><div class="scroll"><table><tr><th>Værdipapir</th><th>Købt</th><th class="n">Værdi</th><th class="n">Gevinst</th></tr>${Object.entries(ai.state.pos||{}).map(([s,p])=>`<tr><td>${esc(nam(s))}</td><td>${dk(p.since)}</td><td class="n">${kr(p.qty*p.mark*f)}</td><td class="n ${cls(p.qty*p.mark-p.cost)}">${kr((p.qty*p.mark-p.cost)*f)}</td></tr>`).join('')}<tr><td>Kontanter</td><td></td><td class="n">${kr(ai.state.cash*f)}</td><td></td></tr></table></div><p class="muted">Modtaget udbytte: ${kr(r.stats.divs)}</p>${soonText(Object.keys(ai.state.pos||{}))}`;
  h+='<h3>Det har den lært</h3>'+([...ai.laer].reverse().slice(0,30).map(x=>`<p><b>${esc(nam(x.symbol))}</b>, solgt ${dk(x.solgt)} <span class="${cls(x.resultat)}">${kr(x.resultat*f)}</span><br>${esc(x.troede)} ${esc(x.skete)}<br><b>Fremover:</b> ${esc(x.fremover)}</p>`).join('')||'<p class="muted">Ingen erfaringer endnu. Den skriver en, hver gang en position er solgt, og læser de seneste 60 hver morgen.</p>');
  h+='<h3>Dagbog</h3>'+(T.slice(0,30).map(l=>`<p><b>${dk(l.d)}</b>${aiModel(l.model)?` <span class="muted">${aiModel(l.model)}</span>`:''}<br>${l.fejl?`<span class="muted">Ingen beslutning den dag: ${esc(l.fejl)}</span>`:esc(l.syn)}${(l.ordrer||[]).length?`<br><span class="muted">Bestilte: ${l.ordrer.map(o=>(o.side==='koeb'?'køb ':'salg ')+esc(nam(o.symbol))).join(', ')}</span>`:l.fejl?'':'<br><span class="muted">Ingen nye ordrer.</span>'}${crit(l)}</p>`).join('')||'<p class="muted">Første analyse er på vej.</p>');
  if(r.trades.length)h+=`<h3>Handler og begrundelser</h3><div class="scroll"><table><tr><th>Dato</th><th>Handel</th><th>Værdipapir</th><th class="n">Beløb</th><th class="n">Resultat</th><th>Begrundelse</th></tr>${r.trades.slice(-100).reverse().map(t=>`<tr><td style="white-space:nowrap">${dk(t.d)}</td><td>${t.side==='koeb'?'Køb':'Salg'}</td><td>${esc(nam(t.symbol))}</td><td class="n">${kr(t.value*f)}</td><td class="n ${cls(t.pnl)}">${t.pnl==null?'':kr(t.pnl*f)}</td><td>${esc(t.reason)}</td></tr>`).join('')}</table></div>`;
  $('pDetail').innerHTML=h+`<p class="muted">Forbrug på Anthropic-nøglen denne måned: ca. ${fmt(cost,2)} dollar.</p>`}

/* ---------- Alle agenters handler samlet ---------- */
function allTrades(){
  if(!results)runAll();const out=[],next=[],R=results.R;
  for(const k in PAPER_AGENTS)if(R[k].ok){R[k].trades.forEach(t=>out.push({...t,k}));R[k].pending.forEach(o=>next.push({...o,k}))}
  for(const k in ais)if(R[k]){const f=R[k].scale,side=s=>s==='koeb'?'buy':'sell';
    R[k].trades.forEach(t=>out.push({...t,k,isin:t.symbol,side:side(t.side),value:t.value*f,fee:t.fee*f,pnl:t.pnl==null?null:t.pnl*f}));
    (ais[k].state.pend||[]).forEach(o=>next.push({k,isin:o.symbol,side:side(o.side),reason:o.reason}))}
  return{out:out.sort((a,b)=>a.d<b.d?1:a.d>b.d?-1:0),next}}
function renderTrades(){
  const{out,next}=allTrades(),live=paperCfg(PS.paper).live,sel=$('tAgent'),was=sel.value,all=$('tPer').value==='all',B=s=>s==='buy'?'Køb':'Salg',go=k=>`<button type="button" class="link" data-go="${k}">${esc(AG[k].name)}</button>`;
  sel.innerHTML='<option value="">Alle</option>'+Object.keys(AG).filter(k=>PAPER_AGENTS[k]||results.R[k]).map(k=>`<option value="${k}">${esc(AG[k].name)}</option>`).join('');sel.value=was;
  const since=out.filter(t=>t.d>=live),L=(all?out:since).filter(t=>!sel.value||t.k===sel.value),done=since.filter(t=>t.pnl!=null),sum=done.reduce((s,t)=>s+t.pnl,0);
  const card=(l,v,k,s)=>`<div class="card"><div class="l">${l}</div><div class="v ${k}">${v}</div><div class="muted">${s}</div></div>`;
  $('tKpis').innerHTML=card('Handler',since.length,'','siden '+dk(live))+card('Bestilt',next.length,'','til næste handelsdag')+card('Resultat af salg',done.length?kr(sum):'–',cls(done.length?sum:0),done.length?`${done.filter(t=>t.pnl>0).length} af ${done.length} med gevinst`:'Ingen salg endnu')+card('Omkostninger',kr(since.reduce((s,t)=>s+t.fee,0)),'','kurtage, valuta og spread');
  $('tNext').innerHTML=next.length?`<table><tr><th>Agent</th><th>Handel</th><th>Værdipapir</th><th>Begrundelse</th></tr>${next.map(o=>`<tr><td>${go(o.k)}</td><td>${B(o.side)}</td><td>${esc(nam(o.isin))}</td><td>${esc(o.reason)}</td></tr>`).join('')}</table><p class="muted">Beløb og antal afhænger af kursen, når der handles.</p>`:'<p class="muted">Ingen agenter har bestilt noget lige nu.</p>';
  $('tList').innerHTML=L.length?`<table><tr><th>Dato</th><th>Agent</th><th>Handel</th><th>Værdipapir</th><th class="n">Beløb</th><th class="n">Resultat</th><th>Begrundelse</th></tr>${L.slice(0,200).map(t=>`<tr><td style="white-space:nowrap">${dk(t.d)}</td><td>${go(t.k)}</td><td>${B(t.side)}</td><td>${esc(nam(t.isin))}</td><td class="n">${kr(t.value)}</td><td class="n ${cls(t.pnl)}">${t.pnl==null?'':kr(t.pnl)}</td><td>${esc(t.reason)}</td></tr>`).join('')}</table>${L.length>200?`<p class="muted">Viser de seneste 200 af ${L.length}.</p>`:''}`:`<p class="muted">Ingen handler${all?'':' siden live-start endnu. Vælg «Også afprøvningen før» for at se, hvad reglerne ville have gjort det seneste år'}.</p>`}
$('tAgent').onchange=$('tPer').onchange=renderTrades;
$('p-trades').onclick=e=>{const b=e.target.closest('[data-go]');if(b){picked=b.dataset.go;location.hash='paper'}};

/* ---------- Råd om de rigtige beholdninger ---------- */
function renderAdvice(){
  const hs=compute({full:true}).holdings,c=handelCfg(PS.handel,accounts),kid=new Set(accounts.filter(a=>a.child).map(a=>a.id)),T={stock:'Stor enkeltaktie',sector:'Stor sektor',currency:'Stor valuta'};
  const L=riskCheck(hs.filter(h=>!kid.has(h.account_id)),c),p=v=>fmt(v,1)+' %';
  $('aRisk').innerHTML=(L.length?L.map(x=>`<div class="tip ${x.pct>x.max*1.5?'bad':'warn'}"><div><b>${T[x.type]}: ${esc(x.name)}</b>Fylder ${p(x.pct)} mod din grænse på ${p(x.max)}. Skal den ned på grænsen, svarer det til at flytte ca. ${kr(x.cut)} til noget andet.</div></div>`).join(''):'<div class="tip ok"><div><b>Inden for grænserne</b>Ingen enkeltaktie, sektor eller valuta fylder for meget.</div></div>')
    +'<p class="muted">Børnenes konti er ikke med. Grænserne for aktier og sektorer sættes under «Regler & grænser»; valutagrænsen er 40 %. Valuta ses kun på enkeltaktier, ud fra børsen de handles på, og kroner og euro tæller ikke med. Salg kan udløse skat.</p>';
  $('aTax').innerHTML=placement(hs)}

/* ---------- Regler og grænser for rigtige ordreforslag ---------- */
function renderRules(){
  const c=handelCfg(PS.handel,accounts);
  [['hMaxOrder',c.maxPerOrder],['hMaxDay',c.maxPerDay],['hStockPct',c.maxStockPct],['hSectorPct',c.maxSectorPct],['hRebal',c.rebalancePp]].forEach(([i,v])=>{$(i).value=v});
  $('hAccs').innerHTML=accounts.filter(a=>!a.name.startsWith('__')).map(a=>`<label style="display:block"><input type="checkbox" data-h="${a.id}"${c.allowedAccounts.includes(a.id)?' checked':''}> ${esc(a.name)}${a.child?' <span class="chip mut">barn</span>':''}</label>`).join('')||'<p class="muted">Ingen konti.</p>'}
$('hSave').onclick=()=>{PS.handel={maxPerOrder:+$('hMaxOrder').value,maxPerDay:+$('hMaxDay').value,maxStockPct:+$('hStockPct').value,maxSectorPct:+$('hSectorPct').value,rebalancePp:+$('hRebal').value,
  allowedAccounts:[...document.querySelectorAll('[data-h]')].filter(x=>x.checked).map(x=>x.dataset.h)};saveState('handel');renderRules()};
$('hReset').onclick=()=>{delete PS.handel;saveState('handel');renderRules()};
