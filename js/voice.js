'use strict';
/* Calms the live picture of the voice. The notes that are saved and scored still come from the untouched measurements.
   A short gap keeps the last note, small wobbles are evened out over about a tenth of a second, a jump has to last before it is
   shown, and a jump of a whole octave has to last longer, because that is how a misread note looks. */
const VOICE={hold:0.22,window:0.09,jump:1.5,wait:0.07,waitOctave:0.18,glide:0.08};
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
/* Without earbuds the microphone also hears the app. A played tone is steadier than a voice, so when the pitch matches a note the app
   is playing and hardly moves for a while, that is probably the app, and its level is remembered. While that level is well below the
   singer's own, matching notes that are no louder are left out of the live picture. A few very steady sung notes can pass for the app,
   so the level must be far enough down, and it is forgotten unless it is seen again. */
const BLEED={match:0.3,still:0.055,even:0.8,sec:0.3,margin:4,below:8,keep:20};
function bleedFilter(){
 let run=[],level=null,seen=0,loud=-200,last=null,steady=0;
 return {push(t,m,db,playing){
  const dt=last==null?0:Math.min(0.1,t-last);last=t;
  if(m!=null)loud=Math.max(db,loud-0.5*dt);
  if(level!=null&&t-seen>BLEED.keep)level=null;
  const same=m!=null&&playing.some(n=>{const r=Math.abs(m-n)%12;return Math.min(r,12-r)<=BLEED.match});
  if(!same){run=[];return m}
  run.push({t,m,db});while(t-run[0].t>BLEED.sec+0.05)run.shift();
  const spread=k=>{const a=run.reduce((s,x)=>s+x[k],0)/run.length;return [a,Math.sqrt(run.reduce((s,x)=>s+(x[k]-a)**2,0)/run.length)]};
  if(t-run[0].t>=BLEED.sec&&spread('m')[1]<=BLEED.still&&spread('db')[1]<=BLEED.even){
   const now=spread('db')[0];steady+=dt;
   if(level==null||now<level+BLEED.margin){level=level==null?now:Math.min(now,level+0.05);seen=t}
  }
  return level!=null&&level<=loud-BLEED.below&&db<=level+BLEED.margin?null:m;
 },heard:()=>steady>=2,clear(){run=[];level=null;loud=-200;steady=0}};
}
