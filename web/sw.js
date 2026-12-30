// Offline copy of the app. The network is tried first so a new version is picked up straight away.
const FILES=['./','index.html','docx.js','add.js','tuner.js','pdf.min.js','pdf.worker.min.js','manifest.webmanifest','icon-180.png','icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open('chords').then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('fetch',e=>{
 const url=new URL(e.request.url);
 if(e.request.method!=='GET'||url.origin!==location.origin||url.pathname.endsWith('/fetch'))return;
 e.respondWith(fetch(e.request).then(r=>{
  if(r.ok){const copy=r.clone();e.waitUntil(caches.open('chords').then(c=>c.put(e.request,copy)))}
  return r;
 }).catch(()=>caches.match(e.request,{ignoreSearch:true})));
});
