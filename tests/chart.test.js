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

/* Made-up pages with the layout of a printed chart: headings stand further in than the words, with a label before them and notes at the right. */
const printed=()=>{
 const items=[],put=(str,x,y,h=13)=>items.push({str,x,y,w:str.length*h*0.5,h});
 const head=(x,y,label,name)=>{put(label,x+6,y+1,10);put(name,x+22,y,15)},fsm7=(x,y)=>{put('F',x,y);put('m',x+11,y);put('7',x+18,y+3,10)};
 return {items,put,head,fsm7,read:()=>pageToText(items,612).replace(/\n+/g,'\n').split('\n')};
};
test('a right column that starts with a heading and notes stays out of the left one',()=>{
 const p=printed();p.put('My Song',69,-72,23);p.put('Page: 1/2',500,-73,10);
 'I V1 C It V2 E'.split(' ').forEach((s,i)=>p.put(s,75+i*60,-112,10));
 p.head(69,-147,'I','INTRO');p.put('Pads in',240,-161,12);p.put('A',69,-178);p.fsm7(110,-178);p.put('D',143,-178);
 p.head(69,-215,'V1','VERSE 1');p.head(330,-147,'C','CHORUS');p.put('Band in',500,-161,12);p.put('Breakdown',485,-174,12);
 for(let i=0;i<5;i++){p.put('A',86,-240-i*30);p.put('left words here',69,-251-i*30);p.fsm7(347,-193-i*30);p.put('right words here',330,-204-i*30)}
 assert.deepEqual(p.read(),['My Song','INTRO','Note: Pads in','A    F#m7 D','VERSE 1',...Array(5).fill(['   A','left words here']).flat(),
  'CHORUS','Note: Band in','Note: Breakdown',...Array(5).fill(['   F#m7','right words here']).flat()]);
});
test('a last page with a short right column and small print far below it',()=>{
 const p=printed();p.put('My Song',69,-65,15);p.put('Page: 2/2',500,-63,10);
 for(let i=0;i<4;i++)p.put(`left words ${i}`,69,-134-i*28);
 p.head(69,-254,'O','OUTRO');p.put('A',69,-280);p.put('D',100,-280);
 p.head(330,-98,'E','ENDING');p.put('A',330,-120);p.put('E',360,-120);
 p.put('a product of nobody',132,-744,8);p.put('Writers: Nobody',455,-737,8);
 const t=p.read();
 assert.deepEqual(t.slice(0,9).map(s=>s.replace(/ +/g,' ')),['My Song','left words 0','left words 1','left words 2','left words 3','OUTRO','A D','ENDING','A E']);
 assert.equal(t.length,11);
});
test('the tags before sections say what is a section, and are left out',()=>{
 const p=printed();
 p.head(69,-100,'It','INTERLUDE');p.put('Breakdown',230,-114,12);p.put('A',69,-130);p.put('D',100,-130);
 p.head(69,-170,'Sh','SHOUT');p.put('A',69,-200);p.put('words to shout',69,-211);
 p.put('Breakdown',69,-240,15);p.put('D',69,-260);p.put('more words',69,-271); // as large as a heading, but without a tag
 p.head(69,-310,'Bd','BREAKDOWN');p.put('E',69,-330);
 const t=p.read();
 assert.deepEqual(t.map(s=>s.replace(/ +/g,' ')),['INTERLUDE','Note: Breakdown','A D','[SHOUT]','A','words to shout','Note: Breakdown','D','more words','BREAKDOWN','E']);
 assert.deepEqual(parseChart(t.join('\n')).filter(l=>l.type==='section').map(l=>l.text),['INTERLUDE','SHOUT','BREAKDOWN']);
});
test('notes under a heading are all notes, and never words to sing',()=>{
 const l=parseChart('Interlude\nNote: Breakdown\nNote: Full band\nA  D\nNote: softly\nD\nsome words');
 assert.deepEqual(l.map(x=>x.type),['section','note','note','chords','note','words']);
 assert.deepEqual(l.filter(x=>x.type==='note').map(x=>x.text),['Breakdown','Full band','softly']);
 const p=printed();p.head(69,-100,'C1','CHORUS 1');p.put('More layers',230,-114,12);p.put('first words without a chord',69,-130);p.put('A',69,-150);p.put('more words',69,-161);p.put('Printed by nobody',69,-175,8);
 assert.deepEqual(p.read(),['CHORUS 1','Note: More layers','first words without a chord','A','more words','Printed by nobody']);
});
