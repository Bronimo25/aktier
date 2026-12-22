// Agenter: papirhandel, live-view og regler. Egen side, men samme login og database som forsiden.
const sb=window.supabase.createClient('https://vydqkefzithnugprzreo.supabase.co','sb_publishable_ubP8EKZk5cqaVYPHC4970Q_oTpKVAor',{auth:{experimental:{passkey:true}}});
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=0)=>n==null||isNaN(n)?'–':Number(n).toLocaleString('da-DK',{minimumFractionDigits:d,maximumFractionDigits:d});
const kr=n=>fmt(n)+' kr.',pct=n=>n==null||!isFinite(n)?'–':fmt(n*100,1)+' %',cls=n=>n>0?'pos':n<0?'neg':'';
const BENCH='IE00B4L5Y983',TABS={paper:'Papirhandel',advice:'Råd',live:'Live-view',rules:'Regler & grænser'};
// accounts, secs, txs, hist og rules kommer fra calc.js
let PS={},booted=false,userId=null,chart=null,ohlc={},universe=[],names={},results=null,picked=null,ready=false;
const PD=(k,d)=>PS[k]!=null&&PS[k]!==''?+PS[k]:d;
const nam=i=>{if(names[i])return names[i];const s=secs[i]||{};return s.display_name||s.name||i};
const cv=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();

let tab='paper';
$('mtabs').innerHTML=Object.entries(TABS).map(([k,v])=>`<button data-t="${k}">${esc(v)}</button>`).join('')+'<a href="index.html">← Portefølje</a>';
function show(t){tab=t;document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active',p.id==='p-'+t));
  document.querySelectorAll('#tabs button,#mtabs button').forEach(b=>b.classList.toggle('active',b.dataset.t===t));$('crumb').textContent=TABS[t];
  if(ready)({paper:renderPaper,advice:renderAdvice,rules:renderRules}[t]||(()=>{}))()}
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
async function loadUniverse(){const{data,error}=await sb.from('aktie_paper_universe').select('symbol,name,bars').order('symbol');if(error){console.warn('aktieliste',error);return[]}return data}
async function saveState(k){const{error}=await sb.from('aktie_state').upsert({key:k,value:PS[k]===undefined?null:PS[k],updated_at:new Date().toISOString()});
  BronimoSheet.toast(error?'Kunne ikke gemme: '+error.message:'Gemt',4000)}

async function boot(){
  try{
    const[a,s,t,r,st,h,o,un]=await Promise.all([fetchAll('aktie_accounts','*','created_at'),fetchAll('aktie_securities','*','isin'),fetchAll('aktie_transactions','*','booking_date,nordnet_id'),fetchAll('aktie_rules','*','key'),
      sb.from('aktie_state').select('key,value').then(r=>{if(r.error)throw r.error;return r.data}),loadHist(),loadOhlc(),loadUniverse()]);
    accounts=a;secs=Object.fromEntries(s.map(x=>[x.isin,x]));txs=t;rules=groupRules(r);PS=Object.fromEntries(st.map(r=>[r.key,r.value]));
    hist={};h.forEach(r=>(hist[r[0]]=hist[r[0]]||[]).push({d:r[1],p:+r[2]}));ohlc=o;universe=un;clearCalc();ready=true;
    // Første gang: et år tilbage som afprøvning, og live-start fra i dag
    if(!PS.paper){PS.paper=freshPaper();saveState('paper')}
  }catch(e){console.error(e);$('status').textContent='Kunne ikke hente data: '+(e.message||e)}
  route()}

/* ---------- Papirhandel ---------- */
const today=()=>isoDay(new Date());
const freshPaper=()=>{const d=new Date();d.setFullYear(d.getFullYear()-1);return{start:isoDay(d),live:today()}};
const PF={pCap:'capital',pStart:'start',pMax:'maxPct',pHold:'maxHoldings',pFee:'fee',pMinFee:'minFee',pFx:'fx',pSpread:'spread'};
$('pSave').onclick=()=>{const o={live:today()};for(const i in PF)o[PF[i]]=PF[i]==='start'?$(i).value:$(i).value===''?null:+$(i).value;if(!o.start)o.start=freshPaper().start;PS.paper=paperCfg(o);results=null;saveState('paper');renderPaper()};
$('pReset').onclick=()=>{PS.paper=freshPaper();results=null;saveState('paper');renderPaper()};
const dk=d=>d?new Date(d+'T12:00:00').toLocaleDateString('da-DK',{day:'numeric',month:'short',year:'numeric'}):'–';
function runAll(){
  const U=paperUniverse(Object.values(secs),hist,ohlc,universe);names=U.names;
  const M=paperMarket(U.hist,U.ohlc,U.kinds,today(),U.symbols),R={};for(const k in PAPER_AGENTS)R[k]=paperRun(k,M,PS.paper);
  const ref=Object.values(R).find(r=>r.ok),b=M.S[BENCH];let bench=[],bRet=null,bLive=null;
  if(ref&&b){let k=-1,b0=null,bl=null;bench=ref.equity.map(e=>{while(k+1<b.d.length&&b.d[k+1]<=e.d)k++;if(k<0)return null;if(b0==null)b0=b.p[k];if(ref.cfg.live&&e.d<ref.cfg.live)bl=b.p[k];return ref.cfg.capital*b.p[k]/b0});
    const p=b.p[k];if(b0){bRet=p/b0-1;if(ref.cfg.live&&ref.equity[ref.equity.length-1].d>=ref.cfg.live)bLive=p/(bl||b0)-1}}
  results={M,R,ref,bench,bRet,bLive}}
function renderPaper(){
  if(!results)runAll();const{M,R,ref,bench,bRet,bLive}=results,c=paperCfg(PS.paper);
  for(const i in PF)if(document.activeElement!==$(i))$(i).value=c[PF[i]]??'';
  if(!ref){$('status').textContent=Object.values(R)[0].why;return}
  const last=ref.equity[ref.equity.length-1].d,L=Object.keys(PAPER_AGENTS).filter(k=>R[k].ok).sort((a,b)=>R[b].stats.ret-R[a].stats.ret);
  if(!picked||!PAPER_AGENTS[picked])picked=L[0];
  $('status').textContent=`${dk(ref.start)} til ${dk(last)} · ${M.own.length} papirer og verdensindekset`;
  const card=(l,v,k='',s='')=>`<div class="card"><div class="l">${l}</div><div class="v ${k}">${v}</div>${s?`<div class="muted">${s}</div>`:''}</div>`;
  $('kpis').innerHTML=card('Bedste agent',pct(R[L[0]].stats.ret),cls(R[L[0]].stats.ret),PAPER_AGENTS[L[0]].name)+card('Verdensindeks',bRet==null?'–':pct(bRet),cls(bRet),'IWDA uden omkostninger')
    +card('Slår indekset',bRet==null?'–':`${L.filter(k=>R[k].stats.ret>bRet).length} af ${L.length}`,'','agenter, efter omkostninger')+card('Live siden',dk(c.live),'','Tæller fra næste handelsdag');
  const li=v=>v==null?'Afventer':pct(v);
  $('pAgents').innerHTML='<table><tr><th>Agent</th><th class="n">Afkast</th><th class="n">Siden live-start</th><th class="n">Største fald</th><th class="n">Handler</th><th class="n">Med gevinst</th><th class="n">Omkostninger</th></tr>'
    +[...L,...Object.keys(PAPER_AGENTS).filter(k=>!R[k].ok)].map(k=>{const r=R[k],s=r.stats,n=`<td><button type="button">${esc(PAPER_AGENTS[k].name)}</button></td>`;
      return`<tr data-a="${k}" class="${k===picked?'on':''}">${n}${r.ok?`<td class="n ${cls(s.ret)}">${pct(s.ret)}</td><td class="n ${cls(s.live)}">${li(s.live)}</td><td class="n">${pct(s.maxDD)}</td><td class="n">${s.trades}</td><td class="n">${s.winRate==null?'–':fmt(s.winRate*100)+' %'}</td><td class="n">${kr(s.fees)}</td>`:`<td colspan="6" class="muted">${esc(r.why)}</td>`}</tr>`}).join('')
    +(bRet==null?'':`<tr><td class="muted">Verdensindeks (IWDA)</td><td class="n ${cls(bRet)}">${pct(bRet)}</td><td class="n ${cls(bLive)}">${li(bLive)}</td><td colspan="4"></td></tr>`)+'</table>';
  drawChart();renderPicked();
  $('pNote').innerHTML=`<b>Tiden før ${dk(c.live)} er en afprøvning på gamle kurser.</b> Den ser for god ud, fordi agenterne vælger mellem jeres egne papirer og selskaber, vi i dag ved er blevet store. «Siden live-start» er den ærlige måling, for der kendte ingen kurserne på forhånd. Den skal bruge flere måneder, før den siger noget.<br><br>
    Agenterne følger faste regler uden AI. De ser dagens lukkekurs og handler til den næste. Kurtage, minimumskurtage, valutaveksling og et skønnet spread er trukket fra. Udbytte og skat er ikke med. Reglerne regnes igennem, når siden åbnes, så ingen dage bliver sprunget over. Det er ikke investeringsrådgivning.`}
$('pAgents').onclick=e=>{const t=e.target.closest('tr[data-a]');if(t){picked=t.dataset.a;renderPaper()}};
function drawChart(){
  const{R,ref,bench}=results,mut=cv('--muted'),line=(k,on)=>({label:PAPER_AGENTS[k].name,data:R[k].equity.map(e=>e.v),borderColor:on?cv('--accent'):`color-mix(in srgb,${mut} 40%,transparent)`,pointRadius:0,borderWidth:on?2.5:1,order:on?0:2});
  $('chTitle').textContent=PAPER_AGENTS[picked].name+' mod indeks og de andre';if(chart)chart.destroy();
  const ds=Object.keys(PAPER_AGENTS).filter(k=>R[k].ok&&k!==picked).map(k=>line(k,false));if(R[picked].ok)ds.unshift(line(picked,true));
  ds.push({label:'Verdensindeks (IWDA)',data:bench,borderColor:cv('--ink'),borderDash:[6,4],pointRadius:0,borderWidth:1.5,order:1});
  chart=new Chart($('chPaper'),{type:'line',data:{labels:ref.equity.map(e=>e.d),datasets:ds},options:{responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:'index',intersect:false},
    plugins:{legend:{position:'bottom',labels:{usePointStyle:true,pointStyle:'line',color:mut,filter:i=>i.text===PAPER_AGENTS[picked].name||i.text.startsWith('Verdens')}},tooltip:{itemSort:(a,b)=>b.parsed.y-a.parsed.y,callbacks:{title:t=>dk(t[0].label),label:x=>x.dataset.label+': '+kr(x.parsed.y)}}},
    scales:{x:{ticks:{maxTicksLimit:6,maxRotation:0,color:mut,callback(v){return new Date(this.getLabelForValue(v)+'T12:00:00').toLocaleDateString('da-DK',{month:'short',year:'2-digit'})}},grid:{display:false}},y:{ticks:{callback:v=>fmt(v),color:mut},grid:{color:cv('--line')}}}}})}
function renderPicked(){
  const r=results.R[picked],A=PAPER_AGENTS[picked];let h=`<h2>${esc(A.name)}</h2><p class="muted">${esc(A.text)}</p>`;
  if(!r.ok){$('pDetail').innerHTML=h+`<p>${esc(r.why)}.</p>`;return}
  if(r.pending.length)h+='<h3>Næste handelsdag</h3><ul>'+r.pending.map(o=>`<li><b>${o.side==='buy'?'Køb':'Sælg'} ${esc(nam(o.isin))}:</b> ${esc(o.reason)}</li>`).join('')+'</ul>';
  h+=`<h3>Beholdning</h3><div class="scroll"><table><tr><th>Værdipapir</th><th>Købt</th><th class="n">Værdi</th><th class="n">Gevinst</th></tr>${r.positions.map(p=>`<tr><td>${esc(nam(p.isin))}</td><td>${dk(p.since)}</td><td class="n">${kr(p.value)}</td><td class="n ${cls(p.gain)}">${kr(p.gain)}</td></tr>`).join('')}<tr><td>Kontanter</td><td></td><td class="n">${kr(Math.max(0,r.cash))}</td><td></td></tr></table></div>`;
  h+=`<h3>Handler og begrundelser</h3>${r.trades.length?`<div class="scroll"><table><tr><th>Dato</th><th>Handel</th><th>Værdipapir</th><th class="n">Beløb</th><th class="n">Resultat</th><th>Begrundelse</th></tr>${r.trades.slice(-100).reverse().map(t=>`<tr><td style="white-space:nowrap">${dk(t.d)}</td><td>${t.side==='buy'?'Køb':'Salg'}</td><td>${esc(nam(t.isin))}</td><td class="n">${kr(t.value)}</td><td class="n ${cls(t.pnl)}">${t.pnl==null?'':kr(t.pnl)}</td><td>${esc(t.reason)}</td></tr>`).join('')}</table></div>${r.trades.length>100?`<p class="muted">Viser de seneste 100 af ${r.trades.length}.</p>`:''}`:'<p class="muted">Ingen handler endnu.</p>'}`;
  $('pDetail').innerHTML=h}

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
