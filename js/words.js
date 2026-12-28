'use strict';
/* A song can be linked to a chord chart: S.chart is the chart's id, and S.chartAt the number of its chord where the song starts.
   Practice then shows the chart's words and chords in the song's key, and follows along. A chart has no timing of its own,
   so its chords are matched, in order, with the chords of the song, which do. */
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
 if(!words.match||words.match.key!==key){const seq=chartSequence(c.data.text,c.data.key,to);words.match={key,seq,links:matchChords(S.chords,seq,S.chartAt||0)}}
 return words.match;
}
/* Fills the song in from a part of its chart. Lengths that were corrected before are kept, unless a new lineBars is picked. */
function applyChart(part,lineBars){
 const c=songChart();if(!c)return;
 const {text,to}=c.data;
 // A song that already has this chart's chords keeps its key, time and tempo.
 if(!S.melody&&!recordedKeys(S).length&&!songLinks().links){S.mode=isMinorKey(to)?'minor':'major';S.key=pcOf(keyRoot(to));
  const t=readMeter(text);if(t.meter)setMeter(t.meter);
  if(t.bpm){if(tempoUnit()===3&&t.bpm>=110)S.pulse='small';setBpm(t.bpm)} // a fast 6/8 tempo counts every eighth note
 }
 const seq=chartSequence(text,c.data.key,chartKeyFor(c.data.key)),sections=chartSections(seq);
 const s=part==='all'?{from:0,to:seq.length}:sections[+part];if(!s||!seq.length)return;
 const old=!lineBars&&S.barsSet!==false&&S.chords.length?matchChords(S.chords,seq):null,was=songList();
 S.lineBars=lineBars||S.lineBars||guessLineBars(text,barSec());
 const beats=guessBeats(text,seq,S.lineBars,S.bpb);let kept=0;
 (old||[]).forEach((j,i)=>{if(j!=null&&(S.barsSet||was[i].beats!==S.bpb)){beats[j]=was[i].beats;kept++}});
 S.barsSet=kept>0;S.chartAt=s.from;lenSel=null;setProg(barsText(seq.slice(s.from,s.to).map((c,i)=>({name:c.name,beats:beats[s.from+i]})),S.bpb));
 return kept;
}

/* A song without a chart gets the one with the same name, unless the singer picked "None" (then S.chart is ''). */
function findChart(){
 if(S.chart===''||songChart()||!entry())return;
 const same=s=>String(s||'').trim().toLowerCase(),name=same(entry().title),c=name&&chartList().find(c=>same(c.data.title)===name);
 if(c){S.chart=c.id;S.chartAt=0;save()}
}

/* ---------- the panel on Practice, and beside the timeline while the melody is recorded ---------- */
function renderWords(){
 findChart();
 const c=songChart(),box=$('#wordsBox'),edit=screenName()==='edit',home=$(singOpen()?'#wordsSing':edit?'#wordsRec':'#wordsHere');
 if($('#words').parentElement!==home){home.append($('#words'));$(edit?'#wordsAddRec':'#wordsAddHere').append($('#wordsAdd'));words.key=null}
 setHTML($('#wordsPick'),'<option value="">Choose a chart</option>'+chartList().map(x=>`<option value="${x.id}">${esc(x.data.title)}</option>`).join(''));$('#wordsPick').value='';
 document.body.classList.toggle('haswords',!!c);$('#words').hidden=!c;$('#wordsAdd').hidden=!!c||!chartList().length;
 if(!c){words.key=null;return}
 const d=c.data,to=chartKeyFor(d.key),key=[c.id,c.changedAt,to,S.prog,S.bpb,S.chartAt].join('/');
 if(key===words.key)return;
 words.key=key;words.now=null;
 let spot=0;
 box.innerHTML=parseChart(d.text).map(l=>lineHTML(l,d.key,to)).join('');
 box.querySelectorAll('.chart-chord').forEach(b=>b.dataset.spot=spot++);
 const {seq,links}=songLinks();
 words.links=(links||[]).map(i=>i==null?null:seq[i].spot);
 $('#wordsHint').hidden=words.links.length>0;
 box.scrollTop=0;followWords(true);
}
/* Marks the chord being played and keeps its line in view. */
function followWords(jump){
 if(!words.key||!words.links||!words.links.length)return;
 const t=T.mode&&ac&&ac.currentTime>=T.t0?playhead:T.mode?T.from:singOpen()||screenName()==='edit'?0:(trainRange().from-1)*barSec(),i=S.chords.indexOf(chordAt(t+0.02));
 let k=i;while(k>=0&&words.links[k]==null)k--;
 const spot=k<0?null:words.links[k];if(spot===words.now&&!jump)return;
 words.now=spot;
 const box=$('#wordsBox');box.querySelectorAll('.now').forEach(e=>e.classList.remove('now'));
 const b=spot==null?null:box.querySelector(`[data-spot="${spot}"]`);if(!b)return;
 b.classList.add('now');const line=b.closest('.chl');line.classList.add('now');
 const y=b.getBoundingClientRect().top-box.getBoundingClientRect().top+box.scrollTop-6;
 if(jump||Math.abs(y-box.scrollTop)>4)box.scrollTo({top:Math.max(0,y),behavior:jump?'auto':'smooth'});
}

/* ---------- linking, in step 1 of the setup ---------- */
function renderChartLink(){
 const sel=$('#sgChart'),list=chartList(),c=songChart();
 $('#chartLink').hidden=!list.length&&!c;
 setHTML(sel,'<option value="">None</option>'+list.map(x=>`<option value="${x.id}">${esc(x.data.title)}</option>`).join(''));
 sel.value=c?c.id:'';$('#sgPartBox').hidden=$('#lineFld').hidden=!c;if(!c)return;
 seg('lineBars',S.lineBars);$('#lenHint').hidden=!!S.barsSet;
 const seq=chartSequence(c.data.text,c.data.key,c.data.key);
 setHTML($('#sgPart'),'<option value="all">The whole chart</option>'+chartSections(seq).map((s,i)=>`<option value="${i}">${esc(s.name)}</option>`).join(''));
}
/* From a chart: open its song, or start one. */
async function practiceChart(id){
 const c=chartById(id);if(!c)return;
 const e=lib.songs.find(s=>s.chart===id);
 if(e){if(e.id===lib.current||await openSongById(e.id))go(e.ready?'practice':'edit');return}
 await newSong(c.data.title.slice(0,80),{source:'sing',step:'song',chart:id});
 applyChart('all');await writeNow();go('edit');
 toast('Song started from your chart, but it doesn\'t say how long each chord lasts. Check the bars in step 1, then add the melody.');
}
function linkChart(id){
 S.chart=id;S.chartAt=0;const s=entry(),c=songChart();
 if(c&&s&&!s.title){s.title=c.data.title.slice(0,80);$('#songTitle').value=s.title}
 if(c&&!S.melody&&(!S.prog.trim()||S.prog===DEF().prog))applyChart('all');
 recompute();save();
}
/* A new number of bars for each line of words starts the lengths over. */
function setLineBars(n){
 if(S.barsSet!==false&&S.chords.length&&!confirm('Work out all chord lengths again? This replaces the lengths in this song.'))return;
 const at=songLinks().seq.findIndex((c,i)=>i===S.chartAt),secs=chartSections(songLinks().seq),i=secs.findIndex(s=>s.from===at&&S.chords.length<=s.to-s.from);
 applyChart(i<0?'all':String(i),n);
}
function wireWords(){
 $('#sgChart').onchange=e=>linkChart(e.target.value);
 $('#sgUse').onclick=()=>{
  if(S.prog.trim()&&!confirm('Replace the chords of this song with the ones from the chart? Lengths you corrected are kept.'))return;
  toast(applyChart($('#sgPart').value)?'Chords filled in, with the lengths you corrected.':'Chords filled in. How many bars each one lasts is a guess, so check them below.','ok');
 };
 $('#wordsPick').onchange=e=>linkChart(e.target.value);
 $('#chPractice').onclick=()=>practiceChart(chOpen);
 chReady.then(()=>renderPanels());
}
