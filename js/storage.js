'use strict';
/* Keeps recorded and imported audio in the browser (IndexedDB) so voices survive a reload.
   If IndexedDB is unavailable the app falls back to guide tones. */
function withStore(mode,fn){
 return new Promise((res,rej)=>{
  const open=indexedDB.open('harmonyCoach',1);
  open.onupgradeneeded=()=>open.result.createObjectStore('audio');
  open.onerror=()=>rej(open.error);
  open.onsuccess=()=>{const db=open.result,tx=db.transaction('audio',mode),rq=fn(tx.objectStore('audio'));tx.oncomplete=()=>{db.close();res(rq&&rq.result)};tx.onerror=tx.onabort=()=>{db.close();rej(tx.error)}};
 });
}
let audioKey=which=>which; // where versions before the shared recordings kept a song's audio; app.js adds the song
/* Each recording or song file is stored as it was made, under a name of its own: "file:<take.audio>" -> {bytes}. */
function setBuffer(which,buf,bytes){
 buffers[which]=buf;const take=S[which];
 if(!buf||!bytes||!take)return;
 const name=newId();take.audio=name;
 return put(fileKey(name),{bytes}).then(save).catch(e=>console.warn('audio not saved',e));
}
function clearBuffers(){TAKES.forEach(w=>setBuffer(w,null))}
const audioNames=st=>[...new Set(everyTake(st).map(t=>t.audio).filter(Boolean))];
async function restoreBuffers(){
 for(const w of TAKES){
  const take=S[w];if(!take||!take.audio||buffers[w])continue;
  try{
   const f=await get(fileKey(take.audio));if(!f)continue;
   // Decoding needs no permission to play sound, so it can happen before the first tap.
   const b=await new Promise((ok,no)=>{const p=new OfflineAudioContext(1,1,ac?ac.sampleRate:48000).decodeAudioData(f.bytes.slice(0),ok,no);if(p&&p.catch)p.catch(no)});
   if(S[w]===take&&!buffers[w])buffers[w]=b;
  }catch(e){console.warn('audio not restored',e)}
 }
}
/* 16-bit WAV, for recordings that older versions kept as raw sound. */
function wavBytes({sr,ch}){
 const n=ch[0].length,c=ch.length,v=new DataView(new ArrayBuffer(44+n*c*2)),str=(o,s)=>[...s].forEach((x,i)=>v.setUint8(o+i,x.charCodeAt(0)));
 str(0,'RIFF');v.setUint32(4,36+n*c*2,true);str(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,c,true);v.setUint32(24,sr,true);v.setUint32(28,sr*c*2,true);v.setUint16(32,c*2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,n*c*2,true);
 let o=44;for(let i=0;i<n;i++)for(let k=0;k<c;k++){const x=Math.max(-1,Math.min(1,ch[k][i]));v.setInt16(o,x*32767,true);o+=2}
 return v.buffer;
}
