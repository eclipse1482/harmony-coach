'use strict';
/* The recording screen: lyrics, the chord, and how your voice sits, big enough to read while you play.
   The recorder already runs while you wait, so the big button can start the song at the very moment it is pressed. */
const sing={which:null,at:0,timer:null,cents:[]};
const singOpen=()=>$('#sing').open;
async function openSing(which){
 if(T.mode)stop();
 if(which!=='melody'&&!S.melody){toast('Record a melody first.','warn');return}
 if(singOpen())return;
 await ensureAudio();
 sing.which=which;playhead=0;
 $('#sing').showModal();
 if(which!=='melody')$('#laneSing').append($('#lane'));
 $('#sing').dataset.kind=which==='melody'?'melody':'harmony';
 renderWords();renderSing();$('#singGo').focus({preventScroll:true});
 if(micOn())arm();else turnMic(true);
}
/* The part from before the start isn't kept for long: a new recording begins every minute. */
function arm(){
 disarm();sing.cents=[];sing.at=startRecorder();
 sing.timer=setInterval(()=>{if(!T.mode&&singOpen()){dropRecorder();sing.at=startRecorder()}},60000);
}
function disarm(keep){clearInterval(sing.timer);sing.timer=null;if(!T.mode&&!keep)dropRecorder()}
function dropRecorder(){const mr=mediaRec;mediaRec=null;if(mr&&mr.state!=='inactive')try{mr.stop()}catch(e){}}
/* When something was pressed, on the audio clock. */
const pressedAt=e=>ac.currentTime-Math.min(0.25,Math.max(0,(performance.now()-e.timeStamp)/1000));
function startSing(e){
 const count=countFirst();
 if(T.mode||!singOpen())return;
 if(!micOn()||!mediaRec){turnMic(true);return} // the button asks for the microphone first
 clearInterval(sing.timer);
 startTransport('rec',{which:sing.which,armed:sing.at,at:pressedAt(e),count,melody:sing.which!=='melody',harmony:sing.which==='harmony2'&&!!S.harmony});
}
/* Throws this try away and waits for the next start. */
function singAgain(){
 rec=null;dropRecorder();stop();playhead=0;arm();renderSing();followWords(true);
}
/* keep: the recording was just stopped and still has to be read. */
function closeSing(keep){
 disarm(keep);if(!singOpen())return;
 $('#sing').close();$('#laneHere').append($('#lane'));
 if(screenName()==='edit'||screenName()==='practice')renderWords();
}
/* How far the voice is from the nearest note, evened out so the needle doesn't shake. */
function steadyCents(m){
 if(m==null){sing.cents=[];return null}
 const last=sing.cents[sing.cents.length-1];if(last!=null&&Math.abs(last-m)>0.7)sing.cents=[];
 sing.cents.push(m);if(sing.cents.length>5)sing.cents.shift();
 const v=sing.cents.reduce((a,b)=>a+b)/sing.cents.length;return {note:Math.round(v),off:v-Math.round(v)};
}
const IN_TUNE=0.2;
const singSettle=settle();
function renderSing(){
 if(!singOpen())return;
 const run=T.mode==='rec',waiting=run&&ac.currentTime<T.t0,el=$('#sing');el.dataset.state=waiting?'count':run?'run':'ready';
 const spb=60/S.bpm,t=run&&!waiting?playhead:0,i=S.chords.indexOf(chordAt(t+0.01)),c=S.chords[i],n=S.chords[i+1];
 setHTML($('#singGoText'),run||micOn()?'Start':mic.busy?'Starting…':'🎤 Turn on microphone');$('#singGo').classList.toggle('needmic',!run&&!micOn());
 if(!run){const m=sayMic();setHTML($('#singMic'),esc(m.text));$('#singMic').classList.toggle('warn',m.warn)}
 setHTML($('#singTitle'),esc((entry()||{}).title||'Untitled song'));
 const tail=run&&!waiting&&t>=songDur()-1e-3,left=Math.max(1,Math.ceil((T.to-t)/(spb*feltCounts())-0.1)); // the extra bar at the end
 $('#singBar').classList.toggle('tail',tail);
 setHTML($('#singBar'),tail?'● Still recording':`Bar ${Math.min(totalBars(),Math.floor(t/barSec()+1e-3)+1)} of ${totalBars()}`);
 $('#singProg').style.width=Math.min(100,t/(run?T.to:songDur())*100)+'%';
 setHTML($('#singChord'),waiting?String(countNow()):c?esc(c.name):'—');
 const beats=n?Math.max(1,Math.ceil((n.start*spb-t)/(spb*feltCounts())-0.1)):0;
 setHTML($('#singNext'),waiting?'Get ready':n?`Then <b>${esc(n.name)}</b> ${beats===1?'next beat':`in ${beats} beats`}`:c?tail?`Hold the last note, ${left===1?'1 beat':`${left} beats`} left`:'Last chord':'&nbsp;');
 $('#singNext').classList.toggle('soon',tail||run&&!waiting&&beats===1);
 const v=live.m,s=steadyCents(v);let state='none',say=analyser&&live.db<S.set.gate?(run&&!waiting?'Sing up':'Waiting for your voice'):'…',x=null;
 if(sing.which==='melody'){
  if(s){x=s.off/0.5;state=Math.abs(s.off)<=IN_TUNE?'good':'off';say=state==='good'?'In tune':s.off<0?'A little low ↑':'A little high ↓'}
 }else{
  const p=coachNow(),f=laneFit(p),target=p.now||p.next,at=coachVoice(p,f);
  setHTML($('#singTarget'),target?noteName(target.m):'—');
  setHTML($('#singThen'),$('#coNext').innerHTML);
  if(v!=null&&target&&(p.now||!run)){x=(at-target.m)/2;state=Math.abs(at-target.m)<=ON_NOTE?'good':'off';say=state==='good'?'On your line':at<target.m?'Go up ↑':'Go down ↓';if(p.now&&$('#coach').dataset.state==='melody'){state='melody';say="That's the melody"}}
  else if(run&&!waiting&&!p.now)say='Rest';
 }
 [state,say]=singSettle([state,say]);
 setHTML($('#singNote'),v==null?'—':noteName(sing.which==='melody'&&s?s.note:v));
 el.dataset.tune=state;setHTML($('#singSay'),say);
 $('#singNeedle').style.opacity=x==null?0:1;if(x!=null)$('#singNeedle').style.left=50+Math.max(-1,Math.min(1,x))*46+'%';
}
function wireSing(){
 const press=(b,fn)=>{b.onpointerdown=e=>{if(e.button)return;e.preventDefault();fn(e)};b.onclick=e=>{if(e.detail===0)fn(e)}};
 // Start works as the finger comes down, and Stop then takes its place. On a phone, lifting the finger would press Stop as well,
 // so what comes after a press on Start is ignored until the screen is touched again.
 let held=false;
 $('#sing').addEventListener('pointerdown',e=>{held=e.button===0&&!!e.target.closest('#singGo')},true);
 $('#sing').addEventListener('click',e=>{if(held&&e.detail){held=false;e.preventDefault();e.stopPropagation()}},true);
 press($('#singGo'),startSing);
 $('#singStop').onclick=()=>stop();$('#singAgain').onclick=singAgain;
 $('#singClose').onclick=()=>{if(T.mode==='rec')stop();else closeSing()};
 $('#sing').addEventListener('cancel',e=>{e.preventDefault();$('#singClose').click()});
 $('#sing').addEventListener('close',()=>{if(sing.timer&&!T.mode)closeSing()});
 $('#sing').addEventListener('keydown',e=>{if(e.code==='Space'&&!T.mode&&!e.repeat){e.preventDefault();startSing(e)}});
}
