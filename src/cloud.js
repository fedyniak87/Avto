// Вхід і хмарна база (Firebase). Збірка у ../cloud.js:
//   npm i firebase esbuild && npx esbuild src/cloud.js --bundle --minify --format=iife --target=safari15 --alias:re2js=./src/no-re2js.js --legal-comments=linked --define:process.env.TEST=undefined --outfile=cloud.js
// apiKey не секретний: доступ до даних обмежують правила Firestore (users/{uid} бачить лише власник, shared/{авто} бачать його водії).
// Правила для shared та invites лежать у firestore-shared.rules.
import {initializeApp} from 'firebase/app';
import {initializeAuth,indexedDBLocalPersistence,browserLocalPersistence,onAuthStateChanged,createUserWithEmailAndPassword,updateProfile,
 signInWithEmailAndPassword,sendPasswordResetEmail,sendEmailVerification,signOut,deleteUser,reauthenticateWithCredential,EmailAuthProvider,verifyBeforeUpdateEmail,connectAuthEmulator} from 'firebase/auth';
import {initializeFirestore,persistentLocalCache,persistentMultipleTabManager,collection,doc,onSnapshot,writeBatch,
 getDocsFromServer,getDoc,setDoc,Bytes,deleteDoc,serverTimestamp,query,limit,where,getDocFromServer,runTransaction,updateDoc,deleteField,arrayUnion,arrayRemove,Timestamp,waitForPendingWrites,disableNetwork,enableNetwork,terminate,clearIndexedDbPersistence} from 'firebase/firestore';

const app=initializeApp({apiKey:'AIzaSyDzBCjCJPmhDk9pTEkz3gDBro75ABao-Is',authDomain:'avto-e3d1f.firebaseapp.com',projectId:'avto-e3d1f',
 storageBucket:'avto-e3d1f.firebasestorage.app',messagingSenderId:'677299899003',appId:'1:677299899003:web:861240367eec590e5d70de'});
const auth=initializeAuth(app,{persistence:[indexedDBLocalPersistence,browserLocalPersistence]});
auth.languageCode=document.documentElement.lang==='en'?'en':'uk';
if(process.env.TEST)connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
const db=initializeFirestore(app,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})});

// документи до записів (чеки, накладні): users/{uid}/files/{id}_{i}, шматками, бо один документ бази не більший за 1 МБ.
// у самому записі лежать лише назва, розмір і кількість шматків n
const PART=900000,part=(id,i,cid)=>cid?sref(cid,'files',id+'_'+i):doc(col('files'),id+'_'+i);
const KINDS=['cars','recs'],known={cars:new Map(),recs:new Map()},sref=(cid,...p)=>doc(db,'shared',cid,...p),scol=(cid,k)=>collection(db,'shared',cid,k),me=()=>auth.currentUser.uid;
let stops=[],sent='';
// лічильник для адмін-панелі: stats/{uid} містить лише кількість авто й дати, без імені, пошти та записів
function report(n){const u=auth.currentUser;if(!u||sent===u.uid+n)return;sent=u.uid+n;
 setDoc(doc(db,'stats',u.uid),{cars:n,since:Date.parse(u.metadata.creationTime)||0,seen:serverTimestamp()}).catch(()=>{})}
const col=k=>collection(db,'users',auth.currentUser.uid,k);
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
const str=v=>JSON.stringify(canon(v));
// ops: [ref, дані] записати, [ref, null] стерти, [ref, поля, true] змінити лише ці поля
async function commit(ops,size=400){const all=[];
 for(let i=0;i<ops.length;i+=size){const b=writeBatch(db);ops.slice(i,i+size).forEach(([ref,v,up])=>up?b.update(ref,v):v?b.set(ref,v):b.delete(ref));all.push(b.commit())}
 await Promise.all(all)}

// ---- спільні авто. Поки авто має одного водія, воно лежить у users/{uid}. Коли власник запрошує другого,
// авто переїжджає в shared/{id}: поля авто + owner, members (uid водіїв), names (імена), ord (місце в гаражі кожного);
// записи в shared/{id}/recs (by = хто вніс), документи в shared/{id}/files. invites/{код} діє добу й один раз.
// kc: авто, kr: записи кожного авто; обидва тримають рядки str(), як і known
let kc=new Map(),kr=new Map(),recStops=new Map(),fresh=new Set(),hide=new Set(),named=new Set(),shown=false,shOk=false,shDone=false,emit=()=>{},listen=()=>{},reopen=()=>{};
const META=new Set(['id','pos','owner','members','names','ord','via']);
// поки авто є і в users, і в shared, переїзд не завершено: показуємо старе
const vis=id=>kc.has(id)&&!hide.has(id)&&!known.cars.has(id)&&!forSale(kc.get(id));
// передача новому власнику: копія авто в shared/{новий id} з полем sale={from,code,exp}. У гаражі її не показуємо,
// поки покупець не прийме за кодом: тоді він стає єдиним водієм і власником, а продавець доступу до копії вже не має.
// Записи в копії мають by:'prev' (попередній власник), змінити їх не можна
const forSale=v=>v.includes('"sale":{'),CARF=['name','brand','model','year','plate','vin','fuel','vol','gear','drive','tyre','tyre2','km','oil','photo'];
const newCode=()=>{const A='ABCDEFGHJKMNPQRSTUVWXYZ23456789';return [...crypto.getRandomValues(new Uint32Array(8))].map(x=>A[x%A.length]).join('')};
const mine=()=>query(collection(db,'shared'),where('members','array-contains',me()));
const myName=()=>auth.currentUser.displayName||'';
const err=code=>Object.assign(Error(code),{code});
// без інтернету запис у базу чекає безкінечно, тому кожен крок має межу
const lim=(p,ms=30000)=>{let t;return Promise.race([p,new Promise((_,no)=>t=setTimeout(()=>no(err('net')),ms))]).finally(()=>clearTimeout(t))};
const settled=()=>lim(waitForPendingWrites(db),10000);
// міняємо лише змінені поля, а нотатки додаємо й прибираємо поштучно: так двоє не затирають правки одне одного
function carOps(cid,was,now){const u={},ops=[];
 for(const k of new Set([...Object.keys(was),...Object.keys(now)]))if(!META.has(k)&&k!=='notes'&&str(was[k]??null)!==str(now[k]??null))u[k]=now[k]===undefined?deleteField():now[k];
 if(now.pos!==was.pos&&now.pos!==undefined)u['ord.'+me()]=now.pos;
 const a=was.notes||[],b=now.notes||[],A=new Set(a.map(str)),B=new Set(b.map(str)),out=a.filter(n=>!B.has(str(n))),add=b.filter(n=>!A.has(str(n)));
 if(out.length)u.notes=arrayRemove(...out);
 if(Object.keys(u).length)ops.push([sref(cid),u,true]);
 if(add.length)ops.push([sref(cid),{notes:arrayUnion(...add)},true]);
 return ops}
// записи з users у shared: спершу документи (own = фото техпаспорта самого авто), потім самі записи
async function copyIn(cid,recs,own=[]){for(const r of [...recs,{files:own}])for(const f of r.files||[])for(let i=0;i<f.n;i++){
  const x=await lim(getDoc(part(f.id,i)));if(x.exists())await lim(setDoc(part(f.id,i,cid),{d:x.data().d,by:me()}),90000)}
 await lim(commit(recs.map(({id,...r})=>[sref(cid,'recs',id),{...r,id,car:cid,by:me()}]),10),60000)}
const privRecs=async id=>(await lim(getDocsFromServer(query(col('recs'),where('car','==',id))))).docs.map(d=>({...d.data(),id:d.id}));
// авто стираємо першим: з цієї миті показуємо спільне, а решту вже можна прибирати не поспішаючи
async function dropPriv(id,recs,own=[]){await lim(commit([[doc(col('cars'),id),null],...recs.map(r=>[doc(col('recs'),r.id),null])]),60000);
 commit([...recs,{files:own}].flatMap(r=>(r.files||[]).flatMap(f=>Array.from({length:f.n},(_,i)=>[part(f.id,i),null])))).catch(()=>{})}
async function destroy(cid){await lim(commit((await lim(getDocsFromServer(scol(cid,'recs')))).docs.map(d=>[d.ref,null]),10),60000);
 for(let q;!(q=await lim(getDocsFromServer(query(scol(cid,'files'),limit(5))),60000)).empty;)await lim(commit(q.docs.map(d=>[d.ref,null])));
 await lim(deleteDoc(sref(cid)))}

window.Cloud={
 onUser:f=>onAuthStateChanged(auth,f),
 user:()=>auth.currentUser,
 async signUp(mail,pass,name){const c=await createUserWithEmailAndPassword(auth,mail,pass);
  // акаунт уже створено, тож збій з іменем не помилка: його можна вписати в налаштуваннях
  await updateProfile(c.user,{displayName:name}).catch(()=>{});sendEmailVerification(c.user).catch(()=>{})},
 rename:name=>updateProfile(auth.currentUser,{displayName:name}),
 // пошта зміниться лише після натискання посилання в листі на нову адресу; тоді Firebase завершує сеанс і треба увійти знову
 async changeMail(mail,pass){const u=auth.currentUser;await reauthenticateWithCredential(u,EmailAuthProvider.credential(u.email,pass));await verifyBeforeUpdateEmail(u,mail)},
 refresh:()=>auth.currentUser?.reload(),
 // оновити вручну: зʼєднуємося з базою наново (після сну телефона звʼязок буває мертвий) і чекаємо її відповіді; зміни приходять у watch.
 // soft: лише перевірити звʼязок, бо триває дія, яку обрив зіпсував би
 async pull(soft){if(!soft){disableNetwork(db).catch(()=>{});await lim(enableNetwork(db),12000)}await lim(getDocsFromServer(query(col('cars'),limit(1))),12000)},
 signIn:(mail,pass)=>signInWithEmailAndPassword(auth,mail,pass),
 reset:mail=>sendPasswordResetEmail(auth,mail),
 verify:()=>sendEmailVerification(auth.currentUser),
 // стежить за даними акаунта, своїми та спільними; got(kind, записи, чиЗСервера)
 watch(got,bad){this.stop();const srv={cars:false,recs:false},tries=new Map(),J=m=>[...m.values()].map(x=>JSON.parse(x));
  emit=()=>{if(!shown)return;const ids=[...kc.keys()].filter(vis);
   if(srv.cars||known.cars.size||ids.length||srv.any)got('cars',[...J(known.cars),...ids.map(i=>JSON.parse(kc.get(i)))],srv.cars&&shDone);
   got('recs',[...J(known.recs).filter(r=>!ids.includes(r.car)),...ids.flatMap(i=>J(kr.get(i)||new Map()))],srv.recs);
   // спільне авто рахуємо один раз, у його власника
   if(srv.cars&&shDone)report(known.cars.size+ids.filter(i=>JSON.parse(kc.get(i)).owner===me()).length)};
  // база повідомляє й тоді, коли змінилася лише службова позначка «збережено»; самі дані ті самі, тож екран не чіпаємо
  for(const k of KINDS){let first=true;stops.push(onSnapshot(col(k),{includeMetadataChanges:true},s=>{const live=!s.metadata.fromCache;if(!first&&!s.docChanges().length&&(srv[k]||!live))return;first=false;srv.any=true;
   known[k]=new Map(s.docs.map(d=>[d.id,str({...d.data(),id:d.id})]));if(live)srv[k]=true;emit()},bad))}
  listen=id=>{if(recStops.has(id)||hide.has(id)||!kc.has(id))return;let first=true;
   recStops.set(id,onSnapshot(scol(id,'recs'),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache)fresh.add(id);if(!first&&!s.docChanges().length)return;first=false;
    kr.set(id,new Map(s.docs.map(d=>[d.id,str({...d.data(),id:d.id,car:id})])));emit()},
    // доступ щойно забрали або авто ще не дійшло до сервера
    ()=>{recStops.delete(id);const n=(tries.get(id)||0)+1;tries.set(id,n);if(n<6)setTimeout(()=>listen(id),2000*n)}))};
  let off=null;
  reopen=()=>{off?.();off=onSnapshot(mine(),{includeMetadataChanges:true},s=>{shOk=true;
   kc=new Map(s.docs.map(d=>{const {ord,via,...x}=d.data(),o={...x,id:d.id},p=ord?.[me()];if(p!==undefined)o.pos=p;return [d.id,str(o)]}));
   for(const [id,f] of recStops)if(!kc.has(id)){f();recStops.delete(id);kr.delete(id);fresh.delete(id)}
   for(const id of kc.keys())listen(id);
   if(!s.metadata.fromCache){shDone=true;const n=myName();if(n)for(const d of s.docs)if(d.data().names?.[me()]!==n&&!d.metadata.hasPendingWrites&&!named.has(d.id+n)){named.add(d.id+n);updateDoc(d.ref,{['names.'+me()]:n}).catch(()=>{})}}
   if(shDone||kc.size)shown=true;emit()},
   // правил для спільних авто в базі ще немає: решта працює як раніше
   ()=>{shOk=false;shDone=shown=true;kc=new Map();emit()})};
  reopen();const t=setTimeout(()=>{if(!shown){shown=true;emit()}},2500);
  stops.push(()=>{clearTimeout(t);off?.()})},
 // чи записи спільного авто вже прийшли із сервера
 fresh:id=>fresh.has(id),
 // авто зі свого гаража стає спільним; безпечно повторити, якщо обірвалося
 async share(id){if(vis(id))return;await settled();await lim(getDocsFromServer(mine()));if(!shOk)reopen();hide.add(id);
  try{const c=await lim(getDocFromServer(doc(col('cars'),id)));if(!c.exists())throw err('gone');
   const recs=await privRecs(id),{pos,...d}=c.data(),u=me();
   await lim(setDoc(sref(id),{...d,owner:u,members:[u],names:{[u]:myName()},ord:pos===undefined?{}:{[u]:pos}}));
   await copyIn(id,recs,d.files);
   // спершу дочекатися спільних записів, а тоді прибрати старе: авто не блимає й не зникає з екрана
   hide.delete(id);listen(id);for(let i=0;i<100&&!(kc.has(id)&&fresh.has(id));i++)await new Promise(r=>setTimeout(r,100));
   if(!fresh.has(id))throw err('net');await dropPriv(id,recs,d.files)}
  finally{hide.delete(id);listen(id);emit()}},
 async invite(cid){const code=newCode(),exp=Date.now()+864e5;
  await lim(runTransaction(db,async t=>{t.set(doc(db,'invites',code),{car:cid,by:me(),exp:Timestamp.fromMillis(exp)})}));return {code,exp}},
 // o = що ще передати: cost ціни, files документи до записів, shop майстерні. Нотатки, техпаспорт і страхування не йдуть ніколи
 async sell(id,o){await settled();const u=me(),own=vis(id)?id:null;
  for(const [k,v] of kc)if(forSale(v)&&JSON.parse(v).sale.from===id)await this.unsell(k,()=>{});
  const s=await lim(getDocFromServer(own?sref(id):doc(col('cars'),id)));if(!s.exists())throw err('gone');const x=s.data();if(own&&x.owner!==u)throw err('permission-denied');
  const recs=own?(await lim(getDocsFromServer(scol(id,'recs')))).docs.map(d=>({...d.data(),id:d.id})):await privRecs(id);
  const cid=doc(collection(db,'shared')).id,code=newCode(),exp=Date.now()+864e5;
  try{await lim(setDoc(sref(cid),{...Object.fromEntries(CARF.filter(k=>x[k]!==undefined).map(k=>[k,x[k]])),owner:u,members:[u],names:{},ord:{},sale:{from:id}}));
   const out=recs.map(r=>({id:r.id,car:cid,by:'prev',date:r.date,km:r.km||0,type:r.type||'',title:r.title||'',parts:(r.parts||[]).map(p=>({name:p.name,price:o.cost?p.price:0})),work:o.cost?r.work||0:0,shop:o.shop?r.shop||'':'',
    nkm:r.nkm||0,ndate:r.ndate||'',note:'',...(r.ndone?{ndone:true}:{}),...(o.files&&r.files?.length?{files:r.files}:{})}));
   for(const r of out)for(const f of r.files||[])for(let i=0;i<f.n;i++){const d=await lim(getDoc(part(f.id,i,own)));if(d.exists())await lim(setDoc(part(f.id,i,cid),{d:d.data().d,by:u}),90000)}
   await lim(commit(out.map(r=>[sref(cid,'recs',r.id),r]),10),60000);
   await lim(runTransaction(db,async t=>{t.set(doc(db,'invites',code),{car:cid,by:u,exp:Timestamp.fromMillis(exp),sale:true,name:x.name||'',plate:x.plate||''});t.update(sref(cid),{sale:{from:id,code,exp}})}))}
  catch(e){destroy(cid).catch(()=>{});throw e}
  return {id:cid,code,exp}},
 // чинна передача цього авто: {id копії, code, exp}
 sale(id){for(const [k,v] of kc)if(forSale(v)){const s=JSON.parse(v).sale;if(s.from===id&&s.code)return {id:k,...s}}return null},
 // копії вже не бачимо: покупець її прийняв
 sold:cid=>lim(getDocFromServer(sref(cid))).then(()=>false,e=>{if(e?.code==='permission-denied')return true;throw e}),
 // спершу гасимо код, тоді done() прибирає позначку з авто продавця, і лише потім стираємо копію
 async unsell(cid,done){await lim(runTransaction(db,async t=>{const s=(await t.get(sref(cid))).data().sale;if(s.code)t.delete(doc(db,'invites',s.code));t.update(sref(cid),{sale:{from:s.from}})})).catch(e=>{throw e?.code==='permission-denied'?err('sold'):e});
  done();await settled().catch(()=>{});await destroy(cid)},
 // що це за код; null, якщо не діє
 async peek(code){const x=(await lim(getDocFromServer(doc(db,'invites',code)))).data();return !x||x.exp.toMillis()<Date.now()?null:{sale:!!x.sale,name:x.name,plate:x.plate,mine:x.by===me()}},
 async take(code){if(!shOk)reopen();const ref=doc(db,'invites',code),u=me();
  return lim(runTransaction(db,async t=>{const i=await t.get(ref);if(!i.exists())throw err('code');const x=i.data();if(x.by===u)throw err('mine');if(x.exp.toMillis()<Date.now())throw err('code');
   t.update(sref(x.car),{members:[u],owner:u,names:{[u]:myName()},ord:{},sale:deleteField(),via:code});t.delete(ref);return x.car}))},
 dropInvite:code=>deleteDoc(doc(db,'invites',code)).catch(()=>{}),
 async join(code){if(!shOk)reopen();const ref=doc(db,'invites',code),u=me();
  return lim(runTransaction(db,async t=>{const i=await t.get(ref);if(!i.exists())throw err('code');const x=i.data();
   if(kc.has(x.car))throw err('mine');if(x.exp.toMillis()<Date.now())throw err('code');
   t.update(sref(x.car),{members:arrayUnion(u),['names.'+u]:myName(),via:code});t.delete(ref);return x.car}))},
 // своє авто from вливаємо у спільне to: записи, документи, нотатки й дані, яких у спільному немає
 async merge(from,to){await settled();const [a,b,recs,has]=await Promise.all([lim(getDocFromServer(doc(col('cars'),from))),lim(getDocFromServer(sref(to))),privRecs(from),lim(getDocsFromServer(scol(to,'recs')))]);
  if(!a.exists()||!b.exists())throw err('gone');const x=a.data(),y=b.data(),u={};
  for(const k of ['brand','model','year','plate','vin','fuel','vol','gear','drive','tyre','tyre2','ins','oil','photo'])if(x[k]&&!y[k]&&!(k==='tyre2'&&y.tyre))u[k]=x[k];
  if((x.km||0)>(y.km||0))u.km=x.km;const own=x.files?.length&&!y.files?.length?x.files:[];if(own.length)u.files=own;if(x.notes?.length)u.notes=arrayUnion(...x.notes.map(n=>({...n,by:me()})));
  // той самий запис, внесений обома, не подвоюємо
  const key=r=>str([r.date,r.km,String(r.title).trim().toLowerCase(),r.parts.reduce((s,p)=>s+p.price,0)+r.work]),dup=new Set(has.docs.map(d=>key(d.data())));
  await copyIn(to,recs.filter(r=>r.files?.length||!dup.has(key(r))),own);if(Object.keys(u).length)await lim(updateDoc(sref(to),u));await dropPriv(from,recs,x.files)},
 // вийти зі спільного авто. Власник передає його наступному водієві; останній водій стирає зовсім
 async leave(cid,forget){const u=me(),solo=await lim(runTransaction(db,async t=>{const d=(await t.get(sref(cid))).data(),rest=d.members.filter(x=>x!==u);if(!rest.length)return true;
   t.update(sref(cid),{members:arrayRemove(u),owner:d.owner===u?rest[0]:d.owner,['ord.'+u]:deleteField(),...(forget?{['names.'+u]:deleteField()}:{})});return false}));
  if(solo)await destroy(cid)},
 kick:(cid,uid)=>lim(runTransaction(db,async t=>{t.update(sref(cid),{members:arrayRemove(uid),['ord.'+uid]:deleteField()})})),
 // правила Firestore дають читати stats лише власнику додатка
 // після підтвердження пошти старий токен ще до години каже «не підтверджено», тому оновлюємо його й пробуємо вдруге
 async isAdmin(){const u=auth.currentUser,ask=()=>getDocsFromServer(query(collection(db,'stats'),limit(1))).then(()=>true,()=>false);
  if(await ask())return true;if(!u?.emailVerified)return false;
  try{if((await u.getIdTokenResult()).claims.email_verified)return false;await u.getIdToken(true)}catch(e){return false}
  return ask()},
 stats:async()=>(await getDocsFromServer(collection(db,'stats'))).docs.map(d=>{const x=d.data();return {cars:+x.cars||0,since:+x.since||0,seen:x.seen?.toMillis?.()||0}}),
 stop(){stops.forEach(f=>f());stops=[];recStops.forEach(f=>f());recStops.clear();known.cars=new Map();known.recs=new Map();kc=new Map();kr=new Map();fresh.clear();hide.clear();named.clear();shown=shOk=shDone=false;emit=listen=reopen=()=>{}},
 // надсилає лише те, що змінилося; без інтернету записи чекають у черзі на пристрої
 push(S){if(!shown)return Promise.resolve();const ops=[],all=[],ids=[...kc.keys()].filter(vis),com=new Set([...ids,...S.cars.filter(c=>c.owner).map(c=>c.id)]);
  const P={cars:S.cars.filter(c=>!com.has(c.id)),recs:S.recs.filter(r=>!com.has(r.car))};
  for(const k of KINDS){const now=new Map(P[k].map(x=>[x.id,str(x)]));
   for(const [id,v] of now)if(known[k].get(id)!==v)ops.push([doc(col(k),id),JSON.parse(v)]);
   for(const id of known[k].keys())if(!now.has(id))ops.push([doc(col(k),id),null]);
   known[k]=now}
  all.push(commit(ops));
  // кожне спільне авто окремо: якщо доступ до одного забрали, решта збережеться. Саме авто тут ніколи не стираємо
  for(const id of ids){const c=S.cars.find(c=>c.id===id),was=kr.get(id),o=[];if(!c)continue;
   const v=str(c);if(v!==kc.get(id)){o.push(...carOps(id,JSON.parse(kc.get(id)),JSON.parse(v)));kc.set(id,v)}
   if(was){const now=new Map(S.recs.filter(r=>r.car===id).map(x=>[x.id,str(x)]));
    for(const [i,x] of now)if(was.get(i)!==x)o.push([sref(id,'recs',i),JSON.parse(x)]);
    for(const i of was.keys())if(!now.has(i))o.push([sref(id,'recs',i),null]);kr.set(id,now)}
   all.push(commit(o,10))}
  return Promise.all(all)},
 // без інтернету проміс чекає, а файл уже лежить у черзі на пристрої
 putFile:(id,bytes,cid)=>Promise.all(Array.from({length:Math.ceil(bytes.length/PART)},(_,i)=>setDoc(part(id,i,cid),{d:Bytes.fromUint8Array(bytes.subarray(i*PART,(i+1)*PART)),...(cid?{by:me()}:{})}))),
 parts:size=>Math.ceil(size/PART),
 async getFile(id,n,cid){const a=await Promise.all(Array.from({length:n},(_,i)=>getDoc(part(id,i,cid))));
  if(a.some(x=>!x.exists()))throw Object.assign(Error('gone'),{code:'gone'});return a.map(x=>x.data().d.toUint8Array())},
 dropFile:(id,n,cid)=>Promise.all(Array.from({length:n},(_,i)=>deleteDoc(part(id,i,cid)))),
 synced:ms=>Promise.race([waitForPendingWrites(db).then(()=>true),new Promise(r=>setTimeout(()=>r(false),ms))]),
 async wipeLocal(){this.stop();try{await terminate(db);await clearIndexedDbPersistence(db)}catch(e){}},
 async signOut(){await this.wipeLocal();await signOut(auth)},
 async remove(pass){const u=auth.currentUser;await reauthenticateWithCredential(u,EmailAuthProvider.credential(u.email,pass));
  // зі спільних авто виходимо: історія лишається іншим водіям, а імʼя зникає
  let sh=[];try{sh=(await getDocsFromServer(mine())).docs}catch(e){if(e?.code!=='permission-denied')throw e}
  for(const d of sh)await this.leave(d.id,true);
  this.stop();const ops=[];for(const k of KINDS)(await getDocsFromServer(col(k))).forEach(d=>{ops.push([d.ref,null]);for(const f of d.data().files||[])for(let i=0;i<f.n;i++)ops.push([part(f.id,i),null])});
  // залишки файлів, на які вже не посилається жоден запис; якщо правила бази файлів не дозволяють, їх там і немає
  try{for(let q;!(q=await getDocsFromServer(query(col('files'),limit(5)))).empty;)await commit(q.docs.map(d=>[d.ref,null]))}catch(e){if(e?.code!=='permission-denied')throw e}
  await commit(ops);await deleteDoc(doc(db,'stats',u.uid)).catch(()=>{});await deleteUser(u);await this.wipeLocal()}
};
