'use strict';
/* The app's screens: the song library, the add-a-song steps and Practice.
   Music logic, audio, the timeline and song import come from the other files. This one loads last and replaces the
   few shared functions that were written for one song and four tabs. */

/* ---------- song library (IndexedDB: "lib" is the list, "song:<id>" is one song, "file:<name>" is one recording) ---------- */
const GLOBAL=['set','layers','pad','click','line'];
let lib={current:null,global:null,songs:[]},saveTimer=null;
const entry=()=>lib.songs.find(s=>s.id===lib.current)||null;
const put=(key,val)=>withStore('readwrite',st=>st.put(val,key));
const get=key=>withStore('readonly',st=>st.get(key));
const songState=()=>{const o={...S};delete o.chords;GLOBAL.forEach(k=>delete o[k]);return o};
audioKey=which=>`${lib.current}:${which}`;

function writeNow(){
 clearTimeout(saveTimer);saveTimer=null;
 const e=entry();lib.global=Object.fromEntries(GLOBAL.map(k=>[k,S[k]]));
 if(e)Object.assign(e,{key:S.key,mode:S.mode,bpm:tempo(),meter:meterName(),bars:totalBars(),part:S.part,ready:!!S.melody,recs:recordedKeys(S).map(r=>r.key),audio:audioNames(S),chart:S.chart||null});
 if(e){const sign=songSign(e,songState());if(sign!==e.sign){e.sign=sign;e.dirty=true;e.changedAt=Math.max(Date.now(),(e.changedAt||0)+1);syncSoon()}}
 const jobs=[put('lib',lib)];if(e)jobs.push(put('song:'+e.id,songState()));
 return Promise.all(jobs).catch(err=>{console.warn(err);toast('This browser could not save your song.','warn')});
}
save=function(){if(lib.global){clearTimeout(saveTimer);saveTimer=setTimeout(writeNow,250)}};
const flush=()=>saveTimer?writeNow():Promise.resolve();

/* A song from storage, brought up to date: takes know their key, and raw sound from older versions becomes files. */
async function readSong(id){
 const state=await get('song:'+id);if(!state)return null;
 let changed=addKeys(state);const old=[];
 for(const w of TAKES){
  const pcm=await get(`${id}:${w}`);if(!pcm)continue;
  old.push(`${id}:${w}`);
  const t=state[w]&&(state[w].moved==null?state[w]:(state.keys[state[w].moved]||{})[w]);
  if(t&&!t.audio&&pcm.ch){t.audio=newId();changed=true;await put(fileKey(t.audio),{bytes:wavBytes(pcm)})}
 }
 if(changed){await put('song:'+id,state);const e=lib.songs.find(s=>s.id===id);if(e){e.audio=audioNames(state);await put('lib',lib)}}
 for(const k of old)await withStore('readwrite',st=>st.delete(k)); // only after the new copy is safe
 return state;
}
/* Removes recordings that no song uses any more. */
async function tidyFiles(){
 if(T.mode||songBusy)return;
 await flush();
 const used=new Set(lib.songs.flatMap(e=>e.audio||[]).concat(audioNames(S)).map(fileKey));
 for(const k of await withStore('readonly',st=>st.getAllKeys(IDBKeyRange.bound('file:','file:\uffff'))))if(!used.has(k))await withStore('readwrite',st=>st.delete(k));
}
function useSong(state){
 const g=lib.global||{};
 S={...DEF(),prog:'',...g,...addMeter(state)};S.chords=[];
 if(song)URL.revokeObjectURL(song.url);
 song=null;sel=null;passes=[];playhead=0;prac.beat=prac.pick=null;recs.on=null;recs.at=0;TAKES.forEach(w=>buffers[w]=null);
 $('#fullReview').open=false;songStatus('');
 recompute();syncSettings();renderLayers();if(S.melody)autoFit(true);fitMode=true;fitView();
 const e=entry();if(e&&e.dirty===false)e.sign=songSign(e,songState()); // opening a song is not a change
}
async function openSongById(id){
 if(T.mode)stop();
 await flush();
 const state=await readSong(id);if(!state){toast('That song could not be opened.','warn');return false}
 lib.current=id;useSong(state);await restoreBuffers();uiTransport();save();return true;
}
async function newSong(title,state){
 if(T.mode)stop();
 await flush();
 const id=Date.now().toString(36)+Math.random().toString(36).slice(2,6);
 lib.songs.unshift({id,title,best:null});lib.current=id;useSong(state||{source:'song',step:'song'});
 await writeNow();
}
async function removeSong(e){
 lib.songs=lib.songs.filter(s=>s!==e);
 (lib.gone=lib.gone||{})[e.id]=Math.max(Date.now(),(e.changedAt||0)+1); // so other devices hear about it
 for(const k of ['song:'+e.id,...TAKES.map(w=>`${e.id}:${w}`)])await withStore('readwrite',st=>st.delete(k));
 if(lib.current===e.id){lib.current=null;useSong({})}
}
async function deleteSong(id){
 const e=lib.songs.find(s=>s.id===id);if(!e||!confirm(`Delete "${e.title||'Untitled song'}" and its recordings${sharing==='shared'?' on all your devices':''}?`))return;
 if(T.mode)stop();
 await flush();
 await removeSong(e);
 await writeNow();renderSongs();await tidyFiles();syncSoon();
}
async function addDemo(){
 await newSong('Practice song (C, G, Am, F)',{source:'sing'});
 loadDemo();S.harmony=S.harmony2=null;S.step='harmony';recompute();
 await writeNow();toast('Practice song added. Put on headphones and press Start.','ok');go('practice');
}
function renderSongs(){
 const el=$('#songList');
 if(!lib.songs.length){el.innerHTML='<div class="emptybox"><p>Add a song from your set list, or try the practice song to see how it works.</p><button class="btn" id="tryDemo">Try the practice song</button></div>';return}
 el.innerHTML=lib.songs.map(s=>{
  const b=(to,text,cls='')=>`<button class="btn sm ${cls}" data-song="${s.id}" data-to="${to}" aria-label="${text}: ${esc(s.title||'Untitled song')}">${text}</button>`,recs=s.recs||[];
  return `<div class="songcard${s.id===lib.current?' here':''}"><div class="info"><h2>${esc(s.title||'Untitled song')}</h2><div class="tiny muted">${s.ready?`${pcName(s.key)} ${s.mode} · ${s.meter?s.meter+' · ':''}${s.bpm} BPM · ${s.bars} bars · ${s.part==='above'?'part above':'part below'}${recs.length?`<br>Recorded in ${recs.map(k=>keyLabel(k,s.mode)).join(', ')}`:''}${s.best?`<br>Best: step ${s.best.stage+1}, ${Math.round(s.best.on*100)}% on your line`:'<br>Not practiced yet'}`:'No melody yet'}</div></div>
 <button class="btn sm danger" data-del="${s.id}" aria-label="Delete ${esc(s.title||'song')}">✕</button><div class="songgo">${b('melody','Melody',s.ready?'':'primary')}${s.ready?b('practice','Harmony','primary'):''}${b('edit','Setup')}${recs.length?b('recordings','Recordings'):''}</div></div>`}).join('');
}

/* ---------- moving between screens (the address hash makes the phone's back button work) ---------- */
const screenName=()=>document.body.dataset.view;
function go(v){if(location.hash==='#'+v)show();else location.hash=v}
function show(){
 const hash=location.hash.slice(1);let v=/^chart(s$|\/|-edit\/)/.test(hash)?'charts':hash==='harmony'?'practice':hash;const step=v==='melody'?'melody':v==='practice'?'harmony':'song';if(v==='melody')v='practice'; // Melody and Harmony share one screen
 if(!['songs','practice','edit','recordings','learn','charts'].includes(v))v='songs';
 if(['practice','edit','recordings'].includes(v)&&!entry())v='songs';
 if(T.mode&&(v!==screenName()||v==='practice'&&S.step!==step))stop();
 lnStop();stopRecs();
 document.body.dataset.view=v;
 if(['practice','edit'].includes(v))S.step=step;
 sel=prac.pick=null;renderSteps();
 const at=v==='practice'&&step==='melody'?'melody':['edit','recordings'].includes(v)?'songs':v;$$('#tabs button').forEach(b=>{b.classList.toggle('on',b.dataset.nav===at);b.setAttribute('aria-current',b.dataset.nav===at?'page':'false')});
 renderSongPick();
 if(v==='songs'){renderSongs();renderShare()}
 if(v==='charts')showCharts(hash);else leaveCharts();
 if(v==='edit'){$('#songTitle').value=entry().title}
 if(['practice','edit'].includes(v)&&!T.mode)recompute();else renderPanels(); // the chart may have changed
 if(v==='practice'&&!T.mode)playhead=practiceAt();
 scrollTo(0,0);
}
setStep=function(){
 if(sing.which==='melody'){ // stay, to listen to it first
  if(screenName()==='recordings')renderRecs();else{movePractice(0);renderPanels();followWords(true)}
  save();toast('Recording saved.','ok');
 }
 else{save();recs.on=null;recs.at=0;if(screenName()==='recordings')renderRecs();else go('recordings');showReview();toast('Recording saved. Here is your review.','ok')} // a harmony, from Harmony or Recordings
};
const goStep=s=>go(s==='song'?'edit':s==='melody'?'melody':'practice');
/* The song's name on Melody and Harmony is also where you pick another one. */
function renderSongPick(){
 const html=lib.songs.map(s=>`<option value="${s.id}">${esc(s.title||'Untitled song')}</option>`).join('');
 $$('.songPick').forEach(el=>{setHTML(el,html);el.value=lib.current});
}
followRun=function(){
 const run=!!T.mode;if(run===wasRunning)return;
 wasRunning=run;document.body.classList.toggle('running',run);
 if(run&&!document.body.classList.contains('details'))scrollTo(0,0);
};

/* ---------- practice screen ---------- */
const fold=d=>mod(d+6,12)-6; // difference in semitones, ignoring octaves
const coachSettle=settle();
function renderCoach(){
 const el=$('#coach'),lv=live.m,p=coachNow(),{run,now,next}=p,own=onMelody(),f=laneFit(p),pick=pickedNote(p,f),n=pick?pick.n:now||next;
 const mel=now&&overlapSeg(f.mel,now);
 let state='idle',say='';
 if(!run)say=!own?'Drag to move. Tap a note to hear or change it.':S.melody?'Drag to move. Tap a note to hear or fix it.':'No melody yet. Press Record and sing it.';
 else if(p.waiting)say='Get ready';
 else if(!now)say='Rest';
 else if(lv==null)say=own&&!micOn()?'':live.db<S.set.gate?'Sing!':'…';
 else{
  const at=coachVoice(p,f),dir=`${at>now.m?'Go down':'Go up'} to ${noteLabel(now.m)}`;
  if(Math.abs(own?fold(lv-now.m):at-now.m)<=ON_NOTE){state='good';say=own?'On the melody':'On your line'}
  else if(mel&&Math.abs(fold(lv-mel.m))<=ON_NOTE){state='melody';say=`That's the melody. ${dir}`}
  else{state='off';say=dir}
 }
 if(run)[state,say]=coachSettle([state,say]);
 el.dataset.state=state;el.classList.toggle('nomel',own&&!S.melody);$('#hearNote').classList.toggle('lead',own||!!pick&&!!pick.mel);
 setHTML($('#coLabel'),pick?own||pick.mel?'Melody':'Your note':now?'Sing':run?'Coming up':p.t>p.from?'Next':'Start on');
 setHTML($('#coTarget'),n?noteName(n.m):'—');
 const c=chordAt(Math.max(0,pick?(n.s+n.e)/2:p.waiting?T.from+0.02:p.t+0.02)),name=p.waiting?String(countNow()):c?esc(c.name):'—';
 setHTML($('#coChordLbl'),p.waiting?'Count':'Chord');setHTML($('#coChord'),name);$('#coChord').classList.toggle('long',name.length>4);
 setHTML($('#coYou'),lv!=null?noteName(lv):'—');
 if(run)renderNext(p);else renderAbout(n,pick);
 setHTML($('#coSay'),say);renderPlace(p);
}
/* While nothing runs: how far the note is from the melody, and its place in the chord. Two separate facts. */
function renderAbout(n,pick){
 const c=n&&chordAt((n.s+n.e)/2),lead=n&&!onMelody()&&!(pick&&pick.mel)&&S.melody?overlapSeg(S.melody.segs,n):null,r=c&&roleIn(c,n.m);
 const about=[lead?`<span class="iv" style="color:${IVCOL[ivName(Math.round(n.m)-lead.m).cls]}">${vsMelody(Math.round(n.m)-lead.m)}</span>`:'',c?`<span>${r?`${roleLabel(r)} of the ${esc(c.name)} chord`:`not in the ${esc(c.name)} chord`}</span>`:''].filter(Boolean);
 $('#coNext').classList.remove('soon');setHTML($('#coNext'),about.join('')||'&nbsp;');
}
/* The warning strip: which note is next, how far away it is, and how many beats are left. */
function renderNext(p){
 const el=$('#coNext');let html,soon=false;
 if(!p.next)html='<span>Last note, hold it</span>';
 else{
  const beats=Math.max(1,Math.ceil(p.wait/p.beat-0.1)),d=p.now?p.next.m-p.now.m:0;soon=beats===1;
  html=`<span>${p.waiting?'First':'Next'} <b>${noteName(p.next.m)}</b>${d?` ${d>0?'↑':'↓'} ${moveSize(d)}`:''}</span><span class="cnt">${soon?'next beat':`in ${beats} beats`}<span class="dots" aria-hidden="true">${[4,3,2,1].map(i=>`<i class="${beats>=i?'on':''}"></i>`).join('')}</span></span>`;
 }
 el.classList.toggle('soon',soon);setHTML(el,html);
}
function renderPractice(){
 const e=entry();if(!e)return;
 $('#prTitle').textContent=e.title||'Untitled song';renderSongPick();
 $('#prMeta').textContent=`${pcName(S.key)} ${S.mode} · ${sayTempo()} · ${onMelody()?`${totalBars()} bars`:sayPart()}`;
 const own=onMelody();$('#prEmpty').hidden=own||!!S.melody;$('#prBody').hidden=!own&&!S.melody;$('#melNext').hidden=$('#melBox').hidden=!S.melody;renderNoteBar();
 $('#prEmptyText').textContent='This song has no melody yet, so there is no harmony to sing yet.';$('#prFix').textContent='Go to Melody';
 const r=trainRange(),mine=sugg.filter(n=>n.was!=null).length;$('#harmAll').hidden=!mine;setHTML($('#harmAll span'),`You changed ${mine===1?'1 note':`${mine} notes`}.`);
 $('#partSum').textContent=sayPart().replace(/^part /,'');
 const whole=r.from===1&&r.to===totalBars();
 $('#optSum').textContent=own?'':`${STAGES[S.train.stage].name} · ${whole?'whole song':r.from===r.to?`bar ${r.from}`:`bars ${r.from} to ${r.to}`} · ${S.train.rate===1?'full speed':Math.round(S.train.rate*100)+'% speed'}`;
 renderGo();
 const as=S.set.names,home=pcName(S.key);seg('noteNames',as);$('#namesHint').hidden=as==='abc';
 $('#namesHint').textContent=as==='num'?`1 is ${home}, the home note of this song. Numbers count up the scale. The 3rd and 5th of a chord are counted from the chord instead.`:`Do is ${home}, the home note of this song.`;
 renderBleed();renderKeys();renderWords();renderCoach();
}
/* The key you sing in, and which keys already have recordings. */
function renderKeys(){
 const el=$('#prKey'),recs=recordedKeys(S),here=keyLabel(S.key);
 if(document.activeElement!==el||!el.options.length||el.dataset.mode!==S.mode){el.innerHTML=[...Array(12).keys()].map(k=>`<option value="${k}">${keyLabel(k)}</option>`).join('');el.dataset.mode=S.mode}
 el.value=S.key;
 const what=r=>[r.takes.includes('melody')?'melody':'',r.takes.some(t=>t!=='melody')?'my part':''].filter(Boolean).join(', ');
 setHTML($('#prRecs'),recs.length>1||(recs[0]&&recs[0].key!==S.key)?'<span class="tiny muted">Recorded in</span>'+recs.map(r=>`<button class="pchip${r.key===S.key?' on':''}" data-key="${r.key}">${keyLabel(r.key)} <small>${what(r)}</small></button>`).join(''):'');
 const m=S.melody,moved=m&&m.moved!=null;
 setHTML($('#prKeyHint'),moved?`The melody was recorded in ${keyLabel(m.moved)}, so in ${here} you hear guide tones. <button class="linkbtn" id="recHere">${m.src==='song'?'Add':'Record'} the melody in ${here}</button>`:'');
}
function renderQuickReview(){
 const a=isOwn(S.harmony)&&analysis;$('#rcReview').hidden=!isOwn(S.harmony)&&!isOwn(S.harmony2);
 $('#rvTitle').textContent=`Review of your harmony in ${keyLabel(S.key)}`;
 if(!a){setHTML($('#quickReview'),'');return}
 const p=x=>x==null?'—':Math.round(x*100)+'%',box=(l,v,d)=>`<div class="stat"><div class="lbl">${l}</div><div class="v">${v}</div><div class="d">${d}</div></div>`;
 setHTML($('#quickReview'),`<div class="stats">${box('Off the melody',p(a.indep),'Time on a note of your own')}${box('Fits the chords',p(a.chordPct),'Time on a chord note')}</div><ul class="tips">${coaching(a).slice(0,3).map(t=>`<li class="${t.k}">${t.t.replace('Loop those bars in <b>Hold your line</b>','Loop those bars in <b>Practice settings</b> on Harmony').replace('step 1 of Hold your line','step 1 in Practice settings on Harmony')}</li>`).join('')}</ul>`);
}
const baseUi=uiTransport,baseReadout=readout,baseTrain=renderTrain,basePanels=renderPanels,baseSource=renderSource,baseNext=nextPass,baseOpen=openSong,baseStatus=songStatus,baseFind=findMelody;
uiTransport=function(){
 baseUi();
 $$('[data-act="hearSugg"]').forEach(b=>b.textContent=T.mode==='play'&&T.sugg?'❚❚ Pause':'▶ Hear my line');
 renderPractice();
};
readout=function(){baseReadout();const v=screenName();if(v==='practice'||singOpen())renderCoach();if(v==='practice'||singOpen())followWords();renderSing()};
renderTrain=function(){baseTrain();if(entry())renderPractice()};
const baseSteps=renderSteps;
renderSteps=function(){baseSteps();document.body.dataset.step=S.step};
renderPanels=function(){basePanels();if(screenName()==='recordings')renderRecs();renderChartLink();$('#melKey').textContent=S.melody?S.melody.moved!=null?`Moved from your ${keyLabel(S.melody.moved)} recording. Recording it again saves a separate one in ${keyLabel(S.key)}.`:`Recorded in ${keyLabel(S.melody.key??S.key)}.`:'';$('#leadFld').hidden=fromSong();$('#rangeText').textContent=`Your range: ${letterName(S.set.myLow)} to ${letterName(S.set.myHigh)}.`;$$('#guide button').forEach(b=>{if(b.dataset.v==='voice')b.disabled=!buffers.melody})};
nextPass=function(){
 const stage=S.train.stage;baseNext();
 const p=passes[passes.length-1],e=entry();
 if(e&&p&&p.enough&&!p.bar&&(!e.best||stage>e.best.stage||(stage===e.best.stage&&p.on>e.best.on))){e.best={stage,on:p.on};save()}
};

/* ---------- adding a song ---------- */
renderSource=function(){
 baseSource();
 const file=S.source==='song';
 const fb=$('#findBox');fb.hidden=!file;if(!fromSong())fb.open=true;const spot=$('#findTop'),up=file&&!S.melody;if(up!==spot.contains(fb))up?spot.append(fb):$('#melBox').after(fb); // the first thing to do when there is no melody
$('#barsFld').hidden=!file||!song||songOpt.kind!=='mix'||!!songChart();
 $('#findText').textContent=song?`Searches ${song.name} for the lead vocal, starting at bar 1.`:fromSong()?'The melody is already found. To search again, choose the file in the song setup.':'Choose a song file in the song setup first.';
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
 if(S.melody!==before&&!S.harmony)toast('Melody found. Press Play to check it, then go to Harmony.','ok');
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
  await openSongById(lib.current);
 }else if(lib.current&&entry())await openSongById(lib.current);
 else useSong({});

 document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.nav){if(['practice','melody','edit','recordings'].includes(b.dataset.nav)&&!entry())toast('Pick a song first.');go(b.dataset.nav)}
  else if(b.dataset.song){if(b.dataset.song===lib.current||await openSongById(b.dataset.song))go(b.dataset.to)}
  else if(b.dataset.del)deleteSong(b.dataset.del);
  else if(b.dataset.key)setKey(+b.dataset.key);
  else if(b.id==='recHere')go('melody')
  else if(b.id==='tryDemo')addDemo();
 });
 $('#addSong').onclick=async()=>{await newSong('');go('edit')};
 $('#prKey').onchange=e=>setKey(+e.target.value);$('#prKeyDn').onclick=()=>setKey(mod(S.key-1,12));$('#prKeyUp').onclick=()=>setKey(mod(S.key+1,12));
 $('#prFix').onclick=()=>go('melody');
 $$('.songPick').forEach(el=>el.onchange=async()=>{const ok=await openSongById(el.value);renderSongPick();if(ok)show()});
 $('#songTitle').oninput=e=>{const s=entry();if(s){s.title=e.target.value.trim();save()}};
 $('#goBtn').onpointerdown=e=>{sing.pressed=false;if(!T.mode&&!e.button&&ac&&micOn()&&!onMelody()){e.preventDefault();goPress({at:pressedAt(e)});sing.pressed=true}};
 $('#goBtn').onclick=()=>{if(sing.pressed){sing.pressed=false;return}goPress()};
 $('#takeBtn').onclick=()=>act(onMelody()?'recMelody':'recHarmony');
 $('#detailsBtn').onclick=e=>{const on=document.body.classList.toggle('details');e.target.textContent=on?'Hide details':'Show details';e.target.setAttribute('aria-expanded',on);if(on)$('.stage').scrollIntoView({block:'start',behavior:'smooth'})};
 $('#whatMean').onclick=()=>{go('learn');setTimeout(()=>$('#lnIv').scrollIntoView({block:'start'}),60)};
 $('#rangeBtn').onclick=()=>$('#settingsBtn').click();
 $('#exportBtn').onclick=()=>saveEverything().catch(e=>{console.warn(e);toast('That could not be saved.','warn')});
 $('#importFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  if(T.mode)stop();
  try{
   if(await f.slice(0,8).text()===SAVE_MARK){
    const n=await loadEverything(f);$('#dlg').close();go('songs');renderSongs();
    toast(n.songs||n.charts?`Added ${n.songs} song${n.songs===1?'':'s'} and ${n.charts} chart${n.charts===1?'':'s'}.`:'You already have everything in that file.','ok');return;
   }
   const {title,...o}=JSON.parse(await f.text());if(typeof o.prog!=='string')throw new Error('not a song');
   GLOBAL.forEach(k=>delete o[k]);addKeys(o);await newSong(String(title||'Imported song').slice(0,80),o);$('#dlg').close();go('practice');
  }catch(err){console.warn(err);toast('That file was not saved by this app.','warn')}
 };
 $('#resetBtn').onclick=async()=>{if(!confirm(`Delete every song and recording${sharing==='shared'?' on all your devices':''}? Chord charts stay.`))return;if(T.mode)stop();await flush();for(const s of [...lib.songs])await removeSong(s);await writeNow();await tidyFiles();syncSoon();$('#dlg').close();go('songs');renderSongs()};
 addEventListener('hashchange',show);addEventListener('pagehide',flush);document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});
 wireCharts();wireWords();wireLengths();wirePractice();wireRange();wireRecs();wireSound();wireSing();wireShare();wireScreen();show();setTimeout(()=>tidyFiles().catch(e=>console.warn(e)),8000);document.body.dataset.ready='1';
}
document.addEventListener('DOMContentLoaded',start);
