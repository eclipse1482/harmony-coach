'use strict';
/* Undo and redo for charts, until the app is closed. An open chart and a chart being edited each have a history of their own:
   {back,fwd}, lists of {was,what}, where was is the state to return to. States are never changed after they are put in. */
const UNDO_MAX=200;
const newHistory=()=>({back:[],fwd:[],kind:null,time:0});
/* Call before a change, with the state it changes. Changes with the same kind that follow quickly, like letters of a word, are one step. */
function addStep(h,was,what,kind=null,now=Date.now()){
 const joined=kind&&kind===h.kind&&now-h.time<900&&h.back.length>0;
 h.kind=kind;h.time=now;h.fwd=[];
 if(joined)return;
 h.back.push({was,what});if(h.back.length>UNDO_MAX)h.back.shift();
}
/* Takes one step back (or forward, with redo) from the state `is`. Returns {was,what}, or null at the end. */
function takeStep(h,is,redo){
 const [from,to]=redo?[h.fwd,h.back]:[h.back,h.fwd],s=from.pop();if(!s)return null;
 to.push({was:is,what:s.what});h.kind=null;
 return s;
}

/* ---------- a chart on screen: each step is saved like any other change ---------- */
const chartPast=new Map(); // chart id -> history, with `now`, the chart as the last step left it
const sameChart=(a,b)=>['title','text','key','to'].every(k=>a[k]===b[k]);
/* A chart that was changed elsewhere, such as on another device, starts over, so undo never throws that change away. */
function chartHistory(id){
 const c=chartById(id);let h=chartPast.get(id);
 if(c&&(!h||!sameChart(h.now,c.data))){h=newHistory();h.now=c.data;chartPast.set(id,h)}
 return h;
}
function changeChart(id,data,what){
 const c=chartById(id);
 if(c&&!sameChart(c.data,data)){const h=chartHistory(id);addStep(h,c.data,what);h.now=data}
 return putChart(id,data);
}
function undoChart(redo){
 const c=chartById(chOpen);if(!c)return;
 const h=chartHistory(chOpen),s=takeStep(h,c.data,redo);if(!s)return;
 if(splitBars(s.was.text).text!==splitBars(c.data.text).text)barSel=null;
 h.now=s.was;putChart(chOpen,s.was);renderChart();
 if(barSel==null)toast(`${s.what} ${redo?'redone':'undone'}.`); // the change itself may be out of view
}

/* ---------- a chart being edited: nothing is saved until Save ---------- */
const DRAFT_PARTS=['title','text','key','keySet','bars','line','base','changed'];
const draftState=()=>{const s={};DRAFT_PARTS.forEach(k=>{s[k]=chDraft[k]});if(s.base)s.base={...s.base};return s};
const draftStep=kind=>addStep(chDraft.past,draftState(),'',kind);
function undoDraft(redo){
 const s=chDraft&&takeStep(chDraft.past,draftState(),redo);if(!s)return;
 const old=chDraft.text,box=$('#chText'),top=box.scrollTop;
 Object.assign(chDraft,s.was);if(chDraft.base)chDraft.base={...chDraft.base};
 if(chDraft.text!==old)barSel=null;
 fillChartForm();box.scrollTop=top;
 if(chDraft.text!==old)showChange(box,old);
}
/* Puts the cursor where the text changed and brings that line into view. */
function showChange(box,old){
 const t=box.value;let end=t.length,o=old.length,start=0;
 while(start<end&&start<o&&t[start]===old[start])start++;
 while(end>start&&o>start&&t[end-1]===old[o-1]){end--;o--}
 box.setSelectionRange(end,end);
 const line=box.scrollHeight/t.split('\n').length,y=line*(t.slice(0,end).split('\n').length-1);
 if(y<box.scrollTop||y+2*line>box.scrollTop+box.clientHeight)box.scrollTop=Math.max(0,y-box.clientHeight/2);
}

/* ---------- buttons and keys ---------- */
const undoCharts=redo=>barsEditing()?undoDraft(redo):undoChart(redo);
function renderUndo(){
 const h=barsEditing()?chDraft&&chDraft.past:chOpen&&chartHistory(chOpen);
 $$('#viewCharts [data-undo]').forEach(b=>{b.disabled=!h||!h[b.dataset.undo].length});
}
function wireUndo(){
 $$('#viewCharts [data-undo]').forEach(b=>{
  b.onmousedown=e=>e.preventDefault(); // keeps the phone's keyboard open while typing
  b.onclick=()=>undoCharts(b.dataset.undo==='fwd');
 });
 const here=()=>screenName()==='charts'&&$('#viewCharts').dataset.mode!=='list'&&!$('#dlg').open;
 document.addEventListener('keydown',e=>{
  const k=e.key.toLowerCase();if(!(e.ctrlKey||e.metaKey)||e.altKey||(k!=='z'&&k!=='y')||!here())return;
  e.preventDefault();undoCharts(k==='y'||e.shiftKey);
 });
 // Undo from the browser's own menu or the phone's keyboard.
 $('#viewCharts').addEventListener('beforeinput',e=>{if(/^history(Undo|Redo)$/.test(e.inputType)&&here()){e.preventDefault();undoCharts(e.inputType==='historyRedo')}});
}
