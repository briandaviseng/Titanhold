// Titanhold service worker. Network-first: whenever you are online the newest files are used and the
// cache is refreshed; the cache is only the offline fallback. Re-uploading files needs no version bump.
const CACHE='titanhold',CORE=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{self.skipWaiting();
e.waitUntil(caches.open(CACHE).then(c=>Promise.all(CORE.map(f=>fetch(f,{cache:'reload'}).then(r=>r.ok&&c.put(f,r)).catch(()=>{})))))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==CACHE).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('message',e=>{if(e.data&&e.data.type==='SKIP_WAITING')self.skipWaiting()});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
e.respondWith(fetch(r.url,{cache:'no-cache'}).then(n=>{if(n.ok){const c=n.clone();caches.open(CACHE).then(x=>x.put(r,c))}return n})
.catch(()=>caches.match(r,{ignoreSearch:true}).then(m=>m||(r.mode==='navigate'?caches.match('index.html'):Response.error()))))});
