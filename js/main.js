'use strict';
/* ---------- actions ---------- */
function act(a){
 if(T.mode==='rec'&&a!=='demo'){stop();return}
 if(a==='recMelody')openSing('melody');
 else if(a==='recHarmony')openSing('harmony');
 else if(a==='recHarmony2')openSing('harmony2');
 else if(a==='practice'){if(T.mode==='practice')stop();else startTransport('practice',{melody:true})}
 else if(a==='hearSugg'){if(T.mode==='play'&&T.sugg){stop();return}const here=screenName()==='practice';if(T.mode)stop();startTransport('play',{melody:true,sugg:true,from:here?practiceAt():0,to:here?practiceRange().to:undefined}).then(()=>{T.sugg=true;uiTransport()})}
 else if(a==='playBoth'){closeMic();playhead=0;startTransport('play',{melody:true,harmony:true,harmony2:true})}
 else if(a==='playH1'){closeMic();playhead=0;startTransport('play',{melody:true,harmony:true,harmony2:false})}
 else if(a==='playH2'){closeMic();playhead=0;startTransport('play',{melody:true,harmony:false,harmony2:true})}
 else if(a==='train'){if(T.mode==='train')stop();else startTrain()}
 else if(a==='songSource'){S.source='song';renderSource();setStep('melody')}
 else if(a==='findMelody')findMelody();
 else if(a==='guessChords')guessChart();
 else if(a==='useDetected')useDetected();
 else if(a==='markBar1')markBar1();
 else if(a==='noteUp')editNote(1);
 else if(a==='noteDown')editNote(-1);
 else if(a==='noteDel')editNote(null);
 else if(a==='demo')loadDemo();
}
function play(){if(T.mode){stop();return}startTransport('play',{melody:S.layers.melody,harmony:S.layers.harm,harmony2:S.layers.harm2}).then(()=>{T.sugg=false;uiTransport()})}
function setProg(t){S.prog=t.replace(/\s*\|\s*/g,' | ').replace(/^\s*\|\s*|\s*\|\s*$/g,'').trim();recompute();if(fitMode)fitView();save()}
function autoFit(quiet){
 const ps=[...(S.melody?S.melody.segs:[]),...(S.harmony?S.harmony.segs:[]),...(S.harmony2?S.harmony2.segs:[]),...sugg].map(x=>x.m);
 if(!ps.length){if(!quiet)toast('Sing or record something first.');return}
 let lo=Math.min(...ps)-3,hi=Math.max(...ps)+3;
 while(hi-lo<14){lo--;hi++}
 S.set.low=Math.max(28,lo);S.set.high=Math.min(96,hi);syncSettings();recompute();save();
}
function maybeFit(){const ps=[...(S.melody?S.melody.segs:[]),...(S.harmony?S.harmony.segs:[]),...(S.harmony2?S.harmony2.segs:[]),...sugg].map(x=>x.m);if(ps.some(p=>p<S.set.low+1||p>S.set.high-1))autoFit(true)}
function loadDemo(){
 if(T.mode)stop();
 Object.assign(S,{key:0,mode:'major',bpm:72,bpb:4,part:'below',prog:'C | G | Am | F | C | G | Am | F'});
 const spb=60/72,mk=notes=>{const out=[];let b=0;notes.forEach(([p,len],k)=>{const s=b*spb+0.04,e=(b+len)*spb-0.08,cent=((k*37)%17-8)/100;for(let t=s;t<e;t+=1/60){const sc=t-s<0.06?-0.4*(1-(t-s)/0.06):0;out.push({t:+t.toFixed(3),m:+(p+cent+sc+0.07*Math.sin(2*Math.PI*5.2*t)).toFixed(2)})}out.push({t:+(e+0.02).toFixed(3),m:null});b+=len});return out};
 const mel=mk([[67,4],[67,4],[69,4],[69,4],[64,2],[67,2],[62,4],[60,4],[60,4]]);
 const har=mk([[64,4],[62,4],[64,4],[65,4],[60,2],[64,2],[59,4],[60,4],[57,4]]);
 S.chords=parseProg(S.prog).chords;
 const har2=mk([[60,4],[59,4],[60,4],[60,4],[57,2],[60,2],[55,4],[57,4],[57,4]]);
 const take=s=>({samples:s,segs:segment(s),recLead:0,bpm:72,shift:0,key:0});
 S.melody=take(mel);S.harmony=take(har);S.harmony2=take(har2);clearBuffers();sel=null;
 S.guide='tone';playhead=0;fitMode=true;
 recompute();autoFit(true);fitView();setStep('review');save();
 toast('Three-part demo loaded: melody, Harmony 1 and Harmony 2. Toggle the voice layers to study each line.','ok');
}
function toast(msg,kind){const t=$('#toast');t.className='toast on '+(kind||'');t.innerHTML=msg;clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove('on'),4200)}
/* The gate is the quietest level (dB) that counts as singing, so more sensitivity means a lower gate: 0% is -25 dB, 100% is -75 dB. */
const gateToSens=db=>Math.round((-25-db)*2),sensToGate=p=>-25-p/2;
function syncSettings(){
 const sens=gateToSens(S.set.gate);$$('.gateCtl').forEach(i=>i.value=sens);$('#gateVal').textContent=sens+'%';
 $('#agc').checked=!!S.set.autoGain;$$('.gtrCtl').forEach(i=>i.checked=!!S.set.guitar);$('#gtrLive').hidden=!S.set.guitar;syncStart();$('#speaker').checked=S.set.speaker;$('#off').value=S.set.offsetMs;$('#offVal').textContent=S.set.offsetMs?S.set.offsetMs+' ms':`automatic, now ${Math.round(lateNow()*1000)} ms`;
 $('#low').value=S.set.low;$('#high').value=S.set.high;
}

/* What the line really does: "part above the melody, an octave lower". */
const sayPart=()=>`part ${S.part} the melody${sugg.shift?`, ${Math.abs(sugg.shift)===12?'an octave':'two octaves'} ${sugg.shift<0?'lower':'higher'}`:''}`;
/* Says when the line leaves the singer's range, and offers what can be done about it. */
function renderFit(){
 const above=S.part==='above',name=m=>SHARP[mod(m,12)]+(Math.floor(m/12)-1),out=sugg.out,can=sugg.own;
 const flip=can&&(S.flip||(out!=null&&(above?out>S.set.myHigh:out<S.set.myLow)));
 const text=out!=null?`This line goes ${out>S.set.myHigh?`up to ${name(out)}, above your top note ${name(S.set.myHigh)}`:`down to ${name(out)}, below your lowest note ${name(S.set.myLow)}`}.`:'';
 $$('.fitNote:not(#bleedNote)').forEach(el=>{el.hidden=!text&&!flip;setHTML(el,`<p>${text}${S.flip&&can?` It is moved an octave ${above?'lower, so it sounds below':'higher, so it sounds above'} the melody.`:''}</p>${flip?`<button class="btn sm" data-fit="flip">${S.flip?`Put it back ${S.part} the melody`:`Move it an octave ${above?'lower':'higher'}`}</button>`:''}${text?'<button class="btn sm" data-fit="range">Check my range</button>':''}`)});
}

/* Start at the press, or after one bar of clicks. */
const countFirst=()=>S.set.startOn==='bar';
function syncStart(){
 $$('.startOn button').forEach(b=>{const on=(b.dataset.v==='bar')===countFirst();b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
 $('#singHint').textContent=countFirst()?'One bar of clicks first':'Press on beat 1';
}

/* ---------- fixing melody notes ---------- */
/* Tap a melody note on the timeline to select it, then move or delete it. */
function pickNote(x,y){
 const was=sel;sel=null;
 if(S.layers.melody&&S.melody)sel=S.melody.segs.find(n=>x>=xOf(n.s)-2&&x<=xOf(n.e)+2&&Math.abs(y-yOf(n.m))<=Math.max(7,laneH()/2))||null;
 if(was!==sel)renderNoteBar();
 return !!sel;
}
function editNote(d){
 if(!sel||!S.melody||T.mode)return;
 if(d==null){S.melody.segs=S.melody.segs.filter(n=>n!==sel);sel=null}
 else{sel.m+=d;sel.c=0}
 S.melody.edited=true;
 recompute();save();
}
function renderNoteBar(){const el=$('#noteBar');el.hidden=!sel;if(sel)$('#noteName').textContent='Melody note '+noteName(sel.m)}
function setMyRange(lo,hi){S.set.myLow=Math.max(28,lo);S.set.myHigh=Math.min(96,hi);recompute();maybeFit();save()}

/* ---------- wiring ---------- */
function init(){
 $('#key').innerHTML=['C','D♭','D','E♭','E','F','F♯','G','A♭','A','B♭','B'].map((n,i)=>`<option value="${i}">${n}</option>`).join('');
 const opts=[];for(let m=28;m<=96;m++)opts.push(`<option value="${m}">${SHARP[m%12]}${Math.floor(m/12)-1}</option>`);$('#low').innerHTML=$('#high').innerHTML=$('#myLow').innerHTML=$('#myHigh').innerHTML=opts.join('');
 document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.step){setStep(b.dataset.step);uiTransport();return}
  if(b.dataset.go){setStep(b.dataset.go);uiTransport();return}
  if(b.dataset.act){act(b.dataset.act);return}
  if(b.dataset.layer){const k=b.dataset.layer;S.layers[k]=!S.layers[k];renderLayers();save();return}
  if(b.dataset.fit==='range'){openRange();return}
  if(b.dataset.fit==='flip'){if(T.mode)stop();S.flip=!S.flip;recompute();if(fitMode)fitView();save();return}
  if(b.closest('.startOn')){S.set.startOn=b.dataset.v;syncStart();save();return}
  if(b.parentElement&&b.parentElement.classList.contains('seg')&&b.dataset.v){
   const id=b.parentElement.id,v=b.dataset.v;
   if(id==='mode'){S.mode=v;}
   else if(id==='pulse'){S.pulse=v;}
   else if(id==='part'){if(v!==S.part)S.flip=false;S.part=v;}
   else if(id==='guide'){S.guide=v;setBuses();}
   else if(id==='source'){S.source=v;}
   else if(id==='leadUp'){const up=v==='1';if(up!==S.leadUp){S.leadUp=up;for(const m of [S,...Object.values(S.keys)].map(x=>x.melody))if(m&&m.src!=='song')shiftTake(m,up?12:-12);if(S.melody){recompute();maybeFit()}}}
   else if(id==='songKind'||id==='songLead'){songOpt[id==='songKind'?'kind':'lead']=v;}
   else if(id==='noteNames'){S.set.names=v;}
   else if(id==='trainRate'){if(T.mode)stop();S.train.rate=+v;}
   else if(id==='trainStage'){if(T.mode)stop();S.train.stage=+v;}
   recompute();if(fitMode)fitView();save();return;
  }
  if(b.id==='delHar'){if(confirm('Delete Harmony 1? Harmony 2 will be kept.')){S.harmony=null;setBuffer('harmony',null);recompute();save();toast(S.harmony2?'Harmony 1 deleted. Harmony 2 is still available as an independent harmony line.':'Harmony 1 deleted.','ok')}}
  if(b.id==='delHar2'){if(confirm('Delete Harmony 2?')){S.harmony2=null;setBuffer('harmony2',null);recompute();save()}}
 });
 $('#key').onchange=e=>setKey(+e.target.value,true);
 $('#bpm').onchange=e=>setBpm(e.target.value);
 $('#bpmDn').onclick=()=>setBpm(tempo()-1);
 $('#bpmUp').onclick=()=>setBpm(tempo()+1);
 $('#meter').innerHTML=METERS.map(m=>`<option>${m}</option>`).join('');$('#meter').onchange=e=>setMeter(e.target.value);
 let taps=[];$('#bpmTap').onclick=e=>{
  const t=e.timeStamp;if(taps.length&&t-taps[taps.length-1]>2500)taps=[];
  taps.push(t);if(taps.length>9)taps.shift();
  if(taps.length>=4)setBpm(Math.round(60000*(taps.length-1)/(t-taps[0])));
 };
 $('#delMel').onclick=()=>{if(S.melody&&confirm('Delete the melody take?')){S.melody=null;sel=null;setBuffer('melody',null);recompute();save()}};
 $('#tHome').onclick=()=>{if(T.mode)stop();playhead=0;if(screenName()==='practice')movePractice(0);view.start=clampView(-0.1);follow=true};
 $('#tPlay').onclick=play;
 $('#tRec').onclick=()=>{if(T.mode==='rec'){stop();return}act((S.step==='harmony'||S.step==='review')&&S.melody?'recHarmony':'recMelody')};
 $$('[data-hear]').forEach(b=>b.onclick=()=>toggleHear(b.dataset.hear));
 $('#zIn').onclick=()=>zoomAt(AX+(VW-AX)/2,1.35);$('#zOut').onclick=()=>zoomAt(AX+(VW-AX)/2,1/1.35);
 $('#zFit').onclick=()=>{fitMode=true;view.start=-0.1;const d=songDur();view.pps=Math.max(12,(VW-AX-12)/d);fitMode=false};
 // settings
 $('#settingsBtn').onclick=async()=>{syncSettings();$('#dlg').showModal();try{const ds=await navigator.mediaDevices.enumerateDevices();$('#dev').innerHTML='<option value="">System default input</option>'+ds.filter(d=>d.kind==='audioinput').map((d,i)=>`<option value="${esc(d.deviceId)}">${esc(d.label||'Microphone '+(i+1))}</option>`).join('');$('#dev').value=S.set.deviceId}catch(e){}};
 $('#dev').onchange=e=>{S.set.deviceId=e.target.value;save();if(stream)ensureMic(true)};
 $('#agc').onchange=e=>{S.set.autoGain=e.target.checked;save();if(stream)ensureMic(true)};
 $$('.gtrCtl').forEach(i=>i.onchange=e=>{S.set.guitar=e.target.checked;syncSettings();save()});$('#working').addEventListener('cancel',e=>e.preventDefault());
 $('#speaker').onchange=e=>{S.set.speaker=e.target.checked;save();if(stream)ensureMic(true)};
 $$('.gateCtl').forEach(i=>i.oninput=e=>{S.set.gate=sensToGate(+e.target.value);syncSettings();save()});
 $('#low').onchange=e=>{S.set.low=Math.min(+e.target.value,S.set.high-8);syncSettings();recompute();save()};
 $('#high').onchange=e=>{S.set.high=Math.max(+e.target.value,S.set.low+8);syncSettings();recompute();save()};
 $('#autoFit').onclick=()=>autoFit(false);
 $('#off').oninput=e=>{S.set.offsetMs=+e.target.value;syncSettings();save()};
 $('#exportBtn').onclick=()=>{const o=JSON.parse(localStorage.getItem(LS)||'{}');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(o,null,1)],{type:'application/json'}));a.download='harmony-session.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)};
 $('#importFile').onchange=async e=>{try{const o=JSON.parse(await e.target.files[0].text());localStorage.setItem(LS,JSON.stringify(o));S=load();S.chords=[];clearBuffers();sel=null;syncSettings();renderLayers();recompute();fitMode=true;fitView();$('#dlg').close();toast('Session imported.','ok')}catch(err){toast('That file could not be imported.','warn')}};
 $('#resetBtn').onclick=()=>{if(confirm('Reset all settings, chords and takes?')){localStorage.removeItem(LS);S=DEF();S.chords=[];clearBuffers();sel=null;syncSettings();renderLayers();recompute();fitMode=true;fitView();$('#dlg').close()}};
 // canvas interaction
 let drag=null;
 cv.addEventListener('pointerdown',e=>{drag={x:e.clientX,vs:view.start,moved:false};try{cv.setPointerCapture(e.pointerId)}catch(_){}});
 cv.addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x;if(Math.abs(dx)>6)drag.moved=true;if(drag.moved){view.start=clampView(drag.vs-dx/view.pps);follow=false;fitMode=false}});
 cv.addEventListener('pointerup',e=>{if(drag&&!drag.moved&&!T.mode){const x=e.clientX-cv.getBoundingClientRect().left;if(x>AX&&!pickNote(x,e.clientY-cv.getBoundingClientRect().top)){const spb=60/S.bpm;playhead=Math.max(0,Math.min(songDur(),Math.round(tOf(x)/spb)*spb));if(screenName()==='practice')movePractice(playhead)}}drag=null});
 cv.addEventListener('pointercancel',()=>drag=null);
 cv.addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey){e.preventDefault();zoomAt(e.offsetX,e.deltaY<0?1.15:1/1.15)}else if(e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY)){e.preventDefault();view.start=clampView(view.start+(e.deltaX||e.deltaY)/view.pps);follow=false;fitMode=false}},{passive:false});
 document.addEventListener('keydown',e=>{if(e.target.closest('input,textarea,select')||$('#dlg').open||singOpen()||rangeOpen())return;if(e.code==='Space'){e.preventDefault();if(screenName()==='practice')$('#goBtn').click();else play()}else if(e.key==='r'||e.key==='R')$('#tRec').click();else if(e.key==='Home')$('#tHome').click()});
 new ResizeObserver(()=>resize()).observe(cv);
 wireSongImport();wireTrain();
 $('#myLow').onchange=e=>setMyRange(+e.target.value,Math.max(+e.target.value+7,S.set.myHigh));
 $('#myHigh').onchange=e=>setMyRange(Math.min(+e.target.value-7,S.set.myLow),+e.target.value);
 syncSettings();renderLayers();recompute();resize();restoreBuffers();
 requestAnimationFrame(tick);
}
document.addEventListener('DOMContentLoaded',init); // after every script has loaded
