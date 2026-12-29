'use strict';
/* The moving picture on Practice: notes slide left towards a fixed "now" line, and higher notes sit higher. */
const lane={trail:[],run:null};
/* Melody and Harmony share this screen. On Melody the line to sing is the melody itself. */
const onMelody=()=>screenName()==='practice'&&S.step==='melody'&&!singOpen();
const songLine=()=>onMelody()?S.melody?S.melody.segs:[]:sugg;
/* Where practice is: the note to sing now, the next different note, and the stretch being practised. */
function coachNow(){
 const run=T.mode,spb=60/S.bpm,r=practiceRange(),at=run?T.from:practiceAt(),from=Math.min(r.from,at),to=run?T.to:r.to;
 const waiting=!!run&&ac.currentTime<T.t0,t=waiting?songPos(ac.currentTime):run?playhead:at;
 const c=nextChange(songLine(),t,to);
 const line=songLine().filter(n=>n.e>from+0.05&&n.s<to-0.05),live=run&&!waiting,next=(live?c.next:line.find(n=>n.e>at+0.05))||null;
 return {run,waiting,t,from,to,spb,beat:spb*feltCounts(),line,now:live?c.now:null,next,wait:next?Math.max(next.s,at)-t:null}; // the first note may already be sounding at the start
}
/* The melody in the octave closest to your line, and the pitch range that fits both. */
function laneFit(p){
 const mel=(S.melody&&!onMelody()?S.melody.segs:[]).filter(n=>n.e>p.from+0.05&&n.s<p.to-0.05),up=melodyOctave(p.line,mel);
 const all=[...p.line.map(n=>n.m),...mel.map(n=>n.m+up)];
 let lo=all.length?Math.min(...all)-2:55,hi=all.length?Math.max(...all)+2:67;
 while(hi-lo<12){lo--;hi++}
 return {mel,up,lo,hi};
}
function coachVoice(p,f){
 if(live.m==null){if(!T.mode)lane.octave=null;return null}
 const n=p.now||p.next,m=n&&overlapSeg(f.mel,n);
 const at=voiceSpot(live.m,n?n.m:null,m?m.m+f.up:null,f.lo,f.hi,lane.octave);lane.octave=Math.round((at-live.m)/12)*12;return at;
}
function drawLane(){
 const el=$('#lane'),W=el.clientWidth,H=el.clientHeight;if(!W||!H)return;
 const d=Math.min(devicePixelRatio||1,3),cw=Math.round(W*d),ch=Math.round(H*d);
 if(el.width!==cw||el.height!==ch){el.width=cw;el.height=ch}
 const x=el.getContext('2d');x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,W,H);
 const p=coachNow(),f=laneFit(p),TOP=18,bx=Math.min(W/10.5,64),nowX=Math.round(W*0.27);
 lane.scale=bx/p.beat;lane.hit=[];const picked=pickedNote(p,f);
 const X=t=>nowX+(t-p.t)/p.beat*bx,Y=m=>TOP+(f.hi-m)/(f.hi-f.lo)*(H-TOP-10),row=(H-TOP-10)/(f.hi-f.lo),bar=Math.max(9,Math.min(20,row*1.5));
 const t0=Math.max(p.from,p.t-nowX/bx*p.beat),t1=Math.min(p.to,p.t+(W-nowX)/bx*p.beat),seen=n=>n.e>t0&&n.s<t1;
 x.textBaseline='middle';
 for(let b=Math.ceil(t0/p.spb-1e-6);b*p.spb<=t1+1e-6;b++){x.fillStyle=b%S.bpb===0?'#ffffff2e':b%beatGroup()?'#ffffff08':'#ffffff10';x.fillRect(Math.round(X(b*p.spb)),TOP,1,H-TOP)}
 x.font='700 11px system-ui';x.fillStyle='#a9bad6';let free=-1;
 for(const c of S.chords){const s=c.start*p.spb,cx=X(s)+3;if(s<p.from-0.01||s>t1||cx<free||cx<-30)continue;x.fillText(c.name,cx,9);free=cx+x.measureText(c.name).width+6}
 const block=(n,m,h,fill,stroke)=>{const a=X(Math.max(n.s,p.from)),w=Math.max(4,X(Math.min(n.e,p.to))-a-1);x.beginPath();x.roundRect(a,Y(m)-h/2,w,h,Math.min(5,h/2,w/2));x.fillStyle=fill;x.fill();if(stroke){x.strokeStyle=stroke;x.lineWidth=2;x.stroke()}return [a,w]};
 for(const n of f.mel)if(seen(n)){const on=picked&&picked.n===n,[a,w]=block(n,n.m+f.up,Math.max(6,bar*0.6),on?'#f43f5e':'#f43f5e80',on?'#fff':null);lane.hit.push({n,mel:true,a,w,y:Y(n.m+f.up)})}
 const own=onMelody(),ink=own?{now:'#fda4af',soft:'#f43f5ec0',past:'#f43f5e55',link:'#fda4af77',text:'#fecdd3'}:{now:'#67e8f9',soft:'#22d3eeb0',past:'#22d3ee55',link:'#67e8f977',text:'#a5f3fc'};
 // thin links make each rise and fall easy to see
 x.strokeStyle=ink.link;x.lineWidth=2;
 p.line.forEach((n,i)=>{const a=p.line[i-1];if(a&&n.s-a.e<0.6&&(seen(n)||seen(a))){x.beginPath();x.moveTo(X(a.e)-1,Y(a.m));x.lineTo(X(n.s),Y(n.m));x.stroke()}});
 const you=coachVoice(p,f),on=p.now&&you!=null&&Math.abs(you-p.now.m)<=ON_NOTE;
 const soon=p.run&&p.next&&p.wait<=p.beat*1.1;free=-1;
 x.font='800 11px system-ui';
 for(const n of p.line){
  if(!seen(n))continue;
  const cur=n===p.now||(p.now&&p.t>=n.s&&p.t<=n.e)||(!!picked&&picked.n===n),warn=soon&&n===p.next;
  const [a,w]=block(n,n.m,bar,cur?(on?'#34d399':ink.now):warn?'#fbbf24':n.e<p.t?ink.past:ink.soft,cur?'#fff':null);
  lane.hit.push({n,a,w,y:Y(n.m)});
  const txt=noteLabel(n.m),tw=x.measureText(txt).width,lx=Math.max(a+4,p.run&&cur?nowX+12:0);
  if(n.was!=null){x.beginPath();x.arc(a+w-5,Y(n.m)-bar/2,4,0,7);x.fillStyle='#fff';x.fill();x.strokeStyle='#0b1424';x.lineWidth=1.5;x.stroke()} // changed by the singer
  if(n.e<p.t)continue;
  if(bar>=13&&a+w-lx>tw+3){x.fillStyle='#08111f';x.fillText(txt,lx,Y(n.m)+0.5)}
  else if(!cur&&a>free){x.fillStyle=warn?'#fbbf24':ink.text;const above=Y(n.m)-bar/2-7;x.fillText(txt,a,above>TOP+4?above:Y(n.m)+bar/2+8);free=a+tw+4}
 }
 x.fillStyle='#ffffffcc';x.fillRect(nowX-1,TOP,2,H-TOP);
 // your voice: a dot on the now line with a short trail
 const key=p.run?T.t0:null;if(lane.run!==key){lane.run=key;lane.trail=[]}
 if(p.run&&!p.waiting){lane.trail.push({t:p.t,m:you});while(lane.trail.length&&lane.trail[0].t<t0)lane.trail.shift()}
 x.strokeStyle='#fff';x.lineWidth=2.5;x.lineJoin='round';x.beginPath();let was=null;
 for(const s of lane.trail){if(s.m!=null){if(was!=null&&Math.abs(s.m-was)<5)x.lineTo(X(s.t),Y(s.m));else x.moveTo(X(s.t),Y(s.m))}was=s.m}
 x.stroke();
 if(you!=null){x.beginPath();x.arc(nowX,Y(you),7.5,0,7);x.fillStyle='#fff';x.fill();x.lineWidth=3;x.strokeStyle={good:'#10b981',melody:'#f43f5e',off:'#fb923c'}[$('#coach').dataset.state]||'#64748b';x.stroke()}
}
const drawTimeline=draw;
draw=function(){drawTimeline();if(screenName()==='practice'||singOpen())drawLane()};
