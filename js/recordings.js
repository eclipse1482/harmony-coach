'use strict';
/* Every recording of one song in one place: tick the ones to hear together, look at their notes over each other,
   record again or delete. Only recordings in one key, at one tempo and of one part of the song fit together. */
const recs={key:null,on:null,at:0,play:null,hit:[],scale:1,pick:null};
const TAKE_NAMES={melody:'Melody',harmony:'My harmony',harmony2:'Harmony 2'},TAKE_CALLED={melody:'the melody',harmony:'your harmony',harmony2:'harmony 2'},TAKE_COLORS={melody:'#f43f5e',harmony:'#fbbf24',harmony2:'#a78bfa'};
/* The takes that belong to a key, whether the song is in that key now or not. */
const takesIn=(st,k)=>k===st.key?Object.fromEntries(TAKES.map(w=>[w,isOwn(st[w])?st[w]:null])):{...(st.keys||{})[k]};
/* Which side of the melody a harmony was really sung on. */
function sungSide(take,mel){
 let up=0,down=0;
 for(const n of take.segs||[]){const m=mel&&overlapSeg(mel.segs,n);if(!m)continue;const d=n.m-m.m;if(d>0)up+=n.e-n.s;else if(d<0)down+=n.e-n.s}
 const all=up+down;return !all?'':up>=all*0.7?'above the melody':down>=all*0.7?'below the melody':'above and below the melody';
}
/* Why two takes can't be heard together, or ''. Takes from before the part was kept are given the benefit of the doubt. */
function clash(a,b){
 if(a.bpm&&b.bpm&&a.bpm!==b.bpm)return 'at another tempo';
 return a.of&&b.of&&a.of!==b.of?'of another part of the song':'';
}
/* How much of the held singing was in tune with the note it was on. */
function inTune(take){
 let good=0,all=0;
 for(const n of take.segs||[])for(const x of take.samples||[])if(x.m!=null&&x.t>n.s+0.12&&x.t<n.e-0.05){all++;if(Math.abs(x.m-n.m)<=0.3)good++}
 return all<20?null:good/all;
}
const takeEnd=t=>t.segs&&t.segs.length?t.segs[t.segs.length-1].e:0;
const sayLength=s=>{s=Math.round(s);return s<60?`${s} seconds`:`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`};
function aboutTake(t,w,mel){
 const at=t.at?new Date(t.at):null;
 return [w!=='melody'&&sungSide(t,mel),t.src==='song'&&'from a song file',t.moved!=null&&`moved from ${keyLabel(t.moved)} and changed by hand`,sayLength(takeEnd(t)),
  at&&at.toLocaleDateString(undefined,{month:'short',day:'numeric',...(at.getFullYear()===new Date().getFullYear()?{}:{year:'numeric'})})+', '+at.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}),
  !t.audio&&'notes only, no sound kept',t.gaps>1&&`the sound cut out ${t.gaps} times`].filter(Boolean).join(' · ');
}
/* How close a take came. The line is only known for the key and part the song is set to now. */
function howClose(t,w,k,mel){
 if(t.src==='song')return '';
 const pct=x=>Math.round(x*100)+'%',out=[],tune=inTune(t);
 if(w!=='melody'&&k===S.key&&S.melody&&sugg.length&&sungSide(t,mel)===sungSide({segs:sugg},S.melody)){
  const p=scorePass(t.samples||[],sugg,S.melody.segs,0,songEnd());
  if(p.on+p.pulled+p.other)out.push(`<b>${pct(p.on)}</b> on your line`,`<b>${pct(p.pulled)}</b> on the melody`);
 }
 if(tune!=null)out.push(`<b>${pct(tune)}</b> in tune`);
 return out.join(' · ');
}
/* Takes a recording away. If the song is in that key, the notes from another key stand in, as they do in any key without a recording. */
function deleteTake(st,k,w){
 if(k===st.key)st[w]=null;
 else{const set=st.keys[k];if(set){delete set[w];if(!TAKES.some(x=>set[x]))delete st.keys[k]}}
 if(st[w]&&isOwn(st[w]))return;
 const from=sourceFor(st,w,st.key);st[w]=from?moveTake(from,st.key):null;
}
/* Ticks everything in a key that fits together, the melody first. */
function tickKey(k){
 const set=takesIn(S,k);recs.key=k;recs.on=new Set();recs.pick=null;
 for(const w of TAKES)if(set[w]&&ticked().every(x=>!clash(x.t,set[w])))recs.on.add(w);
}
const ticked=()=>{const set=takesIn(S,recs.key);return TAKES.filter(w=>recs.on.has(w)&&set[w]).map(w=>({w,t:set[w]}))};
const recsEnd=()=>Math.max(1,...ticked().map(x=>takeEnd(x.t)));
function renderRecs(){
 const e=entry();if(!e)return;
 $('#rcTitle').textContent=e.title||'Untitled song';
 const keys=recordedKeys(S).map(r=>r.key),any=keys.length>0;
 if(any&&(!recs.on||!keys.includes(recs.key)||!ticked().length))tickKey(keys.includes(S.key)?S.key:keys[0]);
 if(!keys.includes(S.key))keys.push(S.key);
 keys.sort((a,b)=>(b===S.key)-(a===S.key)||a-b);
 $('#rcListen').hidden=!any;
 setHTML($('#rcList'),keys.map(k=>{
  const set=takesIn(S,k),here=k===S.key;
  const rows=TAKES.map(w=>{
   const t=set[w],id=`${k}:${w}`;
   if(!t)return here&&(w==='melody'||S.melody&&(w==='harmony'||S.harmony))?`<div class="rcrow"><div class="info"><b>${TAKE_NAMES[w]}</b><div class="tiny muted">Not recorded in ${keyLabel(k)} yet</div></div><button class="btn sm" data-rcrec="${id}">● Record</button></div>`:'';
   const name=`${TAKE_CALLED[w]} in ${keyLabel(k)}`,on=k===recs.key&&recs.on.has(w),why=k===recs.key&&!on?ticked().map(x=>clash(x.t,t)).find(Boolean):'',close=howClose(t,w,k,set.melody);
   return `<div class="rcrow"><label class="info rctick"><input type="checkbox" data-rcon="${id}"${on?' checked':''}${why?' disabled':''} aria-label="Hear ${name}"><span><b><i style="background:${TAKE_COLORS[w]}"></i>${TAKE_NAMES[w]}</b><span class="tiny muted">${aboutTake(t,w,set.melody)}${why?`<br>Can't play with the others, because it is ${why}`:''}</span>${close?`<span class="tiny">${close}</span>`:''}</span></label>
    <div class="rcbtns"><button class="btn sm" data-rcrec="${id}" aria-label="Record ${name} again">● Again</button><button class="btn sm danger" data-rcdel="${id}" aria-label="Delete ${name}">✕</button></div>${on?`<label class="rcvol"><span class="tiny muted">Volume</span><input type="range" min="0" max="150" step="5" value="${Math.round((t.vol??1)*100)}" data-rcvol="${id}" aria-label="Volume of the ${name}"></label>${t.src==='song'||!t.audio?'':`<div class="rcvol"><span class="tiny muted">Timing</span><button class="btn sm" data-rcmove="${id}" data-by="0.01" aria-label="${name} earlier">◀ Earlier</button><button class="btn sm" data-rcmove="${id}" data-by="-0.01" aria-label="${name} later">Later ▶</button><span class="tiny muted">${t.nudge?`${Math.abs(t.nudge)} ms ${t.nudge>0?'earlier':'later'}`:t.late!=null?'lined up':'as it came in'}</span></div>`}`:''}</div>`;
  }).join('');
  return `<section class="card"><div class="rchead"><h2>Key of ${keyLabel(k)}</h2>${here?'<span class="pill">The song is in this key</span>':`<button class="btn sm" data-key="${k}">Switch to ${keyLabel(k)}</button>`}</div>${rows}</section>`;
 }).join(''));
 renderRecPlay();
}
function renderRecPlay(){
 if(!recs.on)return;
 const n=ticked().length;
 $('#rcPlay').textContent=recs.play?'❚❚ Pause':n>1?`▶ Play ${n} together`:'▶ Play';$('#rcPlay').disabled=!n;
 $('#rcWhat').textContent=n?`${ticked().map(x=>TAKE_NAMES[x.w]).join(' + ')} in ${keyLabel(recs.key)}`:'Tick a recording below to hear it.';
}
const recsNow=()=>{const p=recs.play;return p&&p.t0?Math.max(p.from,Math.min(recsEnd(),p.from+ac.currentTime-p.t0)):recs.at};
function stopRecs(){
 const p=recs.play;if(!p)return;
 recs.at=recsNow();if(recs.at>=recsEnd()-0.05)recs.at=0;
 recs.play=null;clearTimeout(p.timer);scheduled.forEach(n=>{try{n.stop(0)}catch(e){}});scheduled=[];sounding=[];renderRecPlay();
}
/* The sound of a take from storage, or null when this device doesn't have it. */
const takeSounds=new WeakMap();
async function takeSound(t){
 if(takeSounds.has(t))return takeSounds.get(t);
 const f=t.audio&&await get(fileKey(t.audio)).catch(()=>null);if(!f)return null;
 const b=await decodeAudio(f.bytes.slice(0)).catch(()=>null);if(b)takeSounds.set(t,b);return b;
}
async function playRecs(){
 stopRecs();if(T.mode)stop();lnStop();
 const list=ticked();if(!list.length)return;
 const p=recs.play={from:recs.at,gains:{}};renderRecPlay();
 closeMic();await ensureAudio();
 const sounds=await Promise.all(list.map(x=>takeSound(x.t)));if(recs.play!==p)return;
 const t0=p.t0=ac.currentTime+0.1,from=p.from,end=recsEnd();
 list.forEach(({w,t},i)=>{
  const g=p.gains[w]=ac.createGain(),b=sounds[i];g.gain.value=t.vol??1;g.connect(master);
  if(!b){t.segs.forEach(n=>{const s=Math.max(n.s,from);if(n.e>s)tone(n.m,t0+s-from,n.e-s,0.12,'triangle',g)});return}
  const src=ac.createBufferSource(),level=ac.createGain(),off=from+(t.recLead||0),wait=Math.max(0,-off),len=end+1-from-wait;
  level.gain.value=playGain(b,t)*(list.length>1?0.75:1);src.buffer=b;src.connect(level);level.connect(g);
  if(off+wait<b.duration&&len>0){src.start(t0+wait,off+wait,len);track(src)}
 });
 if(list.some((x,i)=>x.t.audio&&!sounds[i]))toast("The sound isn't on this device yet, so you hear the notes instead.",'warn');
 p.timer=setTimeout(()=>{if(recs.play===p){stopRecs();recs.at=0}},(end-from+1)*1000);
}
function moveRecs(t){if(recs.play)stopRecs();recs.at=Math.max(0,Math.min(recsEnd()-0.1,t));recs.pick=null}

/* The notes of the ticked takes over each other, sliding past a fixed line. */
function drawRecs(){
 const el=$('#rcLane'),W=el.clientWidth,H=el.clientHeight;if(!W||!H||!recs.on)return;
 const d=Math.min(devicePixelRatio||1,3),cw=Math.round(W*d),ch=Math.round(H*d);if(el.width!==cw||el.height!==ch){el.width=cw;el.height=ch}
 const x=el.getContext('2d');x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,W,H);
 const list=ticked(),now=recsNow(),end=recsEnd(),spb=60/S.bpm,here=recs.key===S.key,TOP=18,nowX=Math.round(W*0.27),px=Math.min(W/10.5,64)/(spb*feltCounts());
 const line=here&&list.some(y=>y.w!=='melody')?sugg:[],all=[...list.flatMap(y=>y.t.segs),...line].map(n=>n.m);
 let lo=all.length?Math.min(...all)-2:55,hi=all.length?Math.max(...all)+2:67;while(hi-lo<12){lo--;hi++}
 const X=t=>nowX+(t-now)*px,Y=m=>TOP+(hi-m)/(hi-lo)*(H-TOP-10),h=Math.max(8,Math.min(18,(H-TOP-10)/(hi-lo)*1.3)),seen=n=>X(n.e)>0&&X(n.s)<W;
 recs.scale=px;recs.hit=[];x.textBaseline='middle';
 for(let b=Math.max(0,Math.ceil((now-nowX/px)/spb));b*spb<=Math.min(end+spb,now+(W-nowX)/px);b++){x.fillStyle=b%S.bpb===0?'#ffffff2e':b%beatGroup()?'#ffffff08':'#ffffff10';x.fillRect(Math.round(X(b*spb)),TOP,1,H-TOP)}
 x.font='700 11px system-ui';x.fillStyle='#a9bad6';let free=-1;
 for(const c of S.chords){const cx=X(c.start*spb)+3;if(cx>W||cx<free||cx<-30)continue;const name=here?c.name:transposeText(c.name,mod(recs.key-S.key+5,12)-5);x.fillText(name,cx,9);free=cx+x.measureText(name).width+6}
 const bar=(n,m)=>{const a=X(n.s);x.beginPath();x.roundRect(a,Y(m)-h/2,Math.max(4,X(n.e)-a-1),h,Math.min(5,h/2));return a};
 x.setLineDash([4,3]);x.strokeStyle='#22d3eeaa';x.lineWidth=1.5;for(const n of line)if(seen(n)){bar(n,n.m);x.stroke()}x.setLineDash([]);
 const names=[];x.font='800 11px system-ui';
 for(const {w,t} of list){
  for(const n of t.segs)if(seen(n)){
   const on=now>=n.s&&now<=n.e&&recs.play,a=bar(n,n.m);x.fillStyle=TAKE_COLORS[w]+(on||recs.pick===n?'':'99');x.fill();if(recs.pick===n){x.strokeStyle='#fff';x.lineWidth=2;x.stroke()}
   recs.hit.push({n,a,w:X(n.e)-a,y:Y(n.m)});
   const s=noteLabel(n.m);if(h>=12&&X(n.e)-a>x.measureText(s).width+8)names.push([s,a+4,Y(n.m)+0.5,x.measureText(s).width])
  }
  // the voice itself, so that sliding and wobbling show
  x.strokeStyle='#ffffffb0';x.lineWidth=1.3;x.beginPath();let was=null;
  if(t.src!=='song')for(const s of t.samples||[]){const sx=X(s.t);if(sx<-5)continue;if(sx>W+5)break;const ok=s.m!=null&&s.m>lo&&s.m<hi;if(ok){if(was!=null&&Math.abs(s.m-was)<1.2)x.lineTo(sx,Y(s.m));else x.moveTo(sx,Y(s.m))}was=ok?s.m:null}
  x.stroke();
 }
 for(const [s,a,y,w] of names){x.fillStyle='#08111fcc';x.beginPath();x.roundRect(a-3,y-7,w+6,14,4);x.fill();x.fillStyle='#fff';x.fillText(s,a,y)}
 x.fillStyle='#ffffffcc';x.fillRect(nowX-1,TOP,2,H-TOP);
 const pos=$('#rcPos'),v=Math.round(now/end*1000);if(+pos.value!==v)pos.value=v;pos.style.setProperty('--done',v/10+'%');
 setHTML($('#rcTime'),`Bar ${Math.floor(now/barSec()+1e-3)+1}`);$('#rcHome').disabled=now<=0.01;
}
const drawBeforeRecs=draw;
draw=function(){drawBeforeRecs();if(screenName()==='recordings')drawRecs()};

function recordAgain(k,w){stopRecs();if(k!==S.key)setKey(k);openSing(w)}
/* Whether another key still has this take once the one in key k is gone. */
const elsewhere=(k,w)=>recordedKeys(S).some(r=>r.key!==k&&r.takes.includes(w));
function removeTake(k,w){
 const mel=w==='melody'&&(S.harmony||S.harmony2)&&!elsewhere(k,w)?' Your harmony recordings stay, but the Harmony tab needs a melody.':'';
 if(!confirm(`Delete ${TAKE_CALLED[w]} recorded in ${keyLabel(k)}? This can't be undone.${mel}`))return;
 stopRecs();if(T.mode)stop();sel=null;
 const was=S[w];deleteTake(S,k,w);if(S[w]!==was)buffers[w]=null;
 recompute();save();renderRecs();toast('Recording deleted.','ok');
}
/* Moves a take by hand, for what the app could not measure. */
function nudgeTake(k,w,by){
 const t=takesIn(S,k)[w],again=!!recs.play;if(!t)return;stopRecs();
 putEarlier(t,by*(t.bpm||S.bpm)/S.bpm);t.nudge=(t.nudge||0)+Math.round(by*1000);recompute();save();renderRecs();if(again)playRecs();
}
function wireRecs(){
 const list=$('#rcList'),el=$('#rcLane'),of=s=>{const [k,w]=s.split(':');return [+k,w]};
 list.addEventListener('click',e=>{const d=(e.target.closest('button')||{dataset:{}}).dataset;if(d.rcrec)recordAgain(...of(d.rcrec));else if(d.rcdel)removeTake(...of(d.rcdel));else if(d.rcmove)nudgeTake(...of(d.rcmove),+d.by)});
 list.addEventListener('change',e=>{
  const id=e.target.dataset.rcon;if(!id)return;const [k,w]=of(id),again=!!recs.play;stopRecs();
  if(k!==recs.key){recs.key=k;recs.on=new Set([w]);recs.at=0;toast(`Now listening in ${keyLabel(k)}. Only recordings in the same key fit together.`)}
  else if(e.target.checked)recs.on.add(w);else recs.on.delete(w);
  recs.pick=null;if(!ticked().length){recs.on.add(w);toast('Keep at least one ticked.')}
  recs.at=Math.min(recs.at,recsEnd()-0.1);list._h=null;renderRecs();if(again)playRecs();
 });
 list.addEventListener('input',e=>{
  const id=e.target.dataset.rcvol;if(!id)return;const [k,w]=of(id),t=takesIn(S,k)[w];if(!t)return;
  t.vol=+e.target.value/100;const g=recs.play&&recs.play.gains[w];if(g)g.gain.setTargetAtTime(t.vol,ac.currentTime,0.02);save();
 });
 $('#rcPlay').onclick=()=>recs.play?stopRecs():playRecs();
 $('#rcHome').onclick=()=>moveRecs(0);$('#rcPos').oninput=e=>moveRecs(+e.target.value/1000*recsEnd());
 let drag=null;
 el.addEventListener('pointerdown',e=>{if(e.button)return;drag={x:e.clientX,t:null};try{el.setPointerCapture(e.pointerId)}catch(_){}});
 el.addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x;if(drag.t==null){if(Math.abs(dx)<8)return;drag.t=recsNow();drag.x=e.clientX;return}moveRecs(drag.t-dx/recs.scale)});
 el.addEventListener('pointerup',e=>{
  const d=drag;drag=null;if(!d||d.t!=null)return;if(recs.play){stopRecs();return}
  const b=el.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top,h=recs.hit.filter(h=>x>=h.a-8&&x<=h.a+h.w+8&&Math.abs(h.y-y)<=24).sort((p,q)=>Math.abs(p.y-y)-Math.abs(q.y-y))[0];
  if(h){recs.pick=h.n;hearOne(h.n)}
 });
 el.addEventListener('pointercancel',()=>drag=null);
}
