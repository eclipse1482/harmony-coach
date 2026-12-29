'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path'),vm=require('vm');
for(const f of ['meter','theory'])vm.runInThisContext(fs.readFileSync(path.join(__dirname,'../js',f+'.js'),'utf8'),{filename:f+'.js'});
const use=o=>globalThis.S={key:7,mode:'major',bpm:72,bpb:4,den:4,pulse:'big',...o};
const beats=t=>parseProg(t).chords.map(c=>c.beats);

test('the tempo of 6/8 counts big beats or every eighth note',()=>{
 use({bpb:6,den:8,bpm:216});assert.equal(tempo(),72);assert.equal(meterName(),'6/8');S.pulse='small';assert.equal(tempo(),216);
 use({bpb:3,bpm:90});assert.equal(tempo(),90);assert.equal(beatGroup(),1);
});
test('the tempo goes up and down by halves',()=>{
 use({bpm:73});assert.equal(nextTempo(1),73.5);assert.equal(nextTempo(-1),72.5);
 use({bpm:73.5});assert.equal(nextTempo(1),74);assert.equal(nextTempo(-1),73);
 use({bpm:73.3});assert.equal(nextTempo(1),73.5);assert.equal(nextTempo(-1),73);
 use({bpb:6,den:8,bpm:220.5});assert.equal(tempo(),73.5);assert.equal(nextTempo(1),74);
});
test('songs from before time signatures sound the same',()=>{
 use(addMeter({bpb:6,bpm:140,den:undefined}));assert.equal(meterName(),'6/8');assert.equal(tempo(),140);
 use(addMeter({bpb:3,bpm:80,den:undefined}));assert.equal(meterName(),'3/4');assert.equal(tempo(),80);
});
test('chords that share a bar change on the big beats',()=>{
 use({bpb:6,den:8});assert.deepEqual(beats('G D | C'),[3,3,6]);assert.deepEqual(beats('G - D |'),[4,2]);
 use({bpb:9,den:8});assert.deepEqual(beats('G D |'),[3,6]);
 use({bpb:12,den:8});assert.deepEqual(beats('G D Em C |'),[3,3,3,3]);
 use({});assert.deepEqual(beats('G D Em |'),[1,1,2]);
});
test('a chart can name its time and tempo',()=>{
 assert.deepEqual(readMeter('Artist\nKey: G | Tempo: 72 | Time: 6/8\n\nG   C'),{meter:'6/8',bpm:72});
 assert.deepEqual(readMeter('{time: 12/8}\n140 bpm'),{meter:'12/8',bpm:140});
 assert.equal(readMeter('Key: G | Tempo: 73.5 | Time: 4/4').bpm,73.5);assert.equal(readMeter('{tempo: 73.5}').bpm,73.5);
 assert.equal(readMeter('73.5 BPM').bpm,73.5);assert.equal(readMeter('Tempo - 73,5').bpm,73.5);assert.equal(readMeter('Tempo: 72, 4/4').bpm,72);assert.equal(readMeter('Tempo: 72.').bpm,72);
 assert.deepEqual(readMeter('Written 6/8/2004\nG 6/8 of us'),{meter:null,bpm:null});
});
