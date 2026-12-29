'use strict';
/* A first guess at how long each chord of a chart lasts, from its lines of words: lines last equally long, chords on one line
   share it, and a line without a chord holds the last one. bars.js keeps the lengths that were set by hand.
   At the end is the short list for songs that have chords but no chart. */
const NOT_SUNG_RE=/^(?:writers?|words|music|by|written|copyright|ccli|a product)\b|[©℗]|www\.|\.com\b/i;
/* Bars for one line of words, from the tempo and the length of the lines: singing takes about three quarters of a second a syllable. */
function guessLineBars(text,barSeconds){
 const lines=parseChart(text).filter(l=>l.type==='words'&&l.parts.some(p=>p.chord)).map(l=>l.parts.map(p=>p.text).join(''));
 if(!lines.length)return 2;
 const syllables=lines.reduce((n,l)=>n+(l.toLowerCase().match(/[aeiouy]+/g)||[]).length,0)/lines.length,off=b=>Math.abs(Math.log2(b*barSeconds/(0.75*Math.max(3,syllables))));
 return [1,2,4].reduce((a,b)=>off(b)<off(a)?b:a);
}
/* Shares some bars between n chords, and changes chords at the start or the middle of a bar where that is possible. */
function shareBars(bars,n,bpb){
 if(n<=bars)return Array.from({length:n},(_,i)=>(Math.floor(bars/n)+(i<bars%n?1:0))*bpb);
 const out=[];for(let b=0;b<bars;b++)out.push(...barSlots(Math.floor(n/bars)+(b>=bars-n%bars?1:0),bpb));
 return out;
}
/* Beats for every chord of chartSequence(text). */
function guessBeats(text,seq,lineBars,bpb){
 const out=Array(seq.length).fill(null),sung=[];let last=null;
 parseChart(text).forEach((l,i)=>{
  if(l.type==='section')last=null;
  if(l.type!=='words'&&l.type!=='chords')return;
  const at=seq.findIndex(c=>c.line===i),n=seq.filter(c=>c.line===i).length;
  if(l.type==='chords'){last=null;return}
  if(n){shareBars(lineBars,n,bpb).forEach((b,k)=>{out[at+k]=b;sung[at+k]=true});last=at+n-1}
  else if(last!=null&&!NOT_SUNG_RE.test(l.parts[0].text.trim())&&!/^\s*\(.*\)\s*$/.test(l.parts[0].text))out[last]+=lineBars*bpb;
 });
 // Chords without words, such as an intro, usually go like a sung part with the same chords.
 const guess=[...out];
 for(let i=0;i<seq.length;){
  if(sung[i]){i++;continue}
  let e=i;while(e<seq.length&&!sung[e]&&seq[e].part===seq[i].part)e++;
  const same=seq.findIndex((c,j)=>j+e-i<=seq.length&&seq.slice(i,e).every((x,k)=>sung[j+k]&&seq[j+k].part===c.part&&seq[j+k].name===x.name));
  for(let k=i;k<e;k++){
   const count={};seq.forEach((c,j)=>{if(sung[j]&&c.name===seq[k].name)count[out[j]]=(count[out[j]]||0)+1});
   const usual=Object.keys(count).sort((a,b)=>count[b]-count[a]||a-b)[0];
   guess[k]=same>=0&&e-i>1?out[same+k-i]:usual?+usual:sung.length?lineBars*bpb:bpb;
  }
  i=e;
 }
 return guess;
}
/* The chord line for chords with any length: [{name,beats}]. "-" holds the chord before it. */
function barsText(list,bpb){
 const bars=[];let bar=[],left=bpb;
 for(const c of list){
  let beats=c.beats,name=c.name;
  while(beats>0){const n=Math.min(beats,left);bar.push({name,n});name='-';beats-=n;left-=n;if(!left){bars.push(bar);bar=[];left=bpb}}
 }
 if(bar.length){bar[bar.length-1].n+=left;bars.push(bar)}
 return bars.map(b=>{
  for(let n=b.length;n<=bpb;n++){
   const slots=barSlots(n,bpb),out=[];let k=0;
   for(const x of b){let sum=0;const from=k;while(sum<x.n&&k<n)sum+=slots[k++];if(sum!==x.n){k=-1;break}out.push(x.name,...Array(k-from-1).fill('-'))}
   if(k===n)return out.join(' ');
  }
  return b.map(x=>x.name).join(' ');
 }).join(' | ');
}
/* The song's chords with their full length, also over a chord that could not be read. */
const songList=()=>S.chords.map((c,i)=>({name:c.raw,beats:(S.chords[i+1]?S.chords[i+1].start:c.start+c.beats)-c.start}));

/* ---------- the chords of a song without a chart, in step 1 ---------- */
let lenSel=null;
function renderLengths(){
 const el=$('#progPreview'),list=songList(),own=S.chords.length>0&&!followsChart();
 $('#ownChords').hidden=!own;if(!own){lenSel=null;el.innerHTML='';return}
 if(lenSel!=null&&lenSel>=list.length)lenSel=null;
 const bars=i=>list[i].beats/S.bpb;
 el.innerHTML=`<div class="lens">${S.chords.map((c,i)=>`<button class="lenchip${i===lenSel?' on':''}" data-chord="${i}" aria-pressed="${i===lenSel}" aria-label="${esc(c.name)}, ${sayBarCount(bars(i))}">${esc(c.name)}<small>${sayBars(bars(i))}</small></button>`).join('')}</div>`
  +(lenSel==null?'':`<div class="lentools"><b>${esc(S.chords[lenSel].name)}</b><button class="btn icon" data-len="-1" aria-label="Shorter"${stepBeats(list[lenSel].beats,-1)===list[lenSel].beats?' disabled':''}>−</button><span>${sayBarCount(bars(lenSel))}</span><button class="btn icon" data-len="1" aria-label="Longer">+</button></div>`);
}
/* A quarter of a bar more or less, in whole beats. Where a quarter is not a whole beat, such as in 3/4, it is the nearest one that differs. */
function stepBeats(beats,dir){
 let b=beats/S.bpb,n=beats;
 while(n===beats){const to=(dir>0?longer:shorter)(b);if(to===b)break;b=to;n=Math.max(1,Math.round(b*S.bpb))}
 return n;
}
function changeLength(dir){
 const list=songList();list[lenSel].beats=stepBeats(list[lenSel].beats,dir);
 S.barsSet=true;setProg(barsText(list,S.bpb));
}
/* Turns the chords of the song into a chart, with the same lengths. */
async function chartFromSong(){
 const list=songList().map((c,i)=>({...c,name:chordIn(c.name)||chordIn(S.chords[i].name)||'N.C.'})),id=newId(),key=keyLabel(S.key),rows=[];
 for(let i=0;i<list.length;i+=4)rows.push(list.slice(i,i+4).map(c=>c.name.padEnd(6)).join('  ').trimEnd());
 const text=joinBars({text:rows.join('\n'),bars:list.filter(c=>c.name!=='N.C.').map(c=>c.beats/S.bpb)});
 if(!await putChart(id,{title:(entry()&&entry().title)||'Untitled chart',text,key,to:key}))return;
 S.chart=id;S.chartPart='all';recompute();save();toast('Chart made. The song now uses it.','ok');
}
function wireLengths(){
 $('#progPreview').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.chord!=null){lenSel=lenSel===+b.dataset.chord?null:+b.dataset.chord;renderLengths()}
  else if(b.dataset.len)changeLength(+b.dataset.len);
 };
 $('#sgMake').onclick=chartFromSong;
}
