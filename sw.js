// Appens egne filer: nyeste version fra nettet, men højst 3 sekunders ventetid, før den gemte bruges.
// Filer i vendor/ har versionen i navnet og hentes kun én gang. Hæv C, når listen ændres.
const C='aktier-v7';
const SHELL=['./','manifest.json','bronimo-settings.js','bronimo-sheet.js','passkey.js','store.js','style.css','look.css','calc.js','importtjek.js','placement.js','app.js','agenter.html','agenter.js','orders.js','paper.js','exam.js','vendor/supabase-2.120.0.js','vendor/chart-4.4.1.js','icons/icon-192.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('aktier-')&&x!==C).map(x=>caches.delete(x)))).then(()=>clients.claim())));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  const hit=()=>caches.match(e.request,{ignoreSearch:true});
  if(u.pathname.includes('/vendor/')){e.respondWith(hit().then(r=>r||fetch(e.request)));return}
  const net=fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const c=r.clone();caches.open(C).then(x=>x.put(e.request,c))}return r});
  e.waitUntil(net.catch(()=>{}));
  const slow=new Promise(ok=>setTimeout(ok,3000)).then(hit).then(r=>r||net);
  e.respondWith(Promise.race([net,slow]).catch(()=>hit().then(r=>r||Response.error())))});
