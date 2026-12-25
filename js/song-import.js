'use strict';
/* Song file import: pick a file, mark where bar 1 starts, and pull the lead melody out of it.
   The file is read inside the browser and never uploaded. */
const songOpt={kind:'mix',lead:'female',start:0};
let song=null,songBusy=false; // {name,url,buf,found:{bpm,key,mode}}

async function resampled(from,dur){
 const b=song.buf,len=Math.floor(Math.min(dur,b.duration-from)*SA_RATE);
 if(len<SA_RATE/2)throw new Error('there is not enough audio after bar 1');
 const oc=new OfflineAudioContext(2,len,SA_RATE),src=oc.createBufferSource();
 src.buffer=b;src.connect(oc.destination);src.start(0,from);
 const r=await oc.startRendering();
 return [r.getChannelData(0),r.getChannelData(1)];
}
function songStatus(msg,bad){const el=$('#songStatus');el.textContent=msg||'';el.className=bad?'err':'tiny muted'}
async function busy(label,fn){
 if(songBusy||!song)return;
 if(T.mode)stop();$('#songAudio').pause();
 songBusy=true;renderSource();songStatus(label+'…');
 try{await fn(p=>songStatus(`${label}… ${Math.round(p*100)}%`))}
 catch(e){console.warn(e);songStatus('That did not work: '+(e.message||e.name)+'.',true)}
 songBusy=false;renderSource();
}
async function openSong(file){
 if(!file||songBusy)return;
 if(song)URL.revokeObjectURL(song.url);
 song=null;renderSource();songStatus('Reading the file…');
 await ensureAudio();
 let buf;
 try{buf=await decodeAudio(await file.arrayBuffer())}
 catch(e){songStatus('This browser could not read that file. MP3, WAV and M4A usually work. Files bought with copy protection do not.',true);return}
 song={name:file.name,url:URL.createObjectURL(file),buf,found:null};
 songOpt.start=0;songOpt.kind=/vocal|vox|acap|lead/i.test(file.name)?'vocal':'mix';$('#songAudio').src=song.url;
 await busy('Listening for the tempo and key',async prog=>{
  const mid=Math.max(0,buf.duration/2-30);
  const an=await analyzeBacking(...await resampled(mid,60),prog);
  song.found={bpm:an.bpm,key:an.key,mode:an.mode};songStatus('');
 });
}
function useDetected(){
 const f=song&&song.found;if(!f)return;
 if(f.bpm)setBpm(f.bpm);
 if(f.mode!==S.mode||f.key!==S.key){
  // Re-read the chart as scale numbers so it lands in the new key.
  S.mode=f.mode;setKey(f.key);recompute();save();
 }
 toast(`Set to ${pcName(S.key)} ${S.mode}, ${S.bpm} BPM.`,'ok');
}
function markBar1(){if(!song)return;songOpt.start=+$('#songAudio').currentTime.toFixed(2);renderSource()}
function guessChart(){
 return busy('Listening for the chords',async prog=>{
  const bars=Math.max(1,Math.min(64,+$('#songBars').value||8)),dur=bars*barSec();
  const an=await analyzeBacking(...await resampled(songOpt.start,dur),prog);
  const degs=guessChords(an,{key:S.key,mode:S.mode,bpm:S.bpm,bpb:S.bpb,start:0,bars});
  setProg(degs.map(d=>parseChord(String(d+1)).name).join(' | '));
  songStatus(`Guessed ${degs.length} bars. Check them against your chart in step 1; wrong chords give wrong harmony notes.`);
 });
}
function findMelody(){
 return busy('Finding the melody',async prog=>{
  const dur=songDur(),{kind,lead,start}=songOpt;
  const samples=await extractMelody(...await resampled(start,dur),{kind,lead},prog),segs=segment(samples).filter(n=>n.e-n.s>=0.12); // shorter blips are slides between notes
  if(!segs.length){songStatus('No clear lead vocal found there. Check where bar 1 starts and who is singing.',true);return}
  const b=song.buf,sr=b.sampleRate,i0=Math.floor(start*sr),i1=Math.min(b.length,i0+Math.ceil(dur*sr));
  const cut=new AudioBuffer({length:i1-i0,numberOfChannels:b.numberOfChannels,sampleRate:sr});
  for(let c=0;c<b.numberOfChannels;c++)cut.copyToChannel(b.getChannelData(c).subarray(i0,i1),c);
  S.melody={samples,segs,recLead:0,bpm:S.bpm,shift:0,src:'song',kind,name:song.name};sel=null;
  setBuffer('melody',cut);S.guide='voice';passes=[];playhead=0;
  recompute();autoFit(true);if(fitMode)fitView();save();
  songStatus(`Found ${segs.length} notes. Press Play to check them against the song. Tap a wrong note on the timeline to move or delete it.`);
 });
}
function renderSource(){
 seg('source',S.source);$('#srcSing').hidden=S.source!=='sing';$('#srcSong').hidden=S.source!=='song';
 $('#songTools').hidden=!song;seg('songKind',songOpt.kind);seg('songLead',songOpt.lead);
 $('#songKindTip').textContent=songOpt.kind==='mix'?'Works best when the lead is loud and centered. Expect to fix some notes.':'The most accurate option: a track with only the lead vocal on it.';
 $('#guessBtn').hidden=$('#barsFld').hidden=songOpt.kind!=='mix';
 $('#songStart').value=songOpt.start;
 $('#chartNote').textContent=S.chords.length?`Covers ${totalBars()} bars (${fmt(songDur())}) from there, using the ${pcName(S.key)} ${S.mode} chart and ${S.bpm} BPM from step 1.`:'There is no chord chart yet, so this covers 8 bars.';
 const f=song&&song.found,same=f&&(!f.bpm||f.bpm===S.bpm)&&f.key===S.key&&f.mode===S.mode;
 $('#songFound').hidden=!f;
 if(f)$('#songFoundText').textContent=`Sounds like ${pcName(f.key)} ${f.mode}${f.bpm?`, about ${f.bpm} BPM`:''}.`+(same?' That matches step 1.':'');
 $('#useDetectedBtn').hidden=!!same;
 $$('#srcSong button,#srcSong input').forEach(b=>b.disabled=songBusy);
}
function wireSongImport(){
 $('#songFile').onchange=e=>{openSong(e.target.files[0]);e.target.value=''};
 $('#songStart').onchange=e=>{songOpt.start=Math.max(0,+e.target.value||0);renderSource()};
 $('#hearStart').onclick=()=>{const a=$('#songAudio');a.currentTime=songOpt.start;a.play()};
}
