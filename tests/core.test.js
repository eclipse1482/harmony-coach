'use strict';
// Run with: node --test
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path'),vm=require('vm');
for(const f of ['meter','theory','song-analysis'])vm.runInThisContext(fs.readFileSync(path.join(__dirname,'../js',f+'.js'),'utf8'),{filename:f+'.js'});
const training=fs.readFileSync(path.join(__dirname,'../js/training.js'),'utf8');
vm.runInThisContext(training.slice(0,training.indexOf('let passes=')),{filename:'training.js'});

function setup(o={}){
 globalThis.S={key:0,mode:'major',bpm:60,bpb:4,part:'above',chords:[],set:{low:45,high:69,myLow:45,myHigh:65},...o};
 S.chords=parseProg(o.prog||'C | G | Am | F').chords;
}
const line=ms=>ms.map((m,i)=>({s:i*4,e:i*4+3.9,m}));
const sing=(segs,shift=0)=>segs.flatMap(n=>{const out=[];for(let t=n.s;t<n.e;t+=1/60)out.push({t,m:n.m+shift});return out});

test('singing the melody in another octave is not a harmony',()=>{
 setup();
 assert.equal(ivName(-12).cls,'unison');assert.equal(ivName(-24).cls,'unison');assert.equal(ivName(12).cls,'unison');
 assert.equal(ivName(-9).cls,'sweet');assert.equal(ivName(-9).n,'6th below');
});
test('distance from the melody is named separately from the place in the chord',()=>{
 setup({prog:'Am'});const am=S.chords[0]; // C under a lead A: 3rd of the chord, 6th below the melody
 assert.equal(roleIn(am,60),'3');assert.equal(ivShort(60-69),'6th');assert.equal(vsMelody(60-69),'6th below the melody');
 assert.equal(vsMelody(60-81),'6th below the melody');assert.equal(ivShort(-12),'same');assert.equal(vsMelody(-12),'melody, octave down');
 for(let d=-30;d<=30;d++)assert.match(ivShort(d),/^(same|2nd|3rd|4th|tritone|5th|6th|7th)$/);
});
test('harmony for a high female lead lands in a low voice range, on chord tones, off the melody',()=>{
 for(const part of ['above','below']){
  setup({part});const lead=line([72,74,72,69]),h=suggestLine(lead);
  assert.equal(h.length,4);
  h.forEach((n,i)=>{assert.ok(n.m>=45&&n.m<=65,`${part}: ${n.m} in range`);assert.ok(roleIn(chordAt(n.s+1),n.m));assert.ok(!sameNote(n.m,lead[i].m))});
 }
});
test('harmony stays next to the melody when that already fits',()=>{setup();const h=suggestLine(line([55,55,57,57]));assert.equal(h.shift,0);assert.ok(h.every(n=>n.m>55))});
test('above stays above and below stays below when the melody is in your own octave',()=>{
 const notes=[56,59,61,64,61,59]; // the melody goes high enough that a line above leaves the range
 for(const [part,flip,side] of [['above',false,1],['below',false,-1],['above',true,-1],['below',true,1]]){
  setup({part,flip,prog:'A | E'});const h=suggestLine(line(notes));
  h.forEach((n,i)=>assert.ok(Math.sign(n.m-notes[i])===side,`${part} ${flip}: ${n.m} with ${notes[i]}`));
  assert.equal(h.own,true);assert.equal(h.shift,flip?-12*(part==='above'?1:-1):0);
  if(part==='above')assert.equal(h.out==null,flip);
 }
});
test('takes follow tempo and key changes and come back unchanged',()=>{
 const t={segs:line([60,62]),samples:[{t:1,m:60.1},{t:2,m:null}]},was=JSON.stringify(t.segs);
 retimeTake(t,60/90);assert.ok(Math.abs(t.segs[1].s-4*60/90)<1e-3);retimeTake(t,90/60);
 shiftTake(t,5);assert.equal(t.segs[0].m,65);assert.equal(t.samples[1].m,null);shiftTake(t,-5);assert.equal(t.shift,0);
 JSON.parse(was).forEach((n,i)=>{assert.equal(t.segs[i].m,n.m);assert.ok(Math.abs(t.segs[i].s-n.s)<1e-3)});
});
test('a practice pass tells your line from the melody an octave down',()=>{
 setup();const mel=line([72,74,72,69]),tgt=suggestLine(mel);
 const good=scorePass(sing(tgt),tgt,mel,0,16),oct=scorePass(sing(mel,-12),tgt,mel,0,16),quiet=scorePass([],tgt,mel,0,16);
 assert.ok(good.enough&&good.on>0.99);assert.ok(oct.pulled>0.99);assert.equal(oct.pulledAt.length,4);assert.equal(quiet.enough,false);
});

/* A synthetic song: a centered voice with vibrato over panned chords, bass and a drum pulse. */
function fakeSong(notes,prog,bpm,withBand){
 const spb=60/bpm,n=Math.round(notes.length*4*spb*SA_RATE),L=new Float32Array(n),R=new Float32Array(n),hz=m=>440*2**((m-69)/12);let ph=0,seed=1;
 const rnd=()=>(seed=(seed*16807)%2147483647)/1073741823-1;
 for(let i=0;i<n;i++){
  const t=i/SA_RATE,bar=Math.floor(t/(4*spb)),inBeat=t%spb,m=notes[bar];
  ph+=2*Math.PI*hz(m+0.3*Math.sin(2*Math.PI*5.5*t))/SA_RATE;
  let v=0;for(let h=1;h<=8;h++)v+=Math.sin(ph*h)/h;
  L[i]=R[i]=0.3*v;
  if(withBand){
   const c=prog[bar%prog.length],decay=Math.exp(-2*inBeat);
   [0,2,4].forEach((s,k)=>{const f=hz(48+S.key+SCALES.major[(c+s)%7]);let g=0;for(let h=1;h<=5;h++)g+=Math.sin(2*Math.PI*f*h*t+k)/h;const p=[0.15,0.85,0.2][k];L[i]+=0.2*g*decay*(1-p);R[i]+=0.2*g*decay*p});
   const b=0.3*Math.sin(2*Math.PI*hz(36+S.key+SCALES.major[c])*t)+0.5*rnd()*Math.exp(-40*inBeat);L[i]+=b;R[i]+=b;
  }
 }
 return [L,R];
}
test('finds the lead melody, alone and in a band mix, plus tempo, key and chords',async()=>{
 setup({key:7});const notes=[71,74,76,72,74,69],prog=[0,4,5,3];
 for(const kind of ['vocal','mix']){
  const [L,R]=fakeSong(notes,prog,80,kind==='mix'),out=await extractMelody(L,R,{kind,lead:'female'});
  const want=t=>notes[Math.floor(t/3)],inside=out.filter(x=>x.t%3>0.15&&x.t%3<2.85),ok=inside.filter(x=>x.m!=null&&Math.abs(x.m-want(x.t))<0.6);
  assert.ok(ok.length/inside.length>0.9,`${kind}: ${ok.length}/${inside.length}`);
  if(kind==='mix'){
   const an=await analyzeBacking(L,R);assert.equal(an.bpm,80);assert.equal(an.key,7);assert.equal(an.mode,'major');
   assert.deepEqual(guessChords(an,{key:7,mode:'major',bpm:80,bpb:4,start:0,bars:6}),[0,4,5,3,0,4]);
  }
 }
});

test('finds a tempo with a half in it',async()=>{
 setup({key:7});const [L,R]=fakeSong([71,74,76,72,74,69,71,74],[0,4,5,3],73.5,true);
 assert.equal((await analyzeBacking(L,R)).bpm,73.5);
});

test('every sound example on the Learn page matches what the page says',()=>{
 globalThis.document={addEventListener(){}};
 vm.runInThisContext(fs.readFileSync(path.join(__dirname,'../js/learn.js'),'utf8').replace("'use strict';",'')+';globalThis.setLn=(s,d)=>{lnSize=s;lnDir=d};',{filename:'learn.js'});
 const gap=id=>lnExample(id).filter(x=>x.lead!=null&&x.harm!=null).map(x=>x.harm-x.lead),inC=m=>SCALES.major.includes(mod(m,12));
 assert.ok(gap('octave').every(d=>d===-12));assert.ok(gap('sixth').every(d=>ivShort(d)==='6th'));
 assert.equal(vsMelody(gap('am')[0]),'6th below the melody');assert.equal(ivShort(gap('rub')[0]),'3rd');assert.equal(ivShort(gap('settle')[0]),'4th');
 assert.equal(vsMelody(gap('up3')[0]),'3rd above the melody');assert.equal(vsMelody(gap('down6')[0]),'6th below the melody');
 for(const x of lnExample('hold'))assert.ok(x.chord.some(m=>sameNote(m,x.harm))&&x.chord.some(m=>sameNote(m,x.lead)));
 for(const [steps,name] of [[2,'3rd'],[3,'4th'],[4,'5th'],[5,'6th'],[7,'same']])for(const dir of [1,-1]){setLn(steps,dir);assert.ok(gap('ivBoth').every(d=>ivShort(d)===name&&Math.sign(d)===dir),name+dir);assert.ok(lnHarm().every(inC))}
});

test('the next note is announced early, and short gaps do not count as rests',()=>{
 const l=[{s:1,e:1.9,m:60},{s:2,e:2.9,m:60},{s:3,e:3.9,m:62},{s:6,e:7,m:62},{s:7.1,e:8,m:59}],at=(t,to=8)=>{const c=nextChange(l,t,to);return [c.now&&c.now.m,c.next&&c.next.s]};
 assert.deepEqual(at(0),[null,1]);assert.deepEqual(at(1.5),[60,3]);assert.deepEqual(at(1.95),[60,3]);
 assert.deepEqual(at(3.95),[null,6]);assert.deepEqual(at(3.5),[62,7.1]);assert.deepEqual(at(3.5,6),[62,null]);assert.deepEqual(at(7.5),[59,null]);assert.deepEqual(at(9),[null,null]);
});
test('the melody and the voice are drawn where they can be compared with the line',()=>{
 const mel=line([72,74,72]);
 assert.equal(melodyOctave(line([57,59,57]),mel),-12); // stays above, a 3rd away
 assert.equal(melodyOctave(line([76,77,76]),mel),0);
 assert.equal(voiceSpot(55,64,67,60,70),67); // the melody an octave down lands on the melody
 assert.equal(voiceSpot(52.3,64,67,60,70),64.3); // your line an octave down lands on your line
 assert.equal(voiceSpot(62,64,67,60,70),62);assert.equal(voiceSpot(41,64,67,58,71),65);
});

test('notes can be shown as letters, scale numbers or do re mi',()=>{
 setup({key:7});const show=(names,ms)=>{S.set.names=names;return ms.map(noteName).join(' ')},g=[67,69,71,72,74,76,78,55];
 assert.equal(show(undefined,g),'G4 A4 B4 C5 D5 E5 F#5 G3');assert.equal(show('num',g),'1 2 3 4 5 6 7 1');assert.equal(show('sol',g),'Do Re Mi Fa Sol La Ti Do');
 assert.equal(show('num',[73,65]),'#4 b7');assert.equal(letterName(67),'G4');assert.equal(S.chords[0].name,'C');
 setup({key:9,mode:'minor',prog:'Am'});assert.equal(show('num',[69,71,72,74,76,77,79]),'1 2 3 4 5 6 7');assert.equal(show('sol',[69,72]),'Do Me');
});
test('the last chord rings on for one bar, so a held note still has a harmony',()=>{
 setup({prog:'C | G'});assert.equal(chordAt(7.9).name,'G');assert.equal(chordAt(9).name,'G');assert.equal(chordAt(12.1),null);assert.equal(chordAt(-1),null);
 const h=suggestLine([{s:4,e:8,m:59},{s:8.2,e:11,m:59}]);assert.ok(h.every(n=>roleIn(S.chords[1],n.m)));
});
test('a changed harmony note stays through a new key, tempo, range and part, and goes when its chord or melody note changes',()=>{
 setup({part:'below'});const mel=line([67,71,72,69]),was=suggestLine(mel).map(n=>n.m);
 const n=suggestLine(mel)[1],pick=noteChoices(n).find(p=>p!==n.m);assert.ok(roleIn(chordAt(n.s+1),pick)&&!sameNote(pick,71));
 changeNote(mel[1],pick,0);
 const got=()=>suggestLine(mel).map(n=>n.m),want=was.map((m,i)=>i===1?pick:m);
 assert.deepEqual(got(),want);assert.equal(suggestLine(mel)[1].was,was[1]);assert.ok(noteChoices(suggestLine(mel)[1]).includes(was[1]));
 S.part='above';assert.equal(suggestLine(mel)[1].was,undefined);S.part='below';
 const up=JSON.parse(JSON.stringify(mel)).map(x=>({...x,m:x.m+2}));S.key=2;S.chords=parseProg('D | A | Bm | G').chords;S.set.myHigh=80;
 assert.equal(suggestLine(up)[1].m,pick+2);S.key=0;S.chords=parseProg('C | G | Am | F').chords;
 S.set.myHigh=55;const low=suggestLine(mel);assert.ok(low.shift<0);assert.equal(low[1].m,pick+low.shift);S.set.myHigh=80;
 S.chords=parseProg('C | Em | Am | F').chords;assert.equal(suggestLine(mel)[1].was,undefined);
 S.chords=parseProg('C | G | Am | F').chords;mel[1].m=74;assert.equal(suggestLine(mel)[1].was,undefined);mel[1].m=71;
 changeNote(mel[1],null,0);assert.deepEqual(got(),was);assert.equal(mel[1].own,undefined);
});
