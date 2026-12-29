const C='avto-v141',OCR='avto-ocr-1',F=['./','index.html','cloud.js','i18n.js','faq.js','tyres.js','manifest.webmanifest','icon-192.png','apple-touch-icon.png','pdf/jspdf.min.js','pdf/report.js','pdf/regular.ttf','pdf/bold.ttf','pdf/logo.jpg','fonts/mulish-cyrillic.woff2','fonts/mulish-latin.woff2','fonts/mulish-cyrillic-ext.woff2','fonts/mulish-latin-ext.woff2','fonts/robotoc-latin.woff2','fonts/robotoc-cyrillic.woff2'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(f=>new Request(f,{cache:'no-cache'})))));self.skipWaiting()});
// на тому ж сайті живе ще один додаток, тому чистимо лише свої кеші. Розпізнавання VIN (OCR, 7 МБ) переживає оновлення: якщо міняємо файли в ocr/, піднімаємо номер у його назві
self.addEventListener('activate',e=>e.waitUntil(Promise.all([self.clients.claim(),caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('avto-')&&x!==C&&x!==OCR).map(x=>caches.delete(x))))])));
const tag=r=>r.headers.get('etag')||r.headers.get('last-modified');
// запити до бази й входу не чіпаємо: кешуємо лише власні файли
self.addEventListener('fetch',e=>{const q=e.request,u=new URL(q.url);if(q.method!=='GET'||u.origin!==location.origin)return;
 const ocr=u.pathname.includes('/ocr/');
 e.respondWith(caches.open(ocr?OCR:C).then(async c=>{const hit=await c.match(q);if(hit&&ocr)return hit;
  // збережене віддаємо одразу, не чекаючи мережі, а у фоні звіряємо із сервером: змінене буде вже наступного разу
  const net=fetch(u.href,{cache:'no-cache'}).then(async r=>{if(r.ok&&!(hit&&tag(r)&&tag(r)===tag(hit)))await c.put(q,r.clone());return r});
  if(!hit)return net;e.waitUntil(net.catch(()=>{}));return hit}))});
