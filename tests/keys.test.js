'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path'),vm=require('vm');
globalThis.draw=()=>{};globalThis.TAKES=['melody','harmony','harmony2'];
for(const f of ['meter','theory','keys','recordings'])vm.runInThisContext(fs.readFileSync(path.join(__dirname,'../js',f+'.js'),'utf8'),{filename:f+'.js'});
const take=(m,o={})=>({segs:[{s:0,e:1,m}],samples:[{t:0,m},{t:1,m:null}],shift:0,...o});
const note=t=>t&&t.segs[0].m;

test('a recording comes back unchanged after other keys, and other keys get moved notes',()=>{
 const st={key:7,keys:{},melody:take(67,{key:7,audio:'a'}),harmony:null,harmony2:null},was=JSON.stringify(st.melody);
 switchKey(st,9);assert.equal(note(st.melody),69);assert.equal(st.melody.moved,7);assert.equal(st.melody.audio,undefined);
 switchKey(st,2);assert.equal(note(st.melody),62);
 switchKey(st,7);assert.equal(JSON.stringify(st.melody),was);assert.deepEqual(st.keys,{});
});
test('each key keeps its own set of recordings',()=>{
 const st={key:7,keys:{},melody:take(67,{key:7}),harmony:take(64,{key:7}),harmony2:null};
 switchKey(st,9);st.harmony=take(60,{key:9});
 assert.deepEqual(recordedKeys(st),[{key:7,takes:['melody','harmony']},{key:9,takes:['harmony']}]);
 switchKey(st,7);assert.equal(note(st.harmony),64);
 switchKey(st,9);assert.equal(note(st.harmony),60);assert.equal(note(st.melody),69);assert.equal(st.melody.moved,7);
 st.harmony=null;switchKey(st,7);assert.equal(note(st.harmony),64);assert.deepEqual(recordedKeys(st).map(r=>r.key),[7]);
});
test('notes corrected by hand in a moved key are kept',()=>{
 const st={key:7,keys:{},melody:take(67,{key:7}),harmony:null,harmony2:null};
 switchKey(st,9);st.melody.segs[0].m=71;st.melody.edited=true;
 switchKey(st,7);assert.equal(note(st.melody),67);switchKey(st,9);assert.equal(note(st.melody),71);
});
test('songs from before keys were saved are worked out',()=>{
 const plain={key:7,melody:take(67),harmony:null,harmony2:null};
 assert.ok(addKeys(plain));assert.equal(plain.melody.key,7);assert.equal(plain.melody.moved,undefined);assert.ok(!addKeys(plain));
 const octave={key:7,melody:take(79,{shift:12}),harmony:null,harmony2:null};
 addKeys(octave);assert.equal(octave.melody.key,7);assert.equal(note(octave.melody),79);
 const moved={key:9,melody:take(69,{shift:2}),harmony:null,harmony2:null};
 addKeys(moved);assert.equal(moved.melody.moved,7);assert.equal(note(moved.keys[7].melody),67);assert.equal(moved.keys[7].melody.shift,0);
 switchKey(moved,7);assert.equal(note(moved.melody),67);
});
test('deleting a recording leaves the other keys alone and lets them stand in',()=>{
 const make=()=>{const st={key:7,keys:{},melody:take(67,{key:7}),harmony:take(64,{key:7}),harmony2:null};switchKey(st,9);st.harmony=take(60,{key:9});return st};
 let st=make();deleteTake(st,9,'harmony'); // the one in use: G stands in, two half steps up
 assert.equal(note(st.harmony),66);assert.equal(st.harmony.moved,7);assert.deepEqual(recordedKeys(st),[{key:7,takes:['melody','harmony']}]);
 st=make();deleteTake(st,7,'harmony');assert.equal(note(st.harmony),60);assert.deepEqual(recordedKeys(st),[{key:7,takes:['melody']},{key:9,takes:['harmony']}]);
 deleteTake(st,7,'melody');assert.equal(st.melody,null);assert.deepEqual(recordedKeys(st),[{key:9,takes:['harmony']}]);
});
test('the side a harmony was sung on comes from its notes',()=>{
 const mel={segs:[{s:0,e:2,m:60},{s:2,e:4,m:62}]},h=(a,b)=>({segs:[{s:0,e:2,m:a},{s:2,e:4,m:b}]});
 assert.equal(clash({bpm:72,of:'a'},{bpm:72,of:'a'}),'');assert.match(clash({bpm:72},{bpm:80}),/tempo/);assert.match(clash({bpm:72,of:'a'},{bpm:72,of:'b'}),/part/);assert.equal(clash({bpm:72},{bpm:72,of:'b'}),'');
 assert.equal(sungSide(h(57,59),mel),'below the melody');assert.equal(sungSide(h(64,65),mel),'above the melody');assert.equal(sungSide(h(64,59),mel),'above and below the melody');assert.equal(sungSide(h(64,59),null),'');
});
