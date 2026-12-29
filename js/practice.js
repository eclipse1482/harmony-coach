'use strict';
/* Moving through the song on Practice: drag the notes, tap one to hear it, tap a line of words to go there, pause and go on. */
const prac={beat:null,pick:null}; // beat: where Start begins, null for the beginning. pick: the note that was tapped
function practiceRange(){if(onMelody())return {from:0,to:songEnd()};const r=trainRange();return {from:(r.from-1)*barSec(),to:r.to===totalBars()?songEnd():r.to*barSec()}}
function practiceAt(){const r=practiceRange(),t=prac.beat==null?-1:prac.beat*60/S.bpm;return t>r.from&&t<r.to-0.01?t:r.from}
const beatSec=()=>60/S.bpm*feltCounts();
/* Goes to t, on a beat unless a drag is still going on. */
function movePractice(t,free){
 const r=practiceRange(),g=beatSec(),last=Math.max(r.from,Math.min(r.to,songDur())-g);
 t=Math.max(r.from,Math.min(last,free?t:Math.round(t/g)*g));
 prac.beat=t/(60/S.bpm);prac.pick=null;pickMelody(null);playhead=practiceAt();renderGo();renderCoach();followWords();
}
/* The tapped note, as long as it is still in the song. */
function pickedNote(p,f){const k=prac.pick;return !p.run&&k&&(k.mel?f.mel:p.line).includes(k.n)?k:null}
async function hearOne(n){
 await ensureAudio();if(T.mode)return;
 scheduled.forEach(x=>{try{x.stop(0)}catch(e){}});scheduled=[];
 tone(n.m,ac.currentTime+0.03,Math.max(0.6,Math.min(1.6,n.e-n.s)),0.2,'triangle');
}
const partway=()=>practiceAt()>practiceRange().from+0.01;
/* From partway there is always a bar of clicks first, whatever the start choice says. */
const countHere=()=>countFirst()||partway();
function renderGo(){
 const own=onMelody(),none=own&&!S.melody;
 $('#goBtn').hidden=none;$('#takeBtn').classList.toggle('big',none);$('#takeBtn').hidden=!!T.mode;
 setHTML($('#takeBtn'),`<i aria-hidden="true">●</i>Record`);
 $('.gobar .startOn').hidden=!!T.mode||!own&&partway();
 if(own){setHTML($('#goBtn'),T.mode?'❚❚ Pause':partway()?'▶ Play<small>from here</small>':'▶ Play');return}
 setHTML($('#goBtn'),T.mode?'❚❚ Pause':partway()?'▶ Start here<small>after 1 bar of clicks</small>':'▶ Start');
}
/* Start on Harmony, Play on Melody. */
function goPress(at){
 if(T.mode){stop();return}
 if(!onMelody()){startTrain({...at,count:countHere()});return}
 pickMelody(null);startTransport('play',{melody:true,from:practiceAt(),to:songEnd()}).then(()=>{T.sugg=false;uiTransport()});
}
/* The melody note that Up, Down and Delete work on. */
function pickMelody(n){if(sel!==n){sel=n;renderNoteBar()}}
/* Changing one note of the harmony. Tapping it shows a few notes of the chord, half steps, and the way back. */
function pickedHarmony(){const k=prac.pick;return screenName()==='practice'&&!onMelody()&&!T.mode&&k&&!k.mel&&sugg.includes(k.n)?k.n:null}
function renderHarmBar(){
 const n=pickedHarmony(),el=$('#harmBar');el.hidden=!n;if(!n)return;
 setHTML($('#harmPicks'),noteChoices(n).map(p=>`<button class="btn sm${p===n.m?' on':''}" data-note="${p}" aria-pressed="${p===n.m}">${noteName(p)}</button>`).join(''));
 const back=$('#harmBack');back.hidden=n.was==null;if(n.was!=null){back.textContent='↺';back.setAttribute('aria-label',`Back to ${letterName(n.was)}, the app's note`);back.title=back.getAttribute('aria-label')}
}
/* The melody notes that carry the changes. Notes moved here from another key are made again from their recording, so that one changes as well. */
function harmonyHomes(){
 const m=S.melody,from=m&&m.moved!=null&&!m.edited&&sourceFor(S,'melody',S.key);
 return [m,from&&from.take].filter(Boolean).map(t=>t.segs);
}
function setHarmony(p){
 const n=pickedHarmony();if(!n)return;
 const i=sugg.indexOf(n),home=n.was??n.m;p=p==null||p===home?null:Math.max(28,Math.min(96,p));
 const [here,...rest]=harmonyHomes();changeNote(here[i],p,sugg.shift);
 for(const segs of rest)if(segs[i]){if(here[i].own)segs[i].own=copyTake(here[i].own);else delete segs[i].own}
 passes=[];recompute();prac.pick={n:sugg[i],mel:false};renderPractice();save();hearOne(sugg[i]);
}
function undoHarmony(){
 for(const segs of harmonyHomes())for(const sg of segs)changeNote(sg,null,0);
 prac.pick=null;passes=[];recompute();save();toast("Your line is the app's own again.",'ok');
}
/* The slider under the notes. */
function renderPlace(p){
 const el=$('#prPos'),r=practiceRange(),g=beatSec(),bar=Math.min(totalBars(),Math.floor(Math.max(0,p.t)/barSec()+1e-3)+1);
 const min=Math.round(r.from/g),max=Math.max(min,Math.round(Math.min(r.to,songDur())/g)-1);
 if(+el.min!==min)el.min=min;if(+el.max!==max)el.max=max;
 const v=Math.max(min,Math.min(max,Math.floor(p.t/g+1e-3)));if(+el.value!==v)el.value=v;
 el.style.setProperty('--done',(max>min?(v-min)/(max-min)*100:0)+'%');
 const say=`Bar ${bar} of ${totalBars()}`;if(el.getAttribute('aria-valuetext')!==say)el.setAttribute('aria-valuetext',say);
 setHTML($('#prBar'),say);$('#prHome').disabled=!p.run&&p.t<=r.from+0.01;
}
/* Pausing keeps the place, at the beat being sung. Reaching the end goes back to the beginning. */
const baseStop=stop;
stop=function(restarting){
 if(!restarting&&(T.mode==='train'||T.mode==='play')&&screenName()==='practice'){
  const g=beatSec(),t=ac.currentTime<T.t0?T.from:playhead;
  prac.pick=null;prac.beat=playhead>=T.to-0.02||t>=songDur()?null:Math.max(T.from,Math.floor(t/g+0.02)*g)/(60/S.bpm);
  baseStop();playhead=practiceAt();return;
 }
 return baseStop(restarting);
};
/* The chord of the song at a tapped place in the words: its own chord, else the last one before it. */
function chordAtWord(target){
 const spots=$$('#wordsBox [data-spot]');
 let b=spots.find(x=>target===x||x.contains(target)||target.contains(x));
 if(!b)for(const x of spots)if(x.compareDocumentPosition(target)&Node.DOCUMENT_POSITION_FOLLOWING)b=x;
 for(let i=spots.indexOf(b);b&&i<spots.length;i++){const k=(words.links||[]).indexOf(+spots[i].dataset.spot);if(k>=0)return S.chords[k]}
 return null;
}
function goToWord(target){
 if(target.id==='wordsBox'||target.closest('h3'))return;
 const c=chordAtWord(target);if(!c)return;
 const t=c.start*60/S.bpm,r=practiceRange();if(T.mode)stop();
 if(t<r.from-0.01||t>=r.to-0.01){S.train.from=1;S.train.to=0;renderTrain();save();toast('Practicing the whole song again.')}
 movePractice(t);
}
function wirePractice(){
 const el=$('#lane'),here=()=>screenName()==='practice'&&!singOpen();let drag=null;
 el.addEventListener('pointerdown',e=>{if(!here()||e.button)return;drag={x:e.clientX,t:null};try{el.setPointerCapture(e.pointerId)}catch(_){}});
 el.addEventListener('pointermove',e=>{
  if(!drag)return;const dx=e.clientX-drag.x;
  if(drag.t==null){if(Math.abs(dx)<8)return;const t=coachNow().t;if(T.mode)stop();drag.t=t;drag.x=e.clientX;return}
  movePractice(drag.t-dx/lane.scale,true);
 });
 el.addEventListener('pointerup',e=>{
  const d=drag;drag=null;if(!d)return;
  if(d.t!=null){movePractice(practiceAt());return}
  if(T.mode){stop();return}
  const b=el.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top,off=h=>Math.abs(h.y-y);
  const h=(lane.hit||[]).filter(h=>x>=h.a-8&&x<=h.a+h.w+8&&off(h)<=24).sort((a,b)=>off(a)-off(b))[0];
  if(h){prac.pick={n:h.n,mel:h.mel};prac.tapped=performance.now();if(onMelody())pickMelody(h.n);renderCoach();renderNoteBar();hearOne(h.n)}
 });
 el.addEventListener('pointercancel',()=>{if(drag&&drag.t!=null)movePractice(practiceAt());drag=null});
 // The buttons can appear right under the finger that tapped the note, and that same tap must not press one.
 $$('.coach .notebar').forEach(b=>b.addEventListener('click',e=>{if(performance.now()-prac.tapped<300)e.stopPropagation()},true));
 $('#harmBar').addEventListener('click',e=>{const b=e.target.closest('button'),n=pickedHarmony();if(b&&n)setHarmony(b.id==='harmBack'?null:b.dataset.note?+b.dataset.note:n.m+ +b.dataset.harm)});
 $('#harmAll button').onclick=undoHarmony;
 $('#prPos').oninput=e=>{const v=+e.target.value;if(T.mode)stop();movePractice(v*beatSec())};
 $('#prHome').onclick=()=>{if(T.mode)stop();movePractice(0)};
 $('#hearNote').onclick=()=>{if(T.mode)return;const p=coachNow(),k=pickedNote(p,laneFit(p)),n=k?k.n:p.next;if(n)hearOne(n)};
 $('#wordsBox').addEventListener('click',e=>{if(here())goToWord(e.target)});
 $('#trResult').addEventListener('click',e=>{const b=e.target.closest('[data-stage]');if(b){if(T.mode)stop();S.train.stage=+b.dataset.stage;renderTrain();save()}});
}
