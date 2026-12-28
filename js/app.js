'use strict';
/* The app's screens: the song library, the add-a-song steps and Practice.
   Music logic, audio, the timeline and song import come from the other files. This one loads last and replaces the
   few shared functions that were written for one song and four tabs. */

/* ---------- song library (IndexedDB: "lib" is the list, "song:<id>" is one song) ---------- */
const GLOBAL=['set','layers','pad','click','countIn'];
let lib={current:null,global:null,songs:[]},saveTimer=null;
const entry=()=>lib.songs.find(s=>s.id===lib.current)||null;
const put=(key,val)=>withStore('readwrite',st=>st.put(val,key));
const get=key=>withStore('readonly',st=>st.get(key));
const songState=()=>{const o={...S};delete o.chords;GLOBAL.forEach(k=>delete o[k]);return o};
audioKey=which=>`${lib.current}:${which}`;

function writeNow(){
 clearTimeout(saveTimer);saveTimer=null;
 const e=entry();lib.global=Object.fromEntries(GLOBAL.map(k=>[k,S[k]]));
 if(e)Object.assign(e,{key:S.key,mode:S.mode,bpm:S.bpm,bars:totalBars(),part:S.part,ready:!!S.melody});
 const jobs=[put('lib',lib)];if(e)jobs.push(put('song:'+e.id,songState()));
 return Promise.all(jobs).catch(err=>{console.warn(err);toast('This browser could not save your song.','warn')});
}
save=function(){if(lib.global){clearTimeout(saveTimer);saveTimer=setTimeout(writeNow,250)}};
const flush=()=>saveTimer?writeNow():Promise.resolve();

function useSong(state){
 const g=lib.global||{};
 S={...DEF(),prog:'',...g,...state};S.chords=[];
 if(song)URL.revokeObjectURL(song.url);
 song=null;sel=null;passes=[];playhead=0;TAKES.forEach(w=>buffers[w]=null);
 $('#fullReview').open=false;songStatus('');
 recompute();syncSettings();renderLayers();if(S.melody)autoFit(true);fitMode=true;fitView();
}
async function openSongById(id){
 if(T.mode)stop();
 await flush();
 const state=await get('song:'+id);if(!state){toast('That song could not be opened.','warn');return false}
 lib.current=id;useSong(state);await restoreBuffers();uiTransport();save();return true;
}
async function newSong(title,state){
 if(T.mode)stop();
 await flush();
 const id=Date.now().toString(36)+Math.random().toString(36).slice(2,6);
 lib.songs.unshift({id,title,best:null});lib.current=id;useSong(state||{source:'song',step:'song'});
 await writeNow();
}
async function deleteSong(id){
 const e=lib.songs.find(s=>s.id===id);if(!e||!confirm(`Delete "${e.title||'Untitled song'}" and its recordings?`))return;
 if(T.mode)stop();
 await flush();
 lib.songs=lib.songs.filter(s=>s.id!==id);
 for(const k of ['song:'+id,...TAKES.map(w=>`${id}:${w}`)])await withStore('readwrite',st=>st.delete(k));
 if(lib.current===id){lib.current=null;useSong({})}
 await writeNow();renderSongs();
}
async function addDemo(){
 await newSong('Practice song (C, G, Am, F)',{source:'sing'});
 loadDemo();S.harmony=S.harmony2=null;S.step='harmony';recompute();
 await writeNow();toast('Practice song added. Put on headphones and press Start.','ok');go('practice');
}
function renderSongs(){
 const el=$('#songList');
 if(!lib.songs.length){el.innerHTML='<div class="emptybox"><p>Add a song from your set list, or try the practice song to see how it works.</p><button class="btn" id="tryDemo">Try the practice song</button></div>';return}
 el.innerHTML=lib.songs.map(s=>`<div class="songcard"><div class="info"><h2>${esc(s.title||'Untitled song')}</h2><div class="tiny muted">${s.ready?`${pcName(s.key)} ${s.mode} · ${s.bpm} BPM · ${s.bars} bars · ${s.part==='above'?'part above':'part below'}${s.best?`<br>Best: step ${s.best.stage+1}, ${Math.round(s.best.on*100)}% on your line`:'<br>Not practiced yet'}`:'Setup not finished'}</div></div>
 <button class="btn sm primary" data-song="${s.id}" data-to="${s.ready?'practice':'edit'}">${s.ready?'Practice':'Continue'}</button><button class="btn sm danger" data-del="${s.id}" aria-label="Delete ${esc(s.title||'song')}">✕</button></div>`).join('');
}

/* ---------- moving between screens (the address hash makes the phone's back button work) ---------- */
const screenName=()=>document.body.dataset.view;
function go(v){if(location.hash==='#'+v)show();else location.hash=v}
function show(){
 const hash=location.hash.slice(1);let v=/^chart(s$|\/|-edit\/)/.test(hash)?'charts':hash;if(!['songs','practice','edit','learn','charts'].includes(v))v='songs';
 if(['practice','edit'].includes(v)&&!entry())v='songs';
 if(T.mode&&v!==screenName())stop();
 lnStop();
 document.body.dataset.view=v;
 $$('#tabs button').forEach(b=>b.classList.toggle('on',b.dataset.nav===v||(v==='edit'&&b.dataset.nav==='songs')));
 if(v==='songs')renderSongs();
 if(v==='charts')showCharts(hash);else leaveCharts();
 if(v==='edit'){$('#songTitle').value=entry().title;if(!['song','melody','harmony'].includes(S.step))S.step='song'}
 renderPanels();scrollTo(0,0);
}
setStep=function(s){
 if(screenName()==='edit'){S.step=s==='review'?'harmony':s;renderSteps();save();scrollTo(0,0)}
 else if(S.harmony){toast('Take saved. Your review is ready.','ok');$('#takeBtn').scrollIntoView({block:'start'});save()}
};
followRun=function(){
 const run=!!T.mode;if(run===wasRunning)return;
 wasRunning=run;document.body.classList.toggle('running',run);
 if(screenName()==='edit'){if(narrow()&&S.step==='melody'){if(run){backTo=scrollY;$('.stage').scrollIntoView({block:'start'})}else scrollTo(0,backTo)}}
 else if(run&&!document.body.classList.contains('details'))scrollTo(0,0);
};

/* ---------- practice screen ---------- */
const fold=d=>mod(d+6,12)-6; // difference in semitones, ignoring octaves
function firstNote(){const r=trainRange(),a=(r.from-1)*barSec(),b=r.to*barSec();return sugg.find(n=>n.e>a+0.05&&n.s<b)||null}
function renderCoach(){
 const el=$('#coach'),lv=live.m,p=coachNow(),{run,now,next}=p,n=now||next;
 const f=laneFit(p),mel=now&&overlapSeg(f.mel,now);
 let state='idle',say='';
 if(!run)say=lv==null?'':'Press Start when you are ready.';
 else if(p.waiting)say='Get ready';
 else if(!now)say='Rest';
 else if(lv==null)say=live.db<S.set.gate?'Sing!':'…';
 else{
  const at=coachVoice(p,f),dir=`${at>now.m?'Go down':'Go up'} to ${noteLabel(now.m)}`;
  if(Math.abs(at-now.m)<=ON_NOTE){state='good';say='On your line'}
  else if(mel&&Math.abs(fold(lv-mel.m))<=ON_NOTE){state='melody';say=`That's the melody. ${dir}`}
  else{state='off';say=dir}
 }
 el.dataset.state=state;
 setHTML($('#coLabel'),now?'Sing':run?'Coming up':'Start on');
 setHTML($('#coTarget'),n?noteName(n.m):'—');
 // Two separate facts: distance from the melody, and place in the chord.
 const c=n&&chordAt((n.s+n.e)/2),lead=n&&S.melody?overlapSeg(S.melody.segs,n):null;
 const inChord=m=>{const r=c&&roleIn(c,m);return r?`${roleLabel(r)} of the ${esc(c.name)} chord`:c?`not in the ${esc(c.name)} chord`:'&nbsp;'};
 const from=m=>lead?`<span style="color:${IVCOL[ivName(Math.round(m)-lead.m).cls]}">${vsMelody(Math.round(m)-lead.m)}</span>`:'&nbsp;';
 setHTML($('#coIv'),n?from(n.m):'&nbsp;');setHTML($('#coRole'),n?inChord(n.m):'&nbsp;');
 const you=lv!=null&&now;setHTML($('#coYouIv'),you?from(lv):'&nbsp;');setHTML($('#coYouRole'),you?inChord(Math.round(lv)):'&nbsp;');
 setHTML($('#coYou'),lv!=null?noteName(lv):'—');
 renderNext(p);
 setHTML($('#coSay'),say);
 $('#coProg').style.width=run?Math.max(0,Math.min(100,(playhead-p.from)/(p.to-p.from)*100))+'%':'0';
}
/* The warning strip: which note is next, how far away it is, and how many beats are left. */
function renderNext(p){
 const el=$('#coNext');let html,soon=false;
 if(!p.run){
  const after=p.next&&nextChange(sugg,p.next.s,p.to).next;
  html=after?`<span>Then <b>${noteName(after.m)}</b> ${after.m>p.next.m?'↑':'↓'} ${moveSize(after.m-p.next.m)}</span>`:'&nbsp;';
 }else if(!p.next)html='<span>Last note, hold it</span>';
 else{
  const beats=Math.max(1,Math.ceil(p.wait/p.spb-0.1)),d=p.now?p.next.m-p.now.m:0;soon=beats===1;
  html=`<span>${p.waiting?'First':'Next'} <b>${noteName(p.next.m)}</b>${d?` ${d>0?'↑':'↓'} ${moveSize(d)}`:''}</span><span class="cnt">${soon?'next beat':`in ${beats} beats`}<span class="dots" aria-hidden="true">${[4,3,2,1].map(i=>`<i class="${beats>=i?'on':''}"></i>`).join('')}</span></span>`;
 }
 el.classList.toggle('soon',soon);setHTML(el,html);
}
function renderPractice(){
 const e=entry();if(!e)return;
 $('#prTitle').textContent=e.title||'Untitled song';
 $('#prMeta').textContent=`${pcName(S.key)} ${S.mode} · ${S.bpm} BPM · ${S.part==='above'?'part above the melody':'part below the melody'}`;
 $('#prEmpty').hidden=!!S.melody;$('#prBody').hidden=!S.melody;
 $('#prEmptyText').textContent='This song has no melody yet, so there is no harmony line to practice.';$('#prFix').textContent='Finish setting up';
 const r=trainRange();
 $('#optSum').textContent=`${r.from===r.to?`Bar ${r.from}`:`Bars ${r.from} to ${r.to}`} · ${S.train.rate===1?'full speed':Math.round(S.train.rate*100)+'% speed'} · change`;
 $('#goBtn').textContent=T.mode?'■ Stop':'▶ Start';$('#goBtn').classList.toggle('rec',!!T.mode);
 $('#takeBtn').textContent=T.mode==='rec'?'■ Stop recording':S.harmony?'● Record another take':'● Record a take';
 $('#fullReview').hidden=!S.harmony&&!S.harmony2;
 const as=S.set.names,home=pcName(S.key);seg('noteNames',as);$('#namesHint').hidden=as==='abc';
 $('#namesHint').textContent=as==='num'?`1 is ${home}, the home note of this song. Numbers count up the scale. The 3rd and 5th of a chord are counted from the chord instead.`:`Do is ${home}, the home note of this song.`;
 renderQuickReview();renderCoach();
}
function renderQuickReview(){
 const a=S.harmony&&analysis;if(!a){setHTML($('#quickReview'),'');return}
 const p=x=>x==null?'—':Math.round(x*100)+'%',box=(l,v,d)=>`<div class="stat"><div class="lbl">${l}</div><div class="v">${v}</div><div class="d">${d}</div></div>`;
 setHTML($('#quickReview'),`<div class="stats">${box('Off the melody',p(a.indep),'Time on a note of your own')}${box('Fits the chords',p(a.chordPct),'Time on a chord note')}</div><ul class="tips">${coaching(a).slice(0,3).map(t=>`<li class="${t.k}">${t.t.replace('Loop those bars in <b>Hold your line</b>','Loop those bars above').replace('step 1 of Hold your line','step 1 above')}</li>`).join('')}</ul><div class="btnrow"><button class="btn sm" data-act="playH1">▶ Hear my take with the lead</button></div>`);
}
const baseUi=uiTransport,baseReadout=readout,baseTrain=renderTrain,basePanels=renderPanels,baseSource=renderSource,baseNext=nextPass,baseOpen=openSong,baseStatus=songStatus,baseFind=findMelody;
uiTransport=function(){
 baseUi();
 $$('[data-act="hearSugg"]').forEach(b=>b.textContent=T.mode==='play'&&T.sugg?'■ Stop':'▶ Hear my line');
 renderPractice();
};
readout=function(){baseReadout();if(screenName()==='practice')renderCoach()};
renderTrain=function(){baseTrain();if(entry())renderPractice()};
const baseSteps=renderSteps;
renderSteps=function(){baseSteps();document.body.dataset.step=S.step};
renderPanels=function(){basePanels();$('#leadFld').hidden=fromSong();$$('#melSummary [data-go]').forEach(b=>b.textContent='Next: pick my part →');$('#rangeText').textContent=`Your range: ${letterName(S.set.myLow)} to ${letterName(S.set.myHigh)}.`;$$('#guide button').forEach(b=>{if(b.dataset.v==='voice')b.disabled=!buffers.melody})};
nextPass=function(){
 const stage=S.train.stage;baseNext();
 const p=passes[passes.length-1],e=entry();
 if(e&&p&&p.enough&&(!e.best||stage>e.best.stage||(stage===e.best.stage&&p.on>e.best.on))){e.best={stage,on:p.on};save()}
};

/* ---------- adding a song ---------- */
renderSource=function(){
 baseSource();
 const file=S.source==='song';
 $('#findBox').hidden=!file;$('#barsFld').hidden=!file||!song||songOpt.kind!=='mix';
 $('#findText').textContent=song?`Searches ${song.name} for the lead vocal, starting at bar 1.`:fromSong()?'The melody is already found. To search again, choose the file in step 1.':'Choose a song file in step 1 first.';
 $('#findBtn').disabled=!song||songBusy;
};
songStatus=function(msg,bad){baseStatus(msg,bad);const f=$('#findStatus');f.textContent=msg||'';f.className=bad?'err':'tiny muted'};
openSong=async function(file){
 const e=entry(),had=!!S.melody;await baseOpen(file);
 if(!song||entry()!==e||!e)return;
 if(!e.title){e.title=song.name.replace(/\.[^.]+$/,'').replace(/_/g,' ').slice(0,80);$('#songTitle').value=e.title}
 if(!had&&song.found&&!S.prog)useDetected();
 save();
};
findMelody=async function(){
 const before=S.melody;await baseFind();
 if(S.melody!==before&&!S.harmony)toast('Melody found. Check it on the timeline, then pick your part.','ok');
};

/* ---------- start ---------- */
async function start(){
 const old=load(); // the song from the earlier four-tab app, if this browser has one
 let saved=null;try{saved=await get('lib')}catch(e){console.warn(e);toast('This browser is blocking storage, so songs will not be kept.','warn')}
 if(saved)lib=saved;
 if(!lib.global){const d=DEF();lib.global=Object.fromEntries(GLOBAL.map(k=>[k,old[k]??d[k]]));lib.global.layers={...d.layers,t3u:false,vl:false}}
 if(!saved&&old.melody){
  const audio={};for(const w of TAKES)try{audio[w]=await get(w)}catch(e){}
  const st={...old};GLOBAL.forEach(k=>delete st[k]);delete st.chords;
  for(const w of TAKES)if(st[w]&&!st[w].bpm)st[w].bpm=st.bpm;
  await newSong('Song from the earlier version',{...st,step:'song'});
  for(const w of TAKES)if(audio[w]&&S[w])await put(audioKey(w),audio[w]);
  await restoreBuffers();
 }else if(lib.current&&entry())await openSongById(lib.current);
 else useSong({});

 document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.nav){if(['practice','edit'].includes(b.dataset.nav)&&!entry())toast('Pick a song first.');go(b.dataset.nav)}
  else if(b.dataset.song){if(b.dataset.song===lib.current||await openSongById(b.dataset.song))go(b.dataset.to)}
  else if(b.dataset.del)deleteSong(b.dataset.del);
  else if(b.id==='tryDemo')addDemo();
 });
 $('#addSong').onclick=async()=>{await newSong('');go('edit')};
 $('#prFix').onclick=()=>{S.step='melody';go('edit')};
 $('#songTitle').oninput=e=>{const s=entry();if(s){s.title=e.target.value.trim();save()}};
 $('#goBtn').onclick=()=>{if(T.mode)stop();else act('train')};
 $('#takeBtn').onclick=()=>{if(T.mode==='rec')stop();else act('recHarmony')};
 $('#hearNote').onclick=async()=>{const n=firstNote();if(!n||T.mode)return;await ensureAudio();tone(n.m,ac.currentTime+0.05,1.6,0.2,'triangle')};
 $('#detailsBtn').onclick=e=>{const on=document.body.classList.toggle('details');e.target.textContent=on?'Hide details':'Show details';e.target.setAttribute('aria-expanded',on);if(on)$('.stage').scrollIntoView({block:'start',behavior:'smooth'})};
 $('#whatMean').onclick=()=>{go('learn');setTimeout(()=>$('#lnIv').scrollIntoView({block:'start'}),60)};
 $('#rangeBtn').onclick=()=>$('#settingsBtn').click();
 $('#exportBtn').onclick=()=>{const e=entry();if(!e){toast('Pick a song first.');return}const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({title:e.title,...songState()})],{type:'application/json'}));a.download=(e.title||'song').replace(/[^\w -]/g,'')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)};
 $('#importFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';try{const {title,...o}=JSON.parse(await f.text());if(typeof o.prog!=='string')throw new Error('not a song');GLOBAL.forEach(k=>delete o[k]);await newSong(String(title||'Imported song').slice(0,80),o);$('#dlg').close();go('practice')}catch(err){console.warn(err);toast('That file is not a song from this app.','warn')}};
 $('#resetBtn').onclick=async()=>{if(!confirm('Delete every song and recording?'))return;if(T.mode)stop();await flush();for(const s of lib.songs)for(const k of ['song:'+s.id,...TAKES.map(w=>`${s.id}:${w}`)])await withStore('readwrite',st=>st.delete(k));lib.songs=[];lib.current=null;useSong({});await writeNow();$('#dlg').close();go('songs');renderSongs()};
 addEventListener('hashchange',show);addEventListener('pagehide',flush);document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});
 wireCharts();show();document.body.dataset.ready='1';
}
document.addEventListener('DOMContentLoaded',start);
