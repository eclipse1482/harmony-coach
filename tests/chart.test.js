'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path'),vm=require('vm');
for(const f of ['meter','theory','chart-text'])vm.runInThisContext(fs.readFileSync(path.join(__dirname,'../js',f+'.js'),'utf8'),{filename:f+'.js'});
const show=l=>l.parts.map(p=>(p.chord?`[${p.chord}]`:'')+p.text).join('');
const move=(s,a,b)=>s.split(' ').map(c=>moveChord(c,a,b)).join(' ');

test('chords are told apart from words',()=>{
 for(const c of ['G','F#m7','Bb/D','Cmaj7','Asus4','Esus','D2','A7sus4','F#m7b5','Cadd9','G(add9)','(G)','E♭','Bdim','Em7(b5)','C/E','Dm(maj7)','Co7'])assert.ok(chordIn(c),c);
 for(const w of ['Amazing','Be','Grace','Dad','Go','Add','Bad','Come','Each','Gone','H','Everything','g'])assert.equal(chordIn(w),null,w);
 assert.ok(isChordLine('| G  D/F# | Em  C | x2'));assert.ok(isChordLine('G-D-Em'));assert.ok(!isChordLine('A mighty fortress'));assert.ok(!isChordLine('| - |'));
});
test('chords over lyrics stay over the same letters',()=>{
 const p=parseChart('[Verse 1]\nG         C      G\nHere is a line of words\n\nChorus:\n[G]Sing it [D/F#]now');
 assert.deepEqual(p.map(l=>l.type),['section','words','gap','section','words']);
 assert.equal(show(p[1]),'[G]Here is a [C]line of[G] words'.replace('of[G] ','of [G]'));
 assert.equal(show(p[4]),'[G]Sing it [D/F#]now');assert.equal(p[3].text,'Chorus');
});
test('chords after the words, tabs, and chord-only lines',()=>{
 assert.equal(show(parseChart('G       D\nshort')[0]),'[G]short   [D]');
 assert.equal(show(parseChart('\tG\nlong enough words')[0]),'long eno[G]ugh words');
 const p=parseChart('Intro: G  D  Em');assert.equal(p[0].text,'Intro');assert.equal(p[1].type,'chords');
});
test('key changes spell chords for the new key and come back unchanged',()=>{
 assert.equal(move('G C D Em G/B F','G','Bb'),'Bb Eb F Gm Bb/D Ab');
 assert.equal(move('F Bb C Dm','F','E'),'E A B C#m');
 assert.equal(move('Em C G D/F# B7','Em','F#m'),'F#m D A E/G# C#7');
 assert.equal(move('G-D-Em (C) N.C. x2 |','G','A'),'A-E-F#m (D) N.C. x2 |');
 for(const a of CHART_KEYS.major)for(const b of CHART_KEYS.major)for(const c of ['C','F#m','Bb/D']){
  assert.equal(pcOf(moveChord(c,a,b)),mod(pcOf(c)+pcOf(b)-pcOf(a),12));assert.match(moveChord(c,a,b),/^[A-G][#b]?(m|\/[A-G][#b]?)?$/);
 }
});
test('the key is found from the chords',()=>{
 assert.equal(guessKey('G D Em C\nC G D G'),'G');assert.equal(guessKey('Em C G D\nC D Em'),'Em');
 assert.equal(guessKey('Bb Eb F Gm\nEb F Bb'),'Bb');assert.equal(guessKey('D A Bm G A D'),'D');assert.equal(guessKey('no chords here'),null);
});
test('title and key are read from the top of a chart',()=>{
 const r=readChart('My Test Song\nKey: Bb | Tempo: 72\n\nVerse 1\nBb     F\nwords here');
 assert.equal(r.title,'My Test Song');assert.equal(r.key,'Bb');assert.ok(r.text.startsWith('Key: Bb'));
 const c=readChart('{title: Other}\n{key: F#m}\n[F#m]la');assert.deepEqual([c.title,c.key,c.text],['Other','F#m','[F#m]la']);
 assert.equal(readChart('G   D\nwords').title,'');assert.equal(readChart('Song\nMonkey business\nG D').key,null);
 assert.equal(readChart('Song\nKey of A minor\nAm G').key,'Am');assert.equal(readChart('Song (Key of G)\nG D').title,'Song');
 assert.equal(readChart('Song Key - G | Tempo - 72\nG D').title,'Song');assert.equal(readChart('The Key of Dawn\nG D').title,'The Key of Dawn');
});
/* Fake PDF text where every letter is 6 wide. */
const at=(str,x,y,h=12)=>({str,x,y,w:str.length*6,h});
test('a PDF line keeps each chord over its letter',()=>{
 const t=pageToText([at('G',50,700),at('C',50+6*8,700),at('sus4',50+6*9,704,7),at('Here is some text',50,686),at('Verse 1',50,720)],600);
 assert.equal(t,'Verse 1\nG       Csus4\nHere is some text');
 const tight=pageToText([at('Gmaj7',50,700),at('C',50+6*5.4,700),at('Here is some text',50,686)],600);
 assert.equal(show(parseChart(tight)[0]),'[Gmaj7]Here [C]is some text');
});
test('two columns on a PDF page are read one after the other',()=>{
 const items=[at('Song title in the middle of a page that is wide',150,760)];
 for(let i=0;i<10;i++)items.push(at(`left line ${i}`,50,700-i*20),at(`right line ${i}`,330,700-i*20));
 items.push(at('Key - G',420,740));
 const t=pageToText(items,600).split('\n').filter(Boolean);
 assert.equal(t[0],'Song title in the middle of a page that is wide');assert.deepEqual([t[1],t[2],t[12]],['Key - G','left line 0','right line 0']);
});
test('sharps that the PDF text leaves out are put back',()=>{
 // "F" gap "m7": the sign was drawn as a shape. The picture says it is a sharp.
 const items=()=>[at('F',50,700),at('m7',64,700),at('E',110,700),at('B',150,700),at('Some words to sing here',50,686)];
 assert.match(pageToText(items(),600,undefined,(x)=>x<60?'#':x>150?'b':null).split('\n')[0],/^F#m7 +E +Bb$/);
 assert.match(pageToText(items(),600).split('\n')[0],/^F#m7 +E +B$/); // no picture: only the chord that was cut in two
 assert.match(pageToText([at('F',50,700),at('#',56,707,8),at('m',62,700),at('Words',50,686)],600).split('\n')[0],/^F#m$/);
 assert.match(pageToText([at('F\ue262m',50,700),at('Words',50,686)],600).split('\n')[0],/^F#m$/);
 assert.equal(pageToText([at('A m going',50,700)],600,undefined,()=>'#'),'A m going');
});

/* A made-up page in the style of printed worship charts: two columns, a raised sign that is only a picture, labels before sections. */
test('chords in one column are read right whatever stands beside them',()=>{
 const items=[],put=(str,x,y,h=12)=>items.push({str,x,y,w:str.length*h*0.5,h}),signs=[];
 const fsm=(x,y)=>{put('F',x,y);signs.push([x+6,y]);put('m',x+11,y)};
 put('My Song',60,780,20);put('Page: 1/2',480,780,9);
 'I V1 C1 V2 C2 E'.split(' ').forEach((s,i)=>put(s,60+i*30,760,9));
 for(const [x,name,dy] of [[60,'VERSE 1',0],[330,'CHORUS 2',-3]]){
  put(name[0]+name.slice(-1),x,730+dy,9);put(name,x+25,730+dy);
  for(let i=0;i<4;i++){const y=700+dy-i*60-(x>99?14:0);fsm(x,y);put('some made up words here',x,y-14);put('E',x,y-30);put('add4',x+6,y-27,9);put('and a few more words',x,y-44)}
 }
 put('Printed by nobody',100,412,8);
 // The picture shows ink wherever something is printed, also at the raised "add4".
 const text=pageToText(items,612,undefined,(x0,x1,y)=>signs.some(([x,sy])=>Math.abs(x-x0)<2&&Math.abs(sy-y)<2)?'#':items.some(i=>i.str==='add4'&&Math.abs(i.x-x0)<2&&Math.abs(i.y-y)<5)?'b':null);
 const part=n=>[n,...Array(4).fill('F#m\nsome made up words here\nEadd4\nand a few more words')].join('\n');
 assert.equal(text.replace(/\n+/g,'\n'),['My Song',part('VERSE 1'),part('CHORUS 2'),'Printed by nobody'].join('\n'));
});
