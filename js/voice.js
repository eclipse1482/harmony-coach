'use strict';
/* Calms the live picture of the voice. The notes that are saved and scored still come from the untouched measurements.
   A short gap keeps the last note, small changes glide within a few hundredths of a second, a jump has to last before it is
   shown, and a jump of a whole octave has to last longer, because that is how a misread note looks. */
const VOICE={hold:0.22,window:0.09,jump:1.5,wait:0.07,waitOctave:0.18,glide:0.045};
function voiceTracker(){
 let raw=[],out=null,last=null,far=null,start=null,seen=-9;
 const octave=d=>{const r=Math.abs(d)%12;return Math.abs(d)>8&&(r<0.8||r>11.2)};
 return {push(t,m){
  const dt=last==null?0:t-last;last=t;
  if(m!=null){raw.push({t,m});seen=t}
  raw=raw.filter(x=>t-x.t<=VOICE.window);
  if(t-seen>VOICE.hold){out=far=start=null;return null}
  if(m==null||!raw.length)return out;
  const v=raw.map(x=>x.m).sort((a,b)=>a-b),mid=v[v.length>>1];
  if(out==null){ // a first note shows once it is there for a moment
   if(start==null||Math.abs(mid-start.m)>VOICE.jump)start={t,m:mid};
   if(t-start.t>=0.03)out=mid;
   return out;
  }
  const d=mid-out;
  if(Math.abs(d)>VOICE.jump){
   if(far==null||Math.abs(mid-far.m)>VOICE.jump)far={t,m:mid};
   if(t-far.t>=(octave(d)?VOICE.waitOctave:VOICE.wait)){out=mid;far=null}
   return out;
  }
  far=null;out+=d*(1-Math.exp(-dt/VOICE.glide));return out;
 }};
}
/* A color or hint changes only when it is still the same a moment later, so it can be read. */
function settle(){let shown=null,next=null;return v=>{const k=JSON.stringify(v);if(shown==null||k===next)shown=v;next=k;return shown}}
