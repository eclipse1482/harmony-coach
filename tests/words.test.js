'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path'),vm=require('vm');
globalThis.TAKES=['melody','harmony','harmony2'];
for(const f of ['meter','theory','keys','chart-text','words','lengths','bars'])vm.runInThisContext(fs.readFileSync(path.join(__dirname,'../js',f+'.js'),'utf8'),{filename:f+'.js'});
const CHART='Verse\nG    D/F#\nsome words\nEm   C\nmore words\n\nChorus\nC-D   G\nsing it out\nEm D C';
globalThis.songBeats=()=>Math.max(...S.chords.map(c=>c.start+c.beats));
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

const REPEATS='Verse 1\nG   C\nla la\n\nChorus\nG  D\nla la\n\nVerse 2\nG   C\nla la\n\nChorus\nG  D\nla la';
test('a length changes in every repeat of the section',()=>{
 const {spots}=chartBars(REPEATS);assert.deepEqual(repeatsOf(1,spots),[5]);assert.deepEqual(repeatsOf(6,spots),[2]);
 const step=(b,bpb,dir)=>Math.round(stepCount(b,bpb,dir)*bpb*100)/100;
 for(const bpb of [2,3,4,5,6,9,12])for(let n=1;n<bpb*5;n++){
  const saved=chartBars(joinBars({text:REPEATS,bars:Array(8).fill(n/bpb)})).bars[0];
  assert.equal(step(saved,bpb,1),n+1);assert.equal(step(saved,bpb,-1),Math.max(1,n-1));
 }
 assert.deepEqual([step(0.25,6,1),step(0.25,6,-1),step(2.25,6,1),step(0.5,3,-1)],[2,1,14,1]);
 assert.equal(stepCount(0.2,4,-1),0.2);assert.equal(stepCount(64,4,1),64);
});
test('a length is told in bars and counts',()=>{
 const say=(b,bpb)=>sayCounts(b,bpb);
 assert.deepEqual([say(1,4),say(2,6),say(0.25,4),say(0.5,6),say(2.1667,6),say(1.3333,3),say(0.25,6),say(10.5,4)],['1 bar','2 bars','1 count','3 counts','2 bars and 1 count','1 bar and 1 count','1½ counts','10 bars and 2 counts']);
});
test('a chart is counted in the time of its song, then its own, then 4/4',()=>{
 use({prog:'G',bpb:6,den:8});globalThis.lib={current:'b',songs:[{id:'a',chart:'x',meter:'3/4'},{id:'b',chart:'y',meter:'4/4'},{id:'c',chart:'z',meter:null}]};
 assert.deepEqual(chartMeter('x','Time: 4/4'),{name:'3/4',from:'song'});assert.deepEqual(chartMeter('y',''),{name:'6/8',from:'song'});
 assert.deepEqual(chartMeter('z','Time: 9/8'),{name:'9/8',from:'chart'});assert.deepEqual(chartMeter('n','G C'),{name:'4/4',from:null});
});
test('every count reaches the song, and older lengths go to the nearest count without drifting',()=>{
 const beats=(bpb,bars)=>{const seq=chartSequence('G C D Em','G','G');return barsToBeats(seq,{spots:chartSpots(seq),bars},0,4,bpb).map(c=>c.beats)};
 for(const bpb of [2,3,4,5,6,9,12]){const n=[2*bpb+1,bpb-1,1,bpb+1];assert.deepEqual(beats(bpb,n.map(x=>+(x/bpb).toFixed(4))),n)}
 assert.deepEqual(beats(6,[0.25,0.75,1.25,0.75]),[2,4,8,4]);
});
test('lengths are kept in the text of a chart, and never show up as words',()=>{
 const bars=Array.from({length:30},(_,i)=>[1,2,0.5,1/3][i%4]),full=joinBars({text:LONG,bars,line:4});
 const back=splitBars(full);assert.equal(back.text,LONG);assert.equal(back.line,4);back.bars.forEach((b,i)=>assert.ok(Math.abs(b-bars[i])<1e-3));
 assert.deepEqual(parseChart(full),parseChart(LONG));assert.deepEqual(splitBars(LONG),{text:LONG,bars:null,line:null});
 assert.equal(chartBars(LONG).set,false);assert.equal(chartBars(full).set,true);
 assert.deepEqual(chartBars(joinBars({text:REPEATS,bars:[2,3]})).bars.slice(0,2),[2,3]); // too few numbers: the rest is a guess
});
test('lengths survive edits to the chart, and a chart imported again in another key',()=>{
 const old=chartBars(joinBars({text:REPEATS,bars:[1,2,3,4,5,6,7,8]}));
 assert.deepEqual(carryBars(old,'G',REPEATS.replace('Chorus\nG  D','Chorus\nG  Am  D').replace('la la','new words'),'G').filter((_,i)=>i!==3),[1,2,3,4,5,6,7,8]);
 assert.deepEqual(carryBars(old,'G',REPEATS.replace(/G   C/g,'A   D').replace(/G  D/g,'A  E'),'A'),[1,2,3,4,5,6,7,8]);
});
/* A stand-in for the stored charts. */
const withChart=(text,o)=>{globalThis.chart={id:'c',changedAt:1,data:{title:'t',text,key:'G',to:'G'}};globalThis.chartById=()=>chart;globalThis.T={mode:null};globalThis.putChart=(id,data)=>{chart={id,changedAt:chart.changedAt+1,data}};use({chart:'c',chartPart:null,chartAt:0,barsSet:null,lineBars:null,keys:{},...o});words.match=words.follow=null};
const follow=()=>{followChart();S.chords=parseProg(S.prog).chords};
test('a song follows its chart, also in another key, time and part',()=>{
 withChart(joinBars({text:REPEATS,bars:[2,1,0.5,0.5,1,1,1,1]}),{prog:'',chartPart:'all'});follow();assert.equal(S.prog,'G | - | C | G D | G | C | G | D');
 S.bpb=6;S.den=8;S.key=9;follow();assert.equal(S.prog,'A | - | D | A E | A | D | A | E');
 S.bpb=3;S.den=4;follow();assert.equal(songBeats(),24);
 S.chartPart='1';S.bpb=4;S.key=7;follow();assert.equal(S.prog,'G D');assert.equal(S.chartAt,2);assert.deepEqual(songLinks().links,[2,3]);
});
test('an older song moves its lengths into the chart, and a recording keeps its timing',()=>{
 const own='G | - | - | C | G D | G | - | C | G | D';
 withChart(REPEATS,{prog:own,barsSet:true});adoptChart();assert.equal(S.chartPart,'all');assert.deepEqual(chartBars(chart.data.text).bars,[3,1,0.5,0.5,2,1,1,1]);follow();assert.equal(S.prog,own);
 withChart(REPEATS,{prog:'G | C | G | D | G | C | G | D',melody:{segs:[],key:7}});adoptChart();follow();assert.equal(S.prog,'G | C | G | D | G | C | G | D');
 // Other chords than the chart, or a chart that was already set for another song: the song keeps its own.
 withChart(REPEATS,{prog:'G | C | G | D'});adoptChart();assert.equal(S.chartPart,null);
 withChart(joinBars({text:REPEATS,bars:[2,2,2,2,2,2,2,2]}),{prog:own,melody:{segs:[],key:7}});adoptChart();assert.equal(S.chartPart,null);assert.equal(S.prog,own);
});
