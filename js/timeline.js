'use strict';
/* ---------- canvas ---------- */
const cv=$('#roll'),g=cv.getContext('2d');
let VW=0,VH=0,fitMode=true,follow=true;const view={start:-0.1,pps:60};
const AX=60,HEAD=52,STRIP=22,FOOT=18;
const plotH=()=>VH-HEAD-STRIP-FOOT;
const laneH=()=>plotH()/(S.set.high-S.set.low+1);
const yOf=m=>HEAD+(S.set.high-m+0.5)*laneH();
const xOf=t=>AX+(t-view.start)*view.pps;
const tOf=x=>view.start+(x-AX)/view.pps;
function resize(){
 const r=cv.getBoundingClientRect(),d=Math.min(window.devicePixelRatio||1,2);
 VW=r.width;VH=r.height;cv.width=Math.round(VW*d);cv.height=Math.round(VH*d);g.setTransform(d,0,0,d,0,0);
 if(fitMode)fitView();
}
function fitView(){
 const spb=60/S.bpm,dur=songDur(),maxShow=(VW<700?4:12)*S.bpb*spb;
 view.pps=Math.max(12,(VW-AX-12)/Math.min(dur,maxShow));view.start=clampView(view.start<0.5?-0.1:view.start);
}
function clampView(v){const w=(VW-AX)/view.pps;return Math.max(-0.3,Math.min(v,Math.max(-0.3,songDur()-w+0.6)))}
function zoomAt(x,f){const t=tOf(x);view.pps=Math.max(12,Math.min(420,view.pps*f));view.start=clampView(t-(x-AX)/view.pps);fitMode=false}
function rr(x,y,w,h,r){r=Math.max(0,Math.min(r,w/2,h/2));g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath()}
function noteBar(s,e,m,o){
 const x1=xOf(s),x2=xOf(e);if(x2<AX||x1>VW)return;
 const lh=laneH(),h=Math.max(4,lh*(o.h||0.72)),y=yOf(m)-h/2,w=Math.max(3,x2-x1);
 rr(x1,y,w,h,Math.min(5,h/2));
 if(o.fill){g.fillStyle=o.fill;g.fill()}
 if(o.stroke){g.setLineDash(o.dash||[]);g.strokeStyle=o.stroke;g.lineWidth=o.lw||2;g.stroke();g.setLineDash([])}
 if(o.label&&h>=9){const fs=Math.max(8,Math.min(11,h-2));g.font=`800 ${fs}px system-ui`;if(w>g.measureText(o.label).width+8){g.fillStyle=o.lc||'#0b1424';g.textBaseline='middle';g.fillText(o.label,x1+4,yOf(m)+0.5)}}
}
function connectors(segs,alpha,labels){
 for(let i=1;i<segs.length;i++){
  const a=segs[i-1],b=segs[i];if(b.s-a.e>1.2)continue;
  const d=b.m-a.m,mo=motion(d),xa=xOf(a.e),xb=xOf(b.s);if(xb<AX-60||xa>VW+60)continue;
  const ya=yOf(a.m),yb=yOf(b.m),xm=(xa+xb)/2;
  g.globalAlpha=alpha;g.strokeStyle=mo.col;g.lineWidth=3;g.lineCap='round';
  g.beginPath();g.moveTo(xa-3,ya);g.bezierCurveTo(xm+6,ya,xm-6,yb,xb+3,yb);g.stroke();g.globalAlpha=1;
  if(labels&&d!==0&&laneH()>=9&&xOf(b.e)-xb>38){
   const txt=(d>0?'↑ ':'↓ ')+mo.lbl;g.font='800 10px system-ui';const tw=g.measureText(txt).width+8,ty=Math.min(ya,yb)-laneH()*0.5-15;
   rr(xb-2,ty,tw,14,7);g.fillStyle='#0b1424e6';g.fill();g.strokeStyle=mo.col;g.lineWidth=1;g.stroke();
   g.fillStyle=mo.col;g.textBaseline='middle';g.fillText(txt,xb+2,ty+7.5);
  }
 }
}
function traceLine(samples,col,lw,alpha){
 g.strokeStyle=col;g.lineWidth=lw;g.globalAlpha=alpha;g.lineJoin='round';g.beginPath();
 let pen=false,lt=-1;
 for(const s of samples){if(s.m==null||s.t-lt>0.1){pen=false}if(s.m!=null){const x=xOf(s.t),y=yOf(s.m);if(x>=AX-20&&x<=VW+20){pen?g.lineTo(x,y):g.moveTo(x,y);pen=true}else pen=false;lt=s.t}}
 g.stroke();g.globalAlpha=1;
}
function draw(){
 if(!VW)return;
 const L=S.set.low,H=S.set.high,lh=laneH(),spb=60/S.bpm,dur=songDur(),sc=scalePcs(),PH=plotH(),yS=HEAD+PH;
 g.fillStyle='#0b1424';g.fillRect(0,0,VW,VH);
 for(let m=L;m<=H;m++){const y=HEAD+(H-m)*lh,pc=mod(m,12);g.fillStyle=pc===S.key?'#15253f':sc.includes(pc)?'#101c31':'#0b1424';g.fillRect(AX,y,VW-AX,lh);g.fillStyle='#ffffff09';g.fillRect(AX,y+lh-1,VW-AX,1)}
 g.save();g.beginPath();g.rect(AX,0,VW-AX,VH);g.clip();
 // chords
 S.chords.forEach((c,i)=>{
  const x1=xOf(c.start*spb),x2=xOf((c.start+c.beats)*spb);if(x2<AX||x1>VW)return;
  if(S.layers.tones)for(let m=L;m<=H;m++){
   const r=roleIn(c,m);if(!r)continue;const y=HEAD+(H-m)*lh,col=roleCol(r);
   g.fillStyle=col+'30';g.fillRect(x1,y+1,x2-x1,lh-2);g.fillStyle=col;g.fillRect(x1,y+1,3,lh-2);
   if(lh>=10&&x2-x1>34){g.font=`800 ${Math.min(10,lh-2)}px system-ui`;g.textBaseline='middle';g.fillText(r,x1+7,y+lh/2+0.5)}
  }
  g.fillStyle='#ffffff2a';g.fillRect(x1,HEAD,1,PH);
  const hx=Math.max(x1,AX)+3,hw=x2-hx-3;
  if(hw>16){
   rr(hx,6,hw,HEAD-12,8);g.fillStyle=i%2?'#1b2a46':'#17243d';g.fill();
   g.save();g.beginPath();g.rect(hx,6,hw,HEAD-12);g.clip();
   g.textBaseline='alphabetic';g.font='800 15px system-ui';g.fillStyle='#fff';g.fillText(c.name,hx+8,25);
   const nw=g.measureText(c.name).width;g.font='700 11px system-ui';g.fillStyle='#8ea2c2';g.fillText(c.num,hx+14+nw,25);
   let x=hx+8;g.font='800 11px system-ui';c.tones.forEach(t=>{g.fillStyle=roleCol(t.role);const s=pcName(t.pc);g.fillText(s,x,39);x+=g.measureText(s).width+7});
   g.restore();
  }
 });
 // beat grid + past-end shade
 const b0=Math.max(0,Math.floor(view.start/spb)),b1=Math.ceil(tOf(VW)/spb);
 for(let b=b0;b<=b1;b++){const x=xOf(b*spb);if(x<AX)continue;const bar=b%S.bpb===0;g.fillStyle=bar?'#ffffff24':b%beatGroup()?'#ffffff06':'#ffffff0f';g.fillRect(x,HEAD,1,PH+STRIP);if(bar&&b*spb<dur+0.01){g.fillStyle='#8ea2c2';g.font='700 10px system-ui';g.textBaseline='alphabetic';g.fillText(String(b/S.bpb+1),x+4,VH-5)}}
 const xe=xOf(dur);if(xe<VW){g.fillStyle='#05090fcc';g.fillRect(Math.max(AX,xe),HEAD,VW,PH+STRIP)}
 const M=S.melody&&S.melody.segs||[];
 // targets
 const tk=Object.keys(TGT).filter(k=>S.layers[k]);
 if(tk.length&&S.layers.melody)M.forEach(sg=>{const c=chordAt((sg.s+sg.e)/2);tk.forEach(k=>{const p=diatonic(sg.m,TGT[k].st)+(tgtShift[k]||0);if(p<L||p>H)return;const r=c?roleIn(c,p):'x';
  if(r)noteBar(sg.s,sg.e,p,{h:0.6,stroke:r==='x'?'#cbd5e1':roleCol(r),fill:(r==='x'?'#cbd5e1':roleCol(r))+'1c',lw:2,label:TGT[k].lbl,lc:r==='x'?'#cbd5e1':roleCol(r)});
  else noteBar(sg.s,sg.e,p,{h:0.6,stroke:'#64748b',dash:[4,3],lw:1.5,label:TGT[k].lbl,lc:'#64748b'})})});
 // suggested
 if(S.layers.sugg&&sugg.length){
  if(S.layers.vl)connectors(sugg,0.55,!(S.harmony&&S.layers.harm));
  sugg.forEach(n=>noteBar(n.s,n.e,n.m,{h:0.66,fill:'#22d3ee1f',stroke:'#22d3ee',dash:[6,4],lw:2,label:noteName(n.m),lc:'#67e8f9'}));
 }
 // melody
 if(S.layers.melody&&S.melody){
  if(S.layers.raw)traceLine(S.melody.samples,'#f1f5f9',1.5,0.55);
  M.forEach(sg=>noteBar(sg.s,sg.e,sg.m,{fill:'#f1f5f9e6',stroke:sg===sel?'#22d3ee':null,lw:3,label:noteName(sg.m),lc:'#0b1424'}));
 }
 // harmony
 if(S.layers.harm&&S.harmony){
  const Hs=S.harmony.segs;
  if(S.layers.raw)traceLine(S.harmony.samples,'#fbbf24',1.5,0.55);
  if(S.layers.vl)connectors(Hs,0.95,true);
  Hs.forEach(sg=>noteBar(sg.s,sg.e,sg.m,{fill:'#fbbf24e6',label:'H1 '+noteName(sg.m),lc:'#2a1b00'}));
 }
 if(S.layers.harm2&&S.harmony2){
  const H2=S.harmony2.segs;
  if(S.layers.raw)traceLine(S.harmony2.samples,'#a78bfa',1.5,0.55);
  if(S.layers.vl)connectors(H2,0.82,false);
  H2.forEach(sg=>noteBar(sg.s,sg.e,sg.m,{fill:'#a78bfae8',stroke:'#ddd6fe',lw:1,label:'H2 '+noteName(sg.m),lc:'#160d32'}));
 }
 // in-progress recording
 if(rec&&rec.samples.length)traceLine(rec.samples,rec.which==='melody'?'#f1f5f9':rec.which==='harmony2'?'#a78bfa':'#fbbf24',3,0.95);
 // bars outside the practice loop
 if(T.mode==='train'){g.fillStyle='#05090faa';const a=xOf(T.from),b=xOf(T.to);if(a>AX)g.fillRect(AX,HEAD,a-AX,PH+STRIP);if(b<VW)g.fillRect(Math.max(AX,b),HEAD,VW,PH+STRIP)}
 // interval strip
 const stripSegs=(S.harmony&&S.layers.harm)?S.harmony.segs:(S.layers.sugg?sugg:[]),dim=!(S.harmony&&S.layers.harm);
 stripSegs.forEach(h=>{const mel=overlapSeg(M,h);if(!mel)return;const iv=ivName(h.m-mel.m),x1=xOf(h.s),x2=xOf(h.e);if(x2<AX||x1>VW)return;
  rr(x1,yS+3,Math.max(3,x2-x1-1),STRIP-6,5);g.fillStyle=IVCOL[iv.cls]+(dim?'55':'cc');g.fill();
  g.font='800 10px system-ui';if(x2-x1>g.measureText(iv.short).width+8){g.fillStyle='#08111e';g.textBaseline='middle';g.fillText(iv.short,x1+4,yS+STRIP/2+0.5)}});
 // playhead + live pitch
 const px=xOf(playhead);
 if(analyser&&live.m!=null&&live.m>=L-0.5&&live.m<=H+0.5){
  const y=yOf(live.m),x=Math.max(AX,Math.min(VW-8,px));
  g.fillStyle='#fb718526';g.fillRect(AX,y-1.5,VW-AX,3);
  g.shadowColor='#fb7185';g.shadowBlur=16;g.fillStyle='#fb7185';g.beginPath();g.arc(x,y,7,0,Math.PI*2);g.fill();g.shadowBlur=0;
  g.fillStyle='#fff';g.beginPath();g.arc(x,y,2.6,0,Math.PI*2);g.fill();
 }
 if(px>=AX){g.fillStyle=T.mode==='rec'?'#fb7185':'#ffffff';g.fillRect(px-1,HEAD-4,2,PH+STRIP+4);g.beginPath();g.moveTo(px-6,HEAD-8);g.lineTo(px+6,HEAD-8);g.lineTo(px,HEAD-1);g.fill()}
 g.restore();
 // axis
 g.fillStyle='#0d1729';g.fillRect(0,0,AX,VH);g.fillStyle='#273a5c';g.fillRect(AX-1,0,1,VH);
 const liveR=live.m!=null?Math.round(live.m):null;
 for(let m=L;m<=H;m++){
  const y=HEAD+(H-m)*lh,pc=mod(m,12),inS=sc.includes(pc);
  if(m===liveR){g.fillStyle='#fb718540';g.fillRect(0,y,AX-1,lh)}
  if(lh<7&&!inS)continue;if(lh<9&&!inS)continue;
  const fs=Math.max(8,Math.min(11,lh-1));g.font=`${inS?800:600} ${fs}px system-ui`;g.textBaseline='middle';
  g.fillStyle=pc===S.key?'#22d3ee':inS?'#cbd5e1':'#4b5d78';g.fillText(noteName(m),6,y+lh/2+0.5);
  if(inS){g.fillStyle=pc===S.key?'#22d3ee':'#6b7f9e';g.font=`700 ${fs-1}px system-ui`;const dg=degreeOf(pc);g.fillText(dg,AX-8-g.measureText(dg).width,y+lh/2+0.5)}
 }
 g.fillStyle='#8ea2c2';g.font='700 9.5px system-ui';g.textBaseline='middle';
 g.fillText('NOTE · #',6,HEAD/2);g.fillText('vs mel.',6,yS+STRIP/2);g.fillText('bar',6,VH-FOOT/2);
}
