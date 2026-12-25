'use strict';
/* Keeps recorded and imported audio in the browser (IndexedDB) so voices survive a reload.
   Notes and settings live in localStorage; if IndexedDB is unavailable the app falls back to guide tones. */
function withStore(mode,fn){
 return new Promise((res,rej)=>{
  const open=indexedDB.open('harmonyCoach',1);
  open.onupgradeneeded=()=>open.result.createObjectStore('audio');
  open.onerror=()=>rej(open.error);
  open.onsuccess=()=>{const db=open.result,tx=db.transaction('audio',mode),rq=fn(tx.objectStore('audio'));tx.oncomplete=()=>{db.close();res(rq&&rq.result)};tx.onerror=tx.onabort=()=>{db.close();rej(tx.error)}};
 });
}
let audioKey=which=>which; // the new version keeps one set per song
function setBuffer(which,buf){
 buffers[which]=buf;const key=audioKey(which);
 const data=buf&&{sr:buf.sampleRate,ch:Array.from({length:buf.numberOfChannels},(_,i)=>buf.getChannelData(i).slice())};
 withStore('readwrite',st=>data?st.put(data,key):st.delete(key)).catch(e=>console.warn('audio not saved',e));
}
function clearBuffers(){TAKES.forEach(w=>setBuffer(w,null))}
async function restoreBuffers(){
 for(const w of TAKES){
  if(!S[w])continue;
  const take=S[w];
  try{
   const d=await withStore('readonly',st=>st.get(audioKey(w)));
   if(!d||buffers[w]||S[w]!==take)continue;
   const b=new AudioBuffer({length:d.ch[0].length,numberOfChannels:d.ch.length,sampleRate:d.sr});
   d.ch.forEach((c,i)=>b.copyToChannel(c,i));buffers[w]=b;
  }catch(e){console.warn('audio not restored',e)}
 }
}
