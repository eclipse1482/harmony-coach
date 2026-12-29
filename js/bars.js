'use strict';
/* How many bars each chord lasts belongs to the chart. Once a length was changed by hand, the chart's text ends with
   "{bars: 2 2 1 .5}", one number for each printed chord. Until then the lengths are a guess, see lengths.js.
   "{linebars: 2}" keeps the number of bars that was picked for a line of words. */
const BARS_RE=/^\s*\{\s*(bars|linebars)\s*:([^}]*)\}\s*$/i;
/* Takes the lengths out of a chart's text: {text,bars,line}. bars and line are null when the chart has none. */
function splitBars(full){
 let bars=null,line=null;const lines=String(full).split('\n');
 const rest=lines.filter(l=>{
  const m=l.match(BARS_RE);if(!m)return true;
  const n=m[2].trim().split(/[\s,]+/).map(Number);
  if(m[1].toLowerCase()==='bars')bars=(bars||[]).concat(n);else if([1,2,4].includes(n[0]))line=n[0];
  return false;
 });
 return {text:rest.length===lines.length?String(full):rest.join('\n').trimEnd(),bars,line};
}
function joinBars({text,bars,line}){
 let out=text.trimEnd();if(line)out+=`\n{linebars: ${line}}`;
 for(let i=0;bars&&i<bars.length;i+=24)out+=`\n{bars: ${bars.slice(i,i+24).map(b=>+b.toFixed(4)).join(' ')}}`;
 return out;
}
/* The printed chords: {name,section,part,ids}. "G-D-Em" is one printed chord with three ids, which are numbers in the sequence. */
function chartSpots(seq){
 const out=[];
 seq.forEach((c,i)=>{const p=out[out.length-1];if(p&&seq[p.ids[0]].spot===c.spot){p.ids.push(i);p.name+='-'+c.name}else out.push({name:c.name,section:c.section,part:c.part,ids:[i]})});
 return out;
}
/* The time signature and speed a chart gives, to guess with: counts in a bar, and the seconds a bar takes. */
function chartTime(text){
 const t=readMeter(text),[bpb,den]=(t.meter||'4/4').split('/').map(Number),bpm=t.bpm||72;
 return {bpb,sec:bpb*60/(bpm*(den===8&&bpb%3===0&&bpm<110?3:1))};
}
/* Everything about the lengths in a chart: bars has a number for every printed chord in spots, set is true when they were
   changed by hand, line is the bars for a line of words, and picked is the same when it was chosen by hand. */
let barsSeen={};
function chartBars(full){
 if(barsSeen.full===full)return barsSeen;
 const {text,bars:own,line:picked}=splitBars(full),seq=chartSequence(text,'C','C'),spots=chartSpots(seq),{bpb,sec}=chartTime(text),line=picked||guessLineBars(text,sec);
 const beats=guessBeats(text,seq,line,bpb),bars=spots.map((s,k)=>own&&own[k]>0&&own[k]<=64?own[k]:s.ids.reduce((n,i)=>n+beats[i],0)/bpb);
 return barsSeen={full,text,spots,bars,line,picked,set:!!own};
}
/* The chords from..to of a sequence with their beats. Lengths that don't fit the beats of the song are rounded, without drifting. */
function barsToBeats(seq,info,from,to,bpb){
 const out=[];let sum=0,used=0;
 info.spots.forEach((s,k)=>s.ids.forEach(i=>{
  if(i<from||i>=to)return;
  sum+=info.bars[k]/s.ids.length*bpb;const beats=Math.max(1,Math.round(sum+1e-3)-used);used+=beats;out.push({name:seq[i].name,beats});
 }));
 return out;
}
/* Lengths for a chart whose text was changed: chords that are still there, in the same order, keep theirs. */
function carryBars(old,oldKey,text,key){
 const now=chartBars(joinBars({text,line:old.picked})),names=(spots,k)=>spots.map(s=>moveChord(s.name,k,isMinorKey(k)?'Am':'C'));
 const A=names(old.spots,oldKey),B=names(now.spots,key),w=B.length+1,best=new Uint16Array((A.length+1)*w),bars=[...now.bars];
 for(let i=A.length-1;i>=0;i--)for(let j=B.length-1;j>=0;j--)best[i*w+j]=A[i]===B[j]?best[(i+1)*w+j+1]+1:Math.max(best[(i+1)*w+j],best[i*w+j+1]);
 let i=0,j=0;
 while(i<A.length&&j<B.length){
  if(A[i]===B[j])bars[j++]=old.bars[i++];
  else if(best[(i+1)*w+j]>=best[i*w+j+1])i++;
  else j++;
 }
 return bars;
}
/* The same chord in the other verses, choruses and so on. */
function repeatsOf(k,spots){
 const name=s=>s.section.toLowerCase().replace(/[\s\d]+.*$/,''),at=j=>j-spots.findIndex(s=>s.part===spots[j].part),me=spots[k];
 return me.section?spots.flatMap((s,j)=>j!==k&&s.name===me.name&&name(s)===name(me)&&at(j)===at(k)?[j]:[]):[];
}
/* The next quarter of a bar up or down, so a third of a bar goes to a half or a quarter. */
const longer=b=>Math.min(64,(Math.floor(b*4+1e-3)+1)/4),shorter=b=>Math.max(Math.min(b,0.25),(Math.ceil(b*4-1e-3)-1)/4);
const FRACTIONS=[[1/4,'¼'],[1/3,'⅓'],[1/2,'½'],[2/3,'⅔'],[3/4,'¾']];
function sayBars(b){
 const whole=Math.floor(b+1e-3),f=FRACTIONS.find(x=>Math.abs(b-whole-x[0])<1e-3);
 return f?(whole||'')+f[1]:String(+b.toFixed(2)).replace(/^0/,'');
}
const sayBarCount=b=>`${sayBars(b)} ${b>1?'bars':'bar'}`;

/* A block for every bar, the last one partly filled when it is not a whole bar. Long ones get a number instead. */
function barBlocks(bars){
 if(bars>8)return `<small class="blocks"><i></i>×${sayBars(bars)}</small>`;
 return `<small class="blocks">${Array.from({length:Math.ceil(bars-0.01)},(_,i)=>bars-i>0.99?'<i></i>':`<i style="--part:${Math.round((bars-i)*100)}%"></i>`).join('')}</small>`;
}

/* ---------- changing them, on a chart and in the preview while editing ---------- */
const BARS_SHOWN='harmonyCoach.showBars';
let barSel=null,barAll=true;
const barsShown=()=>{try{return localStorage.getItem(BARS_SHOWN)!=='0'}catch(e){return true}};
const barsEditing=()=>$('#viewCharts').dataset.mode==='edit';
/* The chart on screen, as {full,key,to}. */
function barsDoc(){
 if(barsEditing())return chDraft&&{full:joinBars(chDraft),key:chDraft.key,to:chDraft.key};
 const c=chartById(chOpen);return c&&{full:c.data.text,key:c.data.key,to:c.data.to};
}
function writeBars(bars,line){
 if(barsEditing()){draftStep();Object.assign(chDraft,{bars,line,changed:true});keepBase();renderDraft();return}
 const c=chartById(chOpen);changeChart(chOpen,{...c.data,text:joinBars({text:splitBars(c.data.text).text,bars,line})},'Bar change');renderChart();
}
function setBars(value){
 const info=chartBars(barsDoc().full),bars=[...info.bars];
 for(const k of [barSel,...(barAll?repeatsOf(barSel,info.spots):[])])bars[k]=value;
 writeBars(bars,info.picked);
}
/* The line above the chart, and the buttons for the picked chord at the bottom of the screen. */
function renderBars(){
 const d=barsDoc(),info=d&&chartBars(d.full),edit=barsEditing(),on=!!info&&info.spots.length>0&&(edit||barsShown());
 $('#chBars').textContent=barsShown()?'Hide bars':'Show bars';
 if(!on||(barSel!=null&&barSel>=info.spots.length))barSel=null;
 const strip=$(edit?'#chEdBars':'#chBarsInfo');strip.hidden=!on;
 if(on){
  const total=info.bars.reduce((a,b)=>a+b,0),sung=parseChart(info.text).some(l=>l.type==='words'&&l.parts.some(p=>p.chord));
  setHTML(strip,`<p><b>${sayBarCount(total)} in all.</b> ${info.set?'Each block under a chord is one bar. Tap a chord to change it.':'Each block under a chord is one bar. They are a guess, so tap a chord to change it.'}</p>`
   +(sung&&!info.set?`<div class="linebars"><span>A line of words lasts</span><div class="seg">${[1,2,4].map(n=>`<button data-line="${n}" class="${n===info.line?'on':''}" aria-pressed="${n===info.line}">${n} bar${n>1?'s':''}</button>`).join('')}</div></div>`:'')
   +(info.set?'<button class="linkbtn" data-line="0">Start over with a guess</button>':''));
 }
 $('#barTool').hidden=barSel==null;document.body.classList.toggle('bartool',barSel!=null);
 if(barSel==null)return;
 const b=info.bars[barSel],n=repeatsOf(barSel,info.spots).length;
 $(edit?'#chPreview':'#chBody').querySelector(`[data-bar="${barSel}"]`).classList.add('on');
 setHTML($('#barWhat'),`<b>${esc(moveChord(info.spots[barSel].name,d.key,d.to))}</b> lasts ${sayBarCount(b)}`);
 $$('#barTool [data-bars]').forEach(x=>{const me=+x.dataset.bars===b;x.classList.toggle('on',me);x.setAttribute('aria-pressed',me)});
 $('#barLess').disabled=shorter(b)===b;
 $('#barRep').hidden=!n;$('#barRepText').textContent=`Also in ${n} repeat${n>1?'s':''}`;$('#barAll').checked=barAll;
}
function pickBar(k){
 barSel=k;$$('#viewCharts .chart-chord.on').forEach(b=>b.classList.remove('on'));renderBars();
 const b=$('#viewCharts .chart-chord.on');if(!b)return;
 const low=b.getBoundingClientRect().bottom+12-$('#barTool').getBoundingClientRect().top;if(low>0)scrollBy({top:low+60,behavior:'smooth'});
}
function wireBars(){
 const tap=b=>{const k=+b.dataset.bar;pickBar(k===barSel?null:k)};
 for(const id of ['#chBody','#chPreview']){
  $(id).onclick=e=>{const b=e.target.closest('[data-bar]');if(b)tap(b)};
  $(id).onkeydown=e=>{const b=e.target.closest('[data-bar]');if(b&&(e.key==='Enter'||e.key===' ')){e.preventDefault();tap(b)}};
 }
 for(const id of ['#chBarsInfo','#chEdBars'])$(id).onclick=e=>{
  const b=e.target.closest('[data-line]');if(!b)return;
  if(b.dataset.line==='0'&&!confirm('Replace the bars you set with a guess?'))return;
  writeBars(null,+b.dataset.line||null);
 };
 $$('#barTool [data-bars]').forEach(b=>b.onclick=()=>setBars(+b.dataset.bars));
 const step=f=>()=>{const b=chartBars(barsDoc().full).bars[barSel];if(f(b)!==b)setBars(f(b))};
 $('#barLess').onclick=step(shorter);$('#barMore').onclick=step(longer);
 $('#barAll').onchange=e=>{barAll=e.target.checked};$('#barDone').onclick=()=>pickBar(null);
 $('#chBars').onclick=()=>{try{localStorage.setItem(BARS_SHOWN,barsShown()?'0':'1')}catch(e){}renderChart()};
}
