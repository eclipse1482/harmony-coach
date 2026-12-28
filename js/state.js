'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS='harmonyCoach.v2';
const DEF=()=>({key:7,mode:'major',bpm:72,bpb:4,prog:'G | D | Em | C | G | D | Em | C',part:'above',guide:'voice',leadUp:false,source:'sing',train:{from:1,to:0,rate:1,stage:0,auto:true},pad:true,click:false,countIn:true,step:'song',
 layers:{tones:true,melody:true,t3u:true,t3d:false,t5u:false,t5d:false,sugg:true,harm:true,harm2:true,vl:true,raw:false},
 set:{low:45,high:69,myLow:45,myHigh:65,gate:-52,agc:true,speaker:false,offsetMs:0,deviceId:'',names:'abc'},melody:null,harmony:null,harmony2:null,keys:{}});
function load(){try{const o=JSON.parse(localStorage.getItem(LS));if(o&&typeof o==='object'){const d=DEF();return {...d,...o,layers:{...d.layers,...(o.layers||{})},set:{...d.set,...(o.set||{})},train:{...d.train,...(o.train||{})}}}}catch(e){}return DEF()}
let S=load();S.chords=[];
for(const w of ['melody','harmony','harmony2'])if(S[w]&&!S[w].bpm)S[w].bpm=S.bpm; // takes saved by older versions
function save(){
 const o={...S,chords:undefined};
 try{localStorage.setItem(LS,JSON.stringify(o))}catch(e){}
}
const TAKES=['melody','harmony','harmony2'];
let sugg=[],tgtShift={},analysis=null,progErrs=[];
let sel=null; // melody note picked on the timeline
const buffers={melody:null,harmony:null,harmony2:null};

/* ---------- derived ---------- */
function songBeats(){if(!S.chords.length)return S.bpb*8;const b=Math.max(...S.chords.map(c=>c.start+c.beats));return Math.ceil(b/S.bpb)*S.bpb}
function songDur(){return songBeats()*60/S.bpm}
function recompute(){
 const r=parseProg(S.prog);S.chords=r.chords;progErrs=r.errs;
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
function setBpm(v){
 v=Math.max(40,Math.min(200,+v||72));if(v===S.bpm)return;
 if(T.mode)stop();
 const tied=fromSong();for(const t of everyTake(S)){if(tied)t.bpm=v;else retimeTake(t,S.bpm/v)}
 S.bpm=v;recompute();if(fitMode)fitView();save();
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
