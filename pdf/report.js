// Звіт про одне авто у PDF (A4). Дані готує index.html, тут лише верстка.
window.carReport=(d,fonts,logo)=>{
 const doc=new jspdf.jsPDF({unit:'mm',format:'a4',compress:true}),L=16,R=194,W=R-L,BOT=278;
 for(const [k,b] of Object.entries(fonts)){doc.addFileToVFS(k+'.ttf',b);doc.addFont(k+'.ttf','M',k)}
 const INK=[27,29,34],MUT=[93,97,107],ACC=[10,111,220],LINE=[217,220,227],SOFT=[241,243,247],HOT=[196,38,29];
 // символи, яких немає у шрифті (емодзі тощо), прибираємо, щоб не було порожніх квадратів
 const cl=s=>String(s??'').normalize('NFC').replace(/\s+/g,m=>/[\u00a0\u202f]/.test(m)?'\u00a0':' ').replace(/[^\x20-\x7e\u00a0-\u017f\u02bc\u0400-\u045f\u0490\u0491\u2010-\u2026\u20ac\u20b4\u2116]/g,'').trim();
 const set=(size,col=INK,bold=false)=>{doc.setFont('M',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(...col)};
 const lh=s=>s*.3528*1.32;
 const wrap=(t,w)=>{const o=[];for(const l of doc.splitTextToSize(cl(t),w)){let s=l;while(doc.getTextWidth(s)>w&&s.length>1){let n=s.length-1;while(n>1&&doc.getTextWidth(s.slice(0,n))>w)n--;o.push(s.slice(0,n));s=s.slice(n)}o.push(s)}return o};
 let y=16;
 const page=()=>{doc.addPage();y=18};
 const need=h=>{if(y+h>BOT){page();return true}return false};
 const rule=(yy,c=LINE)=>{doc.setDrawColor(...c);doc.setLineWidth(.25);doc.line(L,yy,R,yy)};
 const h2=(t,keep=20)=>{need(12+keep);y+=6;set(14,INK,true);doc.text(t,L,y+4);y+=9};

 // шапка: ліворуч назва, номер, VIN; праворуч лого, під ним назва додатку
 const BW=46,LS=26,BX=R-BW/2,top=y,tw=W-BW-8;
 doc.addImage(logo,'JPEG',BX-LS/2,y,LS,LS);
 set(15,INK,true);doc.text('Odo',BX,y+LS+6.5,{align:'center'});
 set(9.5,MUT);doc.text(_t('сервісна книжка авто'),BX,y+LS+11.5,{align:'center'});
 set(21,INK,true);for(const l of wrap(d.name,tw)){doc.text(l,L,y+6);y+=lh(21)}
 y+=2;
 if(d.plate){set(14,INK,true);const t=cl(d.plate),w=doc.getTextWidth(t)+14;doc.setDrawColor(...INK);doc.setLineWidth(.5);doc.setFillColor(255,255,255);doc.roundedRect(L,y,w,8.6,1.4,1.4,'FD');
  doc.setFillColor(26,63,160);doc.rect(L+.3,y+.8,5.6,7,'F');doc.setFillColor(79,168,224);doc.rect(L+1.2,y+1.6,3.8,1.3,'F');doc.setFillColor(255,233,77);doc.rect(L+1.2,y+2.9,3.8,1.3,'F');
  set(5.5,[255,255,255],true);doc.text('UA',L+3.1,y+6.9,{align:'center'});set(14,INK,true);doc.text(t,L+9.5,y+6);y+=12}
 if(d.vin){set(9.5,MUT);doc.text('VIN',L,y+3.5);set(10.5,INK,true);doc.text(cl(d.vin),L+9,y+3.5);y+=6}
 y=Math.max(y,top+LS+13)+6;

 // технічні дані: три колонки
 {const cw=W/3;for(let i=0;i<d.specs.length;i+=3){const row=d.specs.slice(i,i+3).map(([a,b])=>{set(10.5,INK,true);return [a,wrap(b||_t('Не вказано'),cw-6),!b]}),h=5+Math.max(...row.map(r=>r[1].length))*lh(10.5)+3;need(h);
  row.forEach(([a,b,no],j)=>{const x=L+j*cw;set(8.5,MUT);doc.text(a,x,y+3);set(10.5,no?MUT:INK,!no);b.forEach((l,k)=>doc.text(l,x,y+8+k*lh(10.5)))});y+=h}}

 // підсумок
 y+=2;need(20);doc.setFillColor(...SOFT);doc.roundedRect(L,y,W,18,3,3,'F');
 d.totals.forEach(([a,b],i)=>{const x=L+5+i*W/3;set(8.5,MUT);doc.text(a,x,y+6);set(14,INK,true);doc.text(cl(b),x,y+13)});y+=20;

 if(d.next.length){h2(_t('Що далі'),8);for(const n of d.next){set(10.5);const a=wrap(n.title,W*.5);set(9.5);const b=wrap(n.when,W*.44),h=Math.max(a.length*lh(10.5),b.length*lh(9.5))+3;need(h);
  set(10.5);a.forEach((l,i)=>doc.text(l,L,y+4+i*lh(10.5)));set(9.5,n.late?HOT:MUT,n.late);b.forEach((l,i)=>doc.text(l,R,y+4+i*lh(9.5),{align:'right'}));y+=h;rule(y);y+=1}}

 if(d.types.length){h2(_t('Витрати за видами робіт'),10);const mx=d.types[0].sum;for(const t of d.types){need(8);set(10);doc.text(cl(t.name),L,y+4);set(10,INK,true);doc.text(cl(t.text),R,y+4,{align:'right'});
  const x=L+52,w=R-34-x;doc.setFillColor(...SOFT);doc.roundedRect(x,y+1.4,w,3,1.5,1.5,'F');doc.setFillColor(...ACC);doc.roundedRect(x,y+1.4,Math.max(3,w*t.sum/mx),3,1.5,1.5,'F');y+=7}}

 // історія за роками: зліва дата й пробіг, посередині роботи, справа ціна
 h2(_t('Історія обслуговування'),26);
 if(!d.years.length){set(10.5,MUT);doc.text(_t('Записів ще немає.'),L,y+4);y+=8}
 const X=L+34,MW=W-34-32;
 for(const g of d.years){
  const head=more=>{doc.setFillColor(...SOFT);doc.roundedRect(L,y,W,8,1.5,1.5,'F');set(11,INK,true);doc.text(g.year+(more?_t(' (продовження)'):''),L+3,y+5.5);if(!more){set(10,MUT);doc.text(cl(g.sum),R-3,y+5.5,{align:'right'})}y+=11};
  if(y+30>BOT)page();head();
  g.recs.forEach((r,ri)=>{
   // запис складаємо в рядки, щоб довгий міг перейти на наступну сторінку
   const rows=[],add=(t,s,c,b,w=MW,price='')=>{set(s,c,b);wrap(t,w).forEach((l,i)=>rows.push({l,s,c,b,p:i?'':price}))};
   add(r.title,11,INK,true);if(r.text)for(const t of r.text.split('\n'))if(t.trim())add(t,9.5,INK,false);add(r.sub,9,MUT,false);if(r.by)add(_t('Виконавець: ')+r.by,9,INK,false);
   for(const [n,p] of r.lines)add(n,9.5,INK,false,MW-28,p);
   const h=rows.reduce((a,x)=>a+lh(x.s)+.3,0);
   if(y+(ri?Math.min(h,60)+4:Math.min(h,18))>BOT){page();head(true)}
   set(10);doc.text(cl(r.date),L,y+4);set(9.5,MUT);doc.text(cl(r.km),L,y+9);set(11,ACC,true);doc.text(cl(r.cost),R,y+4,{align:'right'});
   const y0=y;for(const x of rows){if(y+lh(x.s)>BOT){page();head(true)}set(x.s,x.c,x.b);doc.text(x.l,X,y+4);if(x.p)doc.text(cl(x.p),X+MW,y+4,{align:'right'});y+=lh(x.s)+.3}
   if(y>y0)y=Math.max(y,y0+10.5);y+=2.5;if(ri<g.recs.length-1)rule(y);y+=2.5});
  y+=2}
 const n=doc.getNumberOfPages();for(let i=1;i<=n;i++){doc.setPage(i);rule(284);set(8.5,MUT);doc.text(cl(_L`${d.name}${d.plate?', '+d.plate:''}. Звіт від ${d.made}`),L,289);doc.text(_L`${i} з ${n}`,R,289,{align:'right'})}
 doc.setProperties({title:_t('Сервісна книжка: ')+cl(d.name)});
 return {blob:doc.output('blob'),pages:n}};
