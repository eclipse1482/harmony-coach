'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS='harmonyCoach.v2';
const DEF=()=>({key:7,mode:'major',bpm:72,bpb:4,den:4,pulse:'big',prog:'G | D | Em | C | G | D | Em | C',part:'above',flip:false,guide:'voice',leadUp:false,source:'sing',chart:null,chartPart:null,chartAt:0,lineBars:null,barsSet:null,train:{from:1,to:0,rate:1,stage:0,auto:true},pad:true,click:false,line:true,step:'song',
 layers:{tones:true,melody:true,t3u:true,t3d:false,t5u:false,t5d:false,sugg:true,harm:true,harm2:true,vl:true,raw:false},
 set:{low:45,high:69,myLow:45,myHigh:65,gate:-52,autoGain:false,speaker:false,offsetMs:0,deviceId:'',names:'abc',guitar:false,startOn:'now'},melody:null,harmony:null,harmony2:null,keys:{}});
function load(){try{const o=JSON.parse(localStorage.getItem(LS));if(o&&typeof o==='object'){addMeter(o);const d=DEF();return {...d,...o,layers:{...d.layers,...(o.layers||{})},set:{...d.set,...(o.set||{})},train:{...d.train,...(o.train||{})}}}}catch(e){}return DEF()}
let S=load();S.chords=[];
for(const w of ['melody','harmony','harmony2'])if(S[w]&&!S[w].bpm)S[w].bpm=S.bpm; // takes saved by older versions
function save(){
 const o={...S,chords:undefined};
 try{localStorage.setItem(LS,JSON.stringify(o))}catch(e){}
}
const TAKES=['melody','harmony','harmony2'];
let sugg=[],tgtShift={},analysis=null;
let sel=null; // melody note picked on the timeline
const buffers={melody:null,harmony:null,harmony2:null};

/* ---------- derived ---------- */
function songBeats(){if(!S.chords.length)return S.bpb*8;const b=Math.max(...S.chords.map(c=>c.start+c.beats));return Math.ceil(b/S.bpb)*S.bpb}
function songDur(){return songBeats()*60/S.bpm}
/* Where playing ends: one bar later when a recorded note is held past the last bar. */
function songEnd(){const dur=songDur();return TAKES.some(w=>S[w]&&S[w].segs.some(n=>n.e>dur+0.15))?dur+S.bpb*60/S.bpm:dur}
function recompute(){
 findChart();followChart();S.chords=parseProg(S.prog).chords;
 if(!T.mode&&songChart()&&S.chartPart==null){adoptChart();followChart();S.chords=parseProg(S.prog).chords}
 const M=S.melody?S.melody.segs:[];
 sugg=suggestLine(M);
 for(const k in TGT)tgtShift[k]=fitShift(M.map(x=>({...x,m:diatonic(x.m,TGT[k].st)})),S.set.myLow,S.set.myHigh);
 analysis=analyze();
 renderPanels();
}

/* ---------- tempo and key changes with takes already recorded ---------- */
/* A melody taken from a song file is tied to that recording, so tempo and key edits only correct the chart around it.
   A melody you sang moves with the song. */
const fromSong=()=>!!(S.melody&&S.melody.src==='song');
/* v is the tempo as shown, see meter.js. */
function setBpm(v){
 const [lo,hi]=tempoLimits();v=Math.max(lo,Math.min(hi,+v||72));if(v===tempo()){renderSong();return}
 v*=tempoUnit();
 if(T.mode)stop();
 const tied=fromSong();for(const t of everyTake(S)){if(tied)t.bpm=v;else retimeTake(t,S.bpm/v)}
 S.bpm=v;recompute();if(fitMode)fitView();save();
}
/* A new time signature keeps the tempo on screen. Recordings stay as they were sung, and the bars are drawn anew around them. */
function setMeter(name){
 if(name===meterName()||!METERS.includes(name))return;
 if(T.mode)stop();
 const shown=tempo(),old=S.bpm;[S.bpb,S.den]=name.split('/').map(Number);S.pulse='big';
 const [lo,hi]=tempoLimits();S.bpm=Math.max(lo,Math.min(hi,shown))*tempoUnit();
 for(const t of everyTake(S))t.bpm=t.bpm===old?S.bpm:t.bpm*S.bpm/old;
 recompute();if(fitMode)fitView();save();
}
/* From Practice or the setup steps. A melody from a song file is in the key of that file, so in the setup steps
   (fix) the key and chords are being corrected around it. Anywhere else the whole song moves. */
function setKey(k,fix){
 if(k===S.key)return;
 if(T.mode)stop();
 const old=S.key,correct=fix&&fromSong()&&isOwn(S.melody)&&!S.keys[k];
 if(correct){for(const w of TAKES)if(S[w])S[w].key=k;S.key=k}
 else{switchKey(S,k);sel=null;passes=[];TAKES.forEach(w=>buffers[w]=null)}
 S.prog=transposeText(S.prog,k-old);
 recompute();maybeFit();save();
 if(!correct)restoreBuffers().then(uiTransport);
}
