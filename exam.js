// Eksamen: faste krav til agenterne, regnet på kurser fra live-datoen og frem. Ingen DOM og intet netværk.
// En bestået eksamen giver ingen ret til at handle. Den er kun et grundlag for, hvad ejerne vil overveje.
// Kravene er skrevet ned, før der var resultater. Bliver de ændret, skal det i loggen over forsøg.
const EXAM={minDays:126,fullDays:252,minSells:30,robust:.8,fallSlack:.05};
/* Disse går til eksamen. Rebalancering og månedsspar er målestok og følger mest indekset. */
const EXAM_RULES=['moenster','trend','dip','momentum'];
const EXAM_LABEL={rsi:'RSI-grænse',take:'gevinstmål',stop:'stop-loss',bars:'længste ejertid',sma:'gennemsnittets længde',band:'margin',fall:'faldets størrelse',days:'dage i faldet',top:'antal aktier',look:'periode for styrke'};
/* Ét tal ad gangen, 20 % ned og 20 % op. Hele tal bliver ved med at være hele. */
function examVariants(key){const out=[],T=PAPER_TUNE[key]||{};
  for(const n in T)for(const f of[.8,1.2]){const v=['look','band','fall','take','stop','rsi'].includes(n)?T[n]*f:Math.round(T[n]*f);if(v!==T[n])out.push({name:n,label:`${EXAM_LABEL[n]} ${f<1?'−':'+'}20 %`,tune:{[n]:v}})}
  return out}
const examDouble=c=>({...c,fee:Math.min(5,c.fee*2),minFee:Math.min(500,c.minFee*2),fx:Math.min(5,c.fx*2),spread:Math.min(5,c.spread*2)});
const examRet=P=>P.length>1?P[P.length-1].v/P[0].v-1:0;
const examCut=(P,from)=>{const i=P.findIndex(e=>e.d>=from);return i<0?[]:P.slice(i)};
function examFall(P){let top=0,dd=0;for(const e of P){top=Math.max(top,e.v);dd=Math.min(dd,e.v/top-1)}return dd}
/* Indeksets værdi på de samme dage som P */
function examIndex(P,b){let k=-1;return P.map(e=>{while(k+1<b.d.length&&b.d[k+1]<=e.d)k++;return{d:e.d,v:k<0?null:b.p[k]}})}
/* Normalfordelingens hale: chancen for et tal over t ved rent held */
function examTail(t){const z=Math.abs(t),k=1/(1+.2316419*z),p=Math.exp(-z*z/2)/Math.sqrt(2*Math.PI)*k*(.31938153+k*(-.356563782+k*(1.781477937+k*(-1.821255978+k*1.330274429))));return t>=0?p:1-p}
/* Chancen for, at mindst ét af n forsøg uden evner ville se så godt ud. Daglige forskelle til indekset regnes som uafhængige. */
function examLuck(P,I,n){const x=[];for(let i=1;i<P.length;i++)x.push(P[i].v/P[i-1].v-I[i].v/I[i-1].v);if(x.length<2)return null;
  const m=x.reduce((s,v)=>s+v,0)/x.length,sd=Math.sqrt(x.reduce((s,v)=>s+(v-m)**2,0)/(x.length-1));if(!(sd>0))return null;return 1-(1-examTail(m/sd*Math.sqrt(x.length)))**Math.max(1,n)}
/* Den største gevinst fra én aktie: salg, udbytte og åben gevinst lagt sammen */
function examBest(sells,open,divs){const g={},add=(i,v)=>{g[i]=(g[i]||0)+v};sells.forEach(t=>add(t.isin,t.pnl));open.forEach(h=>add(h.isin,h.gain));divs.forEach(x=>add(x.isin,x.value));
  return Object.entries(g).map(([isin,v])=>({isin,v})).sort((a,b)=>b.v-a.v)[0]||null}
/* x: {P, index:{d,p}, sells, fees, best, double, variants, trials}. double og variants er afkast fra nye gennemregninger af en regelagent.
   Mangler double, trækkes de betalte omkostninger fra én gang til (AI-agenterne kan ikke køres om).
   Status: ok, no eller early. Før minDays bliver intet krav bedømt. practice: gamle kurser, uden krav om tid og antal. */
function examJudge(x,practice){
  const P=x.P,I=examIndex(P,x.index),days=Math.max(0,P.length-1),has=days>0&&I[0].v!=null,early=!has||days<EXAM.minDays,ix=has?examRet(I):null,v0=P.length?P[0].v:1,end=P.length?P[P.length-1].v:1;
  const G=[],g=(id,ok,val)=>G.push({id,status:early||ok==null?'early':ok?'ok':'no',val:early?null:val});
  const ret=has?examRet(P):null,dbl=x.double!=null?x.double:(end-x.fees)/v0-1;
  if(!practice){G.push({id:'time',status:days>=EXAM.fullDays?'ok':'early',val:days});G.push({id:'sells',status:x.sells>=EXAM.minSells?'ok':'early',val:x.sells})}
  g('index',ret>ix,ret-ix);g('double',dbl>ix,dbl-ix);
  if(x.variants){const w=x.variants.filter(v=>v.ret>ix);g('robust',x.variants.length?w.length/x.variants.length>=EXAM.robust:null,{won:w.length,of:x.variants.length,lost:x.variants.filter(v=>v.ret<=ix).map(v=>v.label)})}
  else{const b=x.best&&x.best.v>0?x.best:null,r=(end-(b?b.v:0))/v0-1;g('single',r>ix,{diff:r-ix,isin:b&&b.isin})}
  const f=has?examFall(P):0,fi=has?examFall(I):0;g('fall',f>=fi-EXAM.fallSlack,{own:f,index:fi});
  return{days,early,ret,ix,gates:G,verdict:G.some(q=>q.status==='no')?'no':G.some(q=>q.status==='early')?'early':'ok',luck:early?null:examLuck(P,I,x.trials||1)}}
/* En regelagent. run(key,cfg,tune) spiller forløbet igen. De dyre gennemregninger springes over, så længe det er for tidligt at bedømme. */
function examRule(key,base,index,cfg,run,from,trials,practice){
  const at=r=>examCut(r.equity,from),P=at(base),T=base.trades.filter(t=>t.d>=from),early=P.length-1<EXAM.minDays;
  const again=(c,t)=>{const r=run(key,c,t);return r.ok?examRet(at(r)):-1};
  return examJudge({P,index,sells:T.filter(t=>t.pnl!=null).length,fees:0,double:early?0:again(examDouble(cfg)),variants:early?[]:examVariants(key).map(v=>({...v,ret:again(cfg,v.tune)})),trials},practice)}
/* Eksamen begynder forfra, når en agent ændres. Ellers kunne en regel vælges, efter resultatet var kendt. */
function examFrom(agent,live,log,aiLog){let d=live;const R=aiLog?null:EXAM_RULES.includes(agent);
  for(const r of log)if(r.nulstiller&&r.d>d&&(r.agent===agent||(!r.agent&&R)))d=r.d;
  let m=null;for(const l of aiLog||[]){if(!l.model||!l.syn)continue;if(m&&l.model!==m&&l.d>d)d=l.d;m=l.model}
  return d}
/* Loggen samlet: forsøg af samme slags med samme udfald fra samme dag bliver én gruppe, nyeste først */
function trialGroups(log){const G=new Map;for(const t of[...log].reverse()){const k=[t.d,t.slags,t.udfald].join('|');G.has(k)?G.get(k).push(t):G.set(k,[t])}return[...G.values()].sort((a,b)=>a[0].d<b[0].d?1:a[0].d>b[0].d?-1:0)}
