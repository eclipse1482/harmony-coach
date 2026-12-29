'use strict';
/* ---------- loop ---------- */
let frame=0,lastChordKey='';
function tick(){
 requestAnimationFrame(tick);
 const now=ac?ac.currentTime:0;
 if(analyser){
  analyser.getFloatTimeDomainData(tbuf);const r=detect(tbuf,ac.sampleRate);live.db=r.db;
  let m=null;if(r.hz>60&&r.hz<1100)m=69+12*Math.log2(r.hz/440);
  hist.push(m);if(hist.length>3)hist.shift();const v=hist.filter(x=>x!=null);
  live.raw=(m!=null&&v.length>=2)?median(v):null;
  const lag=0.35; // a sound still rings a moment after it ends, longer through a speaker
  // A click through a speaker can spoil the pitch for a moment, so a sudden change during one is not shown.
  const clicked=live.m!=null&&live.raw!=null&&Math.abs(live.raw-live.m)>0.7&&clicks.some(t=>now>=t&&now<t+0.2);
  live.m=voice.push(now,clicked?null:bleed.push(now,live.raw,r.db,sounding.filter(n=>n.s<=now&&now<=n.e+lag).map(n=>n.m)));
 }
 if(T.mode){
  playhead=Math.max(T.from,songPos(now));
  if(rec&&now>=T.t0){const t=songPos(now-S.set.offsetMs/1000);if(t>=T.from){rec.samples.push({t:+t.toFixed(3),m:live.raw==null?null:+live.raw.toFixed(2)});(rec.shown=rec.shown||[]).push({t,m:live.m})}}
  const cd=$('#countdown');
  if(now<T.t0&&T.ci){$('#cdNum').textContent=countNow();$('#cdLabel').textContent=T.mode==='rec'?'Recording in':'Get ready';cd.classList.add('on')}else cd.classList.remove('on');
  if(now-T.t0>(T.to-T.from)/T.rate+0.25){playhead=T.to;if(T.mode==='train')nextPass();else stop()}
  if(follow){const w=(VW-AX)/view.pps,x=playhead-view.start;if(x>w*0.7||x<0)view.start=clampView(playhead-w*0.3)}
 }
 draw();
 if(++frame%4===0)readout();
}
/* The count of the bar during a count-in. */
function countNow(){const spb=60/S.bpm/T.rate,all=Math.round(T.ci/spb);return Math.max(0,all-Math.ceil((T.t0-ac.currentTime)/spb-1e-3)+startBeat())%S.bpb+1}
function setHTML(el,h){if(el._h!==h){el.innerHTML=h;el._h=h}}
function readout(){
 const lv=live.m;
 setHTML($('#roNote'),lv!=null?noteName(lv):'—');
 const cents=lv!=null?Math.round((lv-Math.round(lv))*100):0,nd=$('#roNeedle');
 nd.style.opacity=lv!=null?1:0;nd.style.left=(50+cents*0.9)+'%';
 setHTML($('#roCents'),lv!=null?`${cents>0?'+':''}${cents}¢ · ${Math.abs(cents)<=12?'<span style="color:#6ee7b7">in tune</span>':cents>0?'sharp':'flat'}`:'&nbsp;');
 const c=chordAt(Math.min(playhead,songDur()-0.001));
 const ck=c?c.name+c.start:'';
 if(ck!==lastChordKey){lastChordKey=ck;setHTML($('#roChord'),c?`${esc(c.name)}<small>${esc(c.num)}</small>`:'—');setHTML($('#roTones'),c?c.tones.map(t=>`<span class="tchip" style="color:${roleCol(t.role)}">${pcName(t.pc)} ${t.role}</span>`).join(''):'')}
 const lr=lv!=null?Math.round(lv):null;
 if(lr!=null&&c){const r=roleIn(c,lr);
  if(r){setHTML($('#roRole'),`<span style="color:${roleCol(r)}">${roleLabel(r)} of ${esc(c.name)}</span>`);setHTML($('#roRoleHint'),'✓ chord tone')}
  else{setHTML($('#roRole'),`<span style="color:#fda4af">Not in ${esc(c.name)}</span>`);setHTML($('#roRoleHint'),'Nearest: '+nearestChordTones(c,lv).map(p=>`${noteName(p)} ${p>lr?'↑':'↓'}`).join(' · '))}
 }else{setHTML($('#roRole'),'—');setHTML($('#roRoleHint'),c?'Sing to see your role':'&nbsp;')}
 const mel=S.melody?segAt(S.melody.segs,playhead):null;
 if(lr!=null&&mel){const d=lr-mel.m,iv=ivName(d);
  const onMel=sameNote(d,0);
  setHTML($('#roVs'),onMel?`<span style="color:#fda4af">On melody</span>`:`<span style="color:${IVCOL[iv.cls]}">${iv.n}</span>`);
  setHTML($('#roVsHint'),(onMel&&d!==0?`An octave ${d<0?'below':'above'} ${noteName(mel.m)}`:'Melody: '+noteName(mel.m))+(onMel?' · move to your own note':''));
 }else{setHTML($('#roVs'),'—');setHTML($('#roVsHint'),S.melody?(mel?'Melody: '+noteName(mel.m):'Melody resting'):'Record a melody first')}
 const sg=segAt(sugg,playhead);
 if(sg){setHTML($('#roTarget'),`<span style="color:#67e8f9">${noteName(sg.m)}</span>${sg.role&&sg.role!=='d'?`<small>${roleLabel(sg.role)}</small>`:''}`);
  setHTML($('#roTargetHint'),lr==null?'Sing to compare':lr===sg.m?'<span style="color:#6ee7b7">✓ On target</span>':sameNote(lr,sg.m)?'<span style="color:#6ee7b7">✓ Right note, other octave</span>':(lr<sg.m?'↑ up ':'↓ down ')+Math.abs(sg.m-lr)+' semitone'+(Math.abs(sg.m-lr)>1?'s':''));
 }else{setHTML($('#roTarget'),'—');setHTML($('#roTargetHint'),sugg.length?'No melody note here':'Appears after melody')}
 const pct=v=>Math.max(0,Math.min(100,(v+80)/70*100));
 $('#lvl').style.width=(analyser?pct(live.db):0)+'%';$('#gateMark').style.left=pct(S.set.gate)+'%';
 const srcName=stream?(stream.getAudioTracks()[0]?.label||'Microphone'):'';
 setHTML($('#lvlHint'),!analyser?'Mic off':live.db<S.set.gate?(T.mode==='rec'?'<span style="color:#fdba74">Too quiet: sing up</span>':'Waiting for voice'):'<span style="color:#6ee7b7">Hearing you</span>');
 const spb=60/S.bpm,beat=Math.floor(playhead/spb+1e-6);
 setHTML($('#tTime'),`Bar ${Math.floor(beat/S.bpb)+1} · beat ${beat%S.bpb+1} &nbsp; ${fmt(playhead)} / ${fmt(songDur())}`);
}
const fmt=t=>{t=Math.max(0,t);return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')};
