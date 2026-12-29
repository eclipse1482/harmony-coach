'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path'),vm=require('vm');
vm.runInThisContext(fs.readFileSync(path.join(__dirname,'../js/voice.js'),'utf8')+';globalThis.VOICE=VOICE',{filename:'voice.js'});
const run=(sec,at)=>{const v=voiceTracker(),out=[];for(let i=0;i<sec*60;i++)out.push({t:i/60,m:v.push(i/60,at(i/60,i))});return out};
const when=(o,f)=>o.find(f).t;
test('octave misreads and short gaps do not show',()=>{
 const o=run(3,(t,i)=>i%11===0?45:i%17<3?null:57+0.1*Math.sin(t*35)).filter(x=>x.t>0.1);
 assert.ok(o.every(x=>x.m!=null&&Math.abs(x.m-57)<0.3));
 assert.ok(run(2,t=>t>1&&t<1.13?69:57).every(x=>x.t<0.1||Math.abs(x.m-57)<0.01));
});
test('a real change shows quickly, a held octave a little later',()=>{
 for(const [to,limit] of [[60,0.16],[64,0.16],[69,0.28],[45,0.28]])assert.ok(when(run(2,t=>t<1?57:to),x=>x.t>=1&&Math.abs(x.m-to)<0.2)-1<limit,to);
});
test('going flat is shown, and so is silence',()=>{
 const o=run(3,t=>t<1?57:t<2?56.6:null);assert.ok(Math.abs(o[80].m-56.6)<0.02);
 assert.ok(when(o,x=>x.t>=2&&x.m==null)-2<0.25);
});
test('hints wait for a second look',()=>{const s=settle();assert.deepEqual(['a','a','b','a','b','b'].map(s),['a','a','a','a','a','b'])});
const nap=(f,from,to,at)=>{const out=[];for(let i=Math.round(from*60);i<to*60;i++)out.push(f.push(i/60,...at(i/60),[45,57]));return out};
test('the app heard through its own speaker is left out, a voice on the same note is not',()=>{
 const f=bleedFilter(),voice=t=>[57+0.15*Math.sin(t*34),-28],app=()=>[57.02,-42];
 nap(f,0,1,voice);assert.ok(nap(f,1,4,app).slice(30).every(x=>x==null));assert.ok(nap(f,4,6,voice).every(x=>x!=null));
 assert.ok(nap(f,6,7,app).every(x=>x==null));assert.ok(f.heard());
});
test('with earbuds a voice is never held back, not even a very steady one',()=>{
 const f=bleedFilter();assert.ok(nap(f,0,10,t=>[57+0.02*Math.sin(t*34),-30-(t%3>1.5?5:0)]).every(x=>x!=null));
 assert.ok(nap(f,10,20,t=>[57+0.12*Math.sin(t*34),-30-(t%3>1.5?12:0)]).every(x=>x!=null));
});
