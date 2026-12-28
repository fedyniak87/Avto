// те, чого немає у вбудованому браузері Android: збереження файлів, «Поширити», колір рядка стану
(()=>{if(window.__odo||!window.OdoApp)return;window.__odo=true;
 const b64=b=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.slice(r.result.indexOf(',')+1));r.onerror=no;r.readAsDataURL(b)});
 document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('a[download]');if(!a||!a.href.startsWith('blob:'))return;e.preventDefault();
  fetch(a.href).then(r=>r.blob()).then(async b=>OdoApp.save(a.download,b.type,await b64(b)))},true);
 navigator.canShare=d=>!!d&&(!d.files||d.files.length===1);
 navigator.share=async d=>{const f=d.files&&d.files[0];if(f)OdoApp.shareFile(f.name,f.type,await b64(f));else OdoApp.shareText([d.text,d.url].filter(Boolean).join(' '))};
 const m=document.querySelector('meta[name=theme-color]'),paint=()=>OdoApp.theme(document.documentElement.dataset.theme==='light');
 if(m)new MutationObserver(paint).observe(m,{attributes:true});paint();
 // кнопка «назад»: закрити вікно, потім повернутися в гараж, а з гаража вийти
 window.__back=()=>{const D=document.querySelectorAll('dialog[open]');if(D.length){D[D.length-1].close();return true}
  const mode=document.body.dataset.mode,p=document.querySelector('[data-page]:not([hidden])');
  if((mode==='in'||mode==='demo')&&p&&p.dataset.page!=='garage'){document.querySelector('[data-go='+(p.dataset.page==='admin'?'profile':'garage')+']').click();return true}return false}})();
