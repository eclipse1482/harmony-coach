'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path'),vm=require('vm');
globalThis.TAKES=['melody','harmony','harmony2'];
for(const f of ['meter','theory','keys','chart-text','words','lengths'])vm.runInThisContext(fs.readFileSync(path.join(__dirname,'../js',f+'.js'),'utf8'),{filename:f+'.js'});
const CHART='Verse\nG    D/F#\nsome words\nEm   C\nmore words\n\nChorus\nC-D   G\nsing it out\nEm D C';
const use=o=>{globalThis.S={key:7,mode:'major',bpm:60,bpb:4,...o};S.chords=parseProg(o.prog).chords};

test('a chart is shown in the key of the song',()=>{
 use({prog:'G'});assert.equal(chartKeyFor('G'),'G');assert.equal(chartKeyFor('A'),'G');assert.equal(chartKeyFor('Em'),'Em');
 use({prog:'G',key:4,mode:'minor'});assert.equal(chartKeyFor('G'),'G');assert.equal(chartKeyFor('Am'),'Em');
});
test('song chords are matched with the chart, in order',()=>{
 const seq=chartSequence(CHART,'G','G');assert.deepEqual(seq.map(c=>c.name),['G','D/F#','Em','C','C','D','G','Em','D','C']);
 assert.deepEqual(chartSections(seq).map(s=>[s.name,s.from,s.to]),[['Verse',0,4],['Chorus',4,10]]);
 use({prog:'G | D/F# | Em | C | C D | G'});assert.deepEqual(matchChords(S.chords,seq),[0,1,2,3,4,5,6]);
 use({prog:'G | D | Bm | Em | C'});assert.deepEqual(matchChords(S.chords,seq),[0,1,null,2,3]);
 use({prog:'C | D | G'});assert.deepEqual(matchChords(S.chords,seq,4),[4,5,6]);
 use({prog:'Bb | Eb | F7 | Gm'});assert.equal(matchChords(S.chords,seq),null);
});
test('a chart moved to another key still matches',()=>{
 use({prog:'A | E/G# | F#m | D',key:9});const seq=chartSequence(CHART,'G',chartKeyFor('G'));
 assert.deepEqual(seq.slice(0,4).map(c=>c.name),['A','E/G#','F#m','D']);assert.deepEqual(matchChords(S.chords,seq),[0,1,2,3]);
});
/* The guitar is six plucked strings that keep ringing. The voice is one note at a time, with a break at the end. */
test('singing is found over a guitar that is just as loud, and a softer guitar alone is not singing',async()=>{
 vm.runInThisContext(fs.readFileSync(path.join(__dirname,'../js/song-analysis.js'),'utf8'),{filename:'song-analysis.js'});
 const n=SA_RATE*8,g=new Float32Array(n),v=new Float32Array(n),hz=m=>440*2**((m-69)/12),notes=[55,59,57,55];let ph=0;
 for(let beat=0;beat<16;beat++)[43,47,50,55,59,67].forEach((m,k)=>{for(let i=0;i<SA_RATE*1.5&&beat*SA_RATE/2+i<n;i++){const t=i/SA_RATE;for(let h=1;h<=5;h++)g[beat*SA_RATE/2+i]+=Math.sin(2*Math.PI*hz(m)*h*t+k)*Math.exp(-t*(2+h))/h}});
 for(let i=0;i<SA_RATE*4;i++){const m=notes[Math.floor(i/SA_RATE)]+0.25*Math.sin(2*Math.PI*5.5*i/SA_RATE);ph+=2*Math.PI*hz(m)/SA_RATE;for(let h=1;h<=8;h++)v[i]+=Math.sin(h*ph)/h}
 const rms=a=>Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length),k=rms(v.subarray(0,SA_RATE*4))/rms(g),find=loud=>{const mix=v.map((x,i)=>0.1*(x+loud*k*g[i]));return extractMelody(mix,mix,{kind:'mix',guitar:true,range:[40,72]})};
 const sung=(await find(1)).filter(x=>x.t>0.1&&x.t<3.9&&(x.t%1)>0.12&&(x.t%1)<0.9),rest=(await find(0.5)).filter(x=>x.t>4.4);
 assert.ok(sung.filter(x=>x.m!=null&&Math.abs(x.m-notes[Math.floor(x.t)])<0.6).length>sung.length*0.9);
 assert.ok(rest.filter(x=>x.m!=null).length<rest.length*0.1);
});

const LONG='Intro\nA E F#m D Dsus2\n\nVerse 1\nBass and drums\nA\nsome made up words\nE\nand a few more\nF#m\nthen the third line\nD       Dsus2\nand the last line\n\nChorus\nA\nhere it goes again\na line without a chord\nE    F#m  D\nthree on one line\n\nVamp\nBm\n\nWriters: Nobody\n© nobody';
test('chord lengths are guessed from the lines of words',()=>{
 use({prog:'A',bpb:6,den:8,bpm:222});const seq=chartSequence(LONG,'A','A');
 assert.deepEqual(guessBeats(LONG,seq,2,6).map(b=>b/6),[2,2,2,1,1, 2,2,2,1,1, 4,1,0.5,0.5, 2]);
 assert.equal(guessLineBars(LONG,60/222*6),2);
});
test('any chord lengths survive being written as a chord line',()=>{
 for(const [bpb,den] of [[4,4],[3,4],[6,8],[5,4],[9,8],[12,8]])for(let n=0;n<200;n++){
  use({prog:'A',bpb,den});const list=Array.from({length:6},(_,i)=>({name:'ABCDEG'[i],beats:1+(n*7+i*(n+3))%(bpb*2+1)})),sum=list.reduce((s,c)=>s+c.beats,0);
  list[5].beats+=(bpb-sum%bpb)%bpb;
  S.chords=parseProg(barsText(list,bpb)).chords;assert.deepEqual(songList(),list);
 }
});
test('a length changes in every repeat of the section',()=>{
 const text='Verse 1\nG   C\nla la\n\nChorus\nG  D\nla la\n\nVerse 2\nG   C\nla la\n\nChorus\nG  D\nla la';
 use({prog:'G | C | G | D | G | C | G | D'});const seq=chartSequence(text,'G','G'),links=matchChords(S.chords,seq);
 assert.deepEqual(repeatsOf(1,links,seq),[5]);assert.deepEqual(repeatsOf(6,links,seq),[2]);
});
