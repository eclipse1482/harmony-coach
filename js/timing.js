'use strict';
/* What you hear comes out of the phone a little late, and your voice comes in a little late, so a recording sits behind the song by both.
   Someone who sings along to a recording is behind that one as well, and two takes end up apart. The delay is different on every device.
   It is measured from the app's own clicks when the microphone hears them, and remembered. Without that, the browser's own numbers are used.
   take.late is how much was taken off, in seconds. */
const LATE_MAX=0.6,REC_START=0.011; // the recorder's own first moment
const CLICK_HZ=accent=>accent?1700:1150;
/* How far behind the clicks are in a recording. list: [{t: where a click should be, in seconds, accent}].
   A click is over within a hundredth of a second, so only short bursts count, not notes or strums. Returns seconds, or null when unsure. */
function findDelay(d,sr,list,lo=-0.05,hi=LATE_MAX){
 const STEP=0.001,win=Math.round(sr*0.008),pre=0.05,n=Math.round((hi-lo)/STEP),usable=list.filter(c=>c.t+lo-pre>=0&&(c.t+hi+pre+0.01)*sr<d.length);
 if(usable.length<4)return null;
 const every=Math.max(1,usable.length/48),rows=[],table=(hz,fn)=>Float32Array.from({length:win},(_,j)=>(0.5-0.5*Math.cos(2*Math.PI*j/win))*fn(2*Math.PI*hz/sr*j));
 const tables=[false,true].map(a=>[table(CLICK_HZ(a),Math.cos),table(CLICK_HZ(a),Math.sin)]),wave=a=>tables[a?1:0];
 for(let q=0;q<usable.length;q+=every){
  const c=usable[Math.floor(q)],[wc,ws]=wave(c.accent),[uc,us]=wave(!c.accent),cnt=n+Math.round(2*pre/STEP),lev=new Float32Array(cnt);
  for(let i=0;i<cnt;i++){
   const at=Math.round((c.t+lo-pre+i*STEP)*sr);let a=0,b=0,e=0,f=0;
   for(let j=0;j<win;j++){const h=d[at+j];a+=h*wc[j];b+=h*ws[j];e+=h*uc[j];f+=h*us[j]}
   lev[i]=Math.max(0,Math.hypot(a,b)-Math.hypot(e,f))/win; // what is only at this click's own pitch
  }
  const o=Math.round(pre/STEP),row=new Float32Array(n);
  for(let i=0;i<n;i++){
   const k=i+o;let around=1e-5;
   for(const z of [-30,-22,-15,25,33,41])around=Math.max(around,lev[k+z]);
   row[i]=Math.min(3,Math.log2(1+lev[k]/around));
  }
  row.accent=c.accent;rows.push(row);
 }
 // The first click of a bar has a pitch of its own, so it counts as much as all the others: without it, a click could pass for the one after it.
 const first=rows.filter(r=>r.accent),rest=rows.filter(r=>!r.accent),mean=list=>{const m=new Float32Array(n);for(const r of list)for(let i=0;i<n;i++)m[i]+=r[i]/list.length;return m};
 if(first.length<2)return null;
 const one=mean(first),two=rest.length?mean(rest):one,sum=one.map((v,i)=>(v+two[i])/2);
 let best=0;for(let i=0;i<n;i++)if(sum[i]>sum[best])best=i;
 const beat=Math.round((list[1].t-list[0].t)/STEP),nextClick=i=>{const k=Math.round(Math.abs(i-best)/beat);return k>0&&Math.abs(Math.abs(i-best)-k*beat)<=25};
 let other=0,twin=0;for(let i=0;i<n;i++){if(nextClick(i))twin=Math.max(twin,one[i]);else if(Math.abs(i-best)>25)other=Math.max(other,sum[i])}
 // Singing and strums give an even spread of small bumps. Clicks stand clear above it, because they come at the same moment every time.
 const usual=[...sum].sort((a,b)=>a-b)[n>>1],near=rows.filter(r=>{let m=0;for(let i=Math.max(0,best-3);i<=Math.min(n-1,best+3);i++)m=Math.max(m,r[i]);return m>1.3}).length;
 if(sum[best]<1.1||sum[best]-usual<(other-usual)*1.8||near<Math.max(4,rows.length*0.3)||twin>one[best]*0.85)return null;
 return lo+best*STEP+0.0025; // the loudest part of a click comes just after its start
}
/* Where the clicks of a take should be in its sound, with the bar before the start in case there was a count-in. */
function clicksIn(lead,bpm,end,bpb){
 const spb=60/bpm,out=[];
 for(let b=-bpb;b*spb<end;b++)out.push({t:lead+b*spb,accent:mod(b,bpb)===0});
 return out;
}
/* Puts a take s seconds earlier: its sound and its notes. */
function putEarlier(take,s){
 if(!s)return;
 take.recLead+=s;take.late=+((take.late||0)+s).toFixed(4);
 for(const x of take.samples||[])x.t=+(x.t-s).toFixed(3);
 for(const n of take.segs||[]){n.s=Math.max(0,n.s-s);n.e-=s}
 take.segs=(take.segs||[]).filter(n=>n.e>0.05);
}
const outLate=()=>ac?(ac.outputLatency||0)+(ac.baseLatency||0):0;
/* The delay to take off now. A measurement also knows how late the sound came out then, so a change to earbuds that the browser reports counts.
   heard: false when the app played nothing to sing along to, then only the microphone's part is left. */
function lateNow(heard=true){
 if(S.set.offsetMs)return S.set.offsetMs/1000; // set by hand
 const t=stream&&stream.getAudioTracks()[0],s=t&&t.getSettings?t.getSettings():{},k=S.set.late,mic=k&&k.mic===(t?(t.label||'').slice(0,80):'');
 const all=mic?k.sec+outLate()-k.out:outLate()+(s.latency||0.01)+REC_START;
 return Math.max(0,Math.min(LATE_MAX,heard?all:all-outLate()));
}
/* The clicks the microphone heard in a new recording. Returns how much more to take off than r.late, or 0. */
function measureLate(r,buf){
 if(S.set.offsetMs||!r.clicked)return 0;
 const s=findDelay(buf.getChannelData(0),buf.sampleRate,clicksIn(r.recLead-r.late,r.bpm,r.end,r.bpb));if(s==null)return 0;
 rememberLate(s,r.mic&&r.mic.name);return s-r.late;
}
function rememberLate(sec,mic){S.set.late={sec:+sec.toFixed(4),out:+outLate().toFixed(4),mic:mic||'',at:Date.now()};save()}

/* Older recordings were kept as they came in. Where the clicks can be heard in one, it is put right, once. */
async function lineUpOld(){
 const id=lib.current,moved=[];
 for(const [k,set] of [[S.key,S],...Object.entries(S.keys)])for(const w of TAKES){
  const t=set[w];if(!t||!t.audio||t.src==='song'||t.late!=null||t.lateTried||t.moved!=null||t.bpm!==S.bpm)continue;
  const b=await takeSound(t);if(lib.current!==id||T.mode||recs.play||singOpen())return;
  if(!b)continue;
  const s=findDelay(b.getChannelData(0),b.sampleRate,clicksIn(t.recLead,t.bpm,takeEnd(t)+barSec(),S.bpb));
  if(s==null)t.lateTried=true;else{putEarlier(t,s);moved.push(Math.round(s*1000))}
  save();await new Promise(r=>setTimeout(r,30)); // let the screen breathe
 }
 if(!moved.length)return;
 recompute();save();if(screenName()==='recordings')renderRecs();
 toast(`Lined up ${moved.length===1?'an older recording that was':`${moved.length} older recordings that were`} ${moved.length===1||Math.max(...moved)-Math.min(...moved)<5?moved[0]:`${Math.min(...moved)} to ${Math.max(...moved)}`} ms late.`,'ok');
}

/* Settings: plays eight clicks and listens for them. */
async function checkTiming(){
 if(T.mode)stop();stopRecs();
 const say=t=>{$('#lateSay').textContent=t},btn=$('#lateBtn');btn.disabled=true;
 try{
  if(!await ensureMic()){say('The microphone is off, so the delay could not be measured.');return}
  if(S.set.speaker){say('Turn off Speaker mode for this check. It takes the clicks out of the recording.');return}
  say('Listening to eight clicks…');
  const at=startRecorder(),mr=mediaRec;mediaRec=null;if(!mr){say('This browser cannot record.');return}
  const t0=ac.currentTime+0.5,list=[];for(let i=0;i<8;i++){click(t0+i*0.7,i%2===0,0.6);list.push({t:t0+i*0.7-at,accent:i%2===0})}
  await new Promise(r=>setTimeout(r,(t0-ac.currentTime+7*0.7+LATE_MAX+0.4)*1000));
  await new Promise(r=>{mr.onstop=r;mr.stop()});
  const b=await decodeAudio(await new Blob(mr._ch,{type:mr.mimeType||'audio/webm'}).arrayBuffer()),s=findDelay(b.getChannelData(0),b.sampleRate,list);
  if(s==null){say('I could not hear the clicks. Turn the volume up. With earbuds, hold one against the microphone.');return}
  rememberLate(s,(micInfo()||{}).name);S.set.offsetMs=0;syncSettings();save();
  say(`Measured: ${Math.round(s*1000)} ms. New recordings are put right by that much.`);
 }catch(e){console.warn(e);say('That did not work. Please try again.')}
 finally{btn.disabled=false}
}
