'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path'),vm=require('vm');
vm.runInThisContext(fs.readFileSync(path.join(__dirname,'../js/panels.js'),'utf8'),{filename:'panels.js'});
const chords=[['C',0,4],['Am',4,2],['F',6,2],['G',8,8]].map(([name,start,beats])=>({name,start,beats}));
const show=segs=>melodyRows(segs.map(([s,e,m])=>({s,e,m})),chords,0.5,4).map(r=>`${r.first?r.bar:'-'} ${r.c.name} ${r.notes.map(n=>n.m).join('+')||(r.held?`held ${r.held.m}`:'none')}`);
test('every chord of a bar has a row of its own with its notes',()=>{
 assert.deepEqual(show([[0,0.9,67],[1,1.9,69],[2,2.9,67],[3,3.9,65],[4,5,62]]),['1 C 67+69','2 Am 67','- F 65','3 G 62']);
});
test('a chord with nothing new says if a note is held or not, and a long chord goes on in the next bar',()=>{
 assert.deepEqual(show([[0,0.9,67],[2,3.9,69],[6.2,7,62]]),['1 C 67','2 Am 69','- F held 69','3 G none','4 G 62']);
});
