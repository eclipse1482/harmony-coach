'use strict';
/* A song gets its words, its chords and how long they last from a chord chart. S.chart is the chart's id. S.chartPart is 'all' or the
   number of a section, and null while the song still has chords of its own; S.chartAt is the number of its first chord in the chart.
   Whenever the chart changes, the song's chord line, S.prog, is made from it again. Practice shows the chart in the song's key. */
const words={key:null,links:null,now:null,match:null};
const songChart=()=>S.chart?chartById(S.chart):null;
/* The key to show the chart in, so that it sounds in the song's key. A chart in Em fits a song in G major. */
function chartKeyFor(chartKey){
 const minor=isMinorKey(chartKey),shift=minor===(S.mode==='minor')?0:minor?-3:3;
 return KEY_NAMES[minor?'minor':'major'][mod(S.key+shift,12)]+(minor?'m':'');
}
/* Every chord of the chart in order: {name, spot: which printed chord it is, section,
   part: the number of the section, line: the number of the line}. "G-D-Em" is three chords in one spot. */
function chartSequence(text,from,to){
 const out=[];let spot=-1,section='',part=0;
 for(const [line,l] of parseChart(text).entries()){
  if(l.type==='section'){section=l.text;part++;continue}
  for(const p of l.parts||[]){if(!p.chord)continue;spot++;for(const c of p.chord.split(/[-–|]+/)){const name=chordIn(c);if(name)out.push({name:chordIn(moveChord(name,from,to)),spot,section,part,line})}}
 }
 return out;
}
/* Sections that have chords: [{name,from,to}], numbers in the sequence. */
function chartSections(seq){
 const out=[];
 seq.forEach((c,i)=>{const p=out[out.length-1];if(p&&p.name===c.section&&seq[i-1].section===c.section)p.to=i+1;else out.push({name:c.section||'Start',from:i,to:i+1})});
 return out;
}
/* Matches the song's chords with the chart's, both in order, starting near the chart's chord number `at`.
   Returns the chart chord for each song chord (or null), or null when they are different songs. */
function matchChords(song,chart,at=0){
 const A=song.map(c=>c.root+(c.minor?'m':'')),B=chart.slice(at).map(c=>{const p=parseChord(c.name);return p?p.root+(p.minor?'m':''):'?'}),n=A.length,m=B.length;
 if(!n||!m)return null;
 const w=m+1,score=new Float32Array((n+1)*w),SKIP_SONG=-0.6,SKIP_CHART=-0.3,LEAD=-0.02;
 for(let j=1;j<=m;j++)score[j]=j*LEAD;
 for(let i=1;i<=n;i++){
  score[i*w]=i*SKIP_SONG;
  for(let j=1;j<=m;j++)score[i*w+j]=Math.max(A[i-1]===B[j-1]?score[(i-1)*w+j-1]+1:-Infinity,score[(i-1)*w+j]+SKIP_SONG,score[i*w+j-1]+SKIP_CHART);
 }
 let j=0;for(let k=1;k<=m;k++)if(score[n*w+k]>score[n*w+j]+1e-4)j=k;
 const out=Array(n).fill(null);let hit=0;
 for(let i=n;i>0&&j>0;){
  const s=score[i*w+j];
  if(A[i-1]===B[j-1]&&Math.abs(s-score[(i-1)*w+j-1]-1)<1e-4){out[i-1]=at+j-1;hit++;i--;j--}
  else if(Math.abs(s-score[(i-1)*w+j]-SKIP_SONG)<1e-4)i--;else j--;
 }
 return hit>=n*0.6?out:null;
}
/* The chart in the song's key, and which of its chords each song chord is. */
function songLinks(){
 const c=songChart();if(!c)return {links:null,seq:[]};
 const to=chartKeyFor(c.data.key),key=[c.id,c.changedAt,to,S.prog,S.bpb,S.chartAt].join('/');
 if(!words.match||words.match.key!==key){const seq=chartSequence(c.data.text,c.data.key,to);words.match={key,seq,links:followsChart()&&S.chartAt+S.chords.length<=seq.length?S.chords.map((_,i)=>S.chartAt+i):matchChords(S.chords,seq,S.chartAt||0)}}
 return words.match;
}
const followsChart=()=>S.chartPart!=null&&!!songChart();
/* The chords of a part of the song's chart, as a chord line in the song's key: {prog,from}. Null when there is no such part. */
function chartProg(part){
 const {data:d}=songChart(),info=chartBars(d.text),seq=chartSequence(info.text,d.key,chartKeyFor(d.key)),s=part==='all'?{from:0,to:seq.length}:chartSections(seq)[+part];
 return s&&seq.length?{prog:barsText(barsToBeats(seq,info,s.from,s.to,S.bpb),S.bpb),from:s.from}:null;
}
/* Brings the song's chords up to date with its chart. */
function followChart(){
 if(!followsChart()||T.mode)return;
 const c=songChart(),key=[c.id,c.changedAt,S.key,S.mode,S.bpb,S.chartPart].join('/');
 if(words.follow&&words.follow.key===key&&words.follow.prog===S.prog)return;
 const p=chartProg(S.chartPart);if(!p)return;
 S.prog=p.prog;S.chartAt=p.from;words.follow={key,prog:p.prog};
}
/* A song from before the lengths were in the chart. When it has the chart's chords, it follows the chart from now on, and lengths
   that were corrected in the song, or that a recording was made to, move into the chart. */
function adoptChart(){
 const c=songChart();if(!c||S.chartPart!=null||!S.chords.length)return;
 const {links,seq}=songLinks(),n=S.chords.length,at=links&&links[0];
 if(!links||!links.every((j,i)=>j===at+i))return;
 const i=chartSections(seq).findIndex(s=>s.from===at&&s.to===at+n),part=at===0&&n===seq.length?'all':i<0?null:String(i);
 if(part==null)return;
 const info=chartBars(c.data.text),sung=recordedKeys(S).length>0,list=songList();
 if(chartProg(part).prog!==S.prog){
  if(info.set&&sung)return;
  if(!info.set&&(sung||S.barsSet||(S.barsSet==null&&list.some(x=>x.beats!==S.bpb)))){
   const bars=info.spots.map((s,k)=>s.ids[0]>=at&&s.ids[0]<at+n?s.ids.reduce((sum,q)=>sum+(list[q-at]?list[q-at].beats:0),0)/S.bpb:info.bars[k]);
   putChart(c.id,{...c.data,text:joinBars({text:info.text,bars,line:info.picked})});
  }else if(!info.set&&!info.picked&&[1,2,4].includes(S.lineBars)&&S.lineBars!==info.line)putChart(c.id,{...c.data,text:joinBars({text:info.text,line:S.lineBars})});
 }
 S.chartPart=part;
}
/* Gives the song the chords of its chart. A song without recordings also gets the key, time and tempo the chart says. */
function useChart(part){
 const c=songChart();if(!c)return;
 if(!recordedKeys(S).length&&!song&&!songLinks().links){
  const {text,to}=c.data,t=readMeter(text);S.mode=isMinorKey(to)?'minor':'major';S.key=pcOf(keyRoot(to));
  if(t.meter)setMeter(t.meter);
  if(t.bpm){if(tempoUnit()===3&&t.bpm>=110)S.pulse='small';setBpm(t.bpm)} // a fast 6/8 tempo counts every eighth note
 }
 S.chartPart=part;recompute();if(fitMode)fitView();save();
}

/* A song without a chart gets the one with the same name, unless the singer picked "None" (then S.chart is ''). */
function findChart(){
 if(S.chart===''||songChart()||!entry())return;
 const same=s=>String(s||'').trim().toLowerCase(),name=same(entry().title),c=name&&chartList().find(c=>same(c.data.title)===name);
 if(c){S.chart=c.id;S.chartAt=0;S.chartPart=null;save()}
}

/* ---------- the panel on Practice, and beside the timeline while the melody is recorded ---------- */
function renderWords(){
 const c=songChart(),box=$('#wordsBox'),edit=screenName()==='edit',home=$(singOpen()?'#wordsSing':edit?'#wordsRec':'#wordsHere');
 if($('#words').parentElement!==home){home.append($('#words'));$(edit?'#wordsAddRec':'#wordsAddHere').append($('#wordsAdd'));words.key=null}
 setHTML($('#wordsPick'),'<option value="">Choose a chart</option>'+chartList().map(x=>`<option value="${x.id}">${esc(x.data.title)}</option>`).join(''));$('#wordsPick').value='';
 document.body.classList.toggle('haswords',!!c);$('#words').hidden=!c;$('#wordsAdd').hidden=!!c||!chartList().length;
 if(!c){words.key=null;return}
 const d=c.data,to=chartKeyFor(d.key),key=[c.id,c.changedAt,to,S.prog,S.bpb,S.chartAt].join('/');
 if(key===words.key)return;
 words.key=key;words.now=null;
 let spot=0;
 box.innerHTML=chartHTML(d.text,d.key,to,followsChart()?chartBars(d.text).bars:null,false);
 box.querySelectorAll('.chart-chord').forEach(b=>b.dataset.spot=spot++);
 const {seq,links}=songLinks();
 words.links=(links||[]).map(i=>i==null?null:seq[i].spot);
 $('#wordsHint').hidden=words.links.length>0;
 box.scrollTop=0;followWords(true);
}
/* Lights the blocks of the chord being played, one more with every bar. */
function lightBars(k,t){
 const blocks=document.querySelectorAll('#wordsBox b.now .blocks i');if(!blocks.length||k<0)return;
 while(k>0&&words.links[k-1]===words.links[k])k--;
 const lit=T.mode?Math.floor((t+0.02)/barSec()-S.chords[k].start/S.bpb)+1:0;
 blocks.forEach((b,i)=>b.classList.toggle('lit',i<lit));
}
/* Marks the chord being played and keeps its line in view. */
function followWords(jump){
 if(!words.key||!words.links||!words.links.length)return;
 const t=T.mode&&ac&&ac.currentTime>=T.t0?playhead:T.mode?T.from:singOpen()||screenName()==='edit'?0:(trainRange().from-1)*barSec(),i=S.chords.indexOf(chordAt(t+0.02));
 let k=i;while(k>=0&&words.links[k]==null)k--;
 const spot=k<0?null:words.links[k];lightBars(k,t);if(spot===words.now&&!jump)return;
 words.now=spot;
 const box=$('#wordsBox');box.querySelectorAll('.now').forEach(e=>e.classList.remove('now'));
 const b=spot==null?null:box.querySelector(`[data-spot="${spot}"]`);if(!b)return;
 b.classList.add('now');lightBars(k,t);const line=b.closest('.chl');line.classList.add('now');
 const y=b.getBoundingClientRect().top-box.getBoundingClientRect().top+box.scrollTop-6;
 if(jump||Math.abs(y-box.scrollTop)>4)box.scrollTo({top:Math.max(0,y),behavior:jump?'auto':'smooth'});
}

/* ---------- the chart of the song, in step 1 of the setup ---------- */
function renderChartLink(){
 const sel=$('#sgChart'),list=chartList(),c=songChart(),follows=followsChart();
 setHTML(sel,`<option value="">${list.length?'Choose a chart':'No charts yet'}</option>`+list.map(x=>`<option value="${x.id}">${esc(x.data.title)}</option>`).join(''));
 sel.value=c?c.id:'';$('#sgPick').hidden=!list.length;$('#sgHow').hidden=!!c;$('#sgNew').hidden=!!c;
 $('#sgInfo').hidden=!follows;$('#sgDiffers').hidden=!c||follows;$('#sgMake').hidden=!!c;
 if(!c)return;
 const info=chartBars(c.data.text),seq=chartSequence(info.text,c.data.key,c.data.key),sections=chartSections(seq);
 $('#sgNone').hidden=seq.length>0;$('#sgUse').hidden=!seq.length;if(!follows)return;
 setHTML($('#sgPart'),'<option value="all">The whole chart</option>'+sections.map((s,i)=>`<option value="${i}">${esc(s.name)}</option>`).join(''));
 $('#sgPart').value=S.chartPart;$('#sgPartBox').hidden=sections.length<2;
 const sec=Math.round(songDur());
 $('#sgSum').textContent=`${S.chords.length} chords, ${sayBarCount(songBeats()/S.bpb)}, ${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')} at this tempo.${info.set?'':' How many bars each chord lasts is still a guess.'}`;
}
/* From a chart: open its song, or start one. */
async function practiceChart(id){
 const c=chartById(id);if(!c)return;
 const e=lib.songs.find(s=>s.chart===id);
 if(e){if(e.id===lib.current||await openSongById(e.id))go(e.ready?'practice':'edit');return}
 await newSong(c.data.title.slice(0,80),{source:'sing',step:'song',chart:id});
 useChart('all');await writeNow();go('edit');
 toast('Song started from your chart. Check the key and tempo, then add the melody.');
}
function linkChart(id){
 S.chart=id;S.chartAt=0;S.chartPart=null;const s=entry(),c=songChart();
 if(c&&s&&!s.title){s.title=c.data.title.slice(0,80);$('#songTitle').value=s.title}
 if(c&&!S.prog.trim())useChart('all');
 recompute();save();
}
function wireWords(){
 $('#sgChart').onchange=$('#wordsPick').onchange=e=>linkChart(e.target.value);
 $('#sgPart').onchange=e=>useChart(e.target.value);
 $('#sgUse').onclick=()=>{if(!S.chords.length||confirm('Replace the chords of this song with the ones from the chart? Your recordings stay.'))useChart('all')};
 $('#sgOpen').onclick=()=>go('chart/'+S.chart);
 $('#sgNew').onclick=()=>addChartFor(entry());
 $('#chPractice').onclick=()=>practiceChart(chOpen);
 chReady.then(()=>recompute());
}
