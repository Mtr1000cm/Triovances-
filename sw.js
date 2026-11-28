const V='tv-v3';
const FILES=['./','index.html','app.js','calc.js','manifest.json','logo.jpg','icon-192.png','icon-512.png','html-to-image.js','jspdf.umd.min.js','xlsx.full.min.js','Code.gs',
'cairo-arabic-400-normal.woff2','cairo-latin-400-normal.woff2','cairo-arabic-700-normal.woff2','cairo-latin-700-normal.woff2','cairo-arabic-800-normal.woff2','cairo-latin-800-normal.woff2'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>Promise.all(FILES.map(f=>fetch(f,{cache:'no-cache'}).then(r=>r.ok&&c.put(f,r)).catch(()=>{})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return;
  // always ask the server first (bypassing the browser cache) so updates arrive immediately; offline → saved copy
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const c=r.clone();caches.open(V).then(x=>x.put(e.request,c));}return r;}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||caches.match('index.html'))));
});
