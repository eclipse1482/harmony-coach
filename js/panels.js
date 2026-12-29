'use strict';
/* ---------- panels ---------- */
function renderPanels(){renderSong();renderMelSummary();renderSugg();renderTrain();renderSource();renderNoteBar();renderReview();renderSteps();renderMeta();$('#empty').style.display=(!S.melody&&!T.mode)?'':'none';uiTransport()}
function renderMeta(){$('#songMeta').textContent=`${pcName(S.key)} ${S.mode} · ${sayTempo()} · ${songBeats()/S.bpb} bars`}
function renderSteps(){$$('#steps button').forEach(b=>{const s=b.dataset.step;b.classList.toggle('on',s===S.step);b.classList.toggle('done',s==='song'?S.chords.length>0:s==='melody'?!!S.melody:s==='harmony'?!!S.harmony:false)});$$('.step').forEach(p=>p.classList.toggle('on',p.dataset.panel===S.step))}
function setStep(s){S.step=s;renderSteps();save();if(narrow()){backTo=0;scrollTo({top:0})}}
function seg(id,val){$$(`#${id} button`).forEach(b=>b.classList.toggle('on',b.dataset.v===String(val)))}
function renderSong(){
 $('#key').value=S.key;seg('mode',S.mode);$('#meter').value=meterName();seg('pulse',S.pulse);$('#pulseFld').hidden=beatGroup()===1;
 $('#pulse').children[0].textContent=`Big beats, ${S.bpb/3} a bar`;$('#pulse').children[1].textContent=`Every count, ${S.bpb} a bar`;
 if(document.activeElement!==$('#bpm')||!T.mode)$('#bpm').value=tempo();
 renderLengths();
}
/* One row for every chord of every bar up to the last sung note, with the notes sung over it: [{bar,first,c,notes,held}].
   A note belongs to the chord at its middle. held: a longer note from before or after that is still sounding here. */
function melodyRows(segs,chords,spb,bpb){
 const rows=[],bar=spb*bpb,end=segs.length?segs[segs.length-1].e:0,mid=n=>(n.s+n.e)/2;
 for(let b=0;b*bar<end;b++){
  const parts=chords.filter(c=>c.start*spb<(b+1)*bar-0.01&&(c.start+c.beats)*spb>b*bar+0.01);
  (parts.length?parts:[null]).forEach((c,i)=>{
   const from=i||!c?Math.max(b*bar,c?c.start*spb:0):b*bar,to=c&&i<parts.length-1?(c.start+c.beats)*spb:(b+1)*bar;
   const notes=segs.filter(n=>mid(n)>=from&&mid(n)<to),held=notes.length?null:segs.find(n=>Math.min(n.e,to)-Math.max(n.s,from)>0.15)||null;
   rows.push({bar:b+1,first:!i,c:c||chords[chords.length-1]||null,notes,held});
  });
 }
 return rows;
}
const ROLE_SAY={R:'its root, the note it is named after','3':'its 3rd','5':'its 5th','7':'its 7th','2':'its 9th','4':'its 4th, in a sus chord'};
function renderMelSummary(){
 const el=$('#melSummary');if(!S.melody){el.innerHTML='';return}
 const rows=melodyRows(S.melody.segs,S.chords,60/S.bpm,S.bpb),used=new Set(),count=S.melody.segs.length;let fit=0;
 const chip=(n,c,held)=>{const r=c?roleIn(c,n.m):null;used.add(r||'');if(r&&!held)fit++;return `<span class="nchip" ${r?`style="border-color:${roleCol(r)};color:${roleCol(r)}"`:''}>${noteName(n.m)}${held?' held':''}</span>`};
 const list=rows.map(w=>`<div class="barrow"><span class="bn">${w.first?`Bar ${w.bar}`:''}</span><span class="cn">${w.c?esc(w.c.name):''}</span><span>${w.notes.map(n=>chip(n,w.c)).join('')||(w.held?chip(w.held,w.c,true):'<span class="tiny muted">no note</span>')}</span></div>`).join('');
 const key=Object.keys(ROLE_SAY).sort((a,b)=>'R35724'.indexOf(a)-'R35724'.indexOf(b)).filter(r=>used.has(r)).map(r=>`<span><i style="background:${roleCol(r)}"></i>${ROLE_SAY[r]}</span>`).join('')+(used.has('')?'<span><i></i>not in the chord, which is fine for a passing note</span>':'');
 el.innerHTML=`<h3>Your melody, bar by bar</h3><p class="muted">These are the notes the app heard you sing, next to the chord playing at that moment. ${fit} of ${count} are notes of that chord. The colors show which one:</p><p class="notekey tiny">${key}</p>${list}`+
 `<button class="btn primary wide" style="margin-top:12px" data-go="harmony">Next: sing a harmony →</button>`;
}
function renderSugg(){
 const el=$('#suggList');seg('part',S.part);seg('guide',S.guide);seg('leadUp',S.leadUp?1:0);$('#myLow').value=S.set.myLow;$('#myHigh').value=S.set.myHigh;renderFit();
 if(!sugg.length){el.innerHTML='<div class="emptybox">Record a melody and a suggested harmony path will appear here and on the timeline.</div>';return}
 const spb=60/S.bpm,rows=[];
 sugg.forEach(n=>{const c=chordAt((n.s+n.e)/2),last=rows[rows.length-1];if(last&&last.c===c&&last.m===n.m){if(!last.mel.includes(n.mel))last.mel.push(n.mel);return}rows.push({bar:Math.floor(n.s/(spb*S.bpb))+1,c,m:n.m,role:n.role,mel:[n.mel],prev:last?last.m:null})});
 const mv={common:0,step:0,skip:0,leap:0};rows.forEach(r=>{if(r.prev!=null)mv[motion(r.m-r.prev).k]++});
 const tot=Object.values(mv).reduce((a,b)=>a+b,0);
 el.innerHTML=`<p class="tiny muted" style="margin:0 0 8px">Chosen to stay on chord notes ${S.part} the melody${sugg.shift?' as you would sing it in the lead\'s octave':''}, prefer 3rds and 6ths, and move as little as possible between chords. ${sugg.shift?`The whole line is moved ${sugg.shift<0?'down':'up'} ${Math.abs(sugg.shift)===12?'an octave':'two octaves'}${S.flip&&sugg.own?'':' to fit your range'}. `:''}${tot?`${Math.round((mv.common+mv.step)/tot*100)}% of the time it keeps the same note or moves by a step.`:''}</p>
 <p class="tiny muted" style="margin:0 0 8px"><b>In chord</b> is your note's place in the chord. <b>From melody</b> is how far you are from the lead, not counting extra octaves. <b>Move</b> is how far you go from your last note: a step is the next note over.</p>
 <table class="tbl"><tr><th>Bar</th><th>Chord</th><th>Lead</th><th>Sing</th><th>In chord</th><th>From melody</th><th>Move</th></tr>${rows.map(r=>{const m=r.prev!=null?motion(r.m-r.prev):null;return `<tr><td>${r.bar}</td><td><b>${r.c?esc(r.c.name):'—'}</b></td><td>${r.mel.map(noteName).join(' ')}</td><td><b style="color:#67e8f9">${noteName(r.m)}</b></td><td>${r.role&&r.role!=='d'?`<span class="pill" style="background:${roleCol(r.role)}33;color:${roleCol(r.role)}">${roleLabel(r.role)}</span>`:'—'}</td><td>${[...new Set(r.mel.map(x=>ivShort(r.m-x)))].join(', ')}</td><td>${m?`<span class="pill" style="background:${m.col}26;color:${m.col}">${r.m>r.prev?'↑ ':r.m<r.prev?'↓ ':''}${m.lbl}</span>`:'<span class="muted tiny">start</span>'}</td></tr>`}).join('')}</table>`;
}
function renderReview(){
 const el=$('#reviewBody');
 if(!S.harmony&&S.harmony2){const a2=analyzeTake(S.harmony2),pc=x=>x==null?'—':Math.round(x*100)+'%';el.innerHTML=`<div class="summary"><b style="color:#c4b5fd">Harmony 2 is active independently.</b> Harmony 1 has been removed. You can keep H2, compare it with the melody, or record a new H1 without affecting H2.</div><div class="stats"><div class="stat"><div class="lbl">H2 on chord tones</div><div class="v">${pc(a2.chordPct)}</div></div><div class="stat"><div class="lbl">H2 own line</div><div class="v">${pc(a2.indep)}</div></div></div><div class="btnrow"><button class="btn rec sm" data-act="recHarmony">● Record new H1</button><button class="btn sm" data-act="playH2">▶ Melody + H2</button><button class="btn sm danger" id="delHar2">Delete Harmony 2</button></div>`;return}
 if(!S.harmony||!analysis){el.innerHTML=`<div class="emptybox">Record a harmony to see how it compares with the melody and the chords.<br><button class="btn primary sm" data-go="harmony">Go to Harmony</button></div>`;return}
 const a=analysis,a2=S.harmony2?analyzeTake(S.harmony2):null,pc=x=>x==null?'—':Math.round(x*100)+'%',col=(v,good)=>v==null?'#64748b':v>=good?'#10b981':v>=good-0.2?'#f97316':'#f43f5e';
 const tun=Math.max(0,1-a.cents/50);
 const cards=[
  {l:'On chord tones',v:a.chordPct,s:pc(a.chordPct),g:0.85,d:'Time your notes belonged to the chord'},
  {l:'Your own line',v:a.indep,s:pc(a.indep),g:0.9,d:'Time off the melody, in any octave'},
  {l:'Smooth voice leading',v:a.smooth,s:pc(a.smooth),g:0.7,d:'Times you kept the same note or moved by a step'},
  {l:'Tuning',v:tun,s:'±'+Math.round(a.cents)+'¢',g:0.6,d:Math.abs(a.bias)>8?(a.bias>0?'Tends sharp':'Tends flat'):'Centered on average'}];
 el.innerHTML=`<div class="stats">${cards.map(c=>`<div class="stat"><div class="lbl">${c.l}</div><div class="v" style="color:${col(c.v,c.g)}">${c.s}</div><div class="bar"><b style="width:${c.v==null?0:Math.round(c.v*100)}%;background:${col(c.v,c.g)}"></b></div><div class="d">${c.d}</div></div>`).join('')}</div>
 <div class="chips" style="margin-bottom:12px">${Object.keys(MOT).map(k=>`<span class="pill" style="background:${MOT[k].col}22;color:${MOT[k].col}">${MOT[k].lbl}: ${a.moves[k]}</span>`).join('')}</div>
 <h3>Coaching</h3><ul class="tips">${coaching(a).map(t=>`<li class="${t.k}">${t.t}</li>`).join('')}</ul>
 ${S.harmony2?`<h3>Three-part voicing</h3><div class="stats"><div class="stat"><div class="lbl">Harmony 2 on chord tones</div><div class="v" style="color:${col(a2.chordPct,.85)}">${pc(a2.chordPct)}</div></div><div class="stat"><div class="lbl">Harmony 2 own line</div><div class="v" style="color:${col(a2.indep,.9)}">${pc(a2.indep)}</div></div></div><div class="summary"><b>Melody</b> (white), <b style="color:#fbbf24">Harmony 1</b>, and <b style="color:#c4b5fd">Harmony 2</b> are overlaid on the timeline. Use the layer chips to isolate each voice. Check that Harmony 1 and Harmony 2 do not spend long stretches on the same note, and that each voice remains on chord tones.</div>`:''}<h3>Note by note · Harmony 1</h3>
 <table class="tbl"><tr><th>Bar</th><th>Chord</th><th>Mel.</th><th>You</th><th>In chord</th><th>vs melody</th><th>Move</th></tr>${a.rows.map(r=>`<tr><td>${r.bar}</td><td><b>${r.c?esc(r.c.name):'—'}</b></td><td>${r.mel?noteName(r.mel.m):'—'}</td><td><b style="color:#fbbf24">${noteName(r.h.m)}</b>${r.sg&&r.sg.m===r.h.m?' <span title="Matches suggestion" style="color:#67e8f9">✓</span>':''}</td><td>${r.role?`<span class="pill" style="background:${roleCol(r.role)}33;color:${roleCol(r.role)}">${roleLabel(r.role)}</span>`:r.c?'<span class="pill" style="background:#f43f5e26;color:#fda4af">✗ clash</span>':'—'}</td><td>${r.iv?`<span class="pill" style="background:${IVCOL[r.iv.cls]}26;color:${IVCOL[r.iv.cls]}">${r.d===0?'on melody':r.iv.n}</span>`:'—'}</td><td>${r.mv?`<span class="pill" style="background:${r.mv.col}22;color:${r.mv.col}">${r.dm>0?'↑':r.dm<0?'↓':'='} ${r.mv.lbl}</span>`:''}</td></tr>`).join('')}</table>
 <div class="btnrow" style="margin-top:14px"><button class="btn rec sm" data-act="recHarmony">● Record Harmony 1</button><button class="btn sm" data-act="recHarmony2">${S.harmony2?'● Re-record Harmony 2':'＋ Add Harmony 2'}</button>${S.harmony?'<button class="btn sm" data-act="playH1">▶ Melody + H1</button>':''}${S.harmony2?'<button class="btn sm" data-act="playH2">▶ Melody + H2</button>':''}${S.harmony&&S.harmony2?'<button class="btn sm primary" data-act="playBoth">▶ All 3 voices</button>':''}<button class="btn sm danger" id="delHar">Delete Harmony 1</button>${S.harmony2?'<button class="btn sm danger" id="delHar2">Delete Harmony 2</button>':''}</div>`;
}
function renderLayers(){
 const L=[['tones','Chord tones','linear-gradient(90deg,#3b82f6,#ec4899,#10b981)'],['melody','Melody','#f1f5f9'],['t3u','3rd ↑','#ec4899'],['t3d','3rd ↓','#ec4899'],['t5u','5th ↑','#10b981'],['t5d','5th ↓','#10b981'],['sugg','Suggested','#22d3ee'],['harm','Harmony 1','#fbbf24'],['harm2','Harmony 2','#a78bfa'],['vl','Voice leading','#f97316'],['raw','Raw pitch','#94a3b8']];
 $('#layers').innerHTML='<span class="ttl">Show</span>'+L.map(([k,n,c])=>`<button class="lchip ${S.layers[k]?'on':''}" data-layer="${k}"><i style="background:${c}"></i>${n}</button>`).join('');
 $('#tgtChips').innerHTML=Object.keys(TGT).map(k=>`<button class="lchip ${S.layers[k]?'on':''}" data-layer="${k}"><i style="background:${k[1]==='3'?'#ec4899':'#10b981'}"></i>${TGT[k].name}</button>`).join('')+`<button class="lchip ${S.layers.sugg?'on':''}" data-layer="sugg"><i style="background:#22d3ee"></i>Suggested path</button>`;
}
/* On phones and upright tablets the step panel sits above the timeline. While something plays, show the timeline instead. */
const narrow=()=>matchMedia('(max-width:1020px)').matches;
let wasRunning=false,backTo=0;
function followRun(){
 const run=!!T.mode;$('#trLive').hidden=T.mode!=='train'||!passes.length;
 if(run===wasRunning)return;
 wasRunning=run;document.body.classList.toggle('running',run);
 if(narrow()){if(run){backTo=scrollY;$('.stage').scrollIntoView({block:'start'})}else scrollTo({top:backTo})}
}
function uiTransport(){
 followRun();
 const recOn=T.mode==='rec',playOn=T.mode&&!recOn;
 const recLbl=(S.step==='harmony'||S.step==='review')&&S.melody?'harmony':'melody';
 const tr=$('#tRec');tr.textContent=recOn?'■ Stop recording':`● Record ${recLbl}`;tr.classList.toggle('live',recOn);
 $('#tPlay').textContent=playOn?'■ Stop':'▶ Play';
 $$('[data-act="recMelody"],[data-act="recHarmony"],[data-act="recHarmony2"]').forEach(b=>{b.textContent=recOn?'■ Stop recording':b.dataset.act==='recMelody'?(S.melody?'● Re-record melody':'● Record melody'):b.dataset.act==='recHarmony2'?(S.harmony2?'● Re-record Harmony 2':'＋ Add / record Harmony 2'):(b.closest('#reviewBody')?'● Record Harmony 1 again':'● Record Harmony 1');b.classList.toggle('live',recOn)});
 $$('[data-act="recHarmony"],[data-act="recHarmony2"],[data-act="train"]').forEach(b=>b.disabled=!S.melody&&!recOn);
 $$('[data-act="train"]').forEach(b=>b.textContent=T.mode==='train'?'■ Stop':'▶ Start practicing');
 $$('[data-act="practice"]').forEach(b=>b.textContent=T.mode==='practice'?'■ Stop practice':'🎧 Practice live (no recording)');
 $$('[data-act="hearSugg"]').forEach(b=>{b.textContent=T.mode==='play'&&T.sugg?'■ Stop':'▶ Hear the suggested harmony';b.disabled=!sugg.length});
 $$('[data-hear]').forEach(b=>{const k=b.dataset.hear,on=!!(k==='line'?S.line:hears(k));b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
 $('#empty').style.display=(!S.melody&&!T.mode)?'':'none';
}
