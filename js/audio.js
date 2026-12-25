'use strict';
/* ---------- audio engine ---------- */
let ac=null,master=null,padBus=null,stream=null,srcNode=null,analyser=null,tbuf=null,dec=null,yd=null,mediaRec=null,scheduled=[],wakeLock=null;
const T={mode:null,songStart:0,from:0};
let playhead=0,rec=null;
const live={m:null,db:-100};const hist=[];
async function ensureAudio(){
 if(!ac){
  ac=new (window.AudioContext||window.webkitAudioContext)({latencyHint:'interactive'});
  master=ac.createGain();master.gain.value=0.9;master.connect(ac.destination);
  padBus=ac.createGain();const lp=ac.createBiquadFilter();lp.type='lowpass';lp.frequency.value=1700;padBus.connect(lp);lp.connect(master);
 }
 if(ac.state!=='running'){try{await ac.resume()}catch(e){}}
}
async function ensureMic(force){
 if(stream&&!force)return true;
 await ensureAudio();
 const get=async useDev=>{const a={echoCancellation:S.set.speaker,noiseSuppression:S.set.speaker,autoGainControl:S.set.agc,channelCount:1};if(useDev&&S.set.deviceId)a.deviceId={exact:S.set.deviceId};return navigator.mediaDevices.getUserMedia({audio:a})};
 try{
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)throw new Error('This browser does not allow microphone access here');
  if(stream)stream.getTracks().forEach(t=>t.stop());
  try{stream=await get(true)}catch(e){if(S.set.deviceId&&(e.name==='OverconstrainedError'||e.name==='NotFoundError')){S.set.deviceId='';stream=await get(false)}else throw e}
  if(srcNode)srcNode.disconnect();
  srcNode=ac.createMediaStreamSource(stream);analyser=ac.createAnalyser();analyser.fftSize=2048;srcNode.connect(analyser);tbuf=new Float32Array(analyser.fftSize);
  $('#micBtn').textContent='Mic on';$('#micBtn').classList.remove('primary');
  return true;
 }catch(e){toast('Microphone unavailable: '+(e.message||e.name)+'. Allow microphone access in your browser.','warn');return false}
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
function tone(midi,t,dur,vol,type,dest){
 if(dur<=0.02)return;
 const o=ac.createOscillator(),g=ac.createGain();o.type=type||'triangle';o.frequency.value=440*Math.pow(2,(midi-69)/12);
 g.gain.setValueAtTime(0.0001,t);g.gain.linearRampToValueAtTime(vol,t+0.03);g.gain.setValueAtTime(vol,Math.max(t+0.04,t+dur-0.07));g.gain.linearRampToValueAtTime(0.0001,t+dur);
 o.connect(g);g.connect(dest||master);o.start(t);o.stop(t+dur+0.05);track(o);
}
function click(t,accent,vol){
 const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=accent?1700:1150;
 g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(vol*(accent?1.3:1),t+0.002);g.gain.exponentialRampToValueAtTime(0.0001,t+0.06);
 o.connect(g);g.connect(master);o.start(t);o.stop(t+0.08);track(o);
}
function padChord(c,t,dur){
 tone(40+mod(c.root-4,12),t,dur,0.07,'sine',padBus);
 c.tones.forEach(x=>tone(55+mod(x.pc-7,12),t,dur,0.045,'triangle',padBus));
}
function playBuf(b,lead,from){
 const src=ac.createBufferSource();src.buffer=b;src.connect(master);
 let when=T.songStart+from,off=from+(lead||0);
 if(off<0){when-=off;off=0}
 if(off<b.duration){src.start(when,off);track(src)}
}
function scheduleSong(from,o){
 const spb=60/S.bpm,end=songDur(),at=s=>T.songStart+s;
 if(S.pad)S.chords.forEach(c=>{const cs=c.start*spb,ce=(c.start+c.beats)*spb;if(ce<=from)return;const st=Math.max(cs,from);padChord(c,at(st),ce-st)});
 if(S.click)for(let b=Math.ceil(from/spb-1e-6);b*spb<end;b++)click(at(b*spb),b%S.bpb===0,0.18);
 if(o.melody&&S.melody){
  if(S.guide==='voice'&&buffers.melody)playBuf(buffers.melody,S.melody.recLead,from);
  else if(S.guide!=='off')S.melody.segs.forEach(g=>{if(g.e<=from)return;const st=Math.max(g.s,from);tone(g.m,at(st),g.e-st,0.11,'triangle')});
 }
 if(o.harmony&&S.harmony){
  if(buffers.harmony)playBuf(buffers.harmony,S.harmony.recLead,from);
  else S.harmony.segs.forEach(g=>{if(g.e<=from)return;const st=Math.max(g.s,from);tone(g.m,at(st),g.e-st,0.08,'sine')});
 }
 if(o.harmony2&&S.harmony2){
  if(buffers.harmony2)playBuf(buffers.harmony2,S.harmony2.recLead,from);
  else S.harmony2.segs.forEach(g=>{if(g.e<=from)return;const st=Math.max(g.s,from);tone(g.m,at(st),g.e-st,0.075,'triangle')});
 }
 if(o.sugg)sugg.forEach(g=>{if(g.e<=from)return;const st=Math.max(g.s,from);tone(g.m,at(st),g.e-st,0.12,'sine')});
}
function startRecorder(){
 const ch=[];
 try{
  const mt=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm'].find(t=>window.MediaRecorder&&MediaRecorder.isTypeSupported&&MediaRecorder.isTypeSupported(t));
  mediaRec=new MediaRecorder(stream,mt?{mimeType:mt}:undefined);mediaRec._ch=ch;
  mediaRec.ondataavailable=e=>{if(e.data&&e.data.size)ch.push(e.data)};mediaRec.start();
 }catch(e){mediaRec=null}
 return ac.currentTime;
}
async function startTransport(mode,o={}){
 if(T.mode)stop();
 await ensureAudio();
 if(mode!=='play'&&!(await ensureMic()))return;
 if(mode==='rec'&&(o.which==='harmony'||o.which==='harmony2')&&!S.melody){toast('Record a melody first.','warn');return}
 const spb=60/S.bpm,dur=songDur();
 const from=mode==='play'?(playhead>=dur-0.05?0:playhead):0;
 const ci=(mode!=='play'&&S.countIn)?S.bpb*spb:0;
 const t0=ac.currentTime+0.12;
 T.songStart=t0+ci-from;T.from=from;T.mode=mode;T.ci=ci;
 if(ci)for(let b=0;b<S.bpb;b++)click(t0+b*spb,b===0,0.3);
 scheduleSong(from,o);
 if(mode==='rec'){rec={which:o.which,samples:[]};const rs=startRecorder();rec.recLead=T.songStart-rs+S.set.offsetMs/1000}
 playhead=from;follow=true;
 if(from===0)view.start=clampView(-0.1);
 wake();uiTransport();
}
function stop(){
 scheduled.forEach(n=>{try{n.stop(0)}catch(e){}});scheduled=[];
 const was=T.mode;T.mode=null;$('#countdown').classList.remove('on');
 if(was==='rec'&&rec)finishRec();
 playhead=Math.min(playhead,songDur());unwake();uiTransport();
}
function finishRec(){
 const r=rec;rec=null;const mr=mediaRec;mediaRec=null;
 const voiced=r.samples.filter(s=>s.m!=null).length,segs=segment(r.samples);
 if(voiced<8||!segs.length){
  if(mr&&mr.state!=='inactive')try{mr.stop()}catch(e){}
  toast("I didn't hear any notes. Sing louder, move closer, or slide Mic sensitivity left.",'warn');return;
 }
 S[r.which]={samples:r.samples,segs,recLead:r.recLead};buffers[r.which]=null;
 if(mr&&mr.state!=='inactive'){
  const which=r.which;
  mr.onstop=async()=>{try{const blob=new Blob(mr._ch,{type:mr.mimeType||'audio/webm'});const ab=await blob.arrayBuffer();buffers[which]=await new Promise((res,rej)=>{const p=ac.decodeAudioData(ab,res,rej);if(p&&p.then)p.then(res,rej)})}catch(e){console.warn('decode failed',e)}};
  try{mr.stop()}catch(e){}
 }
 maybeFit();recompute();save();
 if(r.which==='melody'){toast(`Melody captured: ${segs.length} notes. Now sing a harmony against it.`,'ok');setStep('harmony')}
 else if(r.which==='harmony'){toast('Harmony 1 captured. Add Harmony 2 for another idea or a three-part voicing.','ok');setStep('harmony')}else{toast('Harmony 2 captured. Compare the two harmony lines or hear all three voices together.','ok');setStep('review')}
}
async function wake(){try{if(navigator.wakeLock)wakeLock=await navigator.wakeLock.request('screen')}catch(e){}}
function unwake(){try{wakeLock&&wakeLock.release()}catch(e){}wakeLock=null}
