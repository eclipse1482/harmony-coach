'use strict';
/* Chord charts as text: reading a pasted chart, changing its key, and turning the pieces of a PDF page into text.
   The chart is kept exactly as it was typed or pasted. A key change is only worked out when the chart is shown,
   so going back to the first key always gives the first chords. */
const CHART_KEYS={major:['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B'],minor:['Cm','C#m','Dm','Ebm','Em','Fm','F#m','Gm','G#m','Am','Bbm','Bm']};
const LETTERS='CDEFGAB';
const CHORD_RE=/^[A-G][#b]?(?:maj|min|mi|ma|m|M|dim|aug|sus|add|omit|no|alt|°|º|o(?=7)|ø|Δ|\+|-|[#b]?(?:13|11|10|[2-9])|\((?:maj|sus|add|no|omit|[#b+-]|\d|,)+\))*(?:\/[A-G][#b]?)?$/;
const FILLER_RE=/^(?:\|+:?|:?\|+|\/+|-+|–|—|%|\.+|\*+|,|~|N\.?C\.?|\(?[x×]\s?\d+\)?|\(?\d+[x×]\)?)$/i; // what may stand between chords
const SECTION_RE=/^(?:(?:half|double|full|final|last|1st|2nd|3rd|repeat)\s+)?(?:intro(?:duction)?|verse|vers|pre[- ]?chorus|post[- ]?chorus|chorus|refrain|bridge|tag|outro|ending|interlude|instrumental|turnaround|vamp|breakdown|solo|channel|coda|hook|link|tacet)(?:\s*(?:\d+[a-z]?|[a-d]|[ivx]+))?(?:\s*[&,/+-]\s*\d+)*(?:\s*\(?\s*(?:[x×]\s*\d+|\d+\s*[x×]|repeat|half[- ]time)\s*\)?)?$/i;

const plainSigns=s=>String(s).replace(/♯/g,'#').replace(/♭/g,'b');
const pcOf=n=>mod(NOTE_PC[n[0]]+(n[1]==='#'?1:n[1]==='b'?-1:0),12);
/* The chord in a word, without brackets around it: "(G/B)" is "G/B". Null when it is not a chord. */
function chordIn(word){
 let w=plainSigns(word).replace(/,$/,'');
 if(CHORD_RE.test(w))return w;
 w=w.replace(/^\(/,'').replace(/\)$/,'');
 return CHORD_RE.test(w)?w:null;
}
/* A word made of chords only, such as "G", "(G)" or "G-D-Em". */
const chordWord=w=>!!chordIn(w)||(/[-–|]/.test(w)&&w.split(/[-–|]+/).filter(Boolean).length>1&&w.split(/[-–|]+/).filter(Boolean).every(chordIn));
function isChordLine(line){
 const words=line.trim().split(/\s+/).filter(Boolean);
 return words.some(chordWord)&&words.every(w=>chordWord(w)||FILLER_RE.test(w));
}
/* "Verse 1", "[Verse 1]" or "CHORUS:". Returns the name, or null. */
function sectionName(line){
 const t=line.trim(),b=t.match(/^\[([^\]]+)\]:?$/);
 if(b)return chordIn(b[1].trim())?null:b[1].trim();
 const n=t.replace(/^\((.*)\)$/,'$1').replace(/\s*[:.]$/,'').trim();
 return SECTION_RE.test(n)?n:null;
}

/* "Note: Breakdown" says how to play a section. The chart shows it without "Note:". Returns the words, or null. */
const noteIn=line=>{const m=line.match(/^\s*note:\s*(\S.*)$/i);return m&&m[1].trim()};
/* ---------- reading a chart ---------- */
const DIRECTIVE_SECTION={soc:'Chorus',start_of_chorus:'Chorus',sov:'Verse',start_of_verse:'Verse',sob:'Bridge',start_of_bridge:'Bridge'};
/* Splits a line at chord columns. Chords past the end of the words get spaces under them. */
function placeChords(lyric,chords){
 const last=chords.length?chords[chords.length-1].col:0,text=lyric.padEnd(last),parts=[];
 if(!chords.length||chords[0].col>0)parts.push({chord:'',text:text.slice(0,chords.length?chords[0].col:undefined)});
 chords.forEach((c,i)=>parts.push({chord:c.chord,text:text.slice(c.col,chords[i+1]?chords[i+1].col:undefined)}));
 return parts;
}
/* Returns lines: {type:'section',text}, {type:'note',text}, {type:'gap'}, {type:'chords',parts} for chords alone, and {type:'words',parts}. */
function parseChart(text){
 const src=plainSigns(text).replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ').replace(/[\u200b\ufeff]/g,'').split('\n').map(l=>{
  let out='';for(const ch of l)out+=ch==='\t'?' '.repeat(8-out.length%8):ch;return out.trimEnd();
 }),out=[];
 const gap=()=>{if(out.length&&out[out.length-1].type!=='gap')out.push({type:'gap'})};
 for(let i=0;i<src.length;i++){
  const line=src[i];let m;
  if(!line.trim()){gap();continue}
  if((m=line.trim().match(/^\{\s*([\w-]+)\s*(?::\s*(.*?)\s*)?\}$/))){
   const d=m[1].toLowerCase();
   if(DIRECTIVE_SECTION[d])out.push({type:'section',text:m[2]||DIRECTIVE_SECTION[d]});
   else if(/^(c|comment|ci|comment_italic|cb)$/.test(d)&&m[2])out.push({type:'section',text:m[2]});
   continue;
  }
  const name=sectionName(line);
  if(name){out.push({type:'section',text:name});continue}
  const note=noteIn(line);
  if(note){out.push({type:'note',text:note});continue}
  // "Intro: G  D  Em  C"
  if((m=line.match(/^\s*\[?([^\]:|]+?)(?:\]|:)\s*(.+)$/))&&!isChordLine(line)&&SECTION_RE.test(m[1].trim())&&(isChordLine(m[2])||/\[[^\]]+\]/.test(m[2]))){
   out.push({type:'section',text:m[1].trim()});src[i--]=m[2];continue;
  }
  if(isChordLine(line)){
   const next=src[i+1];
   if(next&&next.trim()&&!isChordLine(next)&&!sectionName(next)&&!noteIn(next)&&!/^\s*\{.*\}\s*$/.test(next)&&!inlineChords(next)){
    const chords=[...line.matchAll(/\S+/g)].map(x=>({chord:x[0],col:x.index}));
    // A chord right before a word belongs to the word.
    chords.forEach((c,k)=>{if(next[c.col]===' '&&/\S/.test(next[c.col+1]||'')&&!(chords[k+1]&&chords[k+1].col<=c.col+1))c.col++});
    out.push({type:'words',parts:placeChords(next,chords)});i++;
   }else out.push({type:'chords',parts:[...line.trim().matchAll(/(\S+)(\s*)/g)].map(x=>({chord:x[1],text:' '.repeat(Math.min(x[2].length,6))}))});
   continue;
  }
  out.push({type:'words',parts:inlineChords(line)||[{chord:'',text:line}]});
 }
 while(out.length&&out[out.length-1].type==='gap')out.pop();
 return out;
}
/* "[G]Amazing [C]grace". Null when the line has no chords in brackets. */
function inlineChords(line){
 const parts=[];let rest=0,found=false;
 for(const m of line.matchAll(/\[([^\]]*)\]/g)){
  const c=m[1].trim();if(!chordWord(c)&&!FILLER_RE.test(c))continue;
  found=found||chordWord(c);
  const before=line.slice(rest,m.index);
  if(parts.length)parts[parts.length-1].text=before;else if(before)parts.push({chord:'',text:before});
  parts.push({chord:c,text:''});rest=m.index+m[0].length;
 }
 if(!found)return null;
 parts[parts.length-1].text=line.slice(rest);
 return parts;
}

/* ---------- keys ---------- */
const keyRoot=k=>k.replace(/m$/,''),isMinorKey=k=>/m$/.test(k);
function chartChords(text){return parseChart(text).flatMap(l=>(l.parts||[]).flatMap(p=>p.chord.split(/[-–|]+/).map(chordIn).filter(Boolean)))}
/* The most likely key: the one whose own chords are used most, with extra weight on the first and last chord. */
function guessKey(text){
 const chords=chartChords(text);if(!chords.length)return null;
 const minorish=c=>/^[A-G][#b]?(?:m(?!a)|min|mi|-|dim|°|º|o)/.test(c),triads={major:['','m','m','','','m','m'],minor:['m','m','','m','m','','']};
 let best=null,score=-1;
 for(const mode of ['major','minor'])CHART_KEYS[mode].forEach(key=>{
  const home=pcOf(keyRoot(key));let s=0;
  chords.forEach((c,i)=>{
   const at=SCALES[mode].indexOf(mod(pcOf(c)-home,12)),fits=at>=0&&(triads[mode][at]==='m')===minorish(c);
   if(fits)s+=1;else if(at<0)s-=0.5;
   if(fits&&at===0)s+=(i===0?0.1:0)*chords.length+(i===chords.length-1?0.15:0)*chords.length+0.1;
  });
  if(s>score+1e-9){score=s;best=key}
 });
 // Flats or sharps the way the chart writes them.
 const other={Db:'C#','F#':'Gb',Ab:'G#','C#m':'Dbm',Ebm:'D#m','G#m':'Abm',Bbm:'A#m'}[best];
 return other&&chords.some(c=>c.startsWith(keyRoot(other)))&&!chords.some(c=>c.startsWith(keyRoot(best)))?other:best;
}
/* Moves one chord from one key to another. Letters move by the same number of steps as the key,
   so Bb in F becomes Eb in Bb, never D#. */
function moveNote(note,from,to){
 const step=mod(LETTERS.indexOf(to[0])-LETTERS.indexOf(from[0]),7),pc=mod(pcOf(note)+pcOf(to)-pcOf(from),12);
 const letter=LETTERS[(LETTERS.indexOf(note[0])+step)%7],off=mod(pc-NOTE_PC[letter]+6,12)-6;
 const name=off===0?letter:off===1?letter+'#':off===-1?letter+'b':null;
 // Names that are right on paper but hard to read while playing.
 return !name||['E#','B#','Cb','Fb'].includes(name)?(off>0?SHARP:FLAT)[pc]:name;
}
function moveChord(word,fromKey,toKey){
 if(fromKey===toKey||!chordWord(word))return word;
 const from=keyRoot(fromKey),to=keyRoot(toKey);
 return plainSigns(word).replace(/(^|[(\/\-–|])([A-G][#b]?)/g,(all,pre,note)=>pre+moveNote(note,from,to));
}

/* ---------- what a chart says about itself ---------- */
const KEY_RE=/(?:^|[\s(|,;•·-])(?:original\s+)?key(?:\s+of)?\s*[:=–-]?\s*\(?([A-G][#b♯♭]?)\s*(m(?:in(?:or)?)?(?![a-z])|minor)?(?![\w#])/i;
/* Finds the title and key, and takes the title line out of the text, because the app shows it above the chart. */
function readChart(text){
 const lines=String(text).replace(/\r\n?/g,'\n').split('\n');let title='',key=null;
 const dir=n=>{const i=lines.findIndex(l=>new RegExp(`^\\s*\\{\\s*(?:${n})\\s*:`,'i').test(l));return i<0?null:lines.splice(i,1)[0].replace(/^[^:]*:\s*|\s*\}\s*$/g,'')};
 title=dir('title|t')||'';
 const k=dir('key');if(k&&(k.trim().match(/^[A-G][#b]?m?$/)))key=k.trim();
 const plain=lines.map(l=>plainSigns(l));
 const start=plain.findIndex(l=>isChordLine(l)||sectionName(l)||inlineChords(l)||/^\s*\{/.test(l)||(/^[^:]+:/.test(l)&&isChordLine(l.replace(/^[^:]+:/,''))));
 if(!key)for(const l of plain){const m=l.length<120&&l.match(KEY_RE);if(m){key=m[1][0].toUpperCase()+m[1].slice(1)+(m[2]?'m':'');break}}
 if(!title&&start>0){
  const i=lines.findIndex(l=>l.trim());
  if(i<start&&!/^\s*(?:key|tempo|bpm|capo|time)\b/i.test(lines[i])){title=lines[i].trim();lines.splice(i,1)}
 }
 title=title.replace(/\s*[-–|(]*\s*key(?:\s+of)?\s*[:=–-]?\s*[A-G][#b♯♭]?m?(?![\w#]).*$/i,'').slice(0,200);
 return {title,key,text:lines.join('\n').replace(/^(?:[ \t]*\n)+/,'').trimEnd()};
}

/* ---------- PDF pages ---------- */
/* Puts the pieces of text on a PDF page back into lines, with each chord over the letter it was printed above.
   items: {str,x,y,w,h} with y going up. widthTo(str,i,item) is the part of the width that the first i letters take, 0 to 1.
   signAt(x0,x1,y,h) looks at the picture of the page and says if there is a "#" or "b" at that spot. */
function pageToText(items,pageWidth,widthTo=(s,i)=>i/s.length,signAt=()=>null){
 items=items.filter(i=>i.str.trim()&&i.h>0).map(i=>({...i,str:pdfSigns(i.str)}));
 // Each column by itself, because words beside a chord line would hide that it is one.
 const columns=splitColumns(groupLines(items),pageWidth).map(c=>{addSigns(c,widthTo,signAt);return groupLines(c)});
 const tagged=columns.some(c=>c.some(l=>hasTag(l.items)));
 return columns.map(c=>columnToText(c,widthTo,tagged)).filter(Boolean).join('\n\n');
}
/* Sharps and flats from music fonts, and from symbol fonts that add F000 to every letter. */
const pdfSigns=s=>plainSigns(s.replace(/[\uf021-\uf07e]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xf000)).replace(/[\ue262\ue10e\uff03\ufe5f]/g,'#').replace(/[\ue260\ue10d]/g,'b'));
/* Many PDFs draw the sharp or flat of a chord as a shape, or with a font that doesn't say what it is.
   "F#m" then reads as "F m", and "C#" as "C". This finds those spots and puts the sign back. Changes items. */
const SUFFIX_RE=/^(?:m(?:aj|in|i)?|M|maj|dim|aug|sus|add|°|ø|\+|\d)[\w#+°ø()]*(?:\/[A-G]?[#b]?)?$/;
function addSigns(items,widthTo,signAt){
 for(const l of groupLines(items)){
  const cells=[];
  for(const it of l.items)for(let i=0;i<it.str.length;i++)if(it.str[i].trim())cells.push({c:it.str[i],it,i,x:it.x+it.w*widthTo(it.str,i,it),e:it.x+it.w*widthTo(it.str,i+1,it)});
  // Only lines made of chords, where a lost sign may have cut a chord in two.
  let text='';cells.forEach((a,k)=>{const p=cells[k-1];if(p&&(a.x-p.e>0.15*l.h||(a.it===p.it&&a.i>p.i+1)))text+=' ';a.at=text.length;text+=a.c});
  const words=text.split(' ');
  if(!words.some(chordWord)||!words.every(w=>chordWord(w)||FILLER_RE.test(w)||SUFFIX_RE.test(w)))continue;
  const add=[];
  cells.forEach((a,k)=>{
   const p=cells[k-1],n=cells[k+1],starts=a.at===0||/[\s(\/|–-]/.test(text[a.at-1]);
   if(!/[A-G]/.test(a.c)||!starts||(n&&/[#b]/.test(n.c)&&n.x-a.e<0.3*l.h))return;
   if(items.some(o=>o!==a.it&&o.x<a.e+0.3*l.h&&o.x+o.w>a.e+0.1*l.h&&Math.abs(o.y-a.it.y)<0.7*l.h))return; // text that is known, such as a raised "add4"
   const room=(n?n.x:Infinity)-a.e;if(room<0.18*l.h)return;
   const rest=n&&room<l.h&&/^\s/.test(text.slice(a.at+1))?text.slice(n.at).split(' ')[0]:'',cut=SUFFIX_RE.test(rest)||(rest[0]==='/'&&room<0.9*l.h);
   // Without a picture, a chord cut in two still shows that a sign is missing. The usual ones are F# C# G# D# A#, and Bb Eb.
   const sign=signAt(a.e,Math.min(a.e+room,a.e+0.85*l.h),a.it.y,l.h)||(cut?/[BE]/.test(a.c)?'b':'#':null);
   if(!sign)return;
   const s=a.it.str;
   if(n&&n.it===a.it)add.push(()=>{a.it.str=a.it.str.slice(0,a.i+1)+sign+a.it.str.slice(a.i+(cut?n.i-a.i:2))});
   else if(s.slice(a.i+1).trim()===''){add.push(()=>{a.it.w=a.e-a.it.x;a.it.str=a.it.str.slice(0,a.i+1);items.push({...a.it,str:sign,x:a.e,w:cut?room:Math.min(room,0.55*l.h)})})}
  });
  add.reverse().forEach(f=>f()); // from the right, so the places further left stay correct
 }
}
function groupLines(items){
 const lines=[];
 for(const it of [...items].sort((a,b)=>b.y-a.y)){
  // Small raised signs, such as the 4 in a sus4, stay with their chord.
  const l=lines.find(l=>Math.abs(l.y-it.y)<=0.5*Math.max(l.h,it.h));
  if(l){l.items.push(it);if(it.h>l.h){l.h=it.h;l.y=it.y}}else lines.push({y:it.y,h:it.h,items:[it]});
 }
 // A sharp or flat printed high up, right behind a letter, belongs to that letter.
 for(const l of [...lines])if(l.items.every(i=>/^[#b]$/.test(i.str.trim()))){
  const homes=l.items.map(i=>lines.find(o=>o!==l&&Math.abs(l.y-o.y)<1.1*o.h&&o.items.some(q=>/[A-G]\s*$/.test(q.str)&&Math.abs(q.x+q.w-i.x)<0.35*o.h)));
  if(homes.every(Boolean)){l.items.forEach((i,k)=>homes[k].items.push(i));lines.splice(lines.indexOf(l),1)}
 }
 lines.sort((a,b)=>b.y-a.y).forEach(l=>l.items.sort((a,b)=>a.x-b.x));
 return lines;
}
/* Finds an empty strip down the middle of a two-column page. Returns the items of each part in reading order. */
function splitColumns(lines,width){
 const runs=lines.flatMap(l=>{
  const out=[];
  for(const it of l.items){const r=out[out.length-1];if(r&&it.x-r.e<1.2*l.h){r.e=Math.max(r.e,it.x+it.w);r.items.push(it)}else out.push({s:it.x,e:it.x+it.w,y:l.y,items:[it]})}
  return out;
 });
 for(const r of runs)r.head=hasTag(r.items)||!!sectionName(r.items.map(i=>i.str.trim()).join(' '));
 const all=[runs.flatMap(r=>r.items)];if(runs.length<16&&!runs.some(r=>r.head))return all;
 const top=Math.max(...runs.map(r=>r.y)),height=top-Math.min(...runs.map(r=>r.y));
 // Small print at the foot of the page, with clear space above it, belongs to neither column.
 const up=[...runs].sort((a,b)=>a.y-b.y),ys=up.map(r=>r.y),size=r=>Math.max(...r.items.map(i=>i.h)),usual=runs.map(size).sort((a,b)=>a-b)[runs.length>>1];
 const gap=ys.findIndex((y,i)=>i&&y-ys[i-1]>42&&(y-ys[0]<height*0.15||(ys[i-1]-ys[0]<height*0.1&&up.slice(0,i).every(r=>size(r)<0.8*usual)))),small=gap>0?ys[gap-1]:-Infinity;
 let best=null;
 for(let x=width*0.35;x<=width*0.65;x+=width*0.01){
  const cross=runs.filter(r=>r.s<x&&r.e>x),head=cross.filter(r=>top-r.y<height*0.2),foot=cross.filter(r=>top-r.y>height*0.93);
  if(head.length+foot.length<cross.length)continue;
  const above=head.length?Math.min(...head.map(r=>r.y)):Infinity,below=Math.max(small,...foot.map(r=>r.y));
  const body=runs.filter(r=>r.y<above&&r.y>below),L=body.filter(r=>r.e<=x),R=body.filter(r=>r.s>=x);
  // In a real column many lines start at the same place.
  const starts=R.map(a=>R.filter(b=>Math.abs(b.s-a.s)<3)).sort((a,b)=>b.length-a.length)[0]||[],edge=starts.length;
  // A section heading with its lines under it is a column too, however short, as on the last page.
  const titled=L.length>0&&R.some(r=>r.head&&R.some(o=>!o.head&&o.y<r.y));
  if(!titled&&(runs.length<16||L.length<8||R.length<6||edge<4))continue;
  const room=Math.min(x-Math.max(...L.map(r=>r.e)),Math.min(...R.map(r=>r.s))-x);
  // The column starts at its first heading, which may stand further in than the words. Things above it, such as the key and tempo in the corner, belong to the top of the page.
  const first=Math.max(...[...starts,...R.filter(r=>r.head)].map(r=>r.y)),corner=R.filter(r=>r.y>first+2*r.items[0].h);
  const high=corner.length?Math.min(...corner.map(r=>r.y))-1:Infinity,isTop=r=>r.y>=above||r.y>=high;
  // Notes at the right edge of the left column start further left than the right column does.
  const stray=R.filter(r=>!isTop(r)&&r.s<starts[0].s-3).length;
  if(!best||stray<best.stray||(stray===best.stray&&room>best.room))best={room,stray,parts:[runs.filter(isTop),L.filter(r=>!isTop(r)),R.filter(r=>!isTop(r)),runs.filter(r=>r.y<=below)]};
 }
 return best?best.parts.filter(p=>p.length).map(p=>p.flatMap(r=>r.items)):all;
}
const PAGE_RE=/(?:^|\s+)page:?\s*\d+(?:\s*(?:of|\/)\s*\d+)?$/i;
/* Some charts print a small tag in a circle before each section ("V1 VERSE 1"), and the order of the song as a row of them.
   The tags are left out of the text, but on a page that has them they say what is a section and what is only a note. */
function hasTag(items){
 const [tag,...rest]=items,name=rest.map(i=>i.str.trim()).join(' ');
 return rest.length>0&&/^[A-Z][a-z]?\d{0,2}$/.test(tag.str.trim())&&rest.every(i=>tag.h<0.8*i.h)&&(!!sectionName(name)||(/[A-Z]{3}/.test(name)&&!/[a-z]/.test(name)));
}
const isSongMap=s=>{const w=s.split(/\s+/);return w.length>4&&w.every(x=>/^[A-Z][a-z]?\d{0,2}$/.test(x))&&!isChordLine(s)};
function columnToText(lines,widthTo,tagged){
 // One string per line, and where each letter starts on the page.
 const rows=lines.map(l=>{
  let str='',xs=[],end=null;
  for(const it of l.items){
   if(end!=null&&it.x-end>0.15*l.h&&!/\s$/.test(str)&&!/^\s/.test(it.str)){str+=' ';xs.push(end)}
   for(let i=0;i<it.str.length;i++)xs.push(it.x+it.w*widthTo(it.str,i,it));
   str+=it.str;end=it.x+it.w;
  }
  const lead=str.length-str.trimStart().length;
  const all=str.trimEnd(),line=all.trim().replace(PAGE_RE,''),tag=hasTag(l.items),skip=lead+(tag?line.match(/^\S+\s+/)[0].length:0);
  str=line.slice(skip-lead);
  return {y:l.y,h:l.h,str,xs:xs.slice(skip,skip+str.length),end,tag};
 }).filter((r,i,a)=>r.str&&!isSongMap(r.str)&&!(/^\d(\s+\d)*$/.test(r.str)&&a[i+1]&&isSongMap(a[i+1].str)));
 // With tags, "Breakdown" without one says how to play its section, and a tagged name is a section even if it isn't a known one.
 // The other notes stand right below the heading, in smaller print than the chords and words.
 if(tagged){
  const sizes=rows.filter(r=>isChordLine(r.str)).map(r=>r.h).sort((a,b)=>a-b),body=sizes[sizes.length>>1];let under=null;
  for(const r of rows){
   const known=sectionName(r.str);
   if(r.tag){under=r;if(!known)r.str=`[${r.str}]`;continue}
   if(isChordLine(r.str)||!(known||(under&&r.h<0.96*(body||0.92*under.h))))under=null;
   else r.str='Note: '+r.str;
  }
 }
 const out=[];
 rows.forEach((r,i)=>{
  if(r.used)return;
  const prev=rows[i-1],next=rows[i+1];
  if(prev&&(sectionName(r.str)||prev.y-r.y>2.4*Math.max(r.h,prev.h))&&out[out.length-1]!=='')out.push('');
  if(!isChordLine(r.str)){out.push(r.str);return}
  const words=[...r.str.matchAll(/\S+/g)].map(m=>({chord:m[0],x:r.xs[m.index],e:m.index+m[0].length<r.xs.length?r.xs[m.index+m[0].length]:r.end}));
  if(!next||isChordLine(next.str)||sectionName(next.str)||r.y-next.y>2.4*Math.max(r.h,next.h)){
   out.push(words.map((w,k)=>w.chord+(words[k+1]?' '.repeat(Math.max(1,Math.min(6,Math.round((words[k+1].x-w.e)/(0.6*r.h))))):'')).join(''));return;
  }
  next.used=true;
  const letter=(next.end-next.xs[0])/next.str.length,end=next.str.length;
  words.forEach(w=>{
   if(w.x>=next.end){w.col=end+Math.round((w.x-next.end)/letter);return}
   w.col=0;next.xs.forEach((x,k)=>{if(Math.abs(x-w.x)<Math.abs(next.xs[w.col]-w.x))w.col=k});
  });
  words.forEach((w,k)=>{if(k&&w.col<=words[k-1].col)w.col=words[k-1].col+1});
  const fits=words.every((w,k)=>!k||w.col>words[k-1].col+words[k-1].chord.length);
  if(fits){let c='';words.forEach(w=>c=c.padEnd(w.col)+w.chord);out.push(c,next.str)}
  // Chords printed too close together to sit above the words in plain text go between the letters instead.
  else out.push(placeChords(next.str,words).map(p=>(p.chord?`[${p.chord}]`:'')+p.text).join(''));
 });
 return out.join('\n').replace(/^\n+/,'').trimEnd();
}
