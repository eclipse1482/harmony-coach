'use strict';
/* ---------- analysis ---------- */
function nearestChordTones(c,m,n=2){
 const r=Math.round(m),out=[];
 for(let d=0;d<=7&&out.length<n;d++){for(const p of d?[r-d,r+d]:[r]){if(roleIn(c,p)&&out.length<n)out.push(p)}}
 return out;
}
function analyze(){
 const H=(S.harmony&&S.harmony.segs||[]).filter(h=>h.e-h.s>=0.12),M=S.melody&&S.melody.segs||[];
 if(!H.length)return null;
 const spb=60/S.bpm;let tot=0,inC=0,withMel=0,drift=0,cA=0,cS=0,onS=0;
 const moves={common:0,step:0,skip:0,leap:0};
 const rows=H.map((h,i)=>{
  const dur=h.e-h.s,c=chordAt((h.s+h.e)/2),mel=overlapSeg(M,h),role=c?roleIn(c,h.m):null,d=mel?h.m-mel.m:null,sg=overlapSeg(sugg,h);
  tot+=dur;if(role)inC+=dur;if(mel){withMel+=dur;if(sameNote(d,0))drift+=dur}cA+=Math.abs(h.c)*dur;cS+=h.c*dur;if(sg&&sg.m===h.m)onS+=dur;
  let mv=null,dm=null;if(i>0&&h.s-H[i-1].e<1.2){dm=h.m-H[i-1].m;mv=motion(dm);moves[mv.k]++}
  return {h,bar:Math.floor(h.s/(spb*S.bpb))+1,c,mel,role,d,iv:d!=null?ivName(d):null,mv,dm,sg,prev:i>0?H[i-1]:null,dur};
 });
 const nm=moves.common+moves.step+moves.skip+moves.leap;
 return {rows,chordPct:inC/tot,indep:withMel?1-drift/withMel:null,cents:cA/tot,bias:cS/tot,smooth:nm?(moves.common+moves.step)/nm:null,moves,sugPct:sugg.length?onS/tot:null};
}
function analyzeTake(take){
 const keep=S.harmony;S.harmony=take;const a=analyze();S.harmony=keep;return a;
}
function coaching(a){
 const tips=[];
 const nc=a.rows.filter(r=>r.c&&!r.role&&r.dur>=0.25).slice(0,3);
 nc.forEach(r=>tips.push({k:'bad',t:`Bar ${r.bar} (${esc(r.c.name)}): <b>${noteName(r.h.m)}</b> isn't in the chord. Nearest chord tones: <b>${nearestChordTones(r.c,r.h.m).map(noteName).join(' or ')}</b>.`}));
 const dr=a.rows.filter(r=>r.mel&&sameNote(r.d,0)&&r.dur>=0.2),oct=dr.filter(r=>r.d!==0).length*2>dr.length;
 if(dr.length)tips.push({k:'warn',t:`You sang the melody${oct?' in another octave':' note'} in bar${dr.length>1?'s':''} ${[...new Set(dr.map(r=>r.bar))].join(', ')}. That's the classic "pulled to the melody" moment. ${oct?'It sounds like a second part, but it is the same note, so it adds no harmony. ':''}Loop those bars in <b>Hold your line</b> at a slower speed.`});
 const lp=a.rows.filter(r=>r.mv&&r.mv.k==='leap').slice(0,2);
 lp.forEach(r=>{const alt=r.c?nearestChordTones(r.c,r.prev.m,1)[0]:null;tips.push({k:'warn',t:`Bar ${r.bar}: you leapt ${noteName(r.prev.m)} → ${noteName(r.h.m)}.${alt!=null&&alt!==r.h.m?` A smoother choice was <b>${noteName(alt)}</b> (${roleLabel(roleIn(r.c,alt))} of ${esc(r.c.name)}), which is closer to your previous note.`:''}`})});
 if(a.cents>22)tips.push({k:'warn',t:`Average tuning is ±${Math.round(a.cents)} cents${Math.abs(a.bias)>8?`, leaning <b>${a.bias>0?'sharp':'flat'}</b>`:''}. Sustain each note on a clear vowel and listen for the "lock" with the chord.`});
 if(a.chordPct>=0.85&&(a.indep==null||a.indep>=0.9))tips.unshift({k:'good',t:'Strong take. You stayed on chord tones and kept your own line.'});
 if(a.smooth!=null&&a.smooth>=0.75)tips.push({k:'good',t:`Smooth line: ${Math.round(a.smooth*100)}% of the time you kept the same note or moved by a step.`});
 if(a.sugPct!=null&&a.sugPct>=0.6)tips.push({k:'good',t:`You matched the suggested path ${Math.round(a.sugPct*100)}% of the time.`});
 if(a.indep!=null&&a.indep<0.5)tips.unshift({k:'bad',t:`You were on the melody ${Math.round((1-a.indep)*100)}% of the time. Learn the suggested line by itself first (step 1 of Hold your line), then add the lead back quietly.`});
 if(!tips.length)tips.push({k:'',t:'Solid start. Compare your amber line with the dashed cyan suggestion on the timeline.'});
 return tips;
}
