'use strict';
/* "Hold your line": loops a few bars while the lead gets louder and the harmony guide fades out. */
const STAGES=[
 {name:'Learn it',lead:0,line:1,tip:'Only your harmony line plays. Sing along until it feels like a tune of its own.'},
 {name:'Quiet lead',lead:0.3,line:0.7,tip:'The lead joins in quietly. Keep listening to your own line.'},
 {name:'Full lead',lead:1,line:0.3,tip:'The lead is at full volume and your line is now only a hint.'},
 {name:'No guide',lead:1,line:0,tip:'The lead plays, but your line does not. Hold your line against the lead, as you would on stage.'}];
const PASS_MARK=0.8;

/* Compares sung samples with the target line. Any octave of the right note counts. */
function scorePass(samples,target,melody,from,to){
 let on=0,pulled=0,other=0,possible=0;const pulledAt=[];
 for(const n of target){
  const s=Math.max(n.s,from),e=Math.min(n.e,to);if(e-s<0.15)continue;
  const settle=s+Math.min(0.15,(e-s)*0.3); // time to slide into the note
  const mel=melody.find(x=>x.s<e&&x.e>s);let a=0,b=0,c=0,all=0;
  for(const x of samples){
   if(x.t<settle||x.t>e)continue;all++;if(x.m==null)continue;
   const off=m=>{const d=mod(x.m-m,12);return Math.min(d,12-d)};
   if(off(n.m)<=0.6)a++;else if(mel&&off(mel.m)<=0.6)b++;else c++;
  }
  on+=a;pulled+=b;other+=c;possible+=all;
  if(b>a&&b>c)pulledAt.push(s);
 }
 const sung=on+pulled+other;
 return {enough:possible>0&&sung>=possible*0.4,on:sung?on/sung:0,pulled:sung?pulled/sung:0,other:sung?other/sung:0,pulledAt};
}

/* ---------- what is coming next ---------- */
const ON_NOTE=0.6; // semitones either side that still count as the note
/* The note at time t and the next different note before `to`. A gap too short to be a rest still holds the note before it. */
function nextChange(line,t,to){
 const i=line.findIndex(n=>n.e>=t);let now=i>=0&&line[i].s<=t?line[i]:null;
 const prev=i>0?line[i-1]:null;
 if(!now&&prev&&line[i].s-prev.e<0.35)now=prev;
 const next=line.find(n=>n.s>t&&n.s<to-0.05&&(!now||n.m!==now.m))||null;
 return {now,next};
}
/* One octave shift for the whole melody, so its shape is kept: on its real side of your line, then as close as possible. */
function melodyOctave(line,mel){
 const pairs=line.map(n=>[n.m,(overlapSeg(mel,n)||{}).m]).filter(p=>p[1]!=null),cost=k=>pairs.reduce((a,[h,m])=>a+Math.abs(m+k-h)+(Math.sign(m+k-h)===Math.sign(m-h)?0:100),0);
 return [0,-12,12,-24,24,-36,36].reduce((a,k)=>cost(k)<cost(a)?k:a);
}
/* Where to draw a sung pitch. Octaves do not matter, so it lands on your line or on the melody when it matches either. */
function voiceSpot(v,target,mel,lo,hi,was){
 const near=(a,b)=>a+12*Math.round((b-a)/12);
 for(const m of [target,mel])if(m!=null&&Math.abs(near(v,m)-m)<=ON_NOTE)return near(v,m);
 if(was!=null&&v+was<=hi+1&&v+was>=lo-1)return v+was; // stay in the octave it was drawn in, so the dot doesn't leap
 while(v>hi)v-=12;while(v<lo)v+=12;
 return v;
}
const moveSize=d=>{d=Math.abs(d);return d<=2?'step':d<=4?'small jump':d<=12?'big jump':'huge jump'};

let passes=[];
const barSec=()=>60/S.bpm*S.bpb,totalBars=()=>Math.round(songBeats()/S.bpb);
function trainRange(){const n=totalBars(),from=Math.min(S.train.from,n),to=S.train.to?Math.max(from,Math.min(S.train.to,n)):n;return {from,to}}
function startTrain(o){passes=[];return runPass({from:practiceAt(),...o})}
function runPass(o){
 const r=practiceRange(),st=STAGES[S.train.stage];
 renderTrain();
 return startTransport('train',{from:r.from,to:r.to,rate:S.train.rate,melody:true,leadVol:st.lead,sugg:st.line>0,suggVol:st.line,...o});
}
function nextPass(){
 const p=scorePass(rec?rec.samples:[],sugg,S.melody.segs,T.from,T.to);p.stage=S.train.stage;passes.push(p);
 if(T.from>practiceRange().from+0.01)p.bar=Math.floor(T.from/barSec()+1e-3)+1; // started partway, so it does not count as a full pass
 if(!p.bar&&S.train.auto&&p.enough&&p.on>=PASS_MARK&&S.train.stage<STAGES.length-1){S.train.stage++;save()}
 runPass({count:countFirst()});
}
function renderTrain(){
 const r=trainRange(),n=totalBars(),opt=Array.from({length:n},(_,i)=>`<option value="${i+1}">Bar ${i+1}</option>`).join('');
 setHTML($('#trFrom'),opt);setHTML($('#trTo'),opt);$('#trFrom').value=r.from;$('#trTo').value=r.to;
 seg('trainRate',S.train.rate);seg('trainStage',S.train.stage);$('#trAuto').checked=S.train.auto;
 $('#trTip').textContent=STAGES[S.train.stage].tip+(S.train.rate<1&&S.guide==='voice'?' Slowed down, the lead plays as a guide tone.':'');
 const p=passes[passes.length-1];
 if(!p){setHTML($('#trResult'),'');return}
 const pct=x=>Math.round(x*100)+'%',bars=[...new Set(p.pulledAt.map(t=>Math.floor(t/barSec()+1e-3)+1))];
 const msg=!p.enough?'I heard too little singing to score that pass. Sing up, or raise the mic sensitivity.'
  :`${p.bar?`From bar ${p.bar}: `:''}<b>${pct(p.on)} on your line</b>, ${pct(p.pulled)} on the melody, ${pct(p.other)} elsewhere.${bars.length?` Pulled to the melody in bar${bars.length>1?'s':''} ${bars.join(', ')}.`:''}${!p.bar&&p.on>=PASS_MARK?(p.stage===STAGES.length-1?' You held it with no help.':S.train.stage>p.stage?` Moving up to “${STAGES[S.train.stage].name}”.`:' Ready for the next step.'):''}`;
 const up=!p.bar&&p.enough&&p.on>=PASS_MARK&&S.train.stage===p.stage&&STAGES[p.stage+1];
 setHTML($('#trLive'),msg);
 setHTML($('#trResult'),`<ul class="tips"><li class="${p.enough&&p.on>=PASS_MARK?'good':'warn'}">${msg}</li></ul>${up?`<button class="btn sm" data-stage="${p.stage+1}">Go to “${up.name}”</button>`:''}<div class="chips">${passes.slice(-8).map((x,i,a)=>`<span class="pill" style="background:${x.enough&&x.on>=PASS_MARK?'#10b98133':'#f9731626'}">${passes.length-a.length+i+1}: ${x.enough?pct(x.on):'—'}</span>`).join('')}</div>`);
}
function wireTrain(){
 const set=(k,v)=>{if(T.mode)stop();prac.beat=null;S.train[k]=v;renderTrain();save()};
 $('#trFrom').onchange=e=>{const r=trainRange(),v=+e.target.value;if(v>r.to)S.train.to=v;set('from',v)};
 $('#trTo').onchange=e=>{const r=trainRange(),v=+e.target.value;if(v<r.from)S.train.from=v;set('to',v===totalBars()?0:v)};
 $('#trAuto').onchange=e=>{S.train.auto=e.target.checked;save()};
}
