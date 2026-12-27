// Вхід і хмарна база (Firebase). Збірка у ../cloud.js:
//   npm i firebase esbuild && npx esbuild src/cloud.js --bundle --minify --format=iife --target=safari15 --outfile=cloud.js
// apiKey не секретний: доступ до даних обмежують правила Firestore (users/{uid} бачить лише власник).
import {initializeApp} from 'firebase/app';
import {initializeAuth,indexedDBLocalPersistence,browserLocalPersistence,onAuthStateChanged,createUserWithEmailAndPassword,updateProfile,
 signInWithEmailAndPassword,sendPasswordResetEmail,sendEmailVerification,signOut,deleteUser,reauthenticateWithCredential,EmailAuthProvider,connectAuthEmulator} from 'firebase/auth';
import {initializeFirestore,persistentLocalCache,persistentMultipleTabManager,collection,doc,onSnapshot,writeBatch,
 getDocsFromServer,setDoc,deleteDoc,serverTimestamp,query,limit,waitForPendingWrites,terminate,clearIndexedDbPersistence} from 'firebase/firestore';

const app=initializeApp({apiKey:'AIzaSyDzBCjCJPmhDk9pTEkz3gDBro75ABao-Is',authDomain:'avto-e3d1f.firebaseapp.com',projectId:'avto-e3d1f',
 storageBucket:'avto-e3d1f.firebasestorage.app',messagingSenderId:'677299899003',appId:'1:677299899003:web:861240367eec590e5d70de'});
const auth=initializeAuth(app,{persistence:[indexedDBLocalPersistence,browserLocalPersistence]});
auth.languageCode='uk';
if(process.env.TEST)connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
const db=initializeFirestore(app,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})});

const KINDS=['cars','recs'],known={cars:new Map(),recs:new Map()};
let stops=[],sent='';
// лічильник для адмін-панелі: stats/{uid} містить лише кількість авто й дати, без імені, пошти та записів
function report(n){const u=auth.currentUser;if(!u||sent===u.uid+n)return;sent=u.uid+n;
 setDoc(doc(db,'stats',u.uid),{cars:n,since:Date.parse(u.metadata.creationTime)||0,seen:serverTimestamp()}).catch(()=>{})}
const col=k=>collection(db,'users',auth.currentUser.uid,k);
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
const str=v=>JSON.stringify(canon(v));
async function commit(ops){const all=[];
 for(let i=0;i<ops.length;i+=400){const b=writeBatch(db);ops.slice(i,i+400).forEach(([ref,v])=>v?b.set(ref,v):b.delete(ref));all.push(b.commit())}
 await Promise.all(all)}

window.Cloud={
 onUser:f=>onAuthStateChanged(auth,f),
 user:()=>auth.currentUser,
 async signUp(mail,pass,name){const c=await createUserWithEmailAndPassword(auth,mail,pass);
  // акаунт уже створено, тож збій з іменем не помилка: його можна вписати в налаштуваннях
  await updateProfile(c.user,{displayName:name}).catch(()=>{});sendEmailVerification(c.user).catch(()=>{})},
 rename:name=>updateProfile(auth.currentUser,{displayName:name}),
 signIn:(mail,pass)=>signInWithEmailAndPassword(auth,mail,pass),
 reset:mail=>sendPasswordResetEmail(auth,mail),
 verify:()=>sendEmailVerification(auth.currentUser),
 // стежить за даними акаунта; got(kind, записи, чиЗСервера)
 watch(got,bad){this.stop();for(const k of KINDS)stops.push(onSnapshot(col(k),{includeMetadataChanges:true},s=>{
  const list=s.docs.map(d=>({...d.data(),id:d.id}));known[k]=new Map(list.map(x=>[x.id,str(x)]));got(k,list,!s.metadata.fromCache);
  if(k==='cars'&&!s.metadata.fromCache&&!s.metadata.hasPendingWrites)report(list.length)},bad))},
 // правила Firestore дають читати stats лише власнику додатка
 // після підтвердження пошти старий токен ще до години каже «не підтверджено», тому оновлюємо його й пробуємо вдруге
 async isAdmin(){const u=auth.currentUser,ask=()=>getDocsFromServer(query(collection(db,'stats'),limit(1))).then(()=>true,()=>false);
  if(await ask())return true;if(!u?.emailVerified)return false;
  try{if((await u.getIdTokenResult()).claims.email_verified)return false;await u.getIdToken(true)}catch(e){return false}
  return ask()},
 stats:async()=>(await getDocsFromServer(collection(db,'stats'))).docs.map(d=>{const x=d.data();return {cars:+x.cars||0,since:+x.since||0,seen:x.seen?.toMillis?.()||0}}),
 stop(){stops.forEach(f=>f());stops=[]},
 // надсилає лише те, що змінилося; без інтернету записи чекають у черзі на пристрої
 push(S){const ops=[];for(const k of KINDS){const now=new Map(S[k].map(x=>[x.id,str(x)]));
   for(const [id,v] of now)if(known[k].get(id)!==v)ops.push([doc(col(k),id),JSON.parse(v)]);
   for(const id of known[k].keys())if(!now.has(id))ops.push([doc(col(k),id),null]);
   known[k]=now}
  return commit(ops)},
 synced:ms=>Promise.race([waitForPendingWrites(db).then(()=>true),new Promise(r=>setTimeout(()=>r(false),ms))]),
 async wipeLocal(){this.stop();try{await terminate(db);await clearIndexedDbPersistence(db)}catch(e){}},
 async signOut(){await this.wipeLocal();await signOut(auth)},
 async remove(pass){const u=auth.currentUser;await reauthenticateWithCredential(u,EmailAuthProvider.credential(u.email,pass));this.stop();
  const ops=[];for(const k of KINDS)(await getDocsFromServer(col(k))).forEach(d=>ops.push([d.ref,null]));
  await commit(ops);await deleteDoc(doc(db,'stats',u.uid)).catch(()=>{});await deleteUser(u);await this.wipeLocal()}
};
