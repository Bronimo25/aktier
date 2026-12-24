const SUPABASE_URL='https://vydqkefzithnugprzreo.supabase.co';
const SUPABASE_ANON_KEY='sb_publishable_ubP8EKZk5cqaVYPHC4970Q_oTpKVAor';
const sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{experimental:{passkey:true}}});
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=0)=>n==null||isNaN(n)?'–':Number(n).toLocaleString('da-DK',{minimumFractionDigits:d,maximumFractionDigits:d});
const kr=n=>fmt(n)+' kr.';
const pct=n=>n==null||!isFinite(n)?'–':fmt(n*100,1)+' %';
const cls=n=>n>0?'pos':n<0?'neg':'';
/* ---------- Login ---------- */
$('authLoginBtn').onclick=async()=>{
  const e=$('authEmail').value.trim(),p=$('authPassword').value;
  $('authError').textContent='Logger ind…';
  const{error}=await sb.auth.signInWithPassword({email:e,password:p});
  $('authError').textContent=error?(error.message==='Invalid login credentials'?'Forkert e-mail eller adgangskode.':error.message):'';
};
$('authPassword').addEventListener('keydown',e=>{if(e.key==='Enter')$('authLoginBtn').click()});
if(window.BronimoPasskey)BronimoPasskey.attachLogin(sb,{after:$('authLoginBtn'),msg:t=>$('authError').textContent=t});
$('logoutBtn').onclick=()=>sb.auth.signOut();
const toast=t=>BronimoSheet.toast(t,4000);
const fejl=e=>toast('Det lykkedes ikke: '+((e&&e.message)||e));
let booted=false;
const ACCENTS={Grøn:'#1fd89a',Blå:'#4f8dff',Violet:'#9b7bff',Orange:'#ff8a4c',Rosa:'#ff6fa5',Gul:'#f5c542'};
function setAccent(c,save=true){document.documentElement.style.setProperty('--accent',c);if(save)try{localStorage.setItem('aktier.accent',c)}catch{}
  document.querySelectorAll('#swatches button').forEach(b=>b.classList.toggle('on',b.dataset.c===c));if(booted)renderAll()}
$('swatches').innerHTML=Object.entries(ACCENTS).map(([n,c])=>`<button type="button" title="${n}" data-c="${c}" style="background:${c}"></button>`).join('');
$('swatches').onclick=e=>{if(e.target.dataset.c)setAccent(e.target.dataset.c)};
try{setAccent(localStorage.getItem('aktier.accent')||ACCENTS.Grøn,false)}catch{}
window.addEventListener('bronimo:theme',()=>{if(booted)renderAll()});
let userId=null;
sb.auth.onAuthStateChange((ev,session)=>{
  $('auth').classList.remove('wait');
  if(session){userId=session.user&&session.user.id;$('auth').style.display='none';$('app').style.display='';if(!booted){booted=true;if(window.BronimoPasskey)BronimoPasskey.offer(sb);if(window.BronimoSettings){BronimoSettings.mount($('bsMount'),{sb,size:true,onLogout:()=>sb.auth.signOut()})}boot()}}
  else{booted=false;userId=null;$('app').style.display='none';$('auth').style.display='';
    if(ev==='SIGNED_OUT'){Store.clear();accounts=[];secs={};txs=[];hist={};clearCalc();try{localStorage.removeItem('aktier.ai');localStorage.removeItem('aktier.divAdj');localStorage.removeItem('aktier.plan')}catch{}PS={}}}
});
/* ---------- Faner: adressen (#beholdning, #sec:ISIN, #acc:id) styrer visningen, så tilbage-knappen virker ---------- */
let tab='overblik';
/* Satser i forklarende tekster følger året */
const TITLES={};document.querySelectorAll('#tabs button').forEach(b=>TITLES[b.dataset.t]=b.textContent.trim());
let routed=false;
function route(){routed=true;
  const h=decodeURIComponent(location.hash.slice(1)),m=h.match(/^(acc|sec):(.+)$/);
  detail=m?{kind:m[1],id:m[2]}:null;tab=m?'detail':TITLES[h]?h:'overblik';
  const nav=m?(m[1]==='acc'?'konti':'beholdning'):tab;
  document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active',p.id==='p-'+tab));
  document.querySelectorAll('#tabs button').forEach(b=>b.classList.toggle('active',b.dataset.t===nav));
  document.querySelectorAll('#mnav button').forEach(b=>b.classList.toggle('active',b.dataset.m===nav||(b.dataset.m==='mere'&&!document.querySelector(`#mnav [data-m="${nav}"]`))));
  $('crumb').textContent=m?(m[1]==='acc'?'Konti / '+accName(m[2]):'Beholdning / '+nm(m[2],m[2])):TITLES[tab];
  renderAll();window.scrollTo(0,0)}
window.addEventListener('hashchange',route);
const go=h=>{if(location.hash.slice(1)===h)route();else location.hash=h};
$('tabs').onclick=e=>{const b=e.target.closest('button[data-t]');if(b)go(b.dataset.t)};
/* Mobil: bundmenu og Mere-ark */
$('moreList').innerHTML=[...document.querySelectorAll('#tabs button')].filter(b=>!document.querySelector(`#mnav [data-m="${b.dataset.t}"]`)).map(b=>`<button type="button" class="secondary" data-t="${b.dataset.t}">${b.innerHTML}</button>`).join('');
const moreOpen=on=>{$('more').classList.toggle('open',on)};
$('mnav').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.m==='mere')moreOpen(true);else{moreOpen(false);go(b.dataset.m)}};
$('more').onclick=e=>{const b=e.target.closest('button[data-t]');if(b){moreOpen(false);go(b.dataset.t)}else if(e.target===$('more')||e.target.closest('.x'))moreOpen(false)};
document.addEventListener('keydown',e=>{if(e.key==='Escape')moreOpen(false)});
BronimoSheet.drag($('more').querySelector('.sheet'),()=>moreOpen(false));

/* ---------- Data ---------- */
async function fetchAll(table,order){
  let out=[],from=0;
  for(;;){let q=sb.from(table).select('*');order.split(',').forEach(o=>q=q.order(o));const{data,error}=await q.range(from,from+999);
    if(error)throw error;out=out.concat(data);if(data.length<1000)break;from+=1000}
  return out}
const groupHist=rows=>{const h={};rows.forEach(r=>(h[r[0]]=h[r[0]]||[]).push({d:r[1],p:+r[2]}));return h};
const PH='aktie_price_history';
const phPage=async(from,since)=>{let q=sb.from(PH).select('isin,price_date,price').order('isin').order('price_date');if(since)q=q.gte('price_date',since);
  const{data,error}=await q.range(from,from+999);if(error)throw error;return data.map(r=>[r.isin,r.price_date,+r.price])};
/* Kurshistorik: kun de seneste dage hentes, hvis den lokale kopi passer med antallet i databasen. Hentes helt forfra hver 7. dag. */
async function loadHist(force){
  const old=force?null:await Store.get('hist'),fresh=old&&old.user===userId&&Date.now()-old.full<7*864e5;
  const cnt=async()=>{const{count,error}=await sb.from(PH).select('isin',{count:'exact',head:true});if(error)throw error;return count};
  if(fresh&&old.rows.length){
    const last=old.rows.reduce((m,r)=>r[1]>m?r[1]:m,''),d=new Date(last+'T12:00:00');d.setDate(d.getDate()-7);const since=isoDay(d);
    const[n,add]=await Promise.all([cnt(),phPage(0,since)]);
    if(add.length<1000){const rows=[...old.rows.filter(r=>r[1]<since),...add].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:a[1]<b[1]?-1:1);
      if(rows.length===n){Store.set('hist',{...old,rows});return rows}}}
  const n=await cnt(),pages=await Promise.all(Array.from({length:Math.max(1,Math.ceil(n/1000))},(_,i)=>phPage(i*1000)));
  const rows=pages.flat();Store.set('hist',{user:userId,full:Date.now(),rows});return rows}
function useData(d){accounts=d.accounts;secs=Object.fromEntries(d.secs.map(s=>[s.isin,s]));txs=d.txs;rules=groupRules(d.rules);rsu=d.rsu||[];clearCalc()}
async function boot(){
  $('newAccType').innerHTML=Object.entries(ACC_TYPES).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');
  // Vis den lokale kopi først, og hent derefter det nye
  const[d,h]=await Promise.all([Store.get('data'),Store.get('hist')]);
  if(d&&h&&d.user===userId&&h.user===userId&&booted){useData(d);hist=groupHist(h.rows);buildPeriod();setStatus(true);route()}
  await reload();
}
let lastLoad=0;
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&booted&&Date.now()-lastLoad>10*60*1000)reload()});
function setStatus(old){
  const lastPx=Object.values(secs).filter(x=>x.price_source==='yahoo'&&x.updated_at).map(x=>Date.parse(x.updated_at)).reduce((m,v)=>Math.max(m,v),0);
  $('status').textContent=`${txs.length} transaktioner · ${accounts.length} konti`+(lastPx?` · kurser fra ${new Date(lastPx).toLocaleString('da-DK',{weekday:'short',hour:'2-digit',minute:'2-digit'})}`:'')+(old?' · opdaterer …':'')}
const opt=p=>p.catch(e=>{console.warn(e);return null}); // tabeller, der ikke må stoppe resten
let loading=null;
function reload(force){return loading||(loading=load(force).finally(()=>{loading=null}))}
async function load(force){
  const uid=userId,had=txs.length;
  try{
    if(!had)$('status').textContent='Henter data…';
    const[a,s,t,r,h,rs]=await Promise.all([fetchAll('aktie_accounts','created_at'),fetchAll('aktie_securities','isin'),fetchAll('aktie_transactions','booking_date,nordnet_id'),
      opt(fetchAll('aktie_rules','key')),loadHist(force),opt(fetchAll('aktie_rsu','vest_date')),opt(loadState())]);
    if(uid!==userId)return;
    const d={user:uid,accounts:a,secs:s,txs:t,rules:r||Object.values(rules).flat(),rsu:rs||rsu};
    useData(d);hist=groupHist(h);clearCalc();Store.set('data',d);lastLoad=Date.now();setStatus();buildPeriod();
  }catch(e){console.error(e);$('status').textContent=(had?'Viser gemte tal. ':'')+'Kunne ikke hente data: '+e.message}
  /* Skriver du i et felt lige nu, tegnes siden ikke om under dig */
  const f=document.activeElement;if(f&&/INPUT|SELECT|TEXTAREA/.test(f.tagName)&&f.closest('.panel'))f.addEventListener('blur',()=>setTimeout(route2,0),{once:true});else route2();
}
const route2=()=>{if(!routed)return route();if(detail)$('crumb').textContent=(detail.kind==='acc'?'Konti / '+accName(detail.id):'Beholdning / '+nm(detail.id,detail.id));renderAll()};
/* ---------- Fælles plan: gemmes i databasen (aktie_state), så begge voksne og alle enheder ser det samme ---------- */
async function loadState(){
  const{data,error}=await sb.from('aktie_state').select('key,value');if(error)throw error;
  const db=Object.fromEntries(data.map(r=>[r.key,r.value]));
  // Første gang: løft det, der kun lå på denne enhed, op i databasen
  Object.keys(PS).forEach(k=>{if(k!=='wi'&&!(k in db))pushState(k)});
  Object.entries(db).forEach(([k,v])=>{if(k==='ai'){if(!aiNow||v.at>(aiNow.at||'')){aiNow=v;setAI(v)}}else if(!dirty.has(k))PS[k]=v});
  try{localStorage.setItem('aktier.plan',JSON.stringify(PS))}catch{}}
const dirty=new Set();
async function pushState(k){dirty.add(k);const v=PS[k]===undefined?null:PS[k];
  const{error}=await sb.from('aktie_state').upsert({key:k,value:v,updated_at:new Date().toISOString()});
  dirty.delete(k);if(error)console.warn('plan',error)}


function buildPeriod(){
  const ys=[...new Set(txs.map(t=>(t.booking_date||'').slice(0,4)).filter(Boolean))].sort().reverse();
  const cur=new Date().getFullYear();
  const opts=[['all','Hele perioden'],['today','I dag'],['1w','1 uge'],['1m','1 måned'],['3m','3 måneder'],['6m','6 måneder'],['12m','1 år'],['3y','3 år'],['ytd','I år'],...ys.map(y=>['y'+y,y]),['custom','Valgfri periode …']];
  const sel=$('period'),prev=sel.value||localStorage.getItem('aktier.period')||'all';
  sel.innerHTML=opts.map(([v,l])=>`<option value="${v}">${l}</option>`).join('');
  sel.value=opts.some(o=>o[0]===prev)?prev:'all';applyPeriod(false)}
function applyPeriod(render=true){
  const v=$('period').value,now=new Date(),iso=isoDay,yr=now.getFullYear();
  $('pFrom').style.display=$('pTo').style.display=v==='custom'?'':'none';
  if(v==='all')period={from:null,to:null,label:'Hele perioden'};
  else if(v==='ytd')period={from:yr+'-01-01',to:null,label:'I år'};
  else if(v==='today')period={from:iso(now),to:null,label:'I dag',short:true};
  else if(v==='1w'){const d=new Date(now);d.setDate(d.getDate()-7);period={from:iso(d),to:null,label:'1 uge',short:true}}
  else if(v==='1m'){const d=new Date(now);d.setMonth(d.getMonth()-1);period={from:iso(d),to:null,label:'1 måned',short:true}}
  else if(v==='3m'){const d=new Date(now);d.setMonth(d.getMonth()-3);period={from:iso(d),to:null,label:'3 måneder',short:true}}
  else if(v==='6m'){const d=new Date(now);d.setMonth(d.getMonth()-6);period={from:iso(d),to:null,label:'6 måneder',short:true}}
  else if(v==='12m'){const d=new Date(now);d.setFullYear(yr-1);period={from:iso(d),to:null,label:'1 år',short:true}}
  else if(v==='3y'){const d=new Date(now);d.setFullYear(yr-3);period={from:iso(d),to:null,label:'3 år',short:true}}
  else if(v==='custom')period={from:$('pFrom').value||null,to:$('pTo').value||null,label:`${$('pFrom').value||'start'} – ${$('pTo').value||'nu'}`};
  else period={from:v.slice(1)+'-01-01',to:v.slice(1)+'-12-31',label:v.slice(1)};
  try{localStorage.setItem('aktier.period',v)}catch{}
  clearCalc();
  if(render)renderAll()}
['period','pFrom','pTo'].forEach(i=>$(i).addEventListener('change',()=>applyPeriod()));
/* ---------- Visning ---------- */
let rsu=[];
const cv=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function chartTheme(){Chart.defaults.color=cv('--muted');Chart.defaults.font.family='Inter,sans-serif';Chart.defaults.borderColor=cv('--line')}chartTheme();
function chart(id,type,labels,data,opts={}){
  if(charts[id])charts[id].destroy();
  const ctx=$(id).getContext('2d');
  chartTheme();const ac=cv('--accent');const colors=[ac,'#f5b942','#5b9dff','#9be7cf','#0f8f6a','#ff8a5b','#b58cff','#6b778f','#ff6b9a'];
  // Ejere vises i familiens faste farver (de samme som på dashboardet); alle andre får farver efter rækkefølge
  const FAMILY={Rune:'#90d083','Lærke':'#f48fae',Filippa:'#c79df0',William:'#86b9f6'};
  let bg=labels.map((l,i)=>FAMILY[l]||colors[i%colors.length]),extra={};
  if(type==='bar'){const g=ctx.createLinearGradient(0,0,0,270);g.addColorStop(0,ac);g.addColorStop(1,'color-mix(in srgb,'+ac+' 45%,#000)');bg=g;extra={borderRadius:12,borderSkipped:false,maxBarThickness:46}}
  else extra={borderWidth:0,hoverOffset:6};
  charts[id]=new Chart($(id),{type,data:{labels,datasets:[{data,backgroundColor:bg,...extra}]},
    options:{maintainAspectRatio:false,cutout:type==='doughnut'?'68%':undefined,plugins:{legend:{display:type==='doughnut',position:'bottom',labels:{usePointStyle:true,boxWidth:8,padding:16}}},
      scales:type==='bar'?{y:{border:{display:false},ticks:{callback:v=>fmt(v)}},x:{grid:{display:false}}}:{},...opts}})}
/* Kun den åbne fane tegnes */
function renderAll(){
  if(!$('app')||$('app').style.display==='none')return;
  const f={overblik:renderOverblik,beholdning:renderHold,fordeling:renderFordeling,konti:()=>renderKonti(compute()),vp:()=>renderVP(compute()),detail:renderDetail,plan:renderPlan,handling:renderHandling,rsu:renderRsu,
    skat:()=>{const y=new Date().getFullYear();$('taxYearH').textContent=y;document.querySelectorAll('[data-rate]').forEach(e=>e.textContent=kr(RV(e.dataset.rate,y)));$('placement').innerHTML=placement(compute().holdings)},setup:()=>renderSetup(compute().holdings),import:renderImportInfo}[tab];
  try{if(f)f()}catch(e){console.error(e)}
  applyRuleText($('p-'+tab))}
const sumAcc=(R,k)=>Object.values(R.acc).reduce((s,a)=>s+(a[k]||0),0);
const sgn=v=>v==null||!isFinite(v)?'–':(Math.round(v*1000)>0?'+':'')+pct(Math.round(v*1000)/1000||0),skr=n=>(Math.round(n)>0?'+':'')+kr(Math.round(n)||0);
const stat=(l,v,k='',s='')=>`<div class="st"><div class="l">${l}</div><div class="v ${k}">${v}</div>${s?`<div class="s">${s}</div>`:''}</div>`;
/* Genveje til de mest brugte perioder. Alle perioder findes stadig i vælgeren øverst. */
const PER_SHORT=[['today','I dag'],['1m','1 md.'],['ytd','I år'],['12m','1 år'],['all','Alt']];
$('perBar').onclick=e=>{const b=e.target.closest('[data-per]');if(b){$('period').value=b.dataset.per;applyPeriod()}};
/* Verdensindekset i samme periode som afkastet. Hele perioden og kalenderår måles måned for måned, de korte dag for dag. */
function indexNow(R,pr){
  if(period.short){const r=pr&&dailyOk()?priceChange(BENCH,period.from):null;return r==null?null:{o:pr.twr,r}}
  const x=indexPath(R.series,BENCH);return x.why?null:x}
function renderOverblik(){
  const R=compute(),{holdings,acc}=R;
  const value=sumAcc(R,'value'),cost=sumAcc(R,'cost'),realized=sumAcc(R,'realized'),div=sumAcc(R,'div'),fees=sumAcc(R,'fees');
  const periodOn=!!(period.from||period.to),pr=periodOn?periodReturn(R.series,R):null;
  const total=periodOn?(pr?pr.gain:realized+div+fees):value-cost+realized+div+fees,unreal=value-cost,day=dayChange(),ix=indexNow(R,pr);
  // «I dag» har sit eget kort, så der vises det samlede afkast ved siden af i stedet for det samme tal to gange
  const F=compute({full:true}),allC=sumAcc(F,'cost'),allT=sumAcc(F,'value')-allC+sumAcc(F,'realized')+sumAcc(F,'div')+sumAcc(F,'fees');
  const hr=new Date().getHours();$('hello').textContent=(hr<5?'Godnat':hr<10?'Godmorgen':hr<17?'Goddag':'Godaften');
  $('perBar').innerHTML=`<div class="seg" role="group" aria-label="Periode">${PER_SHORT.map(([v,l])=>`<button type="button" data-per="${v}" aria-pressed="${$('period').value===v}">${l}</button>`).join('')}</div>`;
  const warn=!Object.keys(hist).length?'Kurshistorik mangler, så kursudviklingen undervurderes. Tryk «Opdater kurser» under Beholdning.':period.short&&!dailyOk()?'Daglige kurser er ikke hentet endnu. Tryk «Opdater kurser» under Beholdning én gang.':'';
  $('ovNote').innerHTML=warn?`<p class="note">${warn}</p>`:'';
  const d=ix&&ix.o-ix.r,since=ix&&ix.labs&&(ix.cut||ix.late||!periodOn)?` siden ${monthTxt(ix.labs[0])}`:'';
  $('heroTop').innerHTML=`<div class="muted">Markedsværdi</div><div class="big">${kr(value)}</div><div class="muted">${new Set(holdings.map(h=>h.isin)).size} papirer på ${accounts.filter(a=>(acc[a.id]||{}).value>0).length} konti</div>`;
  $('kpis').innerHTML=stat('I dag',day?skr(day.gain):'–',day?cls(Math.round(day.gain)):'',day?sgn(day.twr)+' siden sidste lukkekurs':'')
    +(period.label==='I dag'?stat('Samlet afkast',skr(allT),cls(Math.round(allT)),allC?sgn(allT/allC)+' af anskaffelsen':''):stat(periodOn?'Afkast, '+esc(period.label.toLowerCase()):'Samlet afkast',skr(total),cls(Math.round(total)),periodOn?(pr?sgn(pr.twr)+' tidsvægtet':''):cost?sgn(total/cost)+' af anskaffelsen':''))
    +stat('Mod verdensindeks',ix?`${Math.round(d*1000)>0?'+':''}${fmt(Math.round(d*1000)/10||0,1)} point`:'–',ix?cls(Math.round(d*1000)):'',ix?`Jer ${sgn(ix.o)}, indeks ${sgn(ix.r)}${since}`:'Ingen sammenlignelige kurser i perioden');
  $('periodNote').textContent=`Markedsværdi, positioner og anskaffelse er altid, som de ser ud nu. Samlet afkast er kursgevinst, realiseret gevinst og udbytte minus gebyrer og skat. Vælger du en periode, er afkastet ændringen i værdi (papirer og kontanter) minus indbetalinger, og procenten er tidsvægtet, så indbetalinger ikke tæller som afkast. Korte perioder måles på dagskurser fra sidste lukkekurs før perioden, kalenderår måned for måned. Verdensindekset er iShares Core MSCI World (IWDA) i kroner. For hele perioden starter sammenligningen, hvor appen har rigtige kurser for næsten alle papirer.`;
  // De vigtigste punkter fra handlingsplanen
  const rank={bad:0,warn:1},yr=new Date().getFullYear(),done=PS.done||{};
  const all=txs.length?actionItems():[],inYE=renderYearEnd(all);
  const it=all.filter(i=>!inYE.has(i.key)).filter(i=>(i.sev==='bad'||i.sev==='warn')&&!done[yr+':'+i.key]).sort((a,b)=>rank[a.sev]-rank[b.sev]);
  $('attN').textContent=it.length?it.length+(it.length===1?' åben':' åbne'):'alt ok';$('attN').className='chip '+(it.length?'amb':'');
  const open=new Set([...document.querySelectorAll('.att[open]')].map(x=>x.dataset.k));
  $('attention').innerHTML=(it.length?it.slice(0,5).map(i=>`<details class="att" data-k="${esc(i.key)}"${open.has(i.key)?' open':''}><summary><span class="chip ${i.sev==='bad'?'neg':'amb'}">${i.sev==='bad'?'Vigtigt':'Husk'}</span><span>${esc(i.title)}</span></summary><div>${i.body}</div></details>`).join(''):`<p class="muted">Intet ${inYE.size?'andet ':''}haster lige nu.</p>`)
    +`<a class="more" href="#handling">${it.length>5?`Se alle ${it.length} i handlingsplanen`:'Se handlingsplanen'} →</a> &nbsp; <a class="more" href="#skat">Placering af papirer →</a>`;
  // Største positioner: andel af det hele og kursændring i perioden (eller gevinst siden køb)
  const ps=aggSec(holdings).sort((a,b)=>b.value-a.value),live=period.from&&!period.to;
  $('topPos').innerHTML=ps.slice(0,5).map(o=>{const c=live?priceChange(o.isin,period.from):o.cost?o.gain/o.cost:null;
    return`<a class="hr" href="#sec:${esc(o.isin)}" data-open="sec:${esc(o.isin)}"><div class="h1"><b>${esc(o.name)}</b><span>${kr(o.value)}</span></div><div class="wb"><i style="width:${value?o.value/value*100:0}%"></i></div><div class="h1 muted"><span>${pct(value?o.value/value:0)} af porteføljen</span><span class="${c==null?'':cls(Math.round(c*1000))}">${c==null?'ingen kurs':sgn(c)+(live?' '+esc(period.label.toLowerCase()):' siden køb')}</span></div></a>`}).join('')
    +(ps.length?`<a class="more" href="#beholdning">Se alle ${ps.length} papirer →</a>`:'<p class="muted">Ingen beholdning endnu. Importér transaktioner for at komme i gang.</p>');
  renderAccBoard(R,periodOn,ix);
  valChart(R);
  $('factsTitle').textContent=periodOn?'Nøgletal':'Sådan er afkastet sat sammen';
  const fact=(l,v,k='',c='')=>`<div class="fact ${c}"><span>${l}</span><span class="${k}">${v}</span></div>`,p=periodOn?' i perioden':'';
  $('facts').innerHTML=fact('Urealiseret gevinst'+(periodOn?' lige nu':''),skr(unreal)+(cost?` (${sgn(unreal/cost)})`:''),cls(unreal))+fact('Realiseret gevinst'+p,skr(realized),cls(realized))+fact('Udbytter efter skat'+p,skr(div),cls(div))+fact('Gebyrer og skat'+p,skr(fees),cls(fees))
    +(periodOn?'':fact('Samlet afkast',skr(total),cls(total),'sum'))+fact('Anskaffelsessum'+(periodOn?' lige nu':''),kr(cost))+fact('Nettoindskud'+p,kr(sumAcc(R,'deposits')-sumAcc(R,'withdrawals')));
  const ys=Object.keys(F.divByYear).sort();chart('chDiv','bar',ys,ys.map(y=>Math.round(F.divByYear[y])));
  if($('divBox').open)renderDiv();if($('moreCharts').open)renderExtras(R,holdings)}
/* «Inden nytår»: november og december. Returnerer de punkter, boksen viser, så de ikke også står under «Kræver opmærksomhed». */
const dueChip=d=>!d?['mut','Ukendt frist']:d.past?['mut','For sent']:d.days===0?['neg','I dag']:d.days===1?['neg','I morgen']:[d.days<=7?'amb':'mut',`${d.days} dage`];
function renderYearEnd(all){
  const now=new Date(),yr=now.getFullYear(),box=$('yeBox'),its=all.filter(i=>i.due);
  box.hidden=now.getMonth()<10||!all.length;if(box.hidden)return new Set();
  const done=PS.done||{},isDone=i=>!!done[yr+':'+i.key],open=new Set([...box.querySelectorAll('.att[open]')].map(x=>x.dataset.k));
  const left=its.filter(i=>!isDone(i)&&!(deadline(i.due)||{}).past).length;
  $('yeN').textContent=left?left+' at nå':'intet at nå';$('yeN').className='chip '+(left?'amb':'');
  const none=[['ald','Ingen plads tilbage på aldersopsparingerne i år.'],['salg','Ingen tab at modregne i årets gevinst lige nu.']].filter(([k])=>!its.some(i=>i.due===k));
  const last=txs.reduce((m,t)=>(t.booking_date||'')>m?t.booking_date:m,'');
  $('yeOut').innerHTML=its.sort((a,b)=>isDone(a)-isDone(b)).map(i=>{const d=deadline(i.due),[c,l]=isDone(i)?['','Klaret']:dueChip(d);
    return`<details class="att${isDone(i)?' done':''}" data-k="${esc(i.key)}"${open.has(i.key)?' open':''}><summary><span class="chip ${c}">${l}</span><span>${esc(d&&d.past?i.title.replace('kan stadig indbetales','blev ikke brugt').replace('kan modregnes','blev ikke modregnet'):i.title)}<small>${d?(d.past?'Fristen var ':i.due==='ald'?'På kontoen senest ':'Sælg senest ')+dueDay(d):`Fristen for ${yr} er ikke slået op`}</small></span></summary><div>${i.body}${i.why?`<p>${i.why}</p>`:''}<button type="button" class="secondary" data-yedone="${esc(yr+':'+i.key)}">${isDone(i)?'Fortryd klaret':'Markér som klaret'}</button></div></details>`}).join('')
    +none.map(x=>`<p class="muted">${x[1]}</p>`).join('')
    +`<p class="muted">Bygger på transaktioner til og med ${new Date(last+'T12:00:00').toLocaleDateString('da-DK',{day:'numeric',month:'long'})}. Har du indbetalt eller solgt siden, så importér først.</p>`;
  return new Set(its.map(i=>i.key))}
$('yeOut').onclick=e=>{const b=e.target.closest('[data-yedone]');if(!b)return;PS.done=PS.done||{};PS.done[b.dataset.yedone]=!PS.done[b.dataset.yedone];savePS('done');renderOverblik()};
/* Én linje pr. konto: søjlen er afkastet i procent fra nul, stregen er verdensindekset, kurven er optjent afkast i kroner */
function renderAccBoard(R,periodOn,ix){
  const L=accounts.map(a=>{const x=R.acc[a.id]||{},S=compute({acc:a.id}),v=x.value||0,c=x.cost||0,pr=periodOn?periodReturn(S.series,S):null;
    const g=periodOn?(pr?pr.gain:null):v-c+(x.realized||0)+(x.div||0)+(x.fees||0),has=v>0;
    return{a,v,c,g,ret:!has?null:periodOn?(pr?pr.twr:null):c?g/c:null,P:(period.short?dailySeries(S,period.from):S.series.filter(s=>inMonth(s.m)).map(s=>({gain:s.value+s.cash-s.flow}))).map(e=>({v:e.gain}))}}).sort((p,q)=>q.v-p.v);
  if(!L.length){$('accBoard').innerHTML='<p class="muted">Ingen konti endnu. Tilføj dem under «Konti &amp; værdipapirer», og importér transaktioner.</p>';$('accNote').textContent='';return}
  // Hele perioden måles mod anskaffelsen, og det kan ikke sammenlignes med indekset
  const I=periodOn&&ix?ix.r:null,vals=[...L.map(x=>x.ret||0),I||0,0],lo=Math.min(...vals),hi=Math.max(...vals),span=hi-lo||.01,X=v=>(v-lo)/span*100,mark=I==null?'':`<i class="ix" style="left:${X(I)}%"></i>`;
  $('accBoard').innerHTML=L.map((x,n)=>`<a class="lr${x.v>0?'':' off'}" href="#acc:${esc(x.a.id)}" data-open="acc:${esc(x.a.id)}"><span class="rk">${n+1}</span><span class="nm"><b>${esc(x.a.name)}</b></span><span class="bar">${x.ret==null?'':`<i class="${x.ret<0?'dn':'up'}" style="left:${Math.min(X(0),X(x.ret))}%;width:max(3px,${Math.abs(X(x.ret)-X(0))}%)"></i>${mark}`}</span>${x.v>0&&spark(x.P,x.g)||'<span class="spark"></span>'}<span class="rt"><b>${kr(x.v)}</b><small class="${x.g==null?'':cls(Math.round(x.g))}">${x.g==null||(!x.v&&!Math.round(x.g))?'':skr(x.g)+(x.ret==null?'':` (${sgn(x.ret)})`)}</small></span><span class="mt">${ACC_TYPES[x.a.account_type]}${x.c?` · købt for ${kr(x.c)}`:x.v>0?'':' · ingen beholdning'}</span></a>`).join('');
  $('accNote').textContent=(periodOn?`Afkast ${period.label.toLowerCase()}.`:'Afkast siden start i forhold til anskaffelsen.')+(I==null?'':` Den lodrette streg er verdensindekset (${sgn(I)}).`)+' Tryk på en konto for at se den.'}
$('divBox').ontoggle=()=>{if($('divBox').open&&booted){renderDiv();applyRuleText($('divOut'))}};
$('moreCharts').ontoggle=()=>{if($('moreCharts').open&&booted){const R=compute();renderExtras(R,R.holdings)}};
document.addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(b)go(b.dataset.go)});
/* Beholdning: ét papir pr. linje; ligger det på flere konti, kan linjen foldes ud */
const openSec=new Set();
function renderHold(){
  const R=compute(),hs=R.holdings,tv=hs.reduce((s,h)=>s+h.value,0)||1,g=aggSec(hs).sort((a,b)=>b.value-a.value);
  if(!g.length){$('holdTable').innerHTML='<p class="muted">Ingen beholdning endnu – importér transaktioner.</p>';$('holdCards').innerHTML='';return}
  const kids=o=>hs.filter(h=>h.isin===o.isin).sort((a,b)=>b.value-a.value);
  const note=h=>h.priceManual?'':h.noPrice?' · ingen kurs, vist til anskaffelsessum':' · kurs fra sidste handel';
  $('holdTable').innerHTML=`<table><tr><th>Værdipapir</th><th>Konto</th><th class="n">Antal</th><th class="n">Kurs</th><th class="n">Værdi</th><th class="n">Anskaffelse</th><th class="n">Gevinst</th><th class="n">%</th><th class="n">Andel</th></tr>`+g.map(o=>{const k=kids(o),h=k[0],many=k.length>1,on=openSec.has(o.isin);
    const cells=(x,p)=>`<td class="n">${fmt(x.qty,2)}</td><td class="n">${fmt(p,2)}</td><td class="n">${kr(x.value)}</td><td class="n">${kr(x.cost)}</td><td class="n ${cls(x.gain)}">${kr(x.gain)}</td><td class="n ${cls(x.gain)}">${x.cost?pct(x.gain/x.cost):'–'}</td><td class="n">${pct(x.value/tv)}</td>`;
    return`<tr data-open="sec:${esc(o.isin)}" style="cursor:pointer"><td>${esc(o.name)}<div class="muted">${esc(h.ticker)} · ${esc(o.isin)}${note(h)}</div></td><td>${many?`<button type="button" class="secondary sm" data-fold="${esc(o.isin)}" aria-expanded="${on}">${on?'▾':'▸'} ${k.length} konti</button>`:esc(accName(h.account_id))}</td>${cells(o,h.price)}</tr>`
      +(many&&on?k.map(x=>`<tr class="kid"><td></td><td>${esc(accName(x.account_id))}</td>${cells(x,x.price)}</tr>`).join(''):'')}).join('')+'</table>';
  $('holdCards').innerHTML=g.map(o=>{const k=kids(o);return`<div class="hc" data-open="sec:${esc(o.isin)}"><div class="hc1"><b>${esc(o.name)}</b><b class="num">${kr(o.value)}</b></div><div class="hc2"><span class="muted">${fmt(o.qty,2)} stk. · ${pct(o.value/tv)}</span><span class="num ${cls(o.gain)}">${o.gain>0?'+':''}${kr(o.gain)}${o.cost?' ('+pct(o.gain/o.cost)+')':''}</span></div>${k.map(x=>`<div class="hc2 muted"><span>${esc(accName(x.account_id))}</span>${k.length>1?`<span class="num">${kr(x.value)}</span>`:''}</div>`).join('')}</div>`}).join('')}
document.addEventListener('click',e=>{const b=e.target.closest('[data-fold]');if(!b)return;const i=b.dataset.fold;openSec.has(i)?openSec.delete(i):openSec.add(i);renderHold()});
function renderFordeling(){
  const holdings=compute().holdings,value=holdings.reduce((s,h)=>s+h.value,0);
  const by=f=>{const m={};holdings.forEach(h=>{const k=f(h)||'Ukendt';m[k]=(m[k]||0)+h.value});return m};
  const k=by(h=>KINDS[h.sec.kind]||'Ukendt'),r=by(h=>h.sec.region);
  chart('chKind','doughnut',Object.keys(k),Object.values(k));chart('chReg','doughnut',Object.keys(r),Object.values(r));
  $('tips').innerHTML=tips(holdings,value);renderFordelingExtras(holdings)}
function renderImportInfo(){
  const last=accounts.map(a=>{const l=txs.filter(t=>t.account_id===a.id);return{a,d:l.reduce((m,t)=>t.booking_date>m?t.booking_date:m,''),n:l.length}});
  const imp=txs.reduce((m,t)=>t.created_at>m?t.created_at:m,'');
  $('importInfo').innerHTML=(imp?`<p class="muted">Sidst importeret ${new Date(imp).toLocaleDateString('da-DK',{day:'numeric',month:'long',year:'numeric'})}.</p>`:'')+`<table><tr><th>Konto</th><th class="n">Transaktioner</th><th class="n">Nyeste</th></tr>${last.map(x=>`<tr><td>${esc(x.a.name)}</td><td class="n">${x.n}</td><td class="n">${x.d||'–'}</td></tr>`).join('')}</table>`}

function tips(h,total){
  if(!h.length)return'<p class="muted">Importér transaktioner for at få tips.</p>';
  const out=[];const T=(c,t,b,w)=>out.push(`<div class="tip ${c}"><div><b>${t}</b>${b}${w?`<details><summary>Hvorfor, og hvad er fordelen?</summary><div>${w}</div></details>`:''}</div></div>`);
  const sharePos=h.map(x=>({n:x.name,s:x.value/total})).sort((a,b)=>b.s-a.s);
  const big=sharePos.filter(x=>x.s>.1&&!(secs[h.find(y=>y.name===x.n)?.isin]||{}).kind?.match(/etf|fond/));
  big.forEach(x=>T('warn','Stor enkeltposition: '+esc(x.n),`Udgør ${pct(x.s)} af porteføljen. Tommelfinger: en enkelt aktie bør sjældent fylde mere end 5–10 %.`,`Hvis ${esc(x.n)} falder 50 %, mister porteføljen ca. ${pct(x.s*0.5)}, og det kan tage lang tid at hente ind. Spredning fjerner selskabsrisiko, som du ikke får kompenseret for med højere forventet afkast. Fordelen ved at skære ned er lavere udsving, ikke nødvendigvis mere afkast. Skattepligtig gevinst ved salg skal med i overvejelsen.`));
  const etfShare=h.filter(x=>x.sec.kind==='etf').reduce((s,x)=>s+x.value,0)/total;
  if(etfShare<.5)T('','Overvej bredere kerne',`Kun ${pct(etfShare)} ligger i ETF'er. Mange bruger en bred global ETF som kerne (fx 60–80 %) og enkeltaktier som satellit.`,'En bred ETF ejer tusindvis af selskaber for en lav årlig omkostning, og de fleste aktive investorer slår den ikke over tid efter omkostninger. Fordelen ved en kerne er lavere risiko og færre beslutninger. Satellitten er der, hvor du kan have holdninger, uden at det afgør hele porteføljen.');
  const regs=Object.entries(h.reduce((m,x)=>{const k=x.sec.region||'Ukendt';m[k]=(m[k]||0)+x.value;return m},{}));
  regs.forEach(([k,v])=>{if(k==='Danmark'&&v/total>.2)T('warn','Høj danmarksandel',`${pct(v/total)} er i Danmark (≈1 % af verdensmarkedet). Det giver koncentrationsrisiko.`,'Din løn, bolig og pension er allerede knyttet til dansk økonomi. Ligger store dele af aktierne også i Danmark, rammes alt ved den samme krise (hjemmebias). Global spredning er en gratis måde at mindske den risiko på.');
    if(k==='Ukendt'&&v/total>.3)T('','Mangler region',`${pct(v/total)} har ingen region. Udfyld under «Konti &amp; værdipapirer» for bedre fordeling.`)});
  if(h.length<10&&etfShare<.5)T('warn','Få positioner',`Du har ${h.length} positioner. Spredning på mange selskaber/lande reducerer enkeltrisiko.`);
  const fx=h.filter(x=>x.sec.ter>0.7);fx.forEach(x=>T('','Høj omkostning: '+esc(x.name),`ÅOP/TER ${x.sec.ter} %. Sammenlign med billigere alternativer.`,`Omkostningen trækkes hvert år, uanset afkastet. På ${kr(x.value)} er ${x.sec.ter} % ca. ${kr(x.value*x.sec.ter/100)} om året. En bred indeks-ETF koster ofte 0,1–0,25 %, så forskellen kan være flere hundrede kroner om året og vokser med beløbet. Højere omkostning kan være rimelig ved en smal niche, men tjek, om du får noget for den.`));
  if(!out.length)T('ok','Ingen oplagte problemer','Fordelingen ser rimelig ud ud fra de oplysninger der er registreret.');
  return out.join('')}

/* ---------- Plan: skat, fremskrivning, rebalancering, indeks ---------- */
const BENCH='IE00B4L5Y983';
let PS={};try{PS=JSON.parse(localStorage.getItem('aktier.plan')||'{}')}catch{}
const savePS=(...keys)=>{try{localStorage.setItem('aktier.plan',JSON.stringify(PS))}catch{}keys.forEach(pushState)};
const PD=(k,d)=>PS[k]!=null&&PS[k]!==''?+PS[k]:d;
const N0=v=>Math.round(v);
const planNote=t=>`<p class="muted">${t}</p>`;
const TAXWARN='Estimat, ikke en skatteberegning. Det bygger på de importerede transaktioner, kurser og satser fra «Regler» på fanen Konti. Din rigtige skat afhænger af hele din indkomst, fradrag, fremførte tab og hvordan Nordnet indberetter. Tjek årsopgørelsen på skat.dk.';
/* 1. Skatteestimat */
/* Fra januar til april er det sidste års tal, der skal bruges til årsopgørelsen */
let taxYear=null;
const taxYears=()=>{const n=new Date().getFullYear(),f=+((txs[0]||{}).booking_date||n+'').slice(0,4);return Array.from({length:n-f+1},(_,i)=>n-i)};
function renderTax(){
  const now=new Date(),ys=taxYears();if(!ys.includes(taxYear))taxYear=now.getMonth()<4&&ys.length>1?ys[1]:ys[0];
  const yr=taxYear,L=taxEstimate(yr),tot=L.reduce((s,o)=>s+o.total,0),ry=(RR('aktie_progression',yr)||{}).year,rv=k=>RV(k,yr);
  const rows=L.map(o=>`<tr><td><b>${esc(o.name)}</b>${o.child?' <span class="chip mut">barn</span>':''}</td><td class="n">${kr(o.akt)}</td><td class="n">${kr(o.taxAkt)}</td><td class="n">${kr(o.kap)}</td><td class="n">${kr(o.taxKap)}</td><td class="n">${kr(o.ask)}</td><td class="n">${kr(o.taxAsk)}</td><td class="n">${kr(o.pal)}</td><td class="n">${kr(o.taxPal)}</td><td class="n"><b>${kr(o.total)}</b></td></tr>`).join('');
  const det=L.map(o=>o.det.length?`<details><summary>${esc(o.name)}: hvad indgår</summary><div class="scroll"><table><tr><th>Post</th><th>Hvorfor</th><th class="n">Beløb</th></tr>${o.det.sort((a,b)=>Math.abs(b[2])-Math.abs(a[2])).map(d=>`<tr><td>${esc(d[0])}</td><td style="white-space:normal">${esc(d[1])}</td><td class="n ${cls(d[2])}">${kr(d[2])}</td></tr>`).join('')}</table></div></details>`:'').join('');
  $('planTax').innerHTML=`<div class="row" style="justify-content:space-between;margin-top:0"><h2 style="margin:0">Skatteestimat for ${yr} (pr. person)</h2><label class="muted">År <select id="taxYear">${ys.map(y=>`<option${y===yr?' selected':''}>${y}</option>`).join('')}</select></label></div><p class="sub">Samlet estimeret skat: <b>${kr(tot)}</b> Lagerskat og skat ved realisation, ${yr===now.getFullYear()?'ud fra årets afkast indtil nu':'ud fra hele året'}.</p>${ry&&ry!==yr?`<div class="tip warn"><div><b>Bruger satser fra ${ry}</b>Satserne for ${yr} er ikke gemt i appen, så skatten er mindre sikker. Afkastet er rigtigt.</div></div>`:''}
  <div class="scroll"><table><tr><th>Person</th><th class="n">Aktieindkomst</th><th class="n">Skat</th><th class="n">Kapitalindkomst</th><th class="n">Skat</th><th class="n">ASK-afkast</th><th class="n">Skat</th><th class="n">Pensionsafkast</th><th class="n">PAL</th><th class="n">Skat i alt</th></tr>${rows}</table></div>
  <div class="row"><label class="fld muted"><span>Antaget sats på kapitalindkomst %</span><input type="number" step="1" style="width:5rem!important;min-width:0" data-ps="kapRate" value="${PD('kapRate',37)}"></label></div>
  ${det}${planNote('Antagelser: aktieindkomst '+rv('aktie_sats_lav')+'/'+rv('aktie_sats_hoj')+' % med grænse '+fmt(rv('aktie_progression'))+' kr. pr. person (ægtefæller kan dele grænsen, det er ikke med); aktiesparekonto '+pc(rv('ask_sats'))+' %; pension '+pc(rv('pal_sats'))+' %. Aktier beskattes først ved salg og udbytte, ETF\'er løbende. Børns personfradrag ('+fmt(rv('personfradrag'))+' kr.) bruges først mod kapitalindkomst. Negativt resultat giver 0 i skat her, men kan i virkeligheden fremføres. Kapitalindkomstsatsen er en antagelse, fordi den afhænger af din samlede indkomst. Gaver fra forældre kan flytte beskatningen af udbytte og renter til forældrene. '+TAXWARN)}`}
/* 2. Fremskrivning */
function projAccounts(){return accounts.filter(a=>!a.name.startsWith('__')).map(a=>{const R=compute({acc:a.id}),x=R.acc[a.id]||{};
  const defDep=a.child&&a.account_type==='frie_midler'?300:0;
  const defTax=a.account_type==='aktiesparekonto'?RV('ask_sats'):(a.account_type==='aldersopsparing'||a.account_type==='ratepension')?RV('pal_sats'):a.child?0:RV('aktie_sats_lav');
  const dep=PS.dep&&PS.dep[a.id]!=null&&PS.dep[a.id]!==''?+PS.dep[a.id]:defDep,tax=PS.tax&&PS.tax[a.id]!=null&&PS.tax[a.id]!==''?+PS.tax[a.id]:defTax;
  return{a,v0:x.value||0,dep,tax}})}
function simulate(list,rate,H){const rm=Math.pow(1+rate/100,1/12)-1;const yearsTot=[0],dep=[0];let vs=list.map(l=>l.v0),paid=0;const reached=[];
  for(let m=1;m<=H*12;m++){vs=vs.map((v,i)=>v*(1+rm*(1-list[i].tax/100))+list[i].dep);paid+=list.reduce((s,l)=>s+l.dep,0);
    if(m%12===0){yearsTot.push(vs.reduce((s,v)=>s+v,0));dep.push(paid)}}
  return{tot:yearsTot,dep}}
function renderProj(){
  const H=Math.max(1,Math.min(40,PD('hor',10))),inf=PD('inf',2),rates=[PD('rLow',2),PD('rBase',5),PD('rHigh',8)],goal=PD('goal',1000000);
  const list=projAccounts(),sims=rates.map(r=>simulate(list,r,H));
  const start=list.reduce((s,l)=>s+l.v0,0),year0=new Date().getFullYear();
  const reach=sims.map(s=>{const i=s.tot.findIndex(v=>v>=goal);return i<0?'ikke nået inden for '+H+' år':(i===0?'allerede nået':'efter '+i+' år ('+(year0+i)+')')});
  const mDep=list.reduce((s,l)=>s+l.dep,0);
  const warn=list.filter(l=>l.a.account_type==='aktiesparekonto'&&l.dep>0).map(l=>{const li=loftInfo(l.a);return li&&l.dep*12*H>li.rem?`<div class="tip warn"><div><b>${esc(l.a.name)}: indbetalingerne når loftet</b>${kr(l.dep)} om måneden i ${H} år er ${kr(l.dep*12*H)}, men der er kun ca. ${kr(Math.max(0,li.rem))} plads tilbage under loftet (${esc(String(li.year))}-regler). Resten skal placeres et andet sted.</div></div>`:''}).join('');
  $('planProj').innerHTML=`<h2>Mål og plan: fremskrivning</h2><p class="sub">Startværdi ${kr(start)} · faste indbetalinger ${kr(mDep)} om måneden i alt.</p>
  <div class="row"><label class="fld muted"><span>År frem</span><input type="number" min="1" max="40" style="width:5rem!important;min-width:0" data-ps="hor" value="${H}"></label><label class="fld muted"><span>Mål (kr.)</span><input type="number" step="10000" style="width:8rem!important;min-width:0" data-ps="goal" value="${goal}"></label><label class="fld muted"><span>Inflation %</span><input type="number" step="0.5" style="width:5rem!important;min-width:0" data-ps="inf" value="${inf}"></label></div>
  <div class="row"><label class="fld muted"><span>Afkast pr. år efter omkostninger, før skat: Forsigtigt</span><input type="number" step="0.5" style="width:5rem!important;min-width:0" data-ps="rLow" value="${rates[0]}"></label><label class="fld muted"><span>Forventet</span><input type="number" step="0.5" style="width:5rem!important;min-width:0" data-ps="rBase" value="${rates[1]}"></label><label class="fld muted"><span>Optimistisk</span><input type="number" step="0.5" style="width:5rem!important;min-width:0" data-ps="rHigh" value="${rates[2]}"></label></div>
  <div class="scroll"><table><tr><th>Konto</th><th class="n">Indbetaling pr. md. (kr.)</th><th class="n">Skat af afkast %</th></tr>${list.map(l=>`<tr><td>${esc(l.a.name)}<div class="muted">Nu ${kr(l.v0)}</div></td><td class="n"><input type="number" step="100" style="width:7rem!important;min-width:0" data-psa="dep" data-id="${l.a.id}" value="${l.dep}"></td><td class="n"><input type="number" step="0.5" style="width:5rem!important;min-width:0" data-psa="tax" data-id="${l.a.id}" value="${l.tax}"></td></tr>`).join('')}</table></div>
  ${warn}
  <div class="cards" style="margin-top:1rem">${['Forsigtigt','Forventet','Optimistisk'].map((n,i)=>kpi(n+' ('+pc(rates[i])+' %)',kr(sims[i].tot[H]),'',`<div class="muted" style="font-size:.8rem;margin-top:.3rem">I dagens kroner: ${kr(sims[i].tot[H]/Math.pow(1+inf/100,H))}<br>Mål: ${reach[i]}</div>`)).join('')}</div>
  <div class="box" style="margin-top:1rem"><div class="chartbox" style="height:300px"><canvas id="chProj"></canvas></div></div>
  <div class="scroll"><table><tr><th>År</th><th class="n">Indbetalt i alt</th><th class="n">Forsigtigt</th><th class="n">Forventet</th><th class="n">Optimistisk</th><th class="n">Forventet, dagens kroner</th></tr>${sims[1].tot.map((_,i)=>i===0?'':`<tr><td>${year0+i}</td><td class="n">${kr(start+sims[1].dep[i])}</td><td class="n">${kr(sims[0].tot[i])}</td><td class="n">${kr(sims[1].tot[i])}</td><td class="n">${kr(sims[2].tot[i])}</td><td class="n">${kr(sims[1].tot[i]/Math.pow(1+inf/100,i))}</td></tr>`).join('')}</table></div>
  ${planNote('Det er en illustration og ikke en forudsigelse. Aktier svinger, og afkastet kan være negativt i længere perioder. Afkastet er et fast gennemsnit uden udsving, og skatten er forenklet som en fast procent af hvert års afkast (børns frie midler er sat til 0 % ud fra, at personfradraget dækker afkastet, og kan ændres). Indbetalinger er fordelt som angivet; børnene har som udgangspunkt 300 kr. om måneden på deres frie midler (kan ændres). Fremskrivningen viser ikke indskudsloftet på aktiesparekonto, medmindre der vises en advarsel.')}`;
  const lab=sims[1].tot.map((_,i)=>String(year0+i));
  cx('chProj','line',lab,[{label:'Forsigtigt',data:sims[0].tot.map(N0)},{label:'Forventet',data:sims[1].tot.map(N0)},{label:'Optimistisk',data:sims[2].tot.map(N0)},{label:'Indbetalt (uden afkast)',data:sims[1].dep.map(v=>N0(start+v)),borderDash:[6,4]},{label:'Mål',data:lab.map(()=>goal),borderDash:[2,4]}])}
/* 3. Rebalancering */
function renderReb(){
  const dim=PS.dim||'region',hs=compute().holdings;let T=hs.reduce((s,h)=>s+h.value,0)||1;
  const cat=h=>dim==='region'?(h.sec.region||'Ukendt'):(KINDS[h.sec.kind]||'Ukendt');
  const cur={};hs.forEach(h=>{
    if(dim==='sector'){if(!h.sec.kind&&!h.sec.sector&&!h.sec.sector_weights)return;const w=h.sec.sector_weights,tw=w&&Object.values(w).reduce((a,b)=>a+(+b||0),0);
      if(tw>0)Object.entries(w).forEach(([k,x])=>{cur[k]=(cur[k]||0)+h.value*(+x)/tw});
      else{const c=h.sec.sector||'Ukendt';cur[c]=(cur[c]||0)+h.value}}
    else{const c=cat(h);cur[c]=(cur[c]||0)+h.value}});
  if(dim==='sector')T=Object.values(cur).reduce((x,y)=>x+y,0)||1;
  PS.tg=PS.tg||{};const tg=PS.tg[dim]=PS.tg[dim]||{};
  const cats=[...new Set([...Object.keys(cur),...Object.keys(tg)])].sort((a,b)=>(cur[b]||0)-(cur[a]||0));
  const tgt=c=>tg[c]!=null&&tg[c]!==''?+tg[c]:null,sumT=cats.reduce((s,c)=>s+(tgt(c)||0),0),hasT=cats.some(c=>tgt(c)!=null);
  const X=PD('newAmt',0);
  const short={},sh=cats.reduce((s,c)=>{const t=tgt(c);const need=t==null?0:Math.max(0,(t/100)*(T+X)-(cur[c]||0));short[c]=need;return s+need},0);
  const rows=cats.map(c=>{const t=tgt(c),v=cur[c]||0,diff=t==null?null:(t/100)*T-v,alloc=sh>0?X*short[c]/sh:0;
    return`<tr><td>${esc(c)}</td><td class="n">${kr(v)}</td><td class="n">${pct(v/T)}</td><td class="n"><input type="number" step="1" style="width:5rem!important;min-width:0" data-psg="${esc(c)}" value="${t==null?'':t}"> %</td><td class="n ${diff==null?'':cls(diff)}">${diff==null?'–':(diff>=0?'Køb ':'Sælg ')+kr(Math.abs(diff))}</td><td class="n">${X>0&&sh>0?kr(alloc):'–'}</td></tr>`}).join('');
  $('planReb').innerHTML=`<h2>Rebalancering mod målfordeling</h2>
  <div class="row"><label class="fld muted"><span>Fordel efter</span><select data-psd="dim"><option value="region"${dim==='region'?' selected':''}>Region</option><option value="sector"${dim==='sector'?' selected':''}>Sektor</option><option value="type"${dim==='type'?' selected':''}>Aktie / ETF / fond</option></select></label><label class="fld muted"><span>Nyt beløb at investere (kr.)</span><input type="number" step="1000" style="width:8rem!important;min-width:0" data-ps="newAmt" value="${X}"></label><button class="secondary" id="rebReset">Sæt mål = nuværende</button></div>
  <div class="scroll"><table><tr><th>${dim==='region'?'Region':dim==='sector'?'Sektor':'Type'}</th><th class="n">Nu</th><th class="n">Nu %</th><th class="n">Mål %</th><th class="n">Hvad skal til for at ramme målet</th><th class="n">Fordeling af nyt beløb (kun køb)</th></tr>${rows}</table></div>
  ${hasT&&Math.abs(sumT-100)>0.5?`<div class="tip warn"><div><b>Målene giver ${fmt(sumT,1)} %</b>De bør give 100 %, ellers er forslagene ikke retvisende.</div></div>`:''}
  ${(cur['Ukendt']||0)/T>.05?`<div class="tip"><div><b>${pct((cur['Ukendt']||0)/T)} har ukendt ${dim==='region'?'region':dim==='sector'?'sektor':'type'}</b>Udfyld det under «Konti &amp; værdipapirer», så fordelingen bliver rigtig.</div></div>`:''}
  ${dim==='sector'?planNote('Sektorer følger GICS (på dansk). Enkeltaktier har én sektor. ETF\'er og fonde med bred spredning er fordelt efter fondens ca. sektorvægte (kilde «estimat», ikke tal fra udbyderen, så tjek dem hos fonden); tematiske ETF\'er (fx halvleder eller forsvar) tæller som én sektor. Ret eller tilføj sektor under «Konti &amp; værdipapirer».'):''}
  ${planNote('Beløbene gælder hele porteføljen på tværs af konti. Sælger du på frie midler, kan det udløse skat på gevinsten; i en aktiesparekonto eller pension er omlægning typisk skattefri, fordi der beskattes af afkastet løbende. Det er ofte billigere at ramme målet med nye penge (sidste kolonne) end ved at sælge. Mål er dine egne valg og ikke et råd om, hvad fordelingen bør være. Tjek handelsomkostninger og kurtage før handel.')}`;
  $('rebReset').onclick=()=>{const old=PS.tg[dim];PS.tg[dim]=Object.fromEntries(cats.filter(c=>cur[c]).map(c=>[c,Math.round(cur[c]/T*1000)/10]));savePS('tg');renderReb();BronimoSheet.saved(()=>{PS.tg[dim]=old;savePS('tg');renderReb()})}}
/* 5. Sammenligning med indeks */
function renderIdx(){
  const x=indexPath(compute().series,BENCH);
  if(x.why){$('planIdx').innerHTML=`<h2>Sammenligning med indeks (MSCI World)</h2><p class="muted">${{hist:'Indeksets kurser er ikke hentet endnu. Tryk «Opdater kurser» under Beholdning (det henter også indekset).',own:'Der er ikke kurser nok i den valgte periode til en ærlig sammenligning.',idx:'Indekset har ingen kurser i den valgte periode. Vælg en senere periode.'}[x.why]}</p>`;return}
  const{labs,own,ref,o,r,cut,late}=x;
  $('planIdx').innerHTML=`<h2>Sammenligning med indeks (MSCI World)</h2><p class="sub">${esc(period.label||'Hele perioden')} (fra ${labs[0]}${cut?', hvor appen har rigtige kurser for næsten alle dine papirer':late?', hvor indeksets kurser starter':''}): dit afkast mod verdensindekset, tidsvægtet så indbetalinger ikke påvirker tallet.</p>
  <div class="cards">${kpi('Dit afkast',pct(o),cls(o))}${kpi('MSCI World',pct(r),cls(r))}${kpi('Forskel',(o-r>=0?'+':'')+fmt((o-r)*100,1)+' procentpoint',cls(o-r))}</div>
  <div class="box" style="margin-top:1rem"><div class="chartbox" style="height:280px"><canvas id="chIdx"></canvas></div></div>
  ${planNote('Indekset er tilnærmet med iShares Core MSCI World (IWDA, akkumulerende), omregnet til kroner, så valutaudsving er med. Dit afkast er målt på hele porteføljen på tværs af konti, før eventuel skat, og er mere koncentreret end verdensindekset (fx tech og enkeltaktier), så en forskel afspejler både dine valg og risiko. Historisk afkast siger intet sikkert om fremtiden. Periodens start styres af periodevælgeren øverst.')}`;
  cx('chIdx','line',labs,[{label:'Din portefølje',data:own},{label:'MSCI World (IWDA)',data:ref,borderDash:[6,4]}],{plugins:{legend:{position:'bottom',labels:{usePointStyle:true,boxWidth:8}},tooltip:{callbacks:{label:c=>c.dataset.label+': '+fmt(c.parsed.y,1)+' (start = 100)'}}}})}
function renderPlan(){if(!$('p-plan')||!$('p-plan').classList.contains('active'))return;
  const safe=(f,id)=>{try{f()}catch(e){console.error(e);$(id).innerHTML='<p class="muted">Kunne ikke beregne: '+esc(e.message||e)+'</p>'}};
  safe(renderTax,'planTax');safe(renderProj,'planProj');safe(renderReb,'planReb');safe(renderIdx,'planIdx')}
document.addEventListener('change',e=>{const t=e.target;let hit=false;
  if(t.dataset.ps){PS[t.dataset.ps]=t.value;hit=true}
  else if(t.dataset.psa){PS[t.dataset.psa]=PS[t.dataset.psa]||{};PS[t.dataset.psa][t.dataset.id]=t.value;hit=true}
  else if(t.dataset.psg!=null){const dim=PS.dim||'region';PS.tg=PS.tg||{};PS.tg[dim]=PS.tg[dim]||{};PS.tg[dim][t.dataset.psg]=t.value;hit=true}
  else if(t.dataset.psd){PS[t.dataset.psd]=t.value;hit=true}
  if(hit){savePS(t.dataset.ps||t.dataset.psa||(t.dataset.psg!=null?'tg':t.dataset.psd));renderPlan()}});
document.addEventListener('change',e=>{if(e.target.id==='taxYear'){taxYear=+e.target.value;renderTax();applyRuleText($('planTax'))}});

/* ---------- Handling: årsskifte, omkostninger, hvad nu hvis ---------- */
const median=a=>{const b=a.slice().sort((x,y)=>x-y);return b.length?b[Math.floor(b.length/2)]:0};
const isTrade=t=>{const k=typ(t.tx_type,t.note);return k==='buy'||k==='sell'};
const aktTaxOf=b=>b>0?(RV('aktie_sats_lav')/100)*Math.min(b,RV('aktie_progression'))+(RV('aktie_sats_hoj')/100)*Math.max(0,b-RV('aktie_progression')):0;
const dueDay=d=>new Date(d.day+'T12:00:00').toLocaleDateString('da-DK',{weekday:'long',day:'numeric',month:'long'})+(d.time?' kl. '+d.time.replace(':','.'):'');
const dueSrc=d=>` <a href="${d.src}" target="_blank" rel="noopener">Kilde: ${d.srcName}</a>.`;
const dueText=(kind,yr)=>{const d=deadline(kind);return d?d.text+dueSrc(d):`Fristen for ${yr} er ikke slået op endnu. Tjek den hos Nordnet.`};
function actionItems(){
  const yr=new Date().getFullYear(),L=taxEstimate(yr),hs=compute().holdings,items=[];
  const I=(key,sev,title,body,why,due)=>items.push({key,sev,title,body,why,due});
  const ownerOf=n=>L.find(o=>o.name===n);
  accounts.forEach(a=>{const li=loftInfo(a);if(!li)return;
    if(a.account_type==='aktiesparekonto'){
      if(li.rem<0&&li.net>0)I('ask-over-'+a.id,'bad',`${a.name}: over indskudsloftet`,`Indskud er ca. ${kr(-li.rem)} over loftet på ${kr(li.loft)}. Har du ikke indskudt i år, er det kun kursstigninger, og så er der intet at gøre.`,'Kontoen må gerne vokse over loftet af sig selv, men så kan du ikke indskyde mere. Er der indskudt for meget, medfører det afgift. Tallet er beregnet ud fra kontoens værdi ved årsskiftet og årets importerede indskud, så verificér det hos Nordnet.');
      else if(li.rem>0&&!a.child){const nx=loftNext(a);I('ask-room-'+a.id,'ok',`${a.name}: plads til ${kr(li.rem)} under loftet`,`Afkast på aktiesparekonto beskattes med ${pc(RV('ask_sats'))} % mod ${RV('aktie_sats_lav')}/${RV('aktie_sats_hoj')} % på frie midler. Plads, der ikke bruges, er en mulighed, du ikke udnytter. Pladsen regnes af kontoens værdi ved årsskiftet, så stiger kontoen, er der mindre plads til næste år.${nx?` I ${nx.year} er loftet ${kr(nx.loft)}, og med dagens værdi bliver der ca. ${kr(Math.max(0,nx.rem))} at indskyde for.`:''}`,'Du kan ikke flytte papirer fra frie midler ind på en aktiesparekonto uden at sælge dem (og betale skat af en eventuel gevinst). Ny opsparing kan i stedet gå direkte ind på kontoen.')}}
    else if(a.account_type==='aldersopsparing'&&li.rem>0)I('ald-'+a.id,'warn',`${a.name}: ${kr(li.rem)} kan stadig indbetales i ${yr}`,`Årsloftet er ${kr(li.loft)}${a.near_pension?'':' (højere loft gælder, hvis der er højst 7 år til folkepension; sæt det under «Konti & værdipapirer»)'}. ${dueText('ald',yr)}`,'Ifølge Skat gælder loftet pr. år, og for meget indbetalt giver afgift (20 % ved mere end 7 år til folkepension, 40 % ved højst 7 år). Pension udbetales skattefrit, men pengene er bundet. Beslut ud fra din egen økonomi, ikke kun skatten.','ald')});
  if(RV('ratepension_loft'))I('rate','','Ratepension: tjek dit fradrag',`Fradragsloftet for ratepension er ${kr(RV('ratepension_loft'))} i ${yr} (privat og via arbejdsgiver samlet). Appen kender ikke dine pensionsindbetalinger uden for Nordnet.`,'Indbetalinger til ratepension giver fradrag i personlig indkomst. Tjek, om du har brugt dit fradrag, hos din pensionsudbyder og på skat.dk.');
  /* Tabshøst */
  L.filter(o=>!o.child).forEach(o=>{
    const cand=hs.filter(h=>h.sec.kind==='aktie'&&accType(h.account_id)==='frie_midler'&&(accounts.find(a=>a.id===h.account_id)||{}).owner===o.name&&h.gain<-200&&h.value>1).sort((a,b)=>a.gain-b.gain);
    const loss=-cand.reduce((s,h)=>s+h.gain,0),base=Math.max(0,o.akt);
    if(cand.length&&base>0){const use=Math.min(loss,base),save=aktTaxOf(base)-aktTaxOf(base-use);
      I('tab-'+o.name,'warn',`${o.name}: tab kan modregnes i årets gevinst (op til ca. ${kr(save)} i sparet skat)`,`Du har ca. ${kr(base)} i aktieindkomst i år og urealiserede tab på ca. ${kr(loss)} i aktier på frie midler. Største tab: ${cand.slice(0,4).map(h=>esc(h.name)+' '+kr(h.gain)).join(', ')} ${dueText('salg',yr)}`,'Realiserede tab på aktier kan modregnes i gevinster og udbytte (aktieindkomst), og underskud kan fremføres. Det forudsætter, at du reelt ønsker at sælge. Tjek reglerne for tab og kurtage først, og husk at ETF\'er på lager allerede er beskattet løbende.','salg')}
    else if(cand.length)I('tab2-'+o.name,'','Urealiserede tab, men ingen gevinst at modregne i',`${o.name} har urealiserede tab på ca. ${kr(loss)}, men ingen positiv aktieindkomst i år at modregne i. Et realiseret tab kan dog fremføres til senere år.`,'Underskud i aktieindkomst kan fremføres og modregnes i senere års gevinster (og for ægtefæller i den andens). Det er et skattemæssigt gode, men ikke et mål i sig selv.')});
  /* Odico/konkurs */
  hs.filter(h=>h.sec.kind==='aktie'&&h.noPrice===false&&h.price===0&&h.value===0&&h.cost>0).forEach(h=>I('konkurs-'+h.isin,'warn',`${h.name}: tab i konkursramt aktie`,`Anskaffelsessum ${kr(h.cost)} står uden værdi. Tabet kan typisk først fradrages, når aktien er afnoteret eller konkursboet afsluttet, og fradraget er et tab på aktier, som kun kan bruges mod aktieindkomst.`,'Reglerne for, hvornår et tab er "realiseret" ved konkurs, er særlige. Spørg Nordnet eller Skat, før du regner med fradraget i år.'));
  /* Progressionsgrænse */
  L.filter(o=>!o.child).forEach(o=>{const base=Math.max(0,o.akt),prog=RV('aktie_progression');
    if(base>0)I('prog-'+o.name,'',o.name+': aktieindkomst i år ca. '+kr(base),base<prog?`Du ligger under grænsen på ${kr(prog)} for den højere sats. Gevinster op til ca. ${kr(prog-base)} mere beskattes stadig med ${RV('aktie_sats_lav')} %.`:`Du er over grænsen på ${kr(prog)}. Yderligere gevinst beskattes med ${RV('aktie_sats_hoj')} %. Tab sparer derfor mest i skat nu.`,'Grænsen er pr. person (ægtefæller kan overføre ubrugt grænse, det kender appen ikke). Estimatet bygger på tallene under «Skatteestimat».')});
  /* Børn */
  L.filter(o=>o.child).forEach(o=>{const fr=RV('personfradrag'),left=fr-o.fradragBrugt;
    I('barn-'+o.name,left>1?'ok':'',`${o.name}: personfradrag ${left>1?'ikke brugt op':'brugt'}`,left>1?`Estimeret kapitalindkomst i år er ca. ${kr(Math.max(0,o.kap))} mod et fradrag på ${kr(fr)}. Der er ca. ${kr(left)} tilbage, som kan dække kapitalindkomst skattefrit. Det gælder ikke på aktiesparekonto.`:`Fradraget på ${kr(fr)} er dækket af kapitalindkomsten. Yderligere kapitalindkomst beskattes.`,'Personfradraget kan bruges mod kapitalindkomst (fx lagerbeskattede ETF\'er uden for positivlisten), men kun den del af aktieindkomst, der ligger over progressionsgrænsen. Gaver fra forældre kan ændre, hvem der beskattes af udbytte og renter. Tjek reglerne på skat.dk, og tag barnets øvrige indkomst med.')});
  cashIssues().forEach(i=>I(i.key,i.sev,esc(i.title),esc(i.body)));
  /* Placering og data */
  const bad=(placement(hs).match(/class="tip bad"/g)||[]).length;
  if(bad)I('plac','bad',`${bad} fejlplaceringer af ETF'er/fonde`,'Se placeringstjekket på fanen Skat & konti for detaljer og begrundelse.','Flytning kræver typisk salg og kan udløse skat. Vurder gevinst og omkostninger først (brug «Hvad nu hvis» nedenfor).');
  const miss=[...new Set(hs.filter(h=>!h.sec.kind||!h.sec.region||((h.sec.kind==='etf'||h.sec.kind==='fond')&&!h.sec.skattekategori)).map(h=>h.isin))].length;
  if(miss)I('data','','Udfyld manglende oplysninger',`${miss} papirer mangler type, region eller positivliste-status. Det gør skat, placering og rebalancering mindre præcis.`,'Udfyldes under «Konti & værdipapirer».');
  I('dato','','Handler og indbetalinger skal ligge i tide',`Der er ${Math.max(0,Math.ceil((new Date(yr,11,31)-new Date())/864e5))} dage til 31. december. ${deadline('salg')?`Sælg senest ${dueDay(deadline('salg'))}, og indbetal til aldersopsparing senest ${dueDay(deadline('ald'))}.`:'Tjek sidste handelsdag og Nordnets frister.'}`,'Fristerne slås op én gang om året. Planlæg med margin.');
  return items}
function renderAct(){
  const yr=new Date().getFullYear(),items=actionItems();PS.done=PS.done||{};
  const open=items.filter(i=>!PS.done[yr+':'+i.key]).length,days=Math.max(0,Math.ceil((new Date(yr,11,31)-new Date())/864e5));
  $('hAct').innerHTML=`<h2>Handlingsplan før årsskiftet</h2><p class="sub">${days} dage til 31. december ${yr} · ${open} af ${items.length} punkter ikke afkrydset</p>`+items.map(i=>`<div class="tip ${i.sev}"><div><label style="display:flex;gap:.6rem;align-items:flex-start;cursor:pointer"><input type="checkbox" data-psdone="${esc(yr+':'+i.key)}" ${PS.done[yr+':'+i.key]?'checked':''} style="width:20px!important;height:20px;min-width:20px!important;padding:0;margin-top:.1rem;flex:none"><b style="margin:0">${esc(i.title)}</b></label><div style="margin-top:.3rem${PS.done[yr+':'+i.key]?';opacity:.55':''}">${i.body}</div>${i.why?`<details><summary>Hvorfor?</summary><div>${i.why}</div></details>`:''}</div></div>`).join('')+planNote('Forslag ud fra dine tal og de regler, der står under «Regler» på Konti. Det er ikke personlig rådgivning. Tjek med skat.dk eller en rådgiver, før du handler for skattens skyld. '+TAXWARN)}
/* Gebyrer og omkostninger */
function renderFee(){
  const trades=txs.filter(t=>isTrade(t)&&Math.abs(+t.fees||0)>0),hs=compute().holdings,yrNow=new Date().getFullYear();
  const byY={},cnt={};trades.forEach(t=>{const y=(t.booking_date||'').slice(0,4);byY[y]=(byY[y]||0)+Math.abs(+t.fees);cnt[y]=(cnt[y]||0)+1});
  const ys=Object.keys(byY).sort(),ref=PD('refTer',0.2);
  const etf=hs.filter(h=>h.sec.kind==='etf'||h.sec.kind==='fond');const agg={};etf.forEach(h=>{const o=agg[h.isin]||(agg[h.isin]={isin:h.isin,name:h.name,value:0,ter:h.sec.ter});o.value+=h.value});
  const rows=Object.values(agg).sort((a,b)=>b.value-a.value);const withTer=rows.filter(r=>r.ter>0),noTer=rows.filter(r=>!(r.ter>0));
  const terCost=withTer.reduce((s,r)=>s+r.value*r.ter/100,0),total=hs.reduce((s,h)=>s+h.value,0)||1;
  const potential=withTer.reduce((s,r)=>s+Math.max(0,r.value*(r.ter-ref)/100),0);
  const costly=trades.filter(t=>{const v=Math.abs(+t.amount)||0;return v>=100&&!/\.OLD$/i.test(t.security||'')&&Math.abs(+t.fees)/v>0.01&&(t.booking_date||'')>=(yrNow-3)+'-01-01'}).sort((a,b)=>Math.abs(+b.fees)/Math.abs(+b.amount)-Math.abs(+a.fees)/Math.abs(+a.amount)).slice(0,8);
  const last12=trades.filter(t=>t.booking_date>=new Date(Date.now()-365*864e5).toISOString().slice(0,10)).reduce((s,t)=>s+Math.abs(+t.fees),0);
  $('hFee').innerHTML=`<h2>Gebyrer og omkostninger</h2><p class="sub">Kurtage de seneste 12 måneder: <b>${kr(last12)}</b> · ETF-omkostninger pr. år (for de ETF'er, hvor ÅOP er udfyldt): <b>${kr(terCost)}</b> (${pct(terCost/total)} af porteføljen)</p>
  <div class="grid2"><div class="box"><h2>Kurtage pr. år</h2><div class="chartbox"><canvas id="chFeeY"></canvas></div></div><div class="box"><h2>Antal handler med gebyr</h2><div class="scroll"><table><tr><th>År</th><th class="n">Handler</th><th class="n">Kurtage</th><th class="n">Pr. handel</th></tr>${ys.slice().reverse().map(y=>`<tr><td>${y}</td><td class="n">${cnt[y]}</td><td class="n">${kr(byY[y])}</td><td class="n">${kr(byY[y]/cnt[y])}</td></tr>`).join('')}</table></div></div></div>
  <h2 style="margin-top:1.2rem">ETF'er og fonde: årlig omkostning (ÅOP)</h2>
  <div class="row"><label class="fld muted"><span>Sammenlign med ÅOP %</span><input type="number" step="0.05" style="width:5rem!important;min-width:0" data-ps="refTer" value="${ref}"></label><span class="muted">(bred global indeks-ETF koster typisk 0,1–0,25 %; skriv selv den, du vil sammenligne med)</span></div>
  ${withTer.length?`<div class="scroll"><table><tr><th>Værdipapir</th><th class="n">Værdi</th><th class="n">ÅOP %</th><th class="n">Pr. år</th><th class="n">Mulig besparelse ved ${pc(ref)} %</th></tr>${withTer.map(r=>`<tr><td>${esc(nm(r.isin,r.name))}</td><td class="n">${kr(r.value)}</td><td class="n">${pc(r.ter)}</td><td class="n">${kr(r.value*r.ter/100)}</td><td class="n">${r.ter>ref?kr(r.value*(r.ter-ref)/100):'–'}</td></tr>`).join('')}</table></div><p>Samlet mulig besparelse: <b>${kr(potential)}</b> om året, hvis alt lå i noget til ${pc(ref)} %.</p>`:'<p class="muted">Ingen ÅOP er udfyldt endnu.</p>'}
  ${noTer.length?`<div class="tip"><div><b>${noTer.length} ETF'er/fonde mangler ÅOP</b>${noTer.map(r=>esc(nm(r.isin,r.name))).join(', ')}. Udfyld «ÅOP %» under «Konti &amp; værdipapirer». Tallet står på fondens faktaark (KID) og på fx minask.dk/skat-positivliste for de fonde, der er på listen.</div></div>`:''}
  ${costly.length?`<h2 style="margin-top:1.2rem">Dyre små handler (gebyr over 1 % af beløbet, seneste 3 år)</h2><div class="scroll"><table><tr><th>Dato</th><th>Papir</th><th class="n">Beløb</th><th class="n">Gebyr</th><th class="n">Gebyr %</th></tr>${costly.map(t=>`<tr><td>${esc(t.booking_date)}</td><td>${esc(nm(t.isin,t.security))}</td><td class="n">${kr(Math.abs(+t.amount))}</td><td class="n">${kr(Math.abs(+t.fees))}</td><td class="n">${pct(Math.abs(+t.fees)/Math.abs(+t.amount))}</td></tr>`).join('')}</table></div>`:''}
  ${planNote('Kurtage er læst fra «Samlede afgifter» i dine importerede handler. ÅOP er den løbende omkostning, der trækkes i fondens kurs (ikke synlig som gebyr). En billigere ETF er ikke altid sammenlignelig: en sektor-, forsvars- eller halvlederfond har et andet indhold end en bred indeks-ETF, så sammenlign indhold og ikke kun pris. Appen foreslår ikke konkrete produkter. Valutaomkostninger, spread og depotgebyrer er ikke med, fordi de ikke fremgår af eksporten.')}`;
  cx('chFeeY','bar',ys,[{label:'Kurtage',data:ys.map(y=>Math.round(byY[y]))}])}
/* Hvad nu hvis */
function renderWhat(){
  const W=PS.wi=PS.wi||{},hsAll=compute().holdings,T0=hsAll.reduce((s,h)=>s+h.value,0)||1;
  const acc=accounts.find(a=>a.id===W.acc)||accounts[0];if(!acc){$('hWhat').innerHTML='';return}
  const act=W.act==='sell'?'sell':'buy';
  const heldHere=hsAll.filter(h=>h.account_id===acc.id&&h.qty>0.0001);
  const buyList=[...Object.values(secs),...Object.values(DIV_CAND).filter(c=>!secs[c.isin]).map(c=>({isin:c.isin,name:c.navn}))].map(s=>s.isin===BENCH?{...s,name:DIV_CAND.core.navn}:s).sort((a,b)=>(nm(a.isin,a.name)||'').localeCompare(nm(b.isin,b.name)||''));
  const list=act==='sell'?heldHere.map(h=>({isin:h.isin,name:h.name})):buyList.map(s=>({isin:s.isin,name:s.name}));
  const isin=list.some(x=>x.isin===W.isin)?W.isin:(list[0]||{}).isin;
  const amt=+W.amt>0?+W.amt:10000,medFee=Math.round(median(txs.filter(t=>isTrade(t)&&Math.abs(+t.fees)>0).map(t=>Math.abs(+t.fees)))),fee=W.fee!=null&&W.fee!==''?+W.fee:medFee;
  const sel=`<div class="row"><select data-pswi="acc">${accounts.map(a=>`<option value="${a.id}"${a.id===acc.id?' selected':''}>${esc(a.name)}</option>`).join('')}</select><select data-pswi="act"><option value="buy"${act==='buy'?' selected':''}>Køb</option><option value="sell"${act==='sell'?' selected':''}>Sælg</option></select><select data-pswi="isin" style="max-width:22rem">${list.length?list.map(x=>`<option value="${esc(x.isin)}"${x.isin===isin?' selected':''}>${esc(x.isin===BENCH?x.name:nm(x.isin,x.name))}</option>`).join(''):'<option>(ingen beholdning på kontoen)</option>'}</select><label class="fld muted"><span>For</span><input type="number" step="1000" style="width:8rem!important;min-width:0" data-pswi="amt" value="${amt}"></label><label class="fld muted"><span>kr. · kurtage</span><input type="number" step="1" style="width:5rem!important;min-width:0" data-pswi="fee" value="${fee}"></label></div>`;
  if(!isin){$('hWhat').innerHTML='<h2>Hvad nu hvis? Simulér et køb eller salg</h2>'+sel+'<p class="muted">Der er ingen beholdning at sælge på denne konto.</p>';return}
  const sec=secs[isin]||candSec(isin)||{},pos=heldHere.find(h=>h.isin===isin),R=compute({acc:acc.id}),cash=(R.series[R.series.length-1]||{}).cash||0;
  const TE=taxEstimate(new Date().getFullYear()),own=TE.find(o=>o.name===acc.owner),li=loftInfo(acc),out=[];
  const O=(c,t,b)=>out.push(`<div class="tip ${c}"><div><b>${t}</b>${b}</div></div>`);
  let dv=0,gain=0,sellAmt=0;
  if(act==='sell'){const v=pos?pos.value:0;sellAmt=Math.min(amt,v);if(amt>v)O('warn','Beløbet er større end beholdningen',`Positionen er ${kr(v)}. Simuleringen bruger ${kr(v)}.`);
    dv=-sellAmt;gain=pos&&v>0?sellAmt-pos.cost*sellAmt/v:0;
    const at=acc.account_type,kind=sec.kind;
    if(at==='aktiesparekonto'||at==='aldersopsparing'||at==='ratepension')O('ok','Skat: ingen ekstra skat ved salget',`Afkastet beskattes løbende (${at==='aktiesparekonto'?pc(RV('ask_sats')):pc(RV('pal_sats'))} % af årets afkast), så salget udløser ikke særskilt skat. Gevinsten i handlen er ca. ${kr(gain)}.`);
    else if(kind==='etf'||kind==='fond')O('',`Skat: ${kr(gain)} gevinst, men ingen særskilt skat`,`ETF'er og fonde på frie midler er lagerbeskattet, så kursændringen i år er allerede med i skatteestimatet, uanset om du sælger. Salget flytter ikke skatten væsentligt.`);
    else{const base=own?Math.max(0,own.akt):0,extra=acc.child?null:aktTaxOf(base+gain)-aktTaxOf(base);
      O(gain>=0?'warn':'ok','Skat: realiseret '+(gain>=0?'gevinst':'tab')+' ca. '+kr(gain),acc.child?'Barnets skat afhænger af barnets øvrige indkomst. Aktieindkomst op til progressionsgrænsen beskattes med '+RV('aktie_sats_lav')+' %.':`${gain>=0?'Ekstra skat':'Sparet skat'} ca. <b>${kr(Math.abs(extra))}</b> (aktieindkomst i år før handlen: ca. ${kr(base)}, satser ${RV('aktie_sats_lav')}/${RV('aktie_sats_hoj')} %). Tab kan fremføres, hvis der ikke er gevinst at modregne i.`)}
    O('',`Kontanter: ${kr(sellAmt-fee)} efter kurtage`,`Pengene bliver stående som kontanter på kontoen. På en aktiesparekonto kan de bruges til nye køb uden at røre indskudsloftet.`)}
  else{dv=amt;const need=Math.max(0,amt+fee-cash);
    if((acc.account_type==='aktiesparekonto'||acc.account_type==='aldersopsparing')&&li){
      if(need>0){const after=li.rem-need;O(after<0?'bad':'warn','Kræver indskud: '+kr(need),`Kontoen har ca. ${kr(Math.max(0,cash))} i kontanter, så du skal indsætte ${kr(need)} først. Loft før: ${kr(li.rem)} tilbage, efter: <b>${kr(after)}</b>${after<0?' (over loftet, og det giver afgift)':''}.`)}
      else O('ok','Loft uændret',`Beløbet dækkes af kontanter på kontoen (ca. ${kr(cash)}), så loftet (${kr(li.rem)} tilbage) ændres ikke.`)}
    else O('',`Kontanter: ${kr(Math.max(0,cash))}`,`Husk at have penge på kontoen, eller at indsætte ${kr(Math.max(0,amt+fee-cash))} først.`);
    if(acc.account_type==='aktiesparekonto'&&(sec.kind==='etf'||sec.kind==='fond')&&sec.skattekategori==='kapitalindkomst')O('bad','Må ikke ligge på aktiesparekonto',`${esc(nm(isin,sec.name))} står ikke på Skats positivliste, og kun positivlistede fonde må ligge på en aktiesparekonto.`);
    else if((sec.kind==='etf'||sec.kind==='fond')&&sec.skattekategori==='kapitalindkomst'&&acc.account_type==='frie_midler')O('warn','Beskattes som kapitalindkomst',`Fonden står ikke på positivlisten og er lagerbeskattet som kapitalindkomst (op til ca. 52 %), ikke aktieindkomst.`);
    else if((sec.kind==='etf'||sec.kind==='fond')&&acc.account_type==='frie_midler'&&!acc.child)O('',`Beskattes løbende`,`ETF'er på frie midler er lagerbeskattet (${RV('aktie_sats_lav')}/${RV('aktie_sats_hoj')} % af årets kursstigning, også uden salg). En aktiesparekonto (${pc(RV('ask_sats'))} %) kan være billigere, hvis der er plads.`);
    if(sec.ter>0)O('',`Løbende omkostning: ca. ${kr(amt*sec.ter/100)} om året`,`ÅOP ${pc(sec.ter)} % af ${kr(amt)}, plus kurtage på ${kr(fee)} (${pct(fee/amt)} af beløbet).`);
    else if(sec.kind==='etf'||sec.kind==='fond')O('',`Kurtage ${kr(fee)} (${pct(fee/amt)} af beløbet)`,`ÅOP er ikke udfyldt for papiret, så den løbende omkostning kan ikke vises.`)}
  /* Fordeling før/efter */
  const dims=[['Region',h=>h.sec.region||'Ukendt'],['Type',h=>KINDS[h.sec.kind]||'Ukendt']];
  const T1=T0+dv-(act==='buy'?fee:0);const tabs=dims.map(([n,f])=>{const before={},after={};hsAll.forEach(h=>{const c=f(h);before[c]=(before[c]||0)+h.value;after[c]=(after[c]||0)+h.value});
    const c0=f({sec});after[c0]=(after[c0]||0)+dv-(act==='buy'?fee:0);
    const cats=[...new Set([...Object.keys(before),...Object.keys(after)])].sort((a,b)=>(before[b]||0)-(before[a]||0));
    return`<div class="box" style="margin-bottom:0"><h2>${n}</h2><div class="scroll"><table><tr><th>${n}</th><th class="n">Før</th><th class="n">Efter</th><th class="n">Ændring</th></tr>${cats.map(c=>{const b=(before[c]||0)/T0,a=(after[c]||0)/Math.max(1,T1),d=(a-b)*100;return`<tr><td>${esc(c)}</td><td class="n">${pct(b)}</td><td class="n">${pct(a)}</td><td class="n ${Math.abs(d)<.05?'':cls(d)}">${Math.abs(d)<.05?'–':(d>0?'+':'')+fmt(d,1)+' pp'}</td></tr>`}).join('')}</table></div></div>`}).join('');
  $('hWhat').innerHTML=`<h2>Hvad nu hvis? Simulér et køb eller salg</h2>${sel}${out.join('')}<div class="grid2" style="margin-top:1rem">${tabs}</div>${planNote('Simuleringen bruger de seneste kurser i appen og gennemsnitlig anskaffelsessum, og regner med det kurtagebeløb, du skriver (standard: din typiske tidligere kurtage). Den gennemfører ingen handel. Skatten er et estimat og afhænger af din samlede indkomst. '+TAXWARN)}`}
function renderHandling(){if(!$('p-handling')||!$('p-handling').classList.contains('active'))return;
  const safe=(f,id)=>{try{f()}catch(e){console.error(e);$(id).innerHTML='<p class="muted">Kunne ikke beregne: '+esc(e.message||e)+'</p>'}};
  safe(renderAct,'hAct');safe(renderFee,'hFee');safe(renderWhat,'hWhat')}
document.addEventListener('change',e=>{const t=e.target;let hit=false;
  if(t.dataset.psdone){PS.done=PS.done||{};PS.done[t.dataset.psdone]=t.checked;hit=true}
  else if(t.dataset.pswi){PS.wi=PS.wi||{};PS.wi[t.dataset.pswi]=t.value;if(t.dataset.pswi==='acc'||t.dataset.pswi==='act')delete PS.wi.isin;hit=true}
  if(hit){if(t.dataset.psdone)savePS('done');else savePS();renderHandling()}});

/* ---------- Setup ---------- */
function renderSetup(holdings){
  $('accSetup').innerHTML=accounts.length?`<table><tr><th>Navn</th><th>Type</th><th>Ejer</th><th>Barn</th><th title="Kun aldersopsparing: højst 7 år til folkepensionsalderen giver højere årligt loft">≤ 7 år til pension</th><th>Nordnet-konto/depot (match)</th><th></th></tr>`+accounts.map(a=>`<tr><td><input value="${esc(a.name)}" data-a="${a.id}" data-f="name"></td><td><select data-a="${a.id}" data-f="account_type">${Object.entries(ACC_TYPES).map(([k,v])=>`<option value="${k}"${k===a.account_type?' selected':''}>${v}</option>`).join('')}</select></td><td><input value="${esc(a.owner)}" data-a="${a.id}" data-f="owner"></td><td><input type="checkbox" ${a.child?'checked':''} data-a="${a.id}" data-f="child" style="width:auto!important;min-width:0"></td><td>${a.account_type==='aldersopsparing'?`<input type="checkbox" ${a.near_pension?'checked':''} data-a="${a.id}" data-f="near_pension" style="width:auto!important;min-width:0">`:''}</td><td><input value="${esc(a.nordnet_match)}" data-a="${a.id}" data-f="nordnet_match"></td><td><button class="danger" data-del="${a.id}">Slet</button></td></tr>`).join('')+'</table>':'<p class="muted">Ingen konti endnu.</p>';
  const isins=[...new Set([...holdings.map(h=>h.isin),...Object.keys(secs)])];
  $('secSetup').innerHTML=isins.length?`<table><tr><th>Navn</th><th>Type</th><th>Region</th><th>Sektor</th><th>Udbytte</th><th>Positivliste</th><th>ÅOP %</th><th>Yahoo-symbol</th><th>Kurs (DKK)</th></tr>`+isins.map(i=>{const s=secs[i]||{isin:i};const nm=s.name||(holdings.find(h=>h.isin===i)||{}).name||i;
    const f=(k,t='text',w='')=>`<input type="${t}" ${t==='number'?'step="any"':''} style="width:${w||'9rem'}" value="${esc(s[k])}" data-s="${esc(i)}" data-f="${k}">`;
    return`<tr><td>${f('display_name','text','15rem')}<div class="muted">${esc(i)} · ${esc(s.name||nm)}</div></td><td><select data-s="${esc(i)}" data-f="kind"><option value="">–</option>${Object.entries(KINDS).map(([k,v])=>`<option value="${k}"${s.kind===k?' selected':''}>${v}</option>`).join('')}</select></td><td>${f('region','text','8rem')}</td><td>${f('sector','text','8rem')}${s.sector_weights?'<div class="muted">fordelt (estimat)</div>':''}</td><td><select data-s="${esc(i)}" data-f="distribution"><option value="">–</option><option value="akkumulerende"${s.distribution==='akkumulerende'?' selected':''}>Akkumulerende</option><option value="udbyttebetalende"${s.distribution==='udbyttebetalende'?' selected':''}>Udbyttebetalende</option></select></td><td><select data-s="${esc(i)}" data-f="skattekategori"><option value="">Ukendt</option><option value="aktiebaseret"${s.skattekategori==='aktiebaseret'?' selected':''}>På listen</option><option value="kapitalindkomst"${s.skattekategori==='kapitalindkomst'?' selected':''}>Ikke på listen</option></select></td><td>${f('ter','number','5rem')}</td><td>${f('symbol','text','7rem')}</td><td>${f('price','number','6rem')}</td></tr>`}).join('')+'</table>':'<p class="muted">Ingen værdipapirer endnu.</p>'}
$('addAcc').onclick=async()=>{const name=$('newAccName').value.trim();if(!name)return;
  const{data,error}=await sb.from('aktie_accounts').insert({name,account_type:$('newAccType').value,owner:$('newAccOwner').value.trim()||null}).select().single();
  if(error)return fejl(error);$('newAccName').value='';accounts.push(data);changed();toast('Konto tilføjet')};
/* Data er ændret her på siden: regn om uden at hente alt igen */
function changed(){clearCalc();Store.set('data',{user:userId,accounts,secs:Object.values(secs),txs,rules:Object.values(rules).flat(),rsu});if(tab!=='setup')renderAll()}
async function setAccField(id,f,v){const{error}=await sb.from('aktie_accounts').update({[f]:v}).eq('id',id);if(error)throw error;const a=accounts.find(x=>x.id===id);if(a)a[f]=v;changed()}
async function setSecField(isin,f,v){
  const had=secs[isin],base=had?{isin,name:had.name}:{isin,name:(txs.find(x=>x.isin===isin)||{}).security||isin,...candSec(isin)};
  const row={...base,[f]:v,updated_at:new Date().toISOString()};
  if(f==='sector')row.sector_source='manuel';
  if(f==='price'){row.price_date=isoDay(new Date());row.price_source=v==null?null:'manuel'}
  const{error}=await sb.from('aktie_securities').upsert(row);if(error)throw error;secs[isin]={...(had||{}),...row};changed()}
document.addEventListener('change',async e=>{const t=e.target,d=t.dataset;if(!d.a&&!d.s)return;
  const f=d.f,box=t.type==='checkbox';let v=box?t.checked:t.value.trim();if(!box&&v==='')v=null;
  if(v!=null&&(f==='ter'||f==='price')){v=Number(String(v).replace(',','.'));if(isNaN(v))return toast('Skriv et tal')}
  if(d.a&&f==='name'&&!v){t.value=(accounts.find(a=>a.id===d.a)||{}).name||'';return toast('Kontoen skal have et navn')}
  const cur=d.a?accounts.find(a=>a.id===d.a):secs[d.s],old=cur?cur[f]??null:null,set=x=>d.a?setAccField(d.a,f,x):setSecField(d.s,f,x);
  try{await set(v);BronimoSheet.saved(async()=>{await set(old);renderAll()})}catch(err){fejl(err)}});
/* Spørg, før noget slettes */
function ask(title,text,yes){return new Promise(ok=>{const d=$('ask');d.querySelector('h2').textContent=title;d.querySelector('p').textContent=text;$('askYes').textContent=yes;d.returnValue='';
  d.onclose=()=>ok(d.returnValue==='ja');d.showModal()})}
document.addEventListener('click',async e=>{const id=e.target.dataset&&e.target.dataset.del;if(!id)return;
  const n=txs.filter(t=>t.account_id===id).length;
  if(!await ask(`Slet ${accName(id)}?`,n?`Kontoens ${n} importerede transaktioner slettes også. Det kan ikke fortrydes.`:'Det kan ikke fortrydes.','Slet'))return;
  const{error}=await sb.from('aktie_accounts').delete().eq('id',id);if(error)return fejl(error);
  accounts=accounts.filter(a=>a.id!==id);txs=txs.filter(t=>t.account_id!==id);changed();renderAll();toast('Kontoen er slettet')});

/* ---------- Import ---------- */
let pending=null;
$('file').onchange=async e=>{const f=e.target.files[0];if(!f)return;
  try{pending=parseNordnet(decode(await f.arrayBuffer()))}catch(err){$('importPreview').innerHTML=`<div class="tip bad">${esc(err.message)}</div>`;return}
  const depots=[...new Set(pending.map(r=>r.depot))];
  if(!accounts.length){$('importPreview').innerHTML='<div class="tip warn">Opret mindst én konto under «Konti &amp; værdipapirer» først.</div>';return}
  $('importPreview').innerHTML=`<p>${pending.length} transaktioner fundet. Vælg hvilken konto hver Nordnet-depot hører til:</p><table><tr><th>Nordnet-depot</th><th>Transaktioner</th><th>Periode</th><th>Noter (eksempler)</th><th>Konto</th></tr>`+
    depots.map((d,i)=>{const m=accounts.find(a=>a.nordnet_match&&a.nordnet_match===d);
      const rs=pending.filter(r=>r.depot===d),ds=rs.map(r=>r.booking_date).sort(),nt=[...new Set(rs.map(r=>r.note).filter(n=>n&&!/^(FM-|Internal)/i.test(n)))].slice(0,3).join(', ');
      return`<tr><td>${esc(d)||'(tom)'}</td><td>${rs.length}</td><td>${ds[0]} – ${ds[ds.length-1]}</td><td class="muted">${esc(nt)}</td><td><select data-dep="${esc(d)}"><option value=""${m?'':' selected'}>Vælg konto …</option><option value="-">Spring over</option>${accounts.map(a=>`<option value="${a.id}"${m&&m.id===a.id?' selected':''}>${esc(a.name)}</option>`).join('')}</select></td></tr>`}).join('')+
    '</table><div class="row"><button id="doImport">Importér</button><span class="muted" id="depMsg"></span></div><div id="impMsg" class="muted"></div><div id="impFlow" aria-live="polite"></div>';
  $('doImport').onclick=runImport;
  const ready=()=>{const n=[...document.querySelectorAll('[data-dep]')].filter(s=>!s.value).length;$('doImport').disabled=n>0;$('depMsg').textContent=n?`Vælg konto for ${n===1?'det sidste depot':n+' depoter'} først.`:''};
  document.querySelectorAll('[data-dep]').forEach(s=>s.onchange=ready);ready()};
async function runImport(){
  const map={};document.querySelectorAll('[data-dep]').forEach(s=>map[s.dataset.dep]=s.value);
  if(Object.values(map).some(v=>!v))return;pending=pending.filter(r=>map[r.depot]!=='-');
  if(!pending.length){$('impMsg').textContent='Alle depoter er sprunget over.';return}
  $('doImport').disabled=true;$('impMsg').textContent='Importerer…';
  try{
    for(const[d,id]of Object.entries(map)){if(id==='-')continue;const a=accounts.find(x=>x.id===id);
      if(d&&a&&a.nordnet_match!==d&&!a.nordnet_match)await sb.from('aktie_accounts').update({nordnet_match:d}).eq('id',id)}
    const rows=pending.map(r=>({account_id:map[r.depot],nordnet_id:r.nordnet_id,booking_date:r.booking_date,trade_date:r.trade_date,tx_type:r.tx_type,
      security:r.security,isin:r.isin,quantity:r.quantity,price:r.price,fees:r.fees,currency:r.currency,amount:r.amount,purchase_value:r.purchase_value,result:r.result,note:r.note}));
    const seen=new Set();const uniq=rows.filter(r=>{const k=r.account_id+r.nordnet_id;if(seen.has(k))return false;seen.add(k);return true});
    let added=0;for(let i=0;i<uniq.length;i+=500){const{data,error}=await sb.from('aktie_transactions').upsert(uniq.slice(i,i+500),{onConflict:'account_id,nordnet_id',ignoreDuplicates:true}).select('id');if(error)throw error;added+=data.length}
    // værdipapirer
    const kindOf=t=>/etf/i.test(t||'')?'etf':/aktie/i.test(t||'')?'aktie':/fond/i.test(t||'')?'fond':/obl/i.test(t||'')?'obligation':null;
    const sm={};pending.forEach(r=>{if(r.isin&&!secs[r.isin]&&!sm[r.isin])sm[r.isin]={isin:r.isin,name:r.security,kind:kindOf(r.sectype)}});
    if(Object.keys(sm).length){const{error}=await sb.from('aktie_securities').upsert(Object.values(sm),{onConflict:'isin',ignoreDuplicates:true});if(error)throw error}
    $('impMsg').textContent=added?`${added} ${added===1?'ny transaktion':'nye transaktioner'} importeret.`:'Ingen nye transaktioner. Alt i filen var der i forvejen.';pending=null;
    await afterImport(added,Object.keys(sm));
  }catch(e){console.error(e);$('impMsg').textContent='Fejl: '+(e.message||e);$('doImport').disabled=false}}
/* Efter import: kurser, oplysninger om nye papirer, tjek og AI-analyse. Et trin, der fejler, stopper ikke de næste. */
async function freshLoad(force){if(loading)await loading;const t=lastLoad;await reload(force);if(lastLoad===t)throw new Error('Data kunne ikke hentes igen')}
async function afterImport(added,fresh){
  const box=$('impFlow'),steps=[],later='<p class="muted">Lad siden være åben, til alle trin er færdige.</p>';let tail=later;
  const draw=()=>{box.innerHTML=`<ul class="flow">${steps.map(s=>`<li class="${s.st}"><b>${s.t}</b>${s.msg?`<div class="muted">${s.msg}</div>`:''}</li>`).join('')}</ul>${tail}`};
  const run=async(t,f)=>{const s={t,st:'nu',msg:''};steps.push(s);draw();
    try{const r=await f(m=>{s.msg=esc(m);draw()});s.st=r.warn?'obs':'ok';s.msg=r.msg}catch(e){console.error(e);s.st='obs';s.msg='Lykkedes ikke: '+esc(e.message||e)}draw();return s.st==='ok'};
  const loaded=await run('Henter de nye tal',async()=>{await freshLoad();return{msg:''}});
  if(!loaded){tail='<p class="muted">Genindlæs siden, og importér filen igen. Der kommer ingen dubletter.</p>';return draw()}
  await run('Henter kurser',async()=>{
    // Kurser, der er sat i hånden (fx konkursramte papirer), røres ikke
    const isins=[...new Set([...compute({full:true}).holdings.filter(h=>h.sec.price_source!=='manuel').map(h=>h.isin),BENCH])];
    const{ok,bad}=await fetchPrices(isins);await freshLoad(true);
    return{warn:bad.length>0,msg:`${ok} af ${isins.length} kurser opdateret.`+(bad.length?' Mangler: '+esc(bad.map(r=>nm(r.isin,(secs[r.isin]||{}).name||r.isin)).join(', '))+'.':'')}});
  const want=lookupIsins(fresh);
  if(want.length)await run('Slår nye papirer op',async say=>{const res=[];
    for(let i=0;i<want.length;i+=4){say(`${Math.min(i+4,want.length)} af ${want.length} …`);
      const{data,error}=await sb.functions.invoke('aktie-papirer',{body:{isins:want.slice(i,i+4)}});if(error)throw error;if(data.error)throw new Error(data.error==='no_key'?'API-nøglen mangler':data.error);res.push(...data.results)}
    await freshLoad();
    return{warn:res.some(r=>!r.ok),msg:res.map(r=>{const s=secs[r.isin]||{},n=esc(nm(r.isin,s.name||r.isin));if(!r.ok)return`${n}: ikke fundet (${esc(r.reason)})`;
      const src=/^https:\/\//.test(r.tax_source||'')?` (<a href="${esc(r.tax_source)}" target="_blank" rel="noopener">kilde</a>)`:'';
      return`${n}: ${esc([KINDS[s.kind],s.region,s.sector||(s.sector_weights?'bredt fordelt':'')].filter(Boolean).join(', '))}${s.skattekategori?', '+(s.skattekategori==='aktiebaseret'?'på positivlisten':'ikke på positivlisten')+src:''}`}).join('<br>')}});
  await run('Tjekker for fejl',async()=>{const l=importIssues();
    return{warn:l.length>0,msg:l.length?l.map(i=>`<div class="tip ${i.sev}"><div><b>${esc(i.title)}</b>${esc(i.body)}${i.isin?` <a href="https://minask.dk/skat-positivliste?q=${encodeURIComponent(i.isin)}" target="_blank" rel="noopener">Tjek minask.dk</a>`:''}</div></div>`).join(''):'Ingen fejl fundet.'}});
  if(added)await run('Laver ny AI-analyse',async()=>{const r=await runAI();if(!r.ok)throw new Error(r.msg);return{msg:esc(aiNow.r.resume||'')+' <button type="button" class="secondary sm" data-go="overblik">Se analysen</button>'}});
  tail=added?'':'<p class="muted">AI-analysen er ikke kørt igen, fordi der ikke var noget nyt.</p>';draw()}


/* ---------- Flere grafer og detaljesider ---------- */
const hOpts={indexAxis:'y',scales:{x:{border:{display:false},ticks:{callback:v=>fmt(v)}},y:{grid:{display:false}}}};
function cx(id,type,labels,datasets,opts={}){
  if(!$(id))return;if(charts[id])charts[id].destroy();chartTheme();
  const pal=[cv('--accent'),'#f5b942','#5b9dff','#9be7cf','#ff8a5b','#b58cff','#6b778f','#ff6b9a','#0f8f6a'];
  datasets=datasets.map((d,i)=>{const c=pal[i%pal.length];return{borderColor:c,backgroundColor:d.colors||(type==='line'?c+'22':c),borderRadius:type==='bar'?8:0,tension:.25,pointRadius:0,borderWidth:type==='line'?2.2:0,maxBarThickness:46,...d}});
  charts[id]=new Chart($(id),{type,data:{labels,datasets},options:{maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
    plugins:{legend:{display:datasets.length>1,position:'bottom',labels:{usePointStyle:true,pointStyle:type==='line'?'line':'circle',boxWidth:8}},tooltip:{callbacks:{label:c=>{const v=c.chart.options.indexAxis==='y'?c.parsed.x:c.parsed.y;return (c.dataset.label?c.dataset.label+': ':'')+fmt(v)+' kr.'}}}},
    scales:{y:{border:{display:false},ticks:{callback:v=>fmt(v)}},x:{grid:{display:false},ticks:{maxTicksLimit:12}}},...opts}})}
function aggSec(hs){const m={};hs.forEach(h=>{const k=h.isin;const o=m[k]||(m[k]={isin:k,name:h.name,qty:0,value:0,cost:0,gain:0});o.qty+=h.qty;o.value+=h.value;o.cost+=h.cost;o.gain+=h.gain});return Object.values(m)}
const monthTxt=m=>new Date(m+'-15T12:00:00').toLocaleDateString('da-DK',{month:'short',year:'numeric'});
/* Korte perioder tegnes dag for dag. «I dag» er kun ét punkt, så der vises den seneste måned i stedet. */
function valChart(R){
  let from=period.from,t=period.label;if($('period').value==='today'){const d=new Date();d.setMonth(d.getMonth()-1);from=isoDay(d);t='seneste måned'}
  let S=period.short&&dailyOk()?dailySeries(R,from):[],lab=s=>new Date(s.d+'T12:00:00').toLocaleDateString('da-DK',{day:'numeric',month:'short',...(period.from<isoDay(new Date(Date.now()-300*864e5))?{year:'2-digit'}:{})});
  if(S.length<2){lab=s=>monthTxt(s.m);S=R.series.filter(s=>inMonth(s.m));if(S.length<2){S=R.series.slice(-12);t='seneste 12 måneder'}}
  $('valTitle').textContent='Udvikling, '+t.toLowerCase();
  // Værdien er hovedlinjen med farvet flade under. De to andre er tynde, så de ikke konkurrerer med den.
  const ac=cv('--accent'),fade=c=>{const a=c.chart.chartArea;if(!a)return'transparent';const g=c.chart.ctx.createLinearGradient(0,a.top,0,a.bottom);g.addColorStop(0,ac+'40');g.addColorStop(1,ac+'00');return g},thin={borderWidth:1.4,cubicInterpolationMode:'monotone'};
  cx('chVal','line',S.map(lab),[{label:'Markedsværdi',data:S.map(s=>Math.round(s.value)),backgroundColor:fade,fill:'start',borderWidth:2.6,cubicInterpolationMode:'monotone'},{label:'Anskaffelsessum',data:S.map(s=>Math.round(s.cost)),...thin},{label:'Nettoindskud',data:S.map(s=>Math.round(s.netDep)),borderDash:[6,4],...thin,borderColor:cv('--muted')}],
    {scales:{y:{border:{display:false},ticks:{callback:v=>fmt(v),maxTicksLimit:6}},x:{grid:{display:false},ticks:{maxTicksLimit:6,maxRotation:0,autoSkipPadding:14}}}})}
function renderExtras(R,holdings){
  const av=accounts.filter(a=>(R.acc[a.id]||{}).value>0);chart('chAcc','doughnut',av.map(a=>a.name),av.map(a=>Math.round(R.acc[a.id].value)));
  const yr=o=>{const k=Object.keys(o).sort();return[k,k.map(y=>Math.round(o[y]))]};
  let[a,b]=yr(R.realByYear);cx('chReal','bar',a,[{label:'Realiseret',data:b,colors:b.map(v=>v>=0?cv('--accent'):'#ff6b6b')}]);
  [a,b]=yr(R.feeByYear);cx('chFees','bar',a,[{label:'Gebyrer/skat',data:b,colors:b.map(v=>v>=0?cv('--accent'):'#ff6b6b')}]);
  const A=accounts.filter(x=>R.acc[x.id]&&(R.acc[x.id].value||0)>0);
  cx('chAccVC','bar',A.map(x=>x.name),[{label:'Værdi',data:A.map(x=>Math.round(R.acc[x.id].value||0))},{label:'Anskaffelse',data:A.map(x=>Math.round(R.acc[x.id].cost||0))}]);
  const g=aggSec(holdings).sort((x,y)=>y.gain-x.gain);const sel=[...g.slice(0,8),...g.slice(-8)].filter((x,i,arr)=>arr.indexOf(x)===i);
  cx('chPos','bar',sel.map(h=>h.name),[{label:'Gevinst/tab',data:sel.map(h=>Math.round(h.gain)),colors:sel.map(h=>h.gain>=0?cv('--accent'):'#ff6b6b')}],hOpts)}
function renderFordelingExtras(holdings){
  const grp=f=>{const m={};holdings.forEach(h=>{const k=f(h)||'Ukendt';m[k]=(m[k]||0)+h.value});return m};
  const ow=grp(h=>(accounts.find(a=>a.id===h.account_id)||{}).owner),ty=grp(h=>ACC_TYPES[accType(h.account_id)]);
  chart('chOwner','doughnut',Object.keys(ow),Object.values(ow));chart('chType','doughnut',Object.keys(ty),Object.values(ty));
  const ag=aggSec(holdings).sort((x,y)=>y.value-x.value),tot=ag.reduce((s,x)=>s+x.value,0)||1,top=ag.slice(0,12);
  cx('chTop','bar',top.map(x=>x.name),[{label:'Værdi',data:top.map(x=>Math.round(x.value))}],hOpts);
  const sh=n=>ag.slice(0,n).reduce((s,x)=>s+x.value,0)/tot;
  $('conc').textContent=ag.length?`Største position: ${pct(sh(1))} · Top 3: ${pct(sh(3))} · Top 5: ${pct(sh(5))} · Top 10: ${pct(sh(10))} (${ag.length} papirer)`:'';
  const p=ag.slice(0,10),rest=ag.slice(10).reduce((s,x)=>s+x.value,0);
  chart('chSecPie','doughnut',[...p.map(x=>x.name),...(rest?['Øvrige']:[])],[...p.map(x=>Math.round(x.value)),...(rest?[Math.round(rest)]:[])])}
function loftBar(l,compact){
  if(!l)return'';const p=Math.max(0,Math.min(1,l.used/l.loft)),col=l.rem<0?'#ff6b6b':p>.9?'#f5b942':'var(--accent)';
  const over=l.rem<0?` <span class="chip neg">over loftet med ${kr(-l.rem)}</span>`:'';
  return`<div style="margin-top:.7rem"><div class="muted" style="display:flex;justify-content:space-between;gap:.5rem"><span>${l.title}</span><span>${kr(l.used)} af ${kr(l.loft)}</span></div><div style="height:8px;border-radius:99px;background:var(--line);overflow:hidden;margin:.3rem 0"><div style="width:${(p*100).toFixed(1)}%;height:100%;background:${col}"></div></div><div style="font-size:.9rem"><b>${l.rem>=0?kr(l.rem)+' tilbage':'Ingen plads tilbage'}</b>${over}</div>${compact?'':`<div class="muted" style="margin-top:.4rem">${esc(l.note)} Regel for ${l.year}${l.src?` · <a href="${esc(l.src)}" target="_blank" rel="noopener">kilde</a>`:''}${l.conf==='usikker'?' · <span class="chip amb">usikkert, tjek kilden</span>':''}</div>`}</div>`}
function renderRules(){
  const el=$('rulesBox');if(!el)return;const rs=Object.values(rules).flat().sort((a,b)=>a.key.localeCompare(b.key)||b.year-a.year),yNow=new Date().getFullYear();
  const last=rs.reduce((m,r)=>Math.max(m,r.checked_at?Date.parse(r.checked_at):0),0);
  const fv=r=>r.unit==='%'?pc(+r.value)+' %':fmt(+r.value)+' kr.';
  const chip=r=>`<span class="chip ${r.confidence==='høj'?'':'amb'}">${esc(r.confidence)}</span>`;
  el.innerHTML=`<div class="row" style="justify-content:space-between;margin-top:0"><h2 style="margin:0">Regler og lofter appen bruger</h2><button class="secondary" id="rulesBtn">Opdatér nu</button></div><p class="muted">${last?'Sidst slået op: '+new Date(last).toLocaleString('da-DK'):'Endnu ikke slået op automatisk. Værdierne er startværdier.'}. Satserne gemmes pr. år, så tidligere års skat stadig kan regnes. Opslaget køres automatisk, når du trykker «Analysér portefølje», og erstatter kun en værdi, hvis en officiel kilde bekræfter den. Er et fund usikkert, beholdes den gamle værdi, og forslaget vises her.</p><div class="scroll"><table><tr><th>Regel</th><th class="n">Værdi</th><th>År</th><th>Sikkerhed</th><th>Kilde / note</th></tr>`+rs.map(r=>`<tr${+r.year===yNow?'':' style="opacity:.65"'}><td>${esc(r.label)}</td><td class="n">${fv(r)}</td><td>${r.year}</td><td>${chip(r)}</td><td style="white-space:normal">${r.source_url?`<a href="${esc(r.source_url)}" target="_blank" rel="noopener">${esc((new URL(r.source_url).hostname||'').replace(/^www\./,''))}</a> · `:''}${esc(r.source_note||'')}${r.proposed_note?`<div class="muted">${esc(r.proposed_note)}${r.proposed_value!=null?' Forslag: '+(r.unit==='%'?pc(+r.proposed_value)+' %':fmt(+r.proposed_value)+' kr.'):''}</div>`:''}</td></tr>`).join('')+'</table></div><div id="rulesMsg" class="muted"></div>';
  $('rulesBtn').onclick=()=>refreshRules(true)}
async function refreshRules(force){
  const m=$('rulesMsg'),b=$('rulesBtn');if(b)b.disabled=true;if(m)m.textContent='Slår regler op … det kan tage et halvt minut.';
  try{const{data,error}=await sb.functions.invoke('aktie-regler',{body:{force:!!force}});
    if(error)throw error;
    if(data&&data.error==='no_key'){if(m)m.textContent='API-nøgle mangler (AKTIE_ANTHROPIC_API_KEY).';return}
    if(data&&data.error)throw new Error(data.error+(data.detail?': '+data.detail:''));
    rules=groupRules(await fetchAll('aktie_rules','key'));clearCalc();renderAll();
    if(data&&data.report){const n=data.report.filter(x=>x.status==='opdateret').length,u=data.report.filter(x=>x.status==='usikker').length,c=data.report.filter(x=>x.changed).length;const mm=$('rulesMsg');if(mm)mm.textContent=`Færdig: ${n} bekræftet (${c} ændret), ${u} usikre, resten ikke fundet.`}
  }catch(e){console.warn(e);if($('rulesMsg'))$('rulesMsg').textContent='Opslaget fejlede ('+(e.message||e)+'). Bruger de gemte værdier.'}
  finally{const bb=$('rulesBtn');if(bb)bb.disabled=false}}
function renderKonti(R){
  $('kontiCards').innerHTML=accounts.map(a=>{const x=R.acc[a.id]||{};const un=(x.value||0)-(x.cost||0);
    return`<div class="card" data-open="acc:${a.id}" style="cursor:pointer"><div class="l">${esc(a.name)}</div><div class="v">${kr(x.value||0)}</div><div class="muted" style="margin-top:.7rem"><span class="chip mut">${ACC_TYPES[a.account_type]}</span> ${esc(a.owner||'')}</div><div class="muted" style="margin-top:.5rem">${x.cost?`<span class="${cls(un)}">${kr(un)} (${pct(un/x.cost)})</span> siden køb`:'Ingen beholdning'}</div>${loftBar(loftInfo(a),true)}</div>`}).join('');
  renderRules();
  const own={};accounts.forEach(a=>{const x=R.acc[a.id]||{};const k=a.owner||'Ukendt';const o=own[k]||(own[k]={value:0,cost:0,div:0,real:0});o.value+=x.value||0;o.cost+=x.cost||0;o.div+=x.div||0;o.real+=x.realized||0});
  $('ownerTable').innerHTML='<table><tr><th>Ejer</th><th class="n">Værdi</th><th class="n">Anskaffelse</th><th class="n">Urealiseret</th><th class="n">Realiseret</th><th class="n">Udbytter</th></tr>'+Object.entries(own).map(([k,o])=>`<tr><td>${esc(k)}</td><td class="n">${kr(o.value)}</td><td class="n">${kr(o.cost)}</td><td class="n ${cls(o.value-o.cost)}">${kr(o.value-o.cost)}</td><td class="n ${cls(o.real)}">${kr(o.real)}</td><td class="n">${kr(o.div)}</td></tr>`).join('')+'</table>';
  chart('chOwner2','doughnut',Object.keys(own),Object.values(own).map(o=>Math.round(o.value)))}
function renderVP(R){
  const held={};R.holdings.forEach(h=>{const o=held[h.isin]||(held[h.isin]={qty:0,value:0,cost:0});o.qty+=h.qty;o.value+=h.value;o.cost+=h.cost});
  const only=$('vpHeld').checked;
  const rows=Object.values(R.bySec).filter(x=>x.isin&&(!only||held[x.isin])).sort((a,b)=>((held[b.isin]||{}).value||0)-((held[a.isin]||{}).value||0)||(b.last||'').localeCompare(a.last||''));
  $('vpTable').innerHTML=rows.length?'<table><tr><th>Værdipapir</th><th>Type</th><th>Region</th><th class="n">Antal</th><th class="n">Værdi</th><th class="n">Urealiseret</th><th class="n">Realiseret</th><th class="n">Udbytter</th><th>Første handel</th><th>Sidste handel</th></tr>'+rows.map(x=>{const h=held[x.isin]||{qty:0,value:0,cost:0},s=secs[x.isin]||{};
    return`<tr data-open="sec:${esc(x.isin)}" style="cursor:pointer"><td>${esc(nm(x.isin,x.name))}<div class="muted">${esc(x.name)} · ${esc(x.isin)}</div></td><td>${esc(KINDS[s.kind]||'–')}</td><td>${esc(s.region||'–')}</td><td class="n">${h.qty?fmt(h.qty,2):'–'}</td><td class="n">${h.qty?kr(h.value):'–'}</td><td class="n ${cls(h.value-h.cost)}">${h.qty?kr(h.value-h.cost):'–'}</td><td class="n ${cls(x.real)}">${kr(x.real)}</td><td class="n">${kr(x.div)}</td><td style="white-space:nowrap">${esc(x.first)}</td><td style="white-space:nowrap">${esc(x.last)}</td></tr>`}).join('')+'</table>':'<p class="muted">Ingen værdipapirer.</p>'}
$('vpHeld').onchange=()=>renderAll();
function accTaxText(t){const T={aktiesparekonto:`${pc(RV('ask_sats'))} % lagerskat af årets afkast. Tab kan kun bruges inden for kontoen.`,frie_midler:`Aktier: ${RV('aktie_sats_lav')}/${RV('aktie_sats_hoj')} % ved salg og udbytte. ETF/fonde: ofte lagerbeskatning.`,aldersopsparing:`${pc(RV('pal_sats'))} % pensionsafkastskat årligt. Udbetaling er skattefri.`,ratepension:`${pc(RV('pal_sats'))} % pensionsafkastskat årligt. Fradrag ved indbetaling.`,selskab:'Særlige selskabsregler.',boerneopsparing:'Børneopsparing: se skat.dk for regler.',andet:''};return T[t]}
const ACC_TAX=new Proxy({},{get:(_,k)=>accTaxText(k)});
/* Erstat faste tal i den viste tekst, når årets regler afviger fra standardtal */
function applyRuleText(root){
  if(!root)return;
  const pairs=[[/(?<![\d.,])174\.200/g,fmt(RV('ask_loft'))],[/(?<![\d.,])54\.100/g,fmt(RV('personfradrag'))],[/(?<![\d.,])158\.800/g,fmt(2*RV('aktie_progression'))],[/(?<![\d.,])79\.400/g,fmt(RV('aktie_progression'))],[/(?<![\d.,])27\/42 %/g,RV('aktie_sats_lav')+'/'+RV('aktie_sats_hoj')+' %'],[/(?<![\d.,])17 %/g,pc(RV('ask_sats'))+' %'],[/(?<![\d.,])15,3 %/g,pc(RV('pal_sats'))+' %']];
  if(Object.keys(DEF_RULES).every(k=>RV(k)===DEF_RULES[k]))return;
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);const nodes=[];while(w.nextNode())nodes.push(w.currentNode);
  nodes.forEach(n=>{if(n.parentNode&&(/SCRIPT|STYLE|TEXTAREA/.test(n.parentNode.nodeName)||n.parentNode.closest('#aiOut')))return;let t=n.nodeValue,o=t;pairs.forEach(([re,to])=>{t=t.replace(re,to)});if(t!==o)n.nodeValue=t})}
document.addEventListener('click',e=>{const el=e.target.closest('[data-open]');if(!el||e.target.closest('input,select,button'))return;inApp=true;go(el.dataset.open)});
const kpi=(l,v,c='',chipTxt='')=>`<div class="card"><div class="l">${l}</div><div class="v ${c}">${v}${chipTxt}</div></div>`;
function txTable(list){return list.length?'<div class="scroll"><table><tr><th>Dato</th><th>Konto</th><th>Type</th><th>Værdipapir</th><th class="n">Antal</th><th class="n">Kurs</th><th class="n">Beløb</th><th>Note</th></tr>'+list.map(t=>`<tr><td style="white-space:nowrap">${esc(t.booking_date)}</td><td>${esc(accName(t.account_id))}</td><td>${esc(t.tx_type)}</td><td>${esc(t.isin?nm(t.isin,t.security):t.security||'')}</td><td class="n">${t.quantity?fmt(t.quantity,2):''}</td><td class="n">${t.price?fmt(t.price,2):''}</td><td class="n ${cls(t.amount)}">${kr(t.amount)}</td><td class="muted">${esc(t.note||'')}</td></tr>`).join('')+'</table></div>':'<p class="muted">Ingen transaktioner.</p>'}
let inApp=false; // er detaljen åbnet inde fra appen, går Tilbage til samme sted
const bindBack=()=>{const b=$('backBtn');if(b)b.onclick=()=>{if(inApp)history.back();else go(detail&&detail.kind==='acc'?'konti':'beholdning')}};
function renderDetail(){
  const root=$('detail'),back='<div class="row" style="margin-top:0"><button class="secondary" id="backBtn">← Tilbage</button></div>';
  if(detail.kind==='acc'){
    const a=accounts.find(x=>x.id===detail.id);if(!a){root.innerHTML=back;bindBack();return}
    const R=compute({acc:a.id}),x=R.acc[a.id]||{},un=(x.value||0)-(x.cost||0);
    const list=txs.filter(t=>t.account_id===a.id).sort((p,q)=>(q.booking_date||'').localeCompare(p.booking_date||'')).slice(0,100);
    root.innerHTML=back+`<h1 class="hello">${esc(a.name)}</h1><p class="sub">${ACC_TYPES[a.account_type]}${a.child?' (barn)':''} · ${esc(a.owner||'')} · ${esc(ACC_TAX[a.account_type]||'')}${a.child?' Barn: personfradrag ca. ${pfTxt()} mod kapitalindkomst (ikke på aktiesparekonto); forældres gaver: udbytte/renter beskattes hos forældrene.':''}</p>
    ${loftInfo(a)?`<div class="box"><h2>Plads tilbage på kontoen</h2>${loftBar(loftInfo(a),false)}</div>`:''}
    <div class="cards">${kpi('Markedsværdi',kr(x.value||0))}${kpi('Anskaffelsessum',kr(x.cost||0))}${kpi('Urealiseret',kr(un),cls(un),x.cost?`<span class="chip ${un<0?'neg':''}">${pct(un/x.cost)}</span>`:'')}${kpi('Realiseret',kr(x.realized||0),cls(x.realized))}${kpi('Udbytter (netto)',kr(x.div||0),cls(x.div))}${kpi('Gebyrer og skat',kr(x.fees||0),cls(x.fees))}${kpi('Indbetalt',kr(x.deposits||0))}${kpi('Hævet',kr(x.withdrawals||0))}${kpi('Interne overførsler (netto)',kr(x.transfers||0),cls(x.transfers))}${kpi('Positioner',R.holdings.length)}</div>
    <div class="box"><h2>Værdi, anskaffelse og indskud over tid</h2><div class="chartbox" style="height:320px"><canvas id="chDVal"></canvas></div></div>
    <div class="grid2"><div class="box"><h2>Fordeling</h2><div class="chartbox"><canvas id="chDPos"></canvas></div></div><div class="box"><h2>Gevinst/tab pr. position</h2><div class="chartbox"><canvas id="chDGain"></canvas></div></div>
    <div class="box"><h2>Udbytter pr. år</h2><div class="chartbox"><canvas id="chDDiv"></canvas></div></div><div class="box"><h2>Realiseret pr. år</h2><div class="chartbox"><canvas id="chDReal"></canvas></div></div></div>
    <div class="box"><h2>Beholdning</h2>${holdTbl(R.holdings)}</div><div class="box"><h2>Seneste transaktioner</h2>${txTable(list)}</div>`;
    const ser=R.series;cx('chDVal','line',ser.map(s=>s.m),[{label:'Markedsværdi',data:ser.map(s=>Math.round(s.value))},{label:'Anskaffelsessum',data:ser.map(s=>Math.round(s.cost))},{label:'Nettoindskud',data:ser.map(s=>Math.round(s.netDep)),borderDash:[6,4]}]);
    const ag=aggSec(R.holdings).sort((p,q)=>q.value-p.value);chart('chDPos','doughnut',ag.map(h=>h.name),ag.map(h=>Math.round(h.value)));
    const g=[...ag].sort((p,q)=>q.gain-p.gain);cx('chDGain','bar',g.map(h=>h.name),[{label:'Gevinst/tab',data:g.map(h=>Math.round(h.gain)),colors:g.map(h=>h.gain>=0?cv('--accent'):'#ff6b6b')}],hOpts);
    const yr=o=>{const k=Object.keys(o).sort();return[k,k.map(y=>Math.round(o[y]))]};let[l,d]=yr(R.divByYear);cx('chDDiv','bar',l,[{label:'Udbytter',data:d}]);[l,d]=yr(R.realByYear);cx('chDReal','bar',l,[{label:'Realiseret',data:d,colors:d.map(v=>v>=0?cv('--accent'):'#ff6b6b')}]);
  }else{
    const isin=detail.id,s=secs[isin]||{},R=compute({isin}),sc=R.bySec[isin]||{div:0,real:0,trades:0,first:'',last:''};
    const qty=R.holdings.reduce((t,h)=>t+h.qty,0),value=R.holdings.reduce((t,h)=>t+h.value,0),cost=R.holdings.reduce((t,h)=>t+h.cost,0),un=value-cost;
    const list=txs.filter(t=>t.isin===isin).sort((p,q)=>(q.booking_date||'').localeCompare(p.booking_date||''));
    const price=qty?value/qty:(s.price!=null?+s.price:null);
    root.innerHTML=back+`<h1 class="hello">${esc(nm(isin,sc.name||isin))}</h1><p class="sub">${esc(sc.name||'')} · ${esc(isin)} · ${esc(KINDS[s.kind]||'Type ukendt')} · ${esc(s.region||'region ukendt')}${s.symbol?' · '+esc(s.symbol):''}</p>
    <div class="cards">${kpi('Antal',qty?fmt(qty,2):'0')}${kpi('Kurs nu',price!=null?fmt(price,2)+' kr.':'–')}${kpi('Markedsværdi',kr(value))}${kpi('Anskaffelsessum',kr(cost))}${kpi('Gns. anskaffelseskurs',qty?fmt(cost/qty,2)+' kr.':'–')}${kpi('Urealiseret',kr(un),cls(un),cost?`<span class="chip ${un<0?'neg':''}">${pct(un/cost)}</span>`:'')}${kpi('Realiseret',kr(sc.real),cls(sc.real))}${kpi('Udbytter (netto)',kr(sc.div),cls(sc.div))}${kpi('Samlet afkast',kr(un+sc.real+sc.div),cls(un+sc.real+sc.div))}${kpi('Handler',sc.trades||0)}</div>
    <div class="box"><h2>Værdi og anskaffelse over tid</h2><div class="chartbox" style="height:300px"><canvas id="chSVal"></canvas></div></div>
    <div class="grid2"><div class="box"><h2>Kurs og dine handler</h2><div class="chartbox"><canvas id="chSPrice"></canvas></div><p class="muted">${hist[isin]?'Kurser i DKK, månedlige.':'Ingen kurshistorik endnu – tryk «Opdater kurser» under Beholdning.'}</p></div>
    <div class="box"><h2>Antal over tid</h2><div class="chartbox"><canvas id="chSQty"></canvas></div></div>
    <div class="box"><h2>Fordeling på konti</h2><div class="chartbox"><canvas id="chSAcc"></canvas></div></div>
    <div class="box"><h2>Udbytter pr. år</h2><div class="chartbox"><canvas id="chSDiv"></canvas></div></div></div>
    <div class="box"><h2>Positioner pr. konto</h2>${holdTbl(R.holdings)}</div><div class="box"><h2>Transaktioner</h2>${txTable(list)}</div>`;
    const ser=R.series;cx('chSVal','line',ser.map(x=>x.m),[{label:'Markedsværdi',data:ser.map(x=>Math.round(x.value))},{label:'Anskaffelsessum',data:ser.map(x=>Math.round(x.cost))}]);
    const buys={},sells={};list.forEach(t=>{const q=Math.abs(+t.quantity||0);if(!q)return;const m=(t.booking_date||'').slice(0,7),pp=Math.abs(+t.amount||0)/q,ty=typ(t.tx_type);if(ty==='buy')(buys[m]=buys[m]||[]).push(pp);else if(ty==='sell')(sells[m]=sells[m]||[]).push(pp)});
    const avg=a=>a&&a.length?Math.round(a.reduce((x,y)=>x+y,0)/a.length*100)/100:null;
    cx('chSPrice','line',ser.map(x=>x.m),[{label:'Kurs',data:ser.map(x=>hist[isin]?Math.round(priceAt(isin,x.m+'-31',0)*100)/100||null:null)},{label:'Køb',data:ser.map(x=>avg(buys[x.m])),showLine:false,pointRadius:5,borderColor:cv('--accent'),backgroundColor:cv('--accent')},{label:'Salg',data:ser.map(x=>avg(sells[x.m])),showLine:false,pointRadius:5,borderColor:'#ff6b6b',backgroundColor:'#ff6b6b'}],{});
    cx('chSQty','line',ser.map(x=>x.m),[{label:'Antal',data:ser.map(x=>Math.round(x.qty*100)/100),stepped:true}]);
    const byA={};R.holdings.forEach(h=>byA[accName(h.account_id)]=(byA[accName(h.account_id)]||0)+h.value);chart('chSAcc','doughnut',Object.keys(byA),Object.values(byA).map(Math.round));
    const yy=Object.keys(R.divByYear).sort();cx('chSDiv','bar',yy,[{label:'Udbytter',data:yy.map(y=>Math.round(R.divByYear[y]))}]);
  }
  bindBack()}
function holdTbl(hs){return hs.length?'<div class="scroll"><table><tr><th>Værdipapir</th><th>Konto</th><th class="n">Antal</th><th class="n">Kurs</th><th class="n">Værdi</th><th class="n">Anskaffelse</th><th class="n">Gevinst</th><th class="n">%</th></tr>'+[...hs].sort((a,b)=>b.value-a.value).map(h=>`<tr data-open="sec:${esc(h.isin)}" style="cursor:pointer"><td>${esc(h.name)}<div class="muted">${esc(h.ticker)}</div></td><td>${esc(accName(h.account_id))}</td><td class="n">${fmt(h.qty,2)}</td><td class="n">${fmt(h.price,2)}</td><td class="n">${kr(h.value)}</td><td class="n">${kr(h.cost)}</td><td class="n ${cls(h.gain)}">${kr(h.gain)}</td><td class="n ${cls(h.gain)}">${h.cost?pct(h.gain/h.cost):'–'}</td></tr>`).join('')+'</table></div>':'<p class="muted">Ingen beholdning.</p>'}


/* ---------- Spredningsforslag (regelbaseret, bruger sector_weights, regioner og kontolofter) ---------- */
const DIV_CAND={
 core:{isin:'IE00B4L5Y983',navn:'iShares Core MSCI World UCITS ETF (Acc)',tk:'IWDA',hvad:'Global kerne: ca. 1.400 aktier i udviklede lande, ca. 70 % USA, bredt fordelt på alle sektorer'},
 acwi:{isin:'IE00BK5BQT80',navn:'Vanguard FTSE All-World UCITS ETF (Acc)',tk:'VWCE',hvad:'Global kerne inkl. ca. 10 % emerging markets i én fond'},
 em:{isin:'IE00BKM4GZ66',navn:'iShares Core MSCI EM IMI UCITS ETF (Acc)',tk:'EIMI',hvad:'Emerging markets (Kina, Indien, Taiwan m.fl.)'},
 eu:{isin:'IE00B4K48X80',navn:'iShares Core MSCI Europe UCITS ETF (Acc)',tk:'SMEA',hvad:'Bred europæisk eksponering med lav tech-andel og mere finans, sundhed, industri og dagligvarer'},
 small:{isin:'IE00BF4RFH31',navn:'iShares MSCI World Small Cap UCITS ETF (Acc)',tk:'WSML',hvad:'Små selskaber globalt, som MSCI World stort set ikke dækker'},
 def:{isin:'IE00B43HR379',navn:'iShares S&P 500 Health Care Sector UCITS ETF (Acc)',tk:'QDVG',hvad:'Defensiv sektor (sundhed) som modvægt til teknologi. Alternativt dagligvarer (IE00B40B8R38, QDVF)'}};
/* Grunddata for de foreslåede ETF'er, så de kan simuleres og få sat positivliste, før de er købt */
const candSec=isin=>{const k=Object.keys(DIV_CAND).find(k=>DIV_CAND[k].isin===isin);if(!k)return null;return{name:DIV_CAND[k].navn,kind:'etf',region:{em:'Emerging markets',eu:'Europa',def:'USA'}[k]||'Global',distribution:'akkumulerende'}};
function divStats(){
  const hs=compute().holdings,T=hs.reduce((s,h)=>s+h.value,0)||1;
  const sec={},reg={};let known=0,secT=0,theme=0,single=0,dk=0,unk=0;
  hs.forEach(h=>{const v=h.value,s=h.sec,r=s.region||'Ukendt';reg[r]=(reg[r]||0)+v;
    if(r==='Danmark')dk+=v;
    if(s.kind==='aktie'||!s.kind)single+=v;
    const w=s.sector_weights,tw=w&&Object.values(w).reduce((a,b)=>a+(+b||0),0);
    if(tw>0){known+=v;Object.entries(w).forEach(([k,x])=>{sec[k]=(sec[k]||0)+v*(+x)/tw})}
    else if(s.sector){known+=v;sec[s.sector]=(sec[s.sector]||0)+v;if(s.kind==='etf'||s.kind==='fond')theme+=v}
    else unk+=v});
  const core=hs.filter(h=>(h.sec.kind==='etf'||h.sec.kind==='fond')&&h.sec.sector_weights&&(h.sec.region==='Global')).reduce((s,h)=>s+h.value,0);
  return{T,sec,reg,known,theme,single,dk,unk,core,hs}}
function divModel(){
  const st=divStats();if(st.T<=1)return null;
  const P=(v,base)=>base>0?v/base*100:0,tech=P(st.sec['Teknologi']||0,st.known);
  const usa=P(st.reg['USA']||0,st.T),eu=P((st.reg['Europa']||0),st.T),em=P((st.reg['Indien']||0)+(st.reg['Emerging markets']||0)+(st.reg['Kina']||0),st.T);
  const dkP=P(st.dk,st.T),singleP=P(st.single,st.T),themeP=P(st.theme,st.known),coreP=P(st.core,st.T);
  const asks=accounts.filter(a=>a.account_type==='aktiesparekonto'&&!a.child).map(a=>({a,li:loftInfo(a)})).filter(x=>x.li);
  const room=asks.reduce((s,x)=>s+Math.max(0,x.li.rem),0);
  const X=PD('divAmt',Math.round(room/1000)*1000||50000);
  const why=[],pick=[];
  if(tech>=30)why.push(['bad',`Teknologi udgør ca. ${fmt(tech,0)} % af den sektorfordelte del af porteføljen`,`Et bredt verdensindeks har ca. 25 % i teknologi, så du er allerede på eller over markedet, og dertil kommer ofte flere tematiske tech-/halvlederfonde, der bevæger sig sammen. Ved et tech-fald rammer det næsten hele porteføljen på én gang.`]);
  else if(tech>=22)why.push(['warn',`Teknologi udgør ca. ${fmt(tech,0)} % af den sektorfordelte del`,`Det svarer cirka til markedet, men nye køb bør ikke gå til mere tech.`]);
  if(themeP>=25)why.push(['warn',`Ca. ${fmt(themeP,0)} % ligger i enkeltsektor-/tema-ETF'er og -fonde`,`Tematiske fonde (halvleder, forsvar, energi, tech) er konjunktur- og modefølsomme og dækker få selskaber. De er satellitter, ikke en kerne.`]);
  if(coreP<25)why.push(['bad',`Kun ca. ${fmt(coreP,0)} % ligger i en bred global kerne`,`Best practice er en bred, billig global kerne (typisk 50-80 %) med satellitter ovenpå. Uden den afhænger afkastet af få temaer og enkeltaktier.`]);
  if(singleP>=25)why.push(['warn',`Ca. ${fmt(singleP,0)} % ligger i enkeltaktier`,`Heraf Danmark ca. ${fmt(dkP,0)} % af hele porteføljen. Danmark er under 1 % af verdensmarkedet, så en dansk overvægt giver koncentreret firma- og sektorrisiko (fx sundhed via Novo).`]);
  if(eu<10)why.push(['',`Europa-andelen er kun ca. ${fmt(eu,0)} %`,`Europa er ca. 12-15 % af verdensmarkedet og har en helt anden sektorsammensætning end USA.`]);
  if(em<3)why.push(['',`Emerging markets er under 3 %`,`Verdensindekset har ingen EM. EM udgør ca. 10 % af det globale marked og giver valuta- og vækstspredning.`]);
  if(usa>=55)why.push(['warn',`USA udgør ca. ${fmt(usa,0)} % direkte, og mere gennem globale fonde`,`Det er normalt for et verdensindeks, men samlet set er du meget amerikansk og dollarafhængig.`]);
  // forslag med vægte
  if(coreP<40)pick.push(['core',50]);
  if(em<5)pick.push(['em',12]);
  if(eu<12)pick.push(['eu',15]);
  if(tech>=25||themeP>=25)pick.push(['def',13]);
  pick.push(['small',10]);
  return{st,why,pick,X,asks,tech,usa,eu,em,dkP,singleP,themeP,coreP}}
const DIV_ADJ_KEY='aktier.divAdj';
function getDivAdj(){try{return JSON.parse(localStorage.getItem(DIV_ADJ_KEY)||'null')}catch{return null}}
/* Anvender AI-justeringer på det regelbaserede udkast. Kun kendte nøgler accepteres, vægte begrænses til 0-80 %. */
function applyDivAdj(pick,adj){
  const notes={},out=pick.map(p=>[...p]);let removed=[];
  if(!adj||!adj.spredning)return{pick:out,notes,removed,comment:'',ts:''};
  const sp=adj.spredning,ok=k=>typeof k==='string'&&DIV_CAND[k];
  (sp.fjern||[]).forEach(f=>{if(!ok(f.noegle))return;const i=out.findIndex(p=>p[0]===f.noegle);if(i>=0){out.splice(i,1);removed.push([f.noegle,String(f.begrundelse||'')])}});
  (sp.justeringer||[]).forEach(j=>{if(!ok(j.noegle))return;const w=Math.max(1,Math.min(80,+j.andel_pct||0));if(!(+j.andel_pct>0))return;
    const i=out.findIndex(p=>p[0]===j.noegle);if(i>=0)out[i][1]=w;else out.push([j.noegle,w]);notes[j.noegle]=String(j.begrundelse||'')});
  return{pick:out,notes,removed,comment:String(sp.kommentar||''),ts:adj.ts||''}}
function renderDiv(){
  const box=$('divOut');if(!box)return;
  const M=divModel();if(!M){box.innerHTML='<p class="muted">Ingen beholdning endnu.</p>';return}
  const{st,why,X,asks}=M;
  const A=applyDivAdj(M.pick,getDivAdj()),pick=A.pick;
  const sw=pick.reduce((s,p)=>s+p[1],0),pk=k=>{const c=DIV_CAND[k];return{c}};
  const rows=pick.map(([k,w])=>{const{c}=pk(k);const amt=Math.round(X*w/sw/100)*100;
    return`<tr><td><b>${esc(c.navn)}</b><div class="muted">${esc(c.tk)} · ${esc(c.isin)}</div><div class="muted">${esc(c.hvad)}</div>${A.notes[k]?`<div class="muted"><b>AI-analyse:</b> ${esc(A.notes[k])}</div>`:''}</td><td class="n">${fmt(w/sw*100,0)} %</td><td class="n">${kr(amt)}</td><td><div style="margin-bottom:.4rem"><select data-s="${esc(c.isin)}" data-f="skattekategori" aria-label="Positivliste"><option value="">Ikke tjekket</option>${[['aktiebaseret','På listen'],['kapitalindkomst','Ikke på listen']].map(([v,l])=>`<option value="${v}"${(secs[c.isin]||{}).skattekategori===v?' selected':''}>${l}</option>`).join('')}</select></div><div class="muted"><a href="https://minask.dk/skat-positivliste?q=${encodeURIComponent(c.isin)}" target="_blank" rel="noopener">Tjek minask.dk</a></div></td></tr>`}).join('');
  const aiTxt=A.ts?`<div class="tip"><div><b>Justeret af AI-analysen (${esc(A.ts)})</b>${esc(A.comment||'Ingen kommentar.')}${A.removed.length?'<br>Udeladt: '+A.removed.map(r=>esc(DIV_CAND[r[0]].tk)+(r[1]?' ('+esc(r[1])+')':'')).join('; '):''}<br><span class="muted">Fordelingen er justeret ud fra analysen. Kør «Analysér portefølje» igen efter ændringer i beholdningen.</span></div></div>`:'<p class="muted">Tryk «Analysér portefølje» for at lade AI-analysen gennemgå og justere dette udkast ud fra positivliste, ASK-loft og dine beholdninger.</p>';
  const askTxt=asks.length?asks.map(x=>`${esc(x.a.name)}${x.a.owner?' ('+esc(x.a.owner)+')':''}: ${x.li.rem>0?'plads til '+kr(x.li.rem):'loftet er fyldt'}`).join(' · '):'Ingen aktiesparekonto fundet.';
  box.innerHTML=`<p class="muted">Regelbaseret udkast ud fra dine faktiske beholdninger, sektorfordeling, regioner og kontolofter. Forslagene er research og input til overvejelse, ikke personlig rådgivning.</p>
  ${aiTxt}
  ${why.length?why.map(w=>`<div class="tip ${w[0]}"><div><b>${esc(w[1])}</b>${esc(w[2])}</div></div>`).join(''):'<div class="tip"><div><b>Ingen tydelige skævheder</b>Sektor-, region- og kernefordelingen ser rimelig ud ud fra de data, appen har.</div></div>'}
  ${st.unk/st.T>.15?`<p class="muted">${fmt(st.unk/st.T*100,0)} % af værdien mangler sektor og er ikke med i sektortallene. Udfyld under «Konti &amp; værdipapirer» for et skarpere billede.</p>`:''}
  <h3 style="margin:1.2rem 0 .3rem">Foreslået køb</h3>
  <div class="row"><label class="fld muted"><span>Beløb at placere (kr.)</span><input type="number" step="1000" style="width:8rem!important;min-width:0" id="divAmt" value="${X}"></label><span class="muted">${askTxt}</span></div>
  <div class="scroll"><table><tr><th>ETF</th><th class="n">Andel</th><th class="n">Beløb</th><th>Aktiesparekonto</th></tr>${rows}</table></div>
  <div class="tip"><div><b>Sådan bruger du det</b>Læg først og fremmest ETF'er, der står på Skats positivliste, på aktiesparekontoen (${pc(RV('ask_sats'))} % lagerskat og ingen skat ved salg). ETF'er uden for listen bliver kapitalindkomst på en almindelig depot og må slet ikke ligge på aktiesparekonto. Tjek altid ISIN og aktuel positivliste på minask.dk, kurtage og ÅOP, før du handler, og at hver ejer holder sig under sit eget loft. Fordelingen er et udgangspunkt: kernen er hovedposten, mens EM, Europa, småselskaber og sundhed er tilføjelser, der kun medtages, hvis analysen viser et hul.</div></div>`;
  const inp=$('divAmt');if(inp)inp.onchange=()=>{PS.divAmt=+inp.value||0;savePS('divAmt');renderDiv()}}

/* ---------- AI-analyse ---------- */
function aiSummary(){
  const R=compute(),hs=R.holdings,total=hs.reduce((s,h)=>s+h.value,0)||1;
  const m={};hs.forEach(h=>{const o=m[h.isin]||(m[h.isin]={navn:h.name,type:KINDS[h.sec.kind]||'ukendt',region:h.sec.region||'ukendt',udbytteform:h.sec.distribution||'ukendt',ter_pct:h.sec.ter??null,vaerdi:0,anskaffelse:0,pr_kontotype:{}});
    o.vaerdi+=h.value;o.anskaffelse+=h.cost;const t=ACC_TYPES[accType(h.account_id)]||'Ukendt';o.pr_kontotype[t]=(o.pr_kontotype[t]||0)+Math.round(h.value)});
  const pos=Object.values(m).sort((a,b)=>b.vaerdi-a.vaerdi).slice(0,40).map(o=>({...o,vaerdi:Math.round(o.vaerdi),andel_pct:+(o.vaerdi/total*100).toFixed(1),afkast_pct:o.anskaffelse?+((o.vaerdi/o.anskaffelse-1)*100).toFixed(1):null,anskaffelse:undefined}));
  const types={};hs.forEach(h=>{const t=ACC_TYPES[accType(h.account_id)]||'Ukendt';types[t]=(types[t]||0)+Math.round(h.value)});
  const sum=k=>Object.values(R.acc).reduce((s,a)=>s+(a[k]||0),0);
  return{regler_brugt:Object.fromEntries(Object.keys(rules).map(k=>RR(k)).map(r=>[r.label,{vaerdi:+r.value,enhed:r.unit,aar:r.year,sikkerhed:r.confidence}])),samlet_vaerdi:Math.round(total),antal_papirer:pos.length,positioner:pos,vaerdi_pr_kontotype:types,realiseret_i_alt:Math.round(sum('realized')),udbytter_i_alt:Math.round(sum('div')),gebyrer_og_skat_i_alt:Math.round(sum('fees')),spredningsforslag:divSummary()}}
function divSummary(){
  try{const M=divModel();if(!M)return null;
    const pos=k=>{const sc=(secs[DIV_CAND[k].isin]||{}).skattekategori;return sc==='aktiebaseret'?'ja':sc==='kapitalindkomst'?'nej':'ikke tjekket'};
    const sw=M.pick.reduce((q,p)=>q+p[1],0)||1;
    return{beloeb_kr:M.X,
      udkast:M.pick.map(([k,w])=>({noegle:k,navn:DIV_CAND[k].navn,isin:DIV_CAND[k].isin,andel_pct:Math.round(w/sw*100),paa_positivliste:pos(k)})),
      observationer:M.why.map(w=>w[1]),
      noegletal_pct:{teknologi:Math.round(M.tech),usa:Math.round(M.usa),europa:Math.round(M.eu),emerging:Math.round(M.em),danmark:Math.round(M.dkP),enkeltaktier:Math.round(M.singleP),tema_etf:Math.round(M.themeP),global_kerne:Math.round(M.coreP)},
      aktiesparekonti_ledig_plads_kr:M.asks.map(x=>Math.max(0,Math.round(x.li.rem))),
      tilladte_noegler:Object.entries(DIV_CAND).map(([k,c])=>({noegle:k,navn:c.navn,isin:c.isin,paa_positivliste:pos(k)}))}}catch(e){console.warn(e);return null}}
function showAI(r,ts){
  const li=a=>(a||[]).map(x=>`<li>${esc(x)}</li>`).join('');
  $('aiOut').innerHTML=`<p>${esc(r.resume||'')}</p><div class="grid2" style="margin:1rem 0"><div><b>Fordeling</b><ul>${li(r.fordeling)}</ul></div><div><b>Risici</b><ul>${li(r.risici)}</ul></div></div>`+
   (r.forslag||[]).map(f=>`<div class="tip ${f.prioritet==='høj'?'bad':f.prioritet==='mellem'?'warn':''}"><div><b>${esc(f.titel)} <span class="chip mut">${esc(f.prioritet||'')}</span></b>${esc(f.begrundelse)}</div></div>`).join('')+
   `<p class="muted">Genereret ${esc(ts)} af Claude ud fra et resumé. Ikke personlig rådgivning, og kurs- og skattetal er fra appen.</p>`}
let aiNow=null;
function setAI(v){aiNow=v;showAI(v.r,v.ts);try{localStorage.setItem('aktier.ai',JSON.stringify(v));if(v.r.spredning)localStorage.setItem(DIV_ADJ_KEY,JSON.stringify({spredning:v.r.spredning,ts:v.ts}))}catch{}
  const l=(v.old||[]);$('aiOld').innerHTML=l.length?`<label class="muted">Tidligere analyser <select id="aiPick"><option value="">Nyeste (${esc(v.ts)})</option>${l.map((o,i)=>`<option value="${i}">${esc(o.ts)}</option>`).join('')}</select></label>`:'';
  const p=$('aiPick');if(p)p.onchange=()=>{const o=p.value===''?v:l[+p.value];showAI(o.r,o.ts)}}
try{const c=JSON.parse(localStorage.getItem('aktier.ai')||'null');if(c)setAI(c)}catch{}
$('aiBtn').onclick=()=>runAI();
/* Svarer {ok,msg}, så importen kan vise, hvordan det gik */
async function runAI(){
  const b=$('aiBtn');if(b.disabled)return{ok:false,msg:'En analyse er allerede i gang'};b.disabled=true;let res={ok:false,msg:'Analysen fejlede'};$('aiOut').innerHTML='<p class="muted">Tjekker årets regler og lofter …</p>';
  try{await refreshRules(false)}catch(e){console.warn(e)}
  $('aiOut').innerHTML='<p class="muted">Analyserer …</p>';
  try{
    const{data,error}=await sb.functions.invoke('aktie-analyse',{body:{summary:aiSummary()}});
    if(error)throw error;
    if(data.error==='no_key')res.msg='API-nøglen mangler',$('aiOut').innerHTML='<div class="tip warn"><div><b>API-nøgle mangler</b>Læg din Anthropic API-nøgle ind som secret <code>AKTIE_ANTHROPIC_API_KEY</code> i Supabase (Edge Functions → Secrets), og prøv igen.</div></div>';
    else if(data.error==='anthropic')res.msg=`Claude API fejlede (${data.status}) ${data.message||''}`,$('aiOut').innerHTML=`<div class="tip bad"><div><b>Claude API fejlede (${esc(data.status)})</b>${esc(data.message||'')}</div></div>`;
    else if(data.error==='parse')res.msg='Claudes svar kunne ikke læses. Prøv «Analysér portefølje» på forsiden',$('aiOut').innerHTML='<div class="tip warn"><div><b>Claudes svar kunne ikke læses</b>Prøv «Analysér portefølje» igen. Spredningsforslaget herunder er stadig det regelbaserede udkast.</div></div>';
    else if(data.error)throw new Error(data.error);
    else{const now=new Date(),v={r:data.result,ts:now.toLocaleString('da-DK'),at:now.toISOString(),old:aiNow?[{r:aiNow.r,ts:aiNow.ts},...(aiNow.old||[])].slice(0,12):[]};setAI(v);renderDiv();res={ok:true};
      const{error:e2}=await sb.from('aktie_state').upsert({key:'ai',value:v,updated_at:v.at});if(e2)console.warn('ai',e2)}
  }catch(e){if(!res.ok)res.msg=String(e.message||e);$('aiOut').innerHTML=`<div class="tip bad"><div><b>Kunne ikke lave analysen</b>${esc(e.message||e)}</div></div>`}
  b.disabled=false;return res}

async function fetchPrices(isins){const{data,error}=await sb.functions.invoke('aktie-prices',{body:{isins}});if(error)throw error;
  return{ok:data.results.filter(r=>r.ok).length,bad:data.results.filter(r=>!r.ok)}}
$('refreshPrices').onclick=async()=>{
  const isins=[...new Set([...compute().holdings.map(h=>h.isin),BENCH])];if(isins.length<2)return;
  const b=$('refreshPrices');b.disabled=true;$('priceMsg').textContent='Henter kurser…';
  try{
    const{ok,bad}=await fetchPrices(isins);
    $('priceMsg').textContent=`${ok} af ${isins.length} kurser opdateret`+(bad.length?` · mangler: ${bad.map(r=>nm(r.isin,r.isin)+' ('+r.reason+')').join(', ')}`:'');
    await reload(true);
  }catch(e){$('priceMsg').textContent='Kunne ikke hente kurser: '+(e.message||e)}
  b.disabled=false};
/* ---------- Teradyne RSU: egne vestinger ---------- */
function renderRsu(){
  const m={};rsu.forEach(r=>{const y=r.vest_date.slice(0,4),v=r.qty*r.price_usd*r.usd_dkk,o=m[y]||(m[y]={v:0,q:0,t:0});o.v+=v;o.q+=+r.qty;o.t+=+r.withheld_dkk||0});
  $('rsuList').innerHTML=rsu.length?`<div class="scroll"><table><tr><th>Dato</th><th>Ejer</th><th class="n">Antal</th><th class="n">Kurs (USD)</th><th class="n">USD/DKK</th><th class="n">Lønindkomst</th><th></th></tr>${[...rsu].sort((a,b)=>b.vest_date.localeCompare(a.vest_date)).map(r=>`<tr><td>${esc(r.vest_date)}</td><td>${esc(r.owner||'')}</td><td class="n">${fmt(r.qty,2)}</td><td class="n">${fmt(r.price_usd,2)}</td><td class="n">${fmt(r.usd_dkk,4)}</td><td class="n">${kr(r.qty*r.price_usd*r.usd_dkk)}</td><td><button class="danger" data-rsudel="${r.id}">Slet</button></td></tr>`).join('')}</table></div>
   <div class="cards" style="margin-top:1rem">${Object.keys(m).sort().reverse().map(y=>kpi('Lønindkomst '+y,kr(m[y].v),'',`<div class="muted" style="font-size:.8rem">${fmt(m[y].q,2)} aktier · anskaffelsessum ${fmt(m[y].v/m[y].q,2)} kr. pr. aktie${m[y].t?' · tilbageholdt skat '+kr(m[y].t):''}</div>`)).join('')}</div>`:'<p class="muted">Ingen vestinger endnu. Tilføj dem fra Fidelitys bekræftelser, så regner appen årets lønindkomst og anskaffelsessummen ud.</p>'}
$('rsuForm').onsubmit=async e=>{e.preventDefault();const f=e.target,row={owner:'Rune',vest_date:f.d.value,qty:+f.q.value,price_usd:+f.p.value,usd_dkk:+f.x.value,withheld_dkk:f.w.value===''?null:+f.w.value};
  const{data,error}=await sb.from('aktie_rsu').insert(row).select().single();if(error)return fejl(error);rsu.push(data);changed();f.reset();toast('Vesting tilføjet')};
document.addEventListener('click',async e=>{const id=e.target.dataset&&e.target.dataset.rsudel;if(!id||!await ask('Slet vestingen?','Det kan ikke fortrydes.','Slet'))return;
  const{error}=await sb.from('aktie_rsu').delete().eq('id',id);if(error)return fejl(error);rsu=rsu.filter(r=>r.id!==id);changed()});
if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
