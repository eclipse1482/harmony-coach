'use strict';
/* Recordings are kept exactly as the microphone heard them. Here they are made loud enough to listen to, and checked for gaps. */
function loudness(d,sr,sec){
 const n=Math.max(1,Math.round(sr*sec)),out=[];
 for(let i=0;i+n<=d.length;i+=n){let q=0;for(let j=i;j<i+n;j++)q+=d[j]*d[j];out.push(Math.sqrt(q/n))}
 return out;
}
/* One steady gain for a whole take: loud singing ends up at a good level, and nothing goes up and down in between. */
function evenGain(d,sr){
 const l=loudness(d,sr,0.05).sort((a,b)=>a-b);if(!l.length)return 1;
 let peak=0;for(let i=0;i<d.length;i++){const x=Math.abs(d[i]);if(x>peak)peak=x}
 const loud=l[Math.floor(l.length*0.9)];
 return loud<0.0015?1:Math.max(1,Math.min(12,0.16/loud,0.95/peak));
}
/* Counts places where the sound is cut off in the middle of singing: silence that begins and ends within a few hundredths of a second. */
function countGaps(d,sr){
 const l=loudness(d,sr,0.005),SUNG=0.01,NOTHING=0.0002;let gaps=0;
 for(let i=1;i<l.length;i++){
  if(l[i]>NOTHING)continue;
  let j=i;while(j<l.length&&l[j]<=NOTHING)j++;
  if(j<l.length&&j-i<=80&&Math.max(...l.slice(Math.max(0,i-3),i))>SUNG&&Math.max(...l.slice(j,j+3))>SUNG)gaps++;
  i=j;
 }
 return gaps;
}
const gains=new WeakMap();
/* How loud to play a take's sound. A song file is already mastered. */
function playGain(b,take){
 if(take&&take.src==='song')return 1;
 if(!gains.has(b))gains.set(b,evenGain(b.getChannelData(0),b.sampleRate));
 return gains.get(b);
}
/* What was used for a take, kept with it, so a bad recording can be explained later. */
function micInfo(){
 const t=stream&&stream.getAudioTracks()[0];if(!t)return null;const s=t.getSettings?t.getSettings():{};
 return {name:(t.label||'').slice(0,80),rate:s.sampleRate||null,ec:!!s.echoCancellation,ns:!!s.noiseSuppression,gain:!!s.autoGainControl};
}
const CALL_MIC=/bluetooth|hands.?free|buds|airpods/i;
/* Which microphone is open, and why it may sound like a phone call. */
function sayMic(){
 const i=micInfo();if(!i)return {text:'',warn:false};
 const bt=CALL_MIC.test(i.name),low=i.rate&&i.rate<=16000,name=!i.name||/^default$/i.test(i.name)?'your device\'s default':i.name;
 if(bt||low)return {warn:true,text:`${bt?i.name:'This microphone'} has phone call quality. Pick another microphone in Settings.`};
 if(bleed.heard()&&!S.set.speaker)return {warn:true,text:"The microphone hears the app's own sound. Use earbuds, or turn on Speaker mode in Settings."};
 return {warn:false,text:`Microphone: ${name}${i.ec?' · Speaker mode is on':''}`};
}
function checkSound(take,buf){
 const gaps=countGaps(buf.getChannelData(0),buf.sampleRate);take.gaps=gaps;
 if(gaps<2)return;
 toast(`The sound cut out ${gaps} times in that recording.${take.mic&&CALL_MIC.test(take.mic.name)?' It came from your Bluetooth earbuds. Choose the phone\'s own microphone in Settings.':''}`,'warn');
}
/* An open microphone can keep a phone in call mode, where everything sounds worse, so it is closed for listening. */
function closeMic(){
 if(!stream)return;
 stream.getTracks().forEach(t=>t.stop());if(srcNode)srcNode.disconnect();
 stream=srcNode=analyser=null;live.m=live.raw=null;live.db=-100;hist.length=0;bleed.clear();mic.quiet=0;
}
/* The microphone bar is on every screen where you record or practice, and says whether the microphone is really working. A phone can take
   the microphone away, for a call or another app, and then the recording would be silent. */
const mic={busy:false,why:'',quiet:0};
const micTrack=()=>stream&&stream.getAudioTracks()[0]||null;
const micOn=()=>{const t=micTrack();return !!t&&t.readyState==='live'};
function micProblem(e){
 mic.why=e.name==='NotAllowedError'||e.name==='SecurityError'?'Your browser blocks the microphone for this site. Tap the icon left of the address, allow the microphone, then try again.'
  :e.name==='NotFoundError'?'No microphone was found.':e.name==='NotReadableError'?'Another app is using the microphone. Close it and try again.':`The microphone did not start: ${e.message||e.name}.`;
 toast(esc(mic.why),'warn');
}
function micNews(){
 const t=micTrack();mic.why='';mic.quiet=0;if(!t)return;
 t.onended=()=>{if(t===micTrack()){closeMic();mic.why='The microphone was turned off by your phone or another app.'}};
}
async function turnMic(on){
 if(mic.busy)return false;
 if(!on){if(T.mode&&T.mode!=='play')stop();closeMic();mic.why='';if(singOpen())disarm();return false}
 mic.busy=true;try{return await ensureMic(true)}finally{mic.busy=false;if(singOpen()&&micOn()&&!T.mode)arm()}
}
function renderMic(pct){
 const on=micOn(),t=micTrack();
 // A working microphone always picks up a little noise. Exactly nothing for two seconds means it has been cut off.
 if(on&&(t.muted||live.db<=-170))mic.quiet=mic.quiet||performance.now();else mic.quiet=0;
 const dead=on&&mic.quiet&&performance.now()-mic.quiet>2000,hears=on&&!dead&&live.db>=S.set.gate;
 const state=dead?'dead':on?hears?'hears':'on':'off';
 const say=dead?'No sound is coming in. Another app may be using the microphone.':hears?'Microphone on, hearing you':on?T.mode==='rec'?'Too quiet for the microphone. Sing up.':'Microphone on, waiting for your voice':mic.why||'The microphone is off';
 const mini=$('.micmini');if(mini.dataset.state!==state){mini.dataset.state=state;mini.setAttribute('aria-label',`${say}. ${on&&!dead?'Turn off':'Turn on'}`)}
 setHTML(mini.querySelector('span'),`🎤<br>${mic.busy?'…':dead?'No sound':on?'Mic on':'Mic off'}`);mini.querySelector('i').style.height=(on?pct(live.db):0)+'%';
 $$('.micbar').forEach(el=>{
  if(!el.firstChild)return; // the first frame can come before the bars are filled
  if(el.dataset.state!==state)el.dataset.state=state;
  setHTML(el.querySelector('.micsay'),esc(say));setHTML(el.querySelector('button'),mic.busy?'Starting…':dead?'Try again':on?'Turn off':'🎤 Turn on microphone');
  el.querySelector('.meter b').style.width=(on?pct(live.db):0)+'%';el.querySelector('.meter i').style.left=pct(S.set.gate)+'%';
 });
}
/* Offered on Practice once the microphone was found to hear the app through the phone's speaker. */
function renderBleed(){$('#bleedNote').hidden=!!T.mode||!bleed.heard()||S.set.speaker||!!S.set.noSpeaker}
function wireSound(){
 $$('.micbar').forEach(el=>{el.innerHTML='<div class="micinfo"><span class="micsay"></span><div class="meter"><b></b><i></i></div></div><button type="button" class="btn sm"></button>';el.querySelector('button').onclick=()=>turnMic(!micOn()||el.dataset.state==='dead')});
 $('#bleedOn').onclick=()=>{S.set.speaker=true;syncSettings();save();renderBleed();if(micOn())ensureMic(true);toast('Speaker mode is on. Turn it off in Settings when you use earbuds.','ok')};
 $('.micmini').onclick=e=>turnMic(!micOn()||e.currentTarget.dataset.state==='dead');
 $('#bleedNo').onclick=()=>{S.set.noSpeaker=true;save();renderBleed()};
 if(navigator.mediaDevices)navigator.mediaDevices.addEventListener('devicechange',()=>bleed.clear()); // earbuds went in or out
}
