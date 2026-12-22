// Lokal kopi af data (IndexedDB), så appen viser tal med det samme og kun henter nye kurser.
// Kopien hører til den bruger, der er logget ind, og slettes ved log ud.
const Store=(()=>{
  let dbp=null;
  const open=()=>dbp||(dbp=new Promise((ok,no)=>{const r=indexedDB.open('aktier',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)}));
  const run=async(mode,f)=>{try{const db=await open();return await new Promise((ok,no)=>{const t=db.transaction('kv',mode),q=f(t.objectStore('kv'));
    t.oncomplete=()=>ok(q&&q.result);t.onerror=t.onabort=()=>no(t.error)})}catch(e){console.warn('lokal kopi',e);return null}};
  return{get:k=>run('readonly',s=>s.get(k)),set:(k,v)=>run('readwrite',s=>s.put(v,k)),clear:()=>run('readwrite',s=>s.clear())}})();
