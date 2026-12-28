const C='avto-v67',F=['./','index.html','cloud.js','i18n.js','tyres.js','manifest.webmanifest','icon-192.png','icon-512.png','icon-maskable.png','apple-touch-icon.png','pdf/jspdf.min.js','pdf/report.js','pdf/regular.ttf','pdf/bold.ttf','pdf/logo.jpg','fonts/mulish-cyrillic.woff2','fonts/mulish-latin.woff2','fonts/mulish-cyrillic-ext.woff2','fonts/mulish-latin-ext.woff2'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(f=>new Request(f,{cache:'reload'})))));self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
// на тому ж сайті живе ще один додаток, тому чистимо лише свої кеші
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('avto-')&&x!==C).map(x=>caches.delete(x))))));
// запити до бази й входу не чіпаємо: кешуємо лише власні файли та шрифт
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||!(u.origin===location.origin||/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)))return;
// власні файли завжди звіряємо з сервером, щоб оновлення не застрягало в кеші браузера
e.respondWith((u.origin===location.origin?fetch(u.href,{cache:'no-cache'}):fetch(e.request)).then(r=>{if(r.ok){const c=r.clone();caches.open(C).then(x=>x.put(e.request,c))}return r}).catch(()=>caches.match(e.request)))});
