'use strict';
/* How long each chord lasts. A chart doesn't say, so the first guess comes from its lines of words: lines last equally long,
   chords on one line share it, and a line without a chord holds the last one. The singer corrects the rest in step 1.
   S.lineBars is the number of bars for a line of words. S.barsSet is true once lengths were corrected by hand, false while they
   are all guesses, and null in songs from before there were guesses. */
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
const halfBar=()=>{const g=beatGroup();return Math.floor(S.bpb/2/g)*g||1};
const longer=b=>b<S.bpb?S.bpb:b+S.bpb,shorter=b=>b>S.bpb?Math.max(S.bpb,b-S.bpb):Math.min(b,halfBar());
const sayBars=b=>b%S.bpb===0?String(b/S.bpb):b*2===S.bpb?'½':(b/S.bpb).toFixed(2).replace(/0$/,'');
/* The same spot in the other verses, choruses and so on. links: the chart chord of each song chord. */
function repeatsOf(i,links,seq){
 const spot=j=>{const c=seq[j];return c&&[c.section.toLowerCase().replace(/[\s\d]+.*$/,''),j-seq.findIndex(x=>x.part===c.part),c.name].join('/')};
 const own=links&&links[i]!=null&&seq[links[i]].section?spot(links[i]):null;
 return own?links.flatMap((j,k)=>k!==i&&j!=null&&spot(j)===own?[k]:[]):[];
}

/* ---------- the list in step 1 ---------- */
let lenSel=null,lenAll=true;
function renderLengths(){
 const el=$('#progPreview'),{links,seq}=songLinks();
 if(!S.chords.length){el.innerHTML='<span class="muted tiny">No chords yet. Tap a chord above.</span>';return}
 if(lenSel!=null&&lenSel>=S.chords.length)lenSel=null;
 const list=songList(),groups=[];
 S.chords.forEach((c,i)=>{const j=links&&links[i],p=j!=null?seq[j].part:groups.length?groups[groups.length-1].part:null;if(!groups.length||groups[groups.length-1].part!==p)groups.push({part:p,name:j!=null?seq[j].section:'',ids:[]});groups[groups.length-1].ids.push(i)});
 const tools=()=>{const n=repeatsOf(lenSel,links,seq).length,b=list[lenSel].beats;
  return `<div class="lentools"><b>${esc(S.chords[lenSel].name)}</b><button class="btn icon" data-len="-1" aria-label="Shorter"${shorter(b)===b?' disabled':''}>−</button><span>${sayBars(b)} ${b>S.bpb?'bars':'bar'}</span><button class="btn icon" data-len="1" aria-label="Longer">+</button>${n?`<label class="check"><input type="checkbox" id="lenAll"${lenAll?' checked':''}> Also in ${n} repeat${n>1?'s':''}</label>`:''}</div>`};
 el.innerHTML=groups.map(g=>`<div class="lengroup"><div class="bn">${g.name?esc(g.name)+' · ':''}bar ${Math.floor(S.chords[g.ids[0]].start/S.bpb)+1}</div><div class="lens">${g.ids.map(i=>`<button class="lenchip${i===lenSel?' on':''}" data-chord="${i}" aria-pressed="${i===lenSel}" aria-label="${esc(S.chords[i].name)}, ${sayBars(list[i].beats)} bars">${esc(S.chords[i].name)}<small>${sayBars(list[i].beats)}</small></button>`).join('')}</div>${g.ids.includes(lenSel)?tools():''}</div>`).join('');
}
function changeLength(dir){
 const {links,seq}=songLinks(),list=songList(),to=(dir>0?longer:shorter)(list[lenSel].beats);
 for(const i of [lenSel,...(lenAll?repeatsOf(lenSel,links,seq):[])])list[i].beats=to;
 S.barsSet=true;setProg(barsText(list,S.bpb));
}
function wireLengths(){
 $('#progPreview').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.chord!=null){lenSel=lenSel===+b.dataset.chord?null:+b.dataset.chord;renderLengths()}
  else if(b.dataset.len)changeLength(+b.dataset.len);
 };
 $('#progPreview').onchange=e=>{if(e.target.id==='lenAll')lenAll=e.target.checked};
}
