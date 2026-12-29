'use strict';
/* Time signatures. S.bpb is how many counts a bar has, S.den the note that gets the count (4 or 8), and S.bpm how many counts
   there are a minute. In 6/8, 9/8 and 12/8 the counts come in groups of three, and the tempo people write down is usually that of
   the group ("two in a bar"). S.pulse says what the tempo on screen counts: 'big' for groups, 'small' for every eighth note. */
const METERS=['2/4','3/4','4/4','5/4','6/4','6/8','9/8','12/8'];
const meterName=(st=S)=>`${st.bpb}/${st.den||4}`;
const beatGroup=(st=S)=>st.den===8&&st.bpb%3===0?3:1;
const tempoUnit=(st=S)=>beatGroup(st)===3&&st.pulse!=='small'?3:1;
/* The tempo as the singer sees it. */
const tempo=(st=S)=>+(st.bpm/tempoUnit(st)).toFixed(2);
const tempoLimits=(st=S)=>tempoUnit(st)===3?[20,200]:st.den===8?[40,500]:[40,240];
/* The next half step up (1) or down (-1), so 73.3 goes to 73.5 or 73. */
const nextTempo=dir=>dir>0?Math.floor(tempo()*2+1)/2:Math.ceil(tempo()*2-1)/2;
const sayTempo=()=>`${meterName()} · ${tempo()} BPM`;
/* The beat to feel and to count ahead in: a group of three, unless the eighth notes are slow enough to count one by one. */
const feltCounts=()=>beatGroup()===3&&S.bpm>=150?3:1;
/* Songs from before there were time signatures. Six in a bar counted every eighth note, and still does. */
function addMeter(st){
 if(st.bpb&&!st.den){st.den=st.bpb===6?8:4;st.pulse=st.bpb===6?'small':'big'}
 return st;
}
/* Time signature and tempo, when a chart names them near its top: {meter,bpm}. */
function readMeter(text){
 const out={meter:null,bpm:null};
 for(const l of String(text).split('\n').filter(l=>l.trim()).slice(0,12)){
  const m=l.match(/(?:^|[^\d\/])(\d{1,2}\/[48])(?![\d\/])/),named=/\b(?:time|tempo|bpm|key)\b/i.test(l);
  if(!out.meter&&m&&METERS.includes(m[1])&&(named||l.trim()===m[1]))out.meter=m[1];
  const b=l.match(/\b(?:tempo|bpm)\b\s*[:=–-]?\s*(\d{2,3}(?:[.,]\d{1,2})?)(?![\d\/])/i)||l.match(/(?:^|[^\d\/.,])(\d{2,3}(?:[.,]\d{1,2})?)\s*bpm\b/i),v=b&&+b[1].replace(',','.');
  if(!out.bpm&&v>=30&&v<=300)out.bpm=v;
 }
 return out;
}
