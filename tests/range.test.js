'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const src=fs.readFileSync(path.join(__dirname,'../js/range.js'),'utf8');
vm.runInThisContext(src.slice(0,src.indexOf('const finder=')),{filename:'range.js'});
/* parts: [seconds, pitch at the start, pitch at the end], or [seconds] for silence */
function held(...parts){
 const h=holdFinder(),out=[];let t=0;
 for(const [d,a,b=a] of parts){const n=Math.round(d/0.03);for(let i=0;i<n;i++,t+=0.03){const r=h.push(t,a==null?null:a+(b-a)*i/n+0.25*Math.sin(t*35));if(r.note!=null&&out[out.length-1]!==r.note)out.push(r.note)}}
 return out;
}
test('a note held for over a second counts, vibrato and all',()=>assert.deepEqual(held([1.5,43]),[43]));
test('slides and short slips do not count',()=>{
 assert.deepEqual(held([1.5,60,45]),[]);assert.deepEqual(held([0.6,38],[0.5],[0.6,38]),[]);
 assert.deepEqual(held([1.5,55,43],[1.6,43],[0.4],[0.5,36]),[43]);
});
test('a short octave misread does not break a held note or count as one',()=>assert.deepEqual(held([0.7,45],[0.12,33],[0.8,45]),[45]));
