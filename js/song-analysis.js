'use strict';
/* Song analysis: finds the lead melody, tempo, key and chords in audio.
   Everything here is plain math on Float32Arrays (no page, no Web Audio), so it can be tested in Node.
   Audio must already be resampled to SA_RATE. */
const SA_RATE=16000,SA_WIN=2048,SA_FPS=60;
const LEAD_RANGE={female:[53,81],male:[43,72],any:[43,81]}; // F3-A5, G2-C5, both
const pause=()=>new Promise(r=>setTimeout(r));

/* In-place radix-2 FFT. */
function fft(re,im){
 const n=re.length;
 for(let i=1,j=0;i<n;i++){
  let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;
  if(i<j){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t}
 }
 for(let len=2;len<=n;len<<=1){
  const half=len>>1,step=-2*Math.PI/len;
  for(let k=0;k<half;k++){
   const c=Math.cos(step*k),s=Math.sin(step*k);
   for(let i=k;i<n;i+=len){
    const j=i+half,xr=re[j]*c-im[j]*s,xi=re[j]*s+im[j]*c;
    re[j]=re[i]-xr;im[j]=im[i]-xi;re[i]+=xr;im[i]+=xi;
   }
  }
 }
}

/* Calls onFrame(frame index, full magnitudes, center magnitudes) for every frame.
   Lead vocals are almost always mixed to the center, so "center" keeps the bins where left and right agree. */
async function eachFrame(L,R,onFrame,onProgress){
 const hop=SA_RATE/SA_FPS,N=SA_WIN,H=N/2,frames=Math.max(0,Math.floor(L.length/hop));
 const win=new Float32Array(N).map((_,i)=>0.5-0.5*Math.cos(2*Math.PI*i/N));
 const re=new Float32Array(N),im=new Float32Array(N),full=new Float32Array(H),center=new Float32Array(H);
 for(let f=0;f<frames;f++){
  const at=Math.round(f*hop)-H;
  for(let i=0;i<N;i++){const k=at+i,ok=k>=0&&k<L.length;re[i]=ok?L[k]*win[i]:0;im[i]=ok?R[k]*win[i]:0}
  fft(re,im); // left went in as the real part and right as the imaginary part; separate them below
  for(let k=1;k<H;k++){
   const a=re[k],b=im[k],c=re[N-k],d=im[N-k];
   const lr=(a+c)/2,li=(b-d)/2,rr=(b+d)/2,ri=(c-a)/2;
   const mid=Math.hypot(lr+rr,li+ri)/2,side=Math.hypot(lr-rr,li-ri)/2;
   full[k]=mid+side;center[k]=Math.max(0,mid-2.2*side);
  }
  onFrame(f,full,center);
  if(f%200===199){if(onProgress)onProgress(f/frames);await pause()}
 }
 return frames;
}

/* With a guitar playing along, something always sounds. A voice puts all its strength into one note and a guitar spreads
   it over six strings, so where the followed note is much weaker than usual, nobody is singing.
   The limit is low on purpose: a guitar note too many can be deleted on the timeline, a lost quiet note can't be added. */
function sungFrames(spec,path,bins){
 const e=spec.map((c,i)=>{let v=0;for(const x of bins[path[i]]){const k=Math.round(x);const m=Math.max(c[k-1]||0,c[k],c[k+1]||0);v+=m*m}return Math.sqrt(v)});
 const W=8,mid=e.map((_,i)=>median(e.slice(Math.max(0,i-W),i+W+1))),ref=[...mid].sort((a,b)=>a-b)[Math.floor(mid.length*0.85)]||1;
 return mid.map(x=>x>0.35*ref);
}

/* Follows the strongest harmonic voice through time. Returns the same {t,m} samples a mic recording produces. */
async function extractMelody(L,R,opt={},onProgress){
 const [lo,hi]=opt.range||LEAD_RANGE[opt.lead]||LEAD_RANGE.any,PER=5,nb=(hi-lo)*PER+1,HARM=10,H=SA_WIN/2;
 const bins=[];
 for(let b=0;b<nb;b++){const f0=440*Math.pow(2,(lo+b/PER-69)/12)*SA_WIN/SA_RATE;bins.push(Array.from({length:HARM},(_,h)=>f0*(h+1)).filter(x=>x<H-2))}
 const sal=[],level=[],spec=opt.guitar?[]:null,env=new Float32Array(H),wh=new Float32Array(H);
 await eachFrame(L,R,(f,full,center)=>{
  let e=0;
  // Flatten the spectrum a little so a loud bass or kick doesn't mask the voice.
  let acc=0;const W=24;for(let k=0;k<W;k++)acc+=center[k];
  for(let k=0;k<H;k++){if(k+W<H)acc+=center[k+W];if(k-W-1>=0)acc-=center[k-W-1];env[k]=acc/(2*W+1)}
  for(let k=0;k<H;k++)wh[k]=center[k]/(env[k]+1e-3);
  const s=new Float32Array(nb);
  for(let b=0;b<nb;b++){
   let v=0,w=1;
   for(const x of bins[b]){const i=x|0,fr=x-i;v+=w*Math.pow(wh[i]*(1-fr)+wh[i+1]*fr,0.6);w*=0.82}
   s[b]=v;
  }
  for(let k=8;k<H;k++)e+=center[k]*center[k];
  sal.push(s);level.push(Math.sqrt(e));if(spec)spec.push(Float32Array.from(center));
 },p=>onProgress&&onProgress(p*0.9));
 const n=sal.length;if(!n)return [];
 // Viterbi path: strong salience, small pitch movement.
 const peaks=sal.map(s=>Math.max(...s)),ref=[...peaks].sort((a,b)=>a-b)[Math.floor(n*0.9)]||1;
 const JUMP=PER*12,cost=d=>Math.min(1.1,0.035*d);
 let prev=Float32Array.from(sal[0],x=>x/ref);const back=[];
 for(let i=1;i<n;i++){
  const cur=new Float32Array(nb),bk=new Int16Array(nb);
  for(let b=0;b<nb;b++){
   let best=-Infinity,bj=b;
   for(let j=Math.max(0,b-JUMP);j<=Math.min(nb-1,b+JUMP);j++){const v=prev[j]-cost(Math.abs(j-b));if(v>best){best=v;bj=j}}
   cur[b]=best+sal[i][b]/ref;bk[b]=bj;
  }
  back.push(bk);prev=cur;
  if(i%400===0)await pause();
 }
 let b=prev.indexOf(Math.max(...prev));const path=new Int16Array(n);
 for(let i=n-1;i>=0;i--){path[i]=b;if(i)b=back[i-1][b]}
 const sung=spec&&sungFrames(spec,path,bins);
 // Voicing: a sung note stands out from the rest of its own frame and isn't near-silent.
 const lv=[...level].sort((x,y)=>x-y)[Math.floor(n*0.9)]||1,vocal=opt.kind==='vocal';
 const out=[];
 for(let i=0;i<n;i++){
  const s=sal[i],p=path[i];let mean=0;for(let k=0;k<nb;k++)mean+=s[k];mean/=nb;
  const clear=s[p]/(mean+1e-9),strong=s[p]/ref;
  const voiced=sung?sung[i]&&clear>1.3:vocal?(level[i]>lv*0.05&&clear>1.5&&strong>0.12):(level[i]>lv*0.08&&clear>1.45&&strong>0.38);
  const y0=s[Math.max(0,p-1)],y1=s[p],y2=s[Math.min(nb-1,p+1)],den=y0-2*y1+y2,sh=den<0?Math.max(-1,Math.min(1,(y0-y2)/(2*den))):0;
  out.push({t:+(i/SA_FPS).toFixed(3),m:voiced?+(lo+(p+sh)/PER).toFixed(2):null});
 }
 if(onProgress)onProgress(1);
 return out;
}

/* Tempo, key and one chord per bar. All are estimates for the singer to confirm. */
async function analyzeBacking(L,R,onProgress){
 const chroma=[],bass=[],flux=[],H=SA_WIN/2,pcOf=new Int8Array(H).fill(-1),freq=k=>k*SA_RATE/SA_WIN;
 for(let k=1;k<H;k++){const f=freq(k);if(f>=60&&f<=1600)pcOf[k]=mod(Math.round(69+12*Math.log2(f/440)),12)}
 let last=new Float32Array(H);
 await eachFrame(L,R,(f,full)=>{
  const c=new Float32Array(12),b=new Float32Array(12);let fl=0;
  for(let k=1;k<H;k++){
   const lg=Math.log1p(full[k]);fl+=Math.max(0,lg-last[k]);last[k]=lg;
   // Below ~130 Hz the bins are wider than a semitone, so only spectral peaks count.
   if(pcOf[k]>=0&&full[k]>=full[k-1]&&full[k]>=(full[k+1]||0)){
    const y0=Math.log(full[k-1]+1e-9),y1=Math.log(full[k]+1e-9),y2=Math.log((full[k+1]||0)+1e-9),den=y0-2*y1+y2,sh=den<0?(y0-y2)/(2*den):0;
    const hz=freq(k+Math.max(-0.5,Math.min(0.5,sh))),pc=mod(Math.round(69+12*Math.log2(hz/440)),12);
    c[pc]+=Math.sqrt(full[k]);if(hz<200)b[pc]+=Math.sqrt(full[k]);
   }
  }
  chroma.push(c);bass.push(b);flux.push(fl);
 },onProgress);
 return {chroma,bass,bpm:estimateTempo(flux),...estimateKey(chroma)};
}
function estimateTempo(flux){
 const n=flux.length;if(n<SA_FPS*6)return null;
 const x=flux.map((v,i)=>{let s=0,c=0;for(let k=Math.max(0,i-20);k<=Math.min(n-1,i+20);k++){s+=flux[k];c++}return Math.max(0,v-s/c)});
 const ac=lag=>{const i=Math.floor(lag),f=lag-i;let s=0;for(let k=0;k+i+1<n;k++)s+=x[k]*(x[k+i]*(1-f)+x[k+i+1]*f);return s/(n-i)};
 let best=null,bs=-1;
 for(let bpm=55;bpm<=165;bpm+=0.5){
  const lag=60*SA_FPS/bpm;if(lag*4>=n)continue;
  const pref=Math.exp(-0.5*Math.pow(Math.log2(bpm/88)/0.7,2)); // songs cluster around a moderate tempo
  const s=(ac(lag)+ac(lag*2)+ac(lag*4))*pref;if(s>bs){bs=s;best=bpm}
 }
 if(best==null)return null;
 // Longer spans pin the tempo down more exactly. Recorded songs are nearly always at a whole-number tempo, and some at a half.
 let fine=best;bs=-1;
 for(let bpm=best-0.6;bpm<=best+0.6;bpm+=0.05){const lag=60*SA_FPS/bpm;let s=0;for(const k of [4,8,16,32])if(lag*k<n*0.7)s+=ac(lag*k);if(s>bs){bs=s;fine=bpm}}
 const half=Math.round(fine*2)/2;
 return Math.abs(fine-Math.round(fine))<=0.2?Math.round(fine):Math.abs(fine-half)<=0.15?half:+fine.toFixed(1);
}
function estimateKey(chroma){
 const tot=new Array(12).fill(0);chroma.forEach(c=>c.forEach((v,i)=>tot[i]+=v));
 const P={major:[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],minor:[6.33,2.68,3.52,5.38,2.6,3.53,2.54,4.75,3.98,2.69,3.34,3.17]};
 const corr=(a,b)=>{const ma=a.reduce((x,y)=>x+y)/12,mb=b.reduce((x,y)=>x+y)/12;let n=0,da=0,db=0;for(let i=0;i<12;i++){n+=(a[i]-ma)*(b[i]-mb);da+=(a[i]-ma)**2;db+=(b[i]-mb)**2}return n/(Math.sqrt(da*db)+1e-9)};
 let best={key:0,mode:'major'},bs=-2;
 for(const mode of ['major','minor'])for(let k=0;k<12;k++){const s=corr(tot.map((_,i)=>tot[(i+k)%12]),P[mode]);if(s>bs){bs=s;best={key:k,mode}}}
 return best;
}
/* Best in-key triad for each bar, as scale degrees (0-6). */
function guessChords(an,{key,mode,bpm,bpb,start,bars}){
 const sc=SCALES[mode],barLen=60/bpm*bpb,out=[];
 for(let b=0;b<bars;b++){
  const f0=Math.round((start+b*barLen)*SA_FPS),f1=Math.min(an.chroma.length,Math.round((start+(b+1)*barLen)*SA_FPS));
  if(f1-f0<SA_FPS/2)break;
  const c=new Array(12).fill(0),bs=new Array(12).fill(0);
  for(let i=Math.max(0,f0);i<f1;i++)for(let p=0;p<12;p++){c[p]+=an.chroma[i][p];bs[p]+=an.bass[i][p]}
  const ct=c.reduce((x,y)=>x+y)+1e-9,bt=bs.reduce((x,y)=>x+y)+1e-9;let best=0,bv=-1;
  sc.forEach((iv,d)=>{
   const pcs=[0,2,4].map(s=>mod(key+sc[(d+s)%7],12)),dim=mod(pcs[2]-pcs[0],12)===6;
   const v=(c[pcs[0]]+c[pcs[1]]+c[pcs[2]])/ct+0.5*bs[pcs[0]]/bt-(dim?0.15:0);
   if(v>bv){bv=v;best=d}
  });
  out.push(best);
 }
 return out;
}
