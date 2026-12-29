'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path'),vm=require('vm');
vm.runInThisContext(fs.readFileSync(path.join(__dirname,'../js/sound.js'),'utf8'),{filename:'sound.js'});
const SR=16000,voice=(sec,vol,cuts=[])=>Float32Array.from({length:SR*sec},(_,i)=>{const t=i/SR;return cuts.some(([a,b])=>t>=a&&t<b)?0:vol*Math.sin(2*Math.PI*220*t)});
test('a quiet take is turned up by one steady amount, and never past full scale',()=>{
 const g=evenGain(voice(4,0.05),SR);assert.ok(g>4&&g<5,g);
 assert.equal(evenGain(voice(4,0.5),SR),1);assert.equal(evenGain(voice(2,0),SR),1);
 const d=voice(4,0.05);d[100]=0.9;assert.ok(evenGain(d,SR)*0.9<0.96);
});
test('cuts in the sound are counted, pauses and breaths are not',()=>{
 assert.equal(countGaps(voice(4,0.3,[[1,1.05],[2,2.2],[3,3.02]]),SR),3);
 assert.equal(countGaps(voice(4,0.3,[[1,2]]),SR),0);assert.equal(countGaps(voice(4,0.3),SR),0);
 const d=voice(3,0.3);for(let i=SR;i<SR*1.4;i++)d[i]*=i<SR*1.2?1-(i/SR-1)*5:(i/SR-1.2)*5; // fades out and back in
 assert.equal(countGaps(d,SR),0);
});
