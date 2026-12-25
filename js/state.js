'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS='harmonyCoach.v2';
const DEF=()=>({key:7,mode:'major',bpm:72,bpb:4,prog:'G | D | Em | C | G | D | Em | C',part:'above',guide:'voice',pad:true,click:false,countIn:true,step:'song',
 layers:{tones:true,melody:true,t3u:true,t3d:false,t5u:false,t5d:false,sugg:true,harm:true,harm2:true,vl:true,raw:false},
 set:{low:45,high:69,gate:-52,agc:true,speaker:false,offsetMs:0,deviceId:''},melody:null,harmony:null,harmony2:null});
function load(){try{const o=JSON.parse(localStorage.getItem(LS));if(o&&typeof o==='object'){const d=DEF();return {...d,...o,layers:{...d.layers,...(o.layers||{})},set:{...d.set,...(o.set||{})}}}}catch(e){}return DEF()}
let S=load();S.chords=[];
function save(){
 const pack=t=>t&&{samples:t.samples,segs:t.segs,recLead:t.recLead};
 const o={...S,chords:undefined,melody:pack(S.melody),harmony:pack(S.harmony)};
 try{localStorage.setItem(LS,JSON.stringify(o))}catch(e){}
}
let sugg=[],analysis=null,progErrs=[];
const buffers={melody:null,harmony:null,harmony2:null};

/* ---------- derived ---------- */
function songBeats(){if(!S.chords.length)return S.bpb*8;const b=Math.max(...S.chords.map(c=>c.start+c.beats));return Math.ceil(b/S.bpb)*S.bpb}
function songDur(){return songBeats()*60/S.bpm}
function recompute(){
 const r=parseProg(S.prog);S.chords=r.chords;progErrs=r.errs;
 sugg=S.melody?suggestLine(S.melody.segs):[];
 analysis=analyze();
 renderPanels();
}
