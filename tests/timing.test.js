'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path'),vm=require('vm');
globalThis.mod=(a,n)=>((a%n)+n)%n;
vm.runInThisContext(fs.readFileSync(path.join(__dirname,'../js/timing.js'),'utf8'),{filename:'timing.js'});
const SR=48000;
let seed=1;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647-0.5};
/* A recording with singing, a strummed guitar and the app's clicks, `late` seconds behind. */
function room({late,clicks=0.02,voice=0.2,guitar=0,sec=24,bpm=120,lead=1}){
 const d=new Float32Array(SR*sec),spb=60/bpm;seed=7;
 for(let i=0;i<d.length;i++)d[i]=rnd()*0.002;
 const add=(t,dur,f)=>{const a=Math.round(t*SR);for(let i=0;i<dur*SR&&a+i<d.length;i++)if(a+i>=0)d[a+i]+=f(i/SR)};
 for(let b=0;lead+b*spb<sec-1;b++){
  const t=lead+b*spb,hz=b%4?1150:1700;
  add(t+late,0.06,x=>clicks*(x<0.002?x/0.002:Math.exp(-(x-0.002)*140))*Math.sin(2*Math.PI*hz*x));
  // the singer starts a little early or late each time, with harmonics near the clicks, and a hiss for a consonant
  const n=t+late+rnd()*0.05,f=[220,247,262,294][b%4];
  add(n,spb*0.9,x=>voice*Math.min(1,x/0.03)*[1,.5,.4,.3,.25,.2,.15].reduce((s,v,k)=>s+v*Math.sin(2*Math.PI*f*(k+1)*x),0)/2);
  add(n-0.05,0.05,()=>voice*0.3*rnd());
  if(guitar)for(const g of [110,165,220,277,330])add(n+rnd()*0.02,spb*0.9,x=>guitar*Math.exp(-x*4)*(Math.sin(2*Math.PI*g*x)+.5*Math.sin(2*Math.PI*g*3*x)+.3*Math.sin(2*Math.PI*g*5*x))/3);
 }
 return d;
}
const list=(o={})=>clicksIn(o.lead||1,o.bpm||120,o.end||22,4);
test('the delay is read from the clicks, under singing and a guitar',()=>{
 for(const late of [0,0.012,0.09,0.17,0.31])for(const o of [{},{clicks:0.05},{guitar:0.2,clicks:0.05}]){
  const s=findDelay(room({late,...o}),SR,list());
  assert.ok(s!=null&&Math.abs(s-late)<0.004,`${late} ${JSON.stringify(o)} ${s}`);
 }
});
test('in a fast song a click is not taken for the next one',()=>{
 for(const late of [0.05,0.17,0.3,0.42]){const s=findDelay(room({late,bpm:222,clicks:0.05}),SR,list({bpm:222}));assert.ok(s!=null&&Math.abs(s-late)<0.004,`${late} ${s}`)}
});
test('without clicks to hear nothing is guessed, also when every note starts on the beat',()=>{
 for(const o of [{},{guitar:0.2},{voice:0.05},{voice:0,guitar:0}])assert.equal(findDelay(room({late:0.15,clicks:0,...o}),SR,list()),null,JSON.stringify(o));
});
test('putting a take earlier moves its sound and notes together, and back again',()=>{
 const t={recLead:0.5,samples:[{t:0.1,m:60},{t:1,m:60}],segs:[{s:1,e:2,m:60}]};
 putEarlier(t,0.17);assert.ok(Math.abs(t.recLead-0.67)<1e-9);assert.equal(t.late,0.17);assert.ok(Math.abs(t.segs[0].s-0.83)<1e-9);assert.equal(t.samples[1].t,0.83);
 putEarlier(t,-0.17);assert.equal(t.late,0);assert.ok(Math.abs(t.segs[0].e-2)<1e-9);assert.equal(t.samples.length,2);
});
