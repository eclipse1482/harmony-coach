'use strict';
/* ---------- audio engine ---------- */
let ac=null,master=null,padBus=null,stream=null,srcNode=null,analyser=null,tbuf=null,dec=null,yd=null,mediaRec=null,scheduled=[];
const bus={}; // one volume each for the chords, click, harmony line and melody, so they can be turned off while a song runs
const T={mode:null,t0:0,from:0,to:0,rate:1};
const songPos=now=>T.from+(now-T.t0)*T.rate; // audio clock -> seconds into the song
let playhead=0,rec=null;
const live={m:null,raw:null,db:-100};const hist=[],voice=voiceTracker(),bleed=bleedFilter(); // raw is measured and saved, m is what is shown
async function ensureAudio(){
 if(!ac){
  ac=new (window.AudioContext||window.webkitAudioContext)({latencyHint:'interactive'});
  master=ac.createGain();master.gain.value=0.9;master.connect(ac.destination);
  padBus=ac.createGain();const lp=ac.createBiquadFilter();lp.type='lowpass';lp.frequency.value=1700;padBus.connect(lp);lp.connect(master);
  for(const k of ['pad','click','line','lead']){bus[k]=ac.createGain();bus[k].connect(k==='pad'?padBus:master)}
 }
 if(ac.state!=='running'){try{await ac.resume()}catch(e){}}
}
/* What plays while you sing. The harmony line is only left out while practicing, never when you ask to hear it. */
const hears=k=>k==='pad'?S.pad:k==='click'?S.click:k==='lead'?S.guide!=='off':S.line||T.mode==='play';
function setBuses(){if(ac)for(const k in bus)bus[k].gain.setTargetAtTime(hears(k)?1:0,ac.currentTime,0.01)}
function toggleHear(k){
 if(k==='lead')S.guide=S.guide==='off'?'voice':'off';else S[k]=!S[k];
 setBuses();if(k==='lead')seg('guide',S.guide);uiTransport();save();
}
async function ensureMic(force){
 if(micOn()&&!force)return true;
 await ensureAudio();
 // Noise suppression is made for speech: it takes long, steady notes for noise and fades them out.
 const get=async useDev=>{const a={echoCancellation:S.set.speaker,noiseSuppression:false,autoGainControl:!!S.set.autoGain,channelCount:1};if(useDev&&S.set.deviceId)a.deviceId={exact:S.set.deviceId};return navigator.mediaDevices.getUserMedia({audio:a})};
 try{
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)throw new Error('This browser does not allow microphone access here');
  if(stream)stream.getTracks().forEach(t=>t.stop());
  try{stream=await get(true)}catch(e){if(S.set.deviceId&&(e.name==='OverconstrainedError'||e.name==='NotFoundError')){S.set.deviceId='';stream=await get(false)}else throw e}
  if(srcNode)srcNode.disconnect();
  srcNode=ac.createMediaStreamSource(stream);analyser=ac.createAnalyser();analyser.fftSize=2048;srcNode.connect(analyser);tbuf=new Float32Array(analyser.fftSize);
  bleed.clear();micNews();return true;
 }catch(e){closeMic();micProblem(e);return false}
}
function detect(b,sr){
 let ss=0;for(let i=0;i<b.length;i++)ss+=b[i]*b[i];
 const db=20*Math.log10(Math.sqrt(ss/b.length)+1e-9);
 if(db<S.set.gate)return {db,hz:0};
 let x=b,fs=sr;
 if(sr>32000){const n=b.length>>1;if(!dec||dec.length!==n)dec=new Float32Array(n);for(let i=0;i<n;i++)dec[i]=(b[2*i]+b[2*i+1])*0.5;x=dec;fs=sr/2}
 const W=x.length>>1,tMin=Math.max(2,Math.floor(fs/1050)),tMax=Math.min(W-2,Math.floor(fs/62));
 if(!yd||yd.length!==tMax+2)yd=new Float32Array(tMax+2);
 for(let tau=1;tau<=tMax+1;tau++){let s=0;for(let j=0;j<W;j++){const d=x[j]-x[j+tau];s+=d*d}yd[tau]=s}
 let run=0;yd[0]=1;for(let tau=1;tau<=tMax+1;tau++){run+=yd[tau];yd[tau]=run?yd[tau]*tau/run:1}
 let tau=-1;
 for(let t=tMin;t<=tMax;t++){if(yd[t]<0.15){while(t+1<=tMax&&yd[t+1]<yd[t])t++;tau=t;break}}
 if(tau<0){let mi=tMin;for(let t=tMin;t<=tMax;t++)if(yd[t]<yd[mi])mi=t;if(yd[mi]<0.3)tau=mi;else return {db,hz:0}}
 const a=yd[tau-1],c=yd[tau+1],den=a+c-2*yd[tau],sh=den?(a-c)/(2*den):0;
 return {db,hz:fs/(tau+(Math.abs(sh)<1?sh:0))};
}
function track(n){scheduled.push(n);return n}
let clicks=[],sounding=[]; // the notes the app plays: {m,s,e} on the audio clock
function tone(midi,t,dur,vol,type,dest){
 if(dur<=0.02)return;
 const o=ac.createOscillator(),g=ac.createGain();o.type=type||'triangle';o.frequency.value=440*Math.pow(2,(midi-69)/12);
 g.gain.setValueAtTime(0.0001,t);g.gain.linearRampToValueAtTime(vol,t+0.03);g.gain.setValueAtTime(vol,Math.max(t+0.04,t+dur-0.07));g.gain.linearRampToValueAtTime(0.0001,t+dur);
 o.connect(g);g.connect(dest||master);o.start(t);o.stop(t+dur+0.05);track(o);sounding.push({m:midi,s:t,e:t+dur});
}
function click(t,accent,vol,dest){
 const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=accent?1700:1150;
 g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(vol*(accent?1.3:1),t+0.002);g.gain.exponentialRampToValueAtTime(0.0001,t+0.06);
 o.connect(g);g.connect(dest||master);o.start(t);o.stop(t+0.08);track(o);clicks.push(t);
}
/* The first count of a bar is highest, and in 6/8 the counts between the big beats are soft. */
const countClick=(t,b,vol,dest)=>click(t,b%S.bpb===0,b%beatGroup()?vol*0.35:vol,dest);
function padChord(c,t,dur){
 tone(40+mod(c.root-4,12),t,dur,0.07,'sine',bus.pad);
 c.tones.forEach(x=>tone(55+mod(x.pc-7,12),t,dur,0.045,'triangle',bus.pad));
}
function playBuf(b,lead,vol=1,dest=master){
 const src=ac.createBufferSource(),g=ac.createGain();g.gain.value=vol;src.buffer=b;src.connect(g);g.connect(dest);
 let when=T.t0,off=T.from+(lead||0),len=T.to-T.from;const late=ac.currentTime+0.01-when;if(late>0){when+=late;off+=late;len-=late} // started at the press, a moment ago
 if(off<0){when-=off;len+=off;off=0}
 if(off<b.duration&&len>0){src.start(when,off,len);track(src)}
}
/* A recording only fits while the song is at the tempo and pitch it was recorded at. Otherwise guide tones stand in. */
function playable(which){const t=S[which];return !!(buffers[which]&&t&&!t.shift&&(t.bpm||S.bpm)===S.bpm&&T.rate===1)}
function scheduleSong(o){
 const spb=60/S.bpm,{from,to,rate}=T,at=s=>T.t0+(s-from)/rate;
 const each=(list,fn)=>list.forEach(n=>{const s=Math.max(n.s,from),e=Math.min(n.e,to);if(e>s)fn(n,at(s),(e-s)/rate)});
 const leadVol=o.leadVol??1,leadAudio=o.melody&&leadVol>0&&S.guide!=='tone'&&playable('melody');
 const bandAudio=leadAudio&&hears('lead')&&S.melody.kind==='mix'; // the song already has its own chords
 setBuses();
 if(!bandAudio)each(S.chords.map(c=>({c,s:c.start*spb,e:c===S.chords[S.chords.length-1]&&to>songDur()+0.01?to:(c.start+c.beats)*spb})),(n,t,d)=>padChord(n.c,t,d));
 for(let b=Math.ceil(from/spb-1e-6);b*spb<to-1e-6;b++)countClick(at(b*spb),b,0.18,bus.click);
 if(o.melody&&S.melody&&leadVol>0){
  if(leadAudio)playBuf(buffers.melody,S.melody.recLead,leadVol*playGain(buffers.melody,S.melody),bus.lead);
  else each(S.melody.segs,(n,t,d)=>tone(n.m,t,d,0.11*leadVol,'triangle',bus.lead));
 }
 for(const [which,vol,type] of [['harmony',0.08,'sine'],['harmony2',0.075,'triangle']]){
  if(!o[which]||!S[which])continue;
  if(playable(which))playBuf(buffers[which],S[which].recLead,playGain(buffers[which],S[which]));
  else each(S[which].segs,(n,t,d)=>tone(n.m,t,d,vol,type));
 }
 if(o.sugg)each(sugg,(n,t,d)=>tone(n.m,t,d,0.12*(o.suggVol??1),'sine',bus.line));
}
function decodeAudio(ab){return new Promise((res,rej)=>{const p=ac.decodeAudioData(ab,res,rej);if(p&&p.then)p.then(res,rej)})}
function startRecorder(){
 const ch=[];
 try{
  const mt=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm'].find(t=>window.MediaRecorder&&MediaRecorder.isTypeSupported&&MediaRecorder.isTypeSupported(t));
  mediaRec=new MediaRecorder(stream,{...(mt?{mimeType:mt}:{}),audioBitsPerSecond:160000});mediaRec._ch=ch;
  mediaRec.ondataavailable=e=>{if(e.data&&e.data.size)ch.push(e.data)};mediaRec.start();
 }catch(e){mediaRec=null}
 return ac.currentTime;
}
/* The beat of the bar the song starts on, so that a count-in from the middle of a bar leads into it. */
const startBeat=()=>Math.round(T.from/(60/S.bpm))%S.bpb;
async function startTransport(mode,o={}){
 if(T.mode)stop(true);
 await ensureAudio();
 if(mode!=='play'&&!(await ensureMic()))return;
 if(mode==='rec'&&(o.which==='harmony'||o.which==='harmony2')&&!S.melody){toast('Record a melody first.','warn');return}
 const spb=60/S.bpm,dur=songDur();
 const from=o.from??(mode==='play'?(playhead>=dur-0.05?0:playhead):0);
 T.rate=o.rate||1;T.from=from;T.to=mode==='rec'?dur+S.bpb*spb:o.to??songEnd();T.mode=mode;
 const beat=spb/T.rate,counts=o.count?S.bpb:0,ci=counts*beat,t0=o.at??ac.currentTime+0.12;
 T.count=!!o.count;
 T.t0=t0+ci;T.ci=ci;
 for(let b=0;b<counts;b++)countClick(t0+b*beat,(b+startBeat())%S.bpb,0.3);
 scheduleSong(o);
 if(mode==='rec'){const rs=o.armed??startRecorder(),clicked=S.click||T.count,late=lateNow(clicked||S.pad||(o.melody&&S.guide!=='off'));rec={which:o.which,samples:[],late,clicked,bpm:S.bpm,bpb:S.bpb,end:T.to,recLead:T.t0-rs+late}}
 else if(mode==='train')rec={which:'train',samples:[],late:lateNow()};
 playhead=from;follow=true;
 if(from===0)view.start=clampView(-0.1);
 uiTransport();
}
function stop(restarting){
 scheduled.forEach(n=>{try{n.stop(0)}catch(e){}});scheduled=[];sounding=[];clicks=[];
 const was=T.mode;T.mode=null;$('#countdown').classList.remove('on');
 if(was==='rec'&&rec){closeSing(true);finishRec()}
 if(was==='train')rec=null;
 playhead=Math.min(playhead,songDur());if(!restarting)uiTransport();
}
/* Why a recording that was just stopped should not be kept, or null. A few seconds never replace a longer take without asking. */
function cutShort(which){
 const sec=Math.max(0,playhead),old=isOwn(S[which])?S[which].segs:[],length=old.length?old[old.length-1].e:0,say=s=>s<60?`${Math.round(s)} seconds`:`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;
 if(sec<2&&songDur()>4)return 'That recording stopped right after the start, so it was not kept.'+(length?' Your earlier one is still here.':'');
 if(sec<length*0.25&&!confirm(`This recording is only ${say(sec)} long. Replace your earlier one of ${say(length)}?`))return 'Your earlier recording is still here.';
 return null;
}
function finishRec(){
 const r=rec,mr=mediaRec;r.mic=micInfo();rec=null;mediaRec=null;
 const no=cutShort(r.which);
 if(no){if(mr&&mr.state!=='inactive')try{mr.stop()}catch(e){}toast(no,'warn');return}
 // With a guitar in the room the live notes can't be trusted, so they are worked out from the sound instead.
 const guitar=S.set.guitar&&mr&&mr.state!=='inactive',segs=guitar?[]:segment(r.samples);
 if(!guitar&&(r.samples.filter(s=>s.m!=null).length<8||!segs.length)){
  if(mr&&mr.state!=='inactive')try{mr.stop()}catch(e){}
  toast("I didn't hear any notes. Sing louder, move closer, or slide Mic sensitivity right.",'warn');return;
 }
 const take=guitar?null:keepTake(r,r.samples,segs);
 if(mr&&mr.state!=='inactive'){
  mr.onstop=async()=>{
   try{
    const ab=await new Blob(mr._ch,{type:mr.mimeType||'audio/webm'}).arrayBuffer(),bytes=ab.slice(0),buf=await decodeAudio(ab),more=measureLate(r,buf);
    if(guitar){r.recLead+=more;r.late+=more}else if(more){putEarlier(take,more);if(everyTake(S).includes(take)){recompute();save()}}
    if(guitar)await guitarTake(r,buf,bytes);
    else if(S[r.which]===take){checkSound(take,buf);setBuffer(r.which,buf,bytes)}
    else if(everyTake(S).includes(take)){const id=newId();take.audio=id;await put(fileKey(id),{bytes});save()}
    if(screenName()==='recordings')renderRecs(); // now with its sound
   }catch(e){console.warn('recording not kept',e);if(guitar)toast('That recording could not be read. Please try again.','warn')}
  };
  if(guitar)working('Finding your voice…');
  try{mr.stop()}catch(e){working(null)}
 }
}
/* The message that covers the app while a recording is worked out. Null closes it. */
function working(text){
 const d=$('#working');
 if(text==null){if(d.open)d.close();return}
 $('#workText').textContent=text;if(!d.open)d.showModal();
}
async function guitarTake(r,buf,bytes){
 songBusy=true; // nothing may change the song meanwhile
 try{
  const range=[Math.min(40,S.set.myLow-5),Math.min(81,Math.max(72,S.set.myHigh+7))],[L,R]=await resampled(Math.max(0,r.recLead),songDur()+S.bpb*60/S.bpm,buf);
  const samples=await extractMelody(L,R,{kind:'mix',guitar:true,range},p=>working(`Finding your voice… ${Math.round(p*100)}%`));
  const segs=segment(samples).filter(n=>n.e-n.s>=0.12);
  if(!segs.length){toast("I didn't hear any singing over the guitar. Move closer to the mic and try again.",'warn');return}
  checkSound(keepTake(r,samples,segs),buf);setBuffer(r.which,buf,bytes);uiTransport();
  toast(`Found ${segs.length} notes. Where you only played guitar, there may be extra notes${r.which==='melody'?'. Tap one on the timeline to delete it':''}.`,'ok');
 }finally{songBusy=false;working(null)}
}
/* Which part of the song a take is of, to know what fits together. */
const songPart=()=>`${S.chart||''}/${S.chart?S.chartPart??'own':''}/${totalBars()}`;
function keepTake(r,samples,segs){
 const take=S[r.which]={samples,segs,recLead:r.recLead,bpm:S.bpm,late:+r.late.toFixed(4),shift:0,key:S.key,at:Date.now(),of:songPart(),mic:r.mic};setBuffer(r.which,null);
 if(r.which==='melody'){sel=null;if(S.leadUp)shiftTake(take,12)}
 recompute();maybeFit();save();
 if(r.which==='melody'){toast(`Melody captured: ${segs.length} notes. Now sing a harmony against it.`,'ok');setStep('harmony')}
 else if(r.which==='harmony'){toast('Harmony 1 captured. Add Harmony 2 for another idea or a three-part voicing.','ok');setStep('harmony')}else{toast('Harmony 2 captured. Compare the two harmony lines or hear all three voices together.','ok');setStep('review')}
 return take;
}
