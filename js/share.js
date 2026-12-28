'use strict';
/* Shares charts, songs and recordings with the home server (server/server.py), when the app is opened from it.
   Every device keeps its own full copy and works without the server. The newest change to a chart or song wins.
   Recordings and notes are files with their own name, and a file never changes, so each one is only sent once.
   Also saves everything to one file, and reads it back. */
const SHARE_HEAD={'X-Harmony-Coach':'1'};
let shareMeta={},sharing='away'; // 'away', 'signed out', 'no password' or 'shared'
let syncing=null,syncAgain=false,syncTimer=null,shareFull=false,fetching=null;
const fileKey=name=>'file:'+name;
const newId=()=>[...crypto.getRandomValues(new Uint8Array(16))].map(x=>x.toString(16).padStart(2,'0')).join('');
/* A name made from the text itself (cyrb53, twice), because crypto.subtle is missing at a plain home address. */
function textName(s){
 const one=seed=>{
  let a=0xdeadbeef^seed,b=0x41c6ce57^seed;
  for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677)}
  a=Math.imul(a^(a>>>16),2246822507)^Math.imul(b^(b>>>13),3266489909);b=Math.imul(b^(b>>>16),2246822507)^Math.imul(a^(a>>>13),3266489909);
  return (b>>>0).toString(16).padStart(8,'0')+(a>>>0).toString(16).padStart(8,'0');
 };
 return one(1).slice(0,16)+one(2).slice(0,16);
}

/* ---------- a song as a small record and its files ---------- */
/* Takes are replaced by the name of a file with their notes. texts: name -> the notes as text. */
function packSong(e,state){
 const texts=new Map(),audio=new Set(),st={...state,keys:{}};delete st.step;
 const put=t=>{if(!t)return null;const text=JSON.stringify(t),name=textName(text);texts.set(name,text);if(t.audio)audio.add(t.audio);return {file:name}};
 const set=from=>Object.fromEntries(TAKES.map(w=>[w,put(from[w])]));
 Object.assign(st,set(state));
 for(const [k,s] of Object.entries(state.keys||{}))st.keys[k]=set(s);
 const info={};['key','mode','bpm','meter','bars','part','ready','best','recs','chart'].forEach(k=>info[k]=e[k]??null);
 return {record:{title:e.title||'',state:st,info},texts,audio};
}
function unpackSong(record,textOf){
 const st={...record.state,keys:{}},set=from=>Object.fromEntries(TAKES.map(w=>[w,from[w]?JSON.parse(textOf(from[w].file)):null]));
 Object.assign(st,set(record.state));
 for(const [k,s] of Object.entries(record.state.keys||{}))st.keys[k]=set(s);
 return st;
}
const noteFiles=record=>[record.state,...Object.values(record.state.keys||{})].flatMap(s=>TAKES.map(w=>s[w]&&s[w].file).filter(Boolean));
/* What the list of songs shows, with nothing in it that isn't a plain value. */
function cleanInfo(i={}){
 const n=x=>Number.isFinite(x)?x:0,b=i.best;
 return {key:mod(Math.round(n(i.key)),12),mode:i.mode==='minor'?'minor':'major',bpm:n(i.bpm),meter:METERS.includes(i.meter)?i.meter:null,bars:n(i.bars),part:i.part==='above'?'above':'below',ready:!!i.ready,
  best:b?{stage:n(b.stage),on:n(b.on)}:null,recs:(Array.isArray(i.recs)?i.recs:[]).map(k=>mod(Math.round(n(k)),12)),chart:/^[0-9a-f]{32}$/.test(i.chart)?i.chart:null};
}
/* Changes when something in the song does, apart from which setup step is open. */
const songSign=(e,state)=>textName(JSON.stringify([e.title,e.best||null,{...state,step:0}]));
const songDirty=e=>e.dirty!==false; // songs from before sharing have never been sent

/* ---------- talking to the server ---------- */
const canShare=()=>/^https?:$/.test(location.protocol)&&!/\.github\.io$/.test(location.hostname);
class Away extends Error{constructor(why){super(why);this.why=why}}
async function ask(path,options={},wait=20000){
 let r;
 try{r=await fetch('api/'+path,{...options,headers:{...SHARE_HEAD,...options.headers},signal:AbortSignal.timeout(wait)})}catch(e){throw new Away('away')}
 return r;
}
async function shareCall(path,body){
 const r=await ask(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 return {status:r.status,data:await r.json().catch(()=>null)};
}
async function mustCall(path,body){
 const {status,data}=await shareCall(path,body);
 if(status===401)throw new Away(data&&data.choose?'no password':'signed out');
 if(status!==200||!data)throw new Away('away');
 return data;
}
async function getFile(name){
 const r=await ask('files/'+name,{},600000);
 if(r.status===404)return null;
 if(!r.ok)throw new Away('away');
 try{return await r.arrayBuffer()}catch(e){throw new Away('away')}
}
/* Sends the files of a song that the server lacks. Returns the names it has, or null when it is full. */
async function sendFiles({texts,audio}){
 const names=[...texts.keys(),...audio],{missing}=await mustCall('missing-files',{names}),has=new Set(names.filter(n=>!missing.includes(n)));
 for(const name of missing){
  let body=texts.get(name);
  if(body==null){const f=await get(fileKey(name));if(!f)continue;body=f.bytes} // still on its way from another device
  const r=await ask('files/'+name,{method:'PUT',body},600000);
  if(r.status===507||r.status===413)return null;
  if(!r.ok)throw new Away('away');
  has.add(name);
 }
 return [...has];
}
async function syncOnce(){
 const refused=new Set(),tag=(kind,id)=>kind+'/'+id;
 await chReady;
 for(;;){
  if(T.mode||songBusy)throw new Away('busy'); // never touch a song while someone is singing
  await flush();
  const batch=[];let size=0;
  for(const c of charts.values())if(c.dirty&&!refused.has(tag('charts',c.id))&&batch.length<100&&size<1e6){
   batch.push({kind:'charts',id:c.id,changedAt:c.changedAt,...(c.data?{data:c.data}:{deleted:true})});size+=c.data?c.data.text.length:0;
  }
  for(const [id,at] of Object.entries(lib.gone||{}))if(!refused.has(tag('songs',id)))batch.push({kind:'songs',id,changedAt:at,deleted:true});
  let more=false,sent=0;
  for(const e of [...lib.songs]){
   if(!songDirty(e)||refused.has(tag('songs',e.id)))continue;
   if(sent++>=3){more=true;break}
   const state=await readSong(e.id);if(!state)continue;
   const at=e.changedAt=e.changedAt||Date.now(),packed=packSong(e,state),files=await sendFiles(packed);
   if(!files){refused.add(tag('songs',e.id));continue}
   batch.push({kind:'songs',id:e.id,changedAt:at,data:{...packed.record,files}});
  }
  const data=await mustCall('sync',{library:shareMeta.library||null,since:shareMeta.since||0,changes:batch});
  data.refused.forEach(r=>refused.add(tag(r.kind,r.id)));
  const got=new Set(data.records.map(r=>tag(r.kind,r.id)));
  // First get the notes of every new song, so nothing is half done when the connection drops.
  const songs=new Map();
  for(const r of data.records)if(r.kind==='songs'&&r.data){
   const texts=new Map(),old=await get('song:'+r.id);
   if(old)for(const t of everyTake(old)){const text=JSON.stringify(t);texts.set(textName(text),text)}
   for(const n of noteFiles(r.data))if(!texts.has(n)){const f=await getFile(n);if(!f)throw new Away('away');texts.set(n,new TextDecoder().decode(f))}
   songs.set(r.id,unpackSong(r.data,n=>texts.get(n)));
  }
  if(T.mode||songBusy)throw new Away('busy');
  await flush();
  const jobs=[],wasSent=(kind,id,at)=>batch.some(c=>c.kind===kind&&c.id===id&&c.changedAt===at),drop=key=>jobs.push(withStore('readwrite',st=>st.delete(key)));
  let reload=null;
  for(const r of data.records){
   const mine=r.kind==='charts'?charts.get(r.id):lib.songs.find(s=>s.id===r.id);
   // Changed here while this was on its way, so it goes next time.
   if(mine&&(r.kind==='charts'?mine.dirty:songDirty(mine))&&mine.changedAt&&!wasSent(r.kind,r.id,mine.changedAt)&&mine.changedAt>r.changedAt)continue;
   if(r.kind==='charts'){
    if(r.data){const c={id:r.id,changedAt:r.changedAt,dirty:false,data:r.data};charts.set(r.id,c);jobs.push(put(chartKey(r.id),c))}
    else{charts.delete(r.id);drop(chartKey(r.id))}
   }else if(r.data){
    const e={id:r.id,title:String(r.data.title),...cleanInfo(r.data.info),audio:audioNames(songs.get(r.id)),changedAt:r.changedAt,dirty:false};
    const state={...songs.get(r.id),step:'song'};
    if(mine){delete mine.sign;Object.assign(mine,e)}else lib.songs.push(e);
    if(lib.gone)delete lib.gone[r.id];
    jobs.push(put('song:'+r.id,state));if(lib.current===r.id)reload=state;
   }else{
    lib.songs=lib.songs.filter(s=>s.id!==r.id);if(lib.gone)delete lib.gone[r.id];drop('song:'+r.id);
    if(lib.current===r.id){lib.current=null;reload={}}
   }
  }
  const isNew=shareMeta.library&&shareMeta.library!==data.library,sentNow=new Set(batch.map(c=>tag(c.kind,c.id)));
  for(const c of batch){
   if(refused.has(tag(c.kind,c.id))||got.has(tag(c.kind,c.id)))continue;
   if(c.kind==='charts'){
    const m=charts.get(c.id);if(!m||m.changedAt!==c.changedAt)continue;
    if(m.data){const n={...m,dirty:false};charts.set(c.id,n);jobs.push(put(chartKey(c.id),n))}else{charts.delete(c.id);drop(chartKey(c.id))}
   }else if(c.deleted){if(lib.gone&&lib.gone[c.id]===c.changedAt)delete lib.gone[c.id]}
   else{const m=lib.songs.find(s=>s.id===c.id);if(m&&m.changedAt===c.changedAt)m.dirty=false}
  }
  if(isNew){ // The server went back to an older copy: send everything it did not mention.
   for(const c of charts.values())if(!got.has(tag('charts',c.id))&&!sentNow.has(tag('charts',c.id))&&!c.dirty){const n={...c,dirty:true};charts.set(c.id,n);jobs.push(put(chartKey(c.id),n))}
   for(const e of lib.songs)if(!got.has(tag('songs',e.id))&&!sentNow.has(tag('songs',e.id)))e.dirty=true;
  }
  if(reload)useSong(reload);
  jobs.push(put('lib',lib));
  await Promise.all(jobs);
  shareMeta={library:data.library,since:data.seq};await put('shareMeta',shareMeta);
  if(got.size)sharedChanged(got,reload);
  if(reload&&lib.current)restoreBuffers().then(uiTransport);
  const waiting=[...charts.values()].some(c=>c.dirty&&!refused.has(tag('charts',c.id)))||lib.songs.some(e=>songDirty(e)&&!refused.has(tag('songs',e.id)));
  if(!more&&!waiting)break;
 }
 shareFull=refused.size>0;
}
function syncSoon(){clearTimeout(syncTimer);syncTimer=setTimeout(syncAll,1500)}
function syncAll(){
 if(!canShare())return Promise.resolve();
 if(syncing){syncAgain=true;return syncing}
 const was=sharing+shareFull;
 syncing=(async()=>{
  do{
   syncAgain=false;
   try{await syncOnce();sharing='shared'}
   catch(e){if(e.why!=='busy')sharing=e.why||'away';if(!e.why)console.warn(e);break}
  }while(syncAgain);
 })().finally(()=>{syncing=null;if(was!==sharing+shareFull)renderShare();if(sharing==='shared')fetchAudio()});
 return syncing;
}
/* Gets recordings made on other devices, so they also play without a connection later. */
function fetchAudio(){
 if(fetching)return;
 fetching=(async()=>{
  const have=new Set(await withStore('readonly',st=>st.getAllKeys(IDBKeyRange.bound('file:','file:\uffff'))));
  for(const e of [...lib.songs])for(const name of e.audio||[]){
   if(have.has(fileKey(name)))continue;
   const bytes=await getFile(name);if(!bytes)continue;
   await put(fileKey(name),{bytes});have.add(fileKey(name));
   if(e.id===lib.current&&!T.mode)await restoreBuffers().then(uiTransport);
  }
 })().catch(e=>{if(!e.why)console.warn(e)}).finally(()=>fetching=null);
}
function sharedChanged(got,reloaded){
 const v=screenName();if([...got].some(x=>x.startsWith('charts/')))renderPanels();
 if(v==='songs')renderSongs();
 else if(v==='charts')chartsChanged(got);
 else if(['practice','edit'].includes(v)&&reloaded){
  if(!entry()){toast('This song was deleted on another device.');go('songs')}
  else{show();toast('Updated with a change from another device.')}
 }
}
/* The line about saving, on Songs and on Charts. The password form is only in one place at a time. */
function renderShare(){
 const v=screenName(),el=$(v==='charts'?'#chShare':'#songShare'),other=$(v==='charts'?'#songShare':'#chShare');
 const old=$('#shSign'),first=sharing==='no password',asks=canShare()&&(first||sharing==='signed out');
 if(old&&asks&&el.contains(old)&&old.dataset.first===String(first))return; // someone may be typing
 other.innerHTML='';
 if(!asks){
  el.innerHTML=!canShare()?'<p class="tiny muted">Everything is saved on this device only.</p>'
   :sharing==='shared'?(shareFull?'<p class="err">Some things could not be saved on your PC because it is full or they are too big. They are still on this device.</p>':'<p class="tiny muted">✓ Saved on your PC and shared with your devices.</p>')
   :'<p class="tiny muted">Your PC can’t be reached right now. Changes are kept on this device and sent later.</p>';
  return;
 }
 el.innerHTML=`<form class="card" id="shSign" data-first="${first}"><h2>${first?'Choose a password':'Sign in to share'}</h2><p class="muted tiny">${first?'You type it once on each device that should have your songs and charts. Use at least 8 characters.':'Your songs, recordings and charts are saved on your PC. Type the password once on this device to get them here.'}</p>
 <div class="chrow"><input type="password" id="shPass" aria-label="Password" autocomplete="${first?'new-password':'current-password'}" required ${first?'minlength="8"':''} maxlength="200"><button class="btn primary">${first?'Save':'Sign in'}</button></div><div class="err" id="shErr" role="alert"></div></form>`;
 $('#shSign').onsubmit=async e=>{
  e.preventDefault();let why='away';
  try{const r=await shareCall(first?'choose-password':'sign-in',{password:$('#shPass').value});why=r.status===200?null:r.data&&r.data.problem||'away'}catch(err){}
  if(why){
   $('#shErr').textContent={wrong:'That password is not right.',wait:'Too many tries. Wait 15 minutes.',busy:'Too many tries. Wait an hour, or sign in at home.',banned:'This connection is blocked after too many wrong passwords.',secure:'Open the app at its https address to sign in away from home.',short:'Use at least 8 characters.',chosen:'A password was already chosen on another device. Type that one.',home:'Choose the password at home, at the PC’s own address.'}[why]||'Your PC can’t be reached right now.';
   if(why==='chosen'){await syncAll();renderShare()}
   return;
  }
  $('#shSign').remove();await syncAll();renderShare();
 };
}

/* ---------- everything in one file ---------- */
/* "HCSAVE1\n", the length of the list (4 bytes), the list as JSON, then the recordings one after the other. */
const SAVE_MARK='HCSAVE1\n';
async function saveEverything(){
 if(T.mode)stop();
 await flush();await chReady;
 const songs=[],names=new Set();
 for(const e of lib.songs){const state=await readSong(e.id);if(!state)continue;songs.push({id:e.id,title:e.title||'',info:cleanInfo(e),state});audioNames(state).forEach(n=>names.add(n))}
 const files=[],parts=[];
 for(const n of names){const f=await get(fileKey(n));if(f){files.push({name:n,size:f.bytes.byteLength});parts.push(new Blob([f.bytes]))}}
 const list=new Blob([JSON.stringify({songs,charts:chartList().map(c=>({id:c.id,...c.data})),files})]),size=new DataView(new ArrayBuffer(4));size.setUint32(0,list.size);
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([SAVE_MARK,size,list,...parts],{type:'application/octet-stream'}));
 a.download=`harmony-coach-${new Date().toISOString().slice(0,10)}.hcsave`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
 toast(`Saved ${songs.length} song${songs.length===1?'':'s'} and ${chartList().length} chart${chartList().length===1?'':'s'}.`,'ok');
}
/* Adds what this device doesn't have yet. Nothing is replaced. Returns how many songs and charts were new. */
async function loadEverything(file){
 const head=await file.slice(0,12).arrayBuffer();
 if(new TextDecoder().decode(head.slice(0,8))!==SAVE_MARK)throw new Error('not a saved file');
 const len=new DataView(head).getUint32(8),{songs,charts:list,files}=JSON.parse(await file.slice(12,12+len).text());
 const isKey=k=>/^[A-G][#b]?m?$/.test(k),got={songs:0,charts:0};let at=12+len;
 const newSongs=songs.filter(s=>/^[0-9a-z]{6,40}$/.test(s.id)&&s.state&&typeof s.state.prog==='string'&&!lib.songs.some(e=>e.id===s.id));
 const need=new Set(newSongs.flatMap(s=>audioNames(s.state)));
 for(const f of files){if(need.has(f.name)&&/^[0-9a-f]{26,32}$/.test(f.name))await put(fileKey(f.name),{bytes:await file.slice(at,at+f.size).arrayBuffer()});at+=f.size}
 for(const s of newSongs){
  GLOBAL.forEach(k=>delete s.state[k]);
  await put('song:'+s.id,s.state);
  lib.songs.push({id:s.id,title:String(s.title).slice(0,80),...cleanInfo(s.info),audio:audioNames(s.state),changedAt:Date.now()});
  if(lib.gone)delete lib.gone[s.id];
  got.songs++;
 }
 for(const c of list){
  if(!/^[0-9a-f]{32}$/.test(c.id)||typeof c.title!=='string'||typeof c.text!=='string'||!isKey(c.key)||!isKey(c.to)||chartById(c.id))continue;
  if(await putChart(c.id,{title:c.title.slice(0,200),text:c.text.slice(0,100000),key:c.key,to:c.to}))got.charts++;
 }
 await put('lib',lib);syncSoon();
 return got;
}
function wireShare(){
 get('shareMeta').then(m=>{shareMeta=m||{}}).catch(()=>{}).then(syncAll);
 addEventListener('online',syncAll);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncAll()});
 setInterval(()=>{if(!document.hidden)syncAll()},30000);
}
