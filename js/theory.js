'use strict';
const SHARP=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const FLAT=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const SCALES={major:[0,2,4,5,7,9,11],minor:[0,2,3,5,7,8,10]};
const NOTE_PC={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const mod=(n,m)=>((n%m)+m)%m;
const ROLE_COL={R:'#3b82f6','3':'#ec4899','5':'#10b981','7':'#a78bfa'};
const roleCol=r=>ROLE_COL[r]||'#94a3b8';
const roleLabel=r=>({R:'Root','3':'3rd','5':'5th','7':'7th','2':'9th','4':'4th (sus)'})[r]||r;
const MOT={common:{k:'common',lbl:'same note',col:'#10b981'},step:{k:'step',lbl:'step',col:'#22d3ee'},skip:{k:'skip',lbl:'small jump',col:'#f97316'},leap:{k:'leap',lbl:'big jump',col:'#f43f5e'}};
const IVCOL={sweet:'#10b981',open:'#3b82f6',tense:'#f97316',unison:'#f43f5e'};
const TGT={t3u:{st:2,lbl:'3↑',name:'3rd above'},t3d:{st:-2,lbl:'3↓',name:'3rd below'},t5u:{st:4,lbl:'5↑',name:'5th above'},t5d:{st:-4,lbl:'5↓',name:'5th below'}};

function useFlats(){const k=S.mode==='minor'?mod(S.key+3,12):S.key;return [1,3,5,8,10].includes(k)}
function pcName(pc){return (useFlats()?FLAT:SHARP)[mod(pc,12)]}
function letterName(m){m=Math.round(m);return pcName(m)+(Math.floor(m/12)-1)}
/* Notes can be shown as letters, as numbers in the song's scale, or as do re mi. 1 and Do are always the key's home note.
   Numbers and do re mi leave the octave out. Chords and keys always use letters. */
const SCALE_NUM={major:['1','#1','2','b3','3','4','#4','5','b6','6','b7','7'],minor:['1','b2','2','3','#3','4','#4','5','6','#6','7','#7']};
const SOLFEGE=['Do','Ra','Re','Me','Mi','Fa','Fi','Sol','Le','La','Te','Ti'];
function noteLabel(m){
 const rel=mod(Math.round(m)-S.key,12),as=S.set.names;
 return as==='num'?SCALE_NUM[S.mode][rel]:as==='sol'?SOLFEGE[rel]:pcName(Math.round(m));
}
function noteName(m){return ['num','sol'].includes(S.set.names)?noteLabel(m):letterName(m)}
function scalePcs(){return SCALES[S.mode].map(x=>mod(S.key+x,12))}
function degreeOf(pc){
 const rel=mod(pc-S.key,12),sc=SCALES[S.mode],i=sc.indexOf(rel);
 if(i>=0)return String(i+1);
 const j=sc.indexOf(mod(rel+1,12));if(j>=0)return 'b'+(j+1);
 return '#'+(sc.indexOf(mod(rel-1,12))+1);
}
function parseChord(tok){
 tok=String(tok).trim().replace(/♯/g,'#').replace(/♭/g,'b');if(!tok)return null;
 const main=tok.split('/')[0];let root,rest,m;
 if((m=main.match(/^([A-Ga-g])([#b]?)(.*)$/))){
  root=mod(NOTE_PC[m[1].toUpperCase()]+(m[2]==='#'?1:m[2]==='b'?-1:0),12);rest=m[3];
 }else if((m=main.match(/^([#b]?)([1-7])(.*)$/))){
  const sc=SCALES[S.mode],deg=+m[2]-1;root=mod(S.key+sc[deg]+(m[1]==='#'?1:m[1]==='b'?-1:0),12);rest=m[3];
  if(rest===''&&!m[1]){const t=mod(sc[(deg+2)%7]-sc[deg],12),f=mod(sc[(deg+4)%7]-sc[deg],12);rest=f===6?'dim':t===3?'m':'';}
 }else return null;
 const r=rest;let ints;
 if(r&&!/^(maj|ma|M|m|min|-|dim|°|o|aug|\+|sus|add|ø|[0-9]|\(|b|#)/.test(r))return null;
 const halfDim=/^(m7b5|ø)/.test(r),dim=/^(dim|°|o)/.test(r);
 if(halfDim)ints=[0,3,6,10];
 else if(dim)ints=/7/.test(r)?[0,3,6,9]:[0,3,6];
 else if(/^(aug|\+)/.test(r))ints=[0,4,8];
 else if(/^(m(?!aj|a7)|min|-)/.test(r))ints=[0,3,7];
 else ints=[0,4,7];
 if(/sus2/.test(r))ints=ints.map(x=>x===3||x===4?2:x);
 else if(/sus/.test(r))ints=ints.map(x=>x===3||x===4?5:x);
 if(!halfDim&&!dim){if(/(maj7|ma7|M7|Δ)/.test(r))ints.push(11);else if(/7/.test(r))ints.push(10);}
 if(/add(9|2)/.test(r))ints.push(2);
 const RO={0:'R',3:'3',4:'3',6:'5',7:'5',8:'5',9:'7',10:'7',11:'7',2:'2',5:'4'};
 const tones=[...new Set(ints)].map(i=>({pc:mod(root+i,12),role:RO[i]}));
 const minor=ints.includes(3)&&!ints.includes(4);
 const qual=halfDim?'m7b5':dim?(ints.includes(9)?'dim7':'dim'):(minor?'m':'')+(ints.includes(11)?'maj7':ints.includes(10)?'7':'')+(/sus2/.test(r)?'sus2':/sus/.test(r)?'sus4':'')+(/^(aug|\+)/.test(r)?'aug':'');
 const isNash=/^[#b]?[1-7]/.test(main);
 const name=isNash?pcName(root)+qual:main.charAt(0).toUpperCase()+main.slice(1)+(tok.includes('/')?'/'+tok.split('/')[1]:'');
 const num=degreeOf(root)+(halfDim?'ø':dim?'°':minor?'m':'')+(ints.includes(11)?'maj7':ints.includes(10)&&!halfDim?'7':'');
 return {root,tones,name,num,minor};
}
function normalizeText(text){return String(text).replace(/([A-Za-z0-9#])-(?=[A-Ga-g1-7#b])/g,'$1 ')}
/* Beats for each of n chords in one bar. In 9/8, chords change on the big beats. */
function barSlots(n,bpb){
 const g=beatGroup(),each=Math.floor(bpb/g/n)*g||Math.max(1,Math.floor(bpb/n));
 return Array.from({length:n},(_,i)=>i===n-1?Math.max(1,bpb-each*(n-1)):each);
}
function parseProg(text){
 text=normalizeText(text);const chords=[],errs=[],bpb=S.bpb;
 let bars=text.includes('|')?text.split('|'):text.trim().split(/[\s,]+/);
 bars=bars.map(b=>b.trim()).filter(Boolean);
 let beat=0;
 for(const bar of bars){
  const toks=bar.split(/[\s,]+/).filter(Boolean);if(!toks.length)continue;
  const slots=barSlots(toks.length,bpb);
  toks.forEach((tk,i)=>{
   const len=slots[i];
   if(/^[-%.\/]$/.test(tk)){if(chords.length)chords[chords.length-1].beats+=len;beat+=len;return;}
   const c=parseChord(tk);
   if(!c){errs.push(tk);beat+=len;return;}
   c.raw=tk;c.start=beat;c.beats=len;chords.push(c);beat+=len;
  });
 }
 return {chords,errs,totalBeats:beat};
}
function transposeText(text,semi){
 return String(text).replace(/(^|[\s|\/,(-])([A-G])([#b]?)/g,(all,pre,l,acc)=>pre+pcName(NOTE_PC[l]+(acc==='#'?1:acc==='b'?-1:0)+semi));
}
function diatonic(m,steps){
 const sc=SCALES[S.mode],r=Math.round(m),rel=mod(r-S.key,12);
 let idx=sc.indexOf(rel),adj=0;
 if(idx<0){idx=sc.indexOf(mod(rel-1,12));adj=1;}
 const tonic=r-rel,d=idx+steps;
 return tonic+sc[mod(d,7)]+12*Math.floor(d/7)+adj;
}
function roleIn(c,pc){const t=c&&c.tones.find(x=>x.pc===mod(pc,12));return t?t.role:null}
function ivName(d){
 const a=Math.abs(d),s=a%12;
 if(a===0)return {n:'unison',short:'uni',cls:'unison'};
 // An octave away is still the melody, not a harmony.
 if(s===0)return {n:'melody, octave'+(d>0?' up':' down'),short:'mel 8ve',cls:'unison'};
 const n={1:'2nd',2:'2nd',3:'3rd',4:'3rd',5:'4th',6:'tritone',7:'5th',8:'6th',9:'6th',10:'7th',11:'7th'}[s];
 const cls=(s===3||s===4||s===8||s===9)?'sweet':(s===5||s===7)?'open':'tense';
 return {n:n+(a>12?' (+8ve)':'')+(d>0?' above':' below'),short:n==='tritone'?'tri':n,cls};
}
/* Interval number only, ignoring extra octaves: "3rd", "6th", or "same" for the melody note itself. */
function ivShort(d){return mod(Math.round(d),12)===0?'same':ivName(Math.round(d)).n.split(' ')[0]}
/* The same in words, for the singer: "6th below the melody". */
function vsMelody(d){d=Math.round(d);return mod(d,12)===0?(d===0?'the melody note':'melody')+(d===0?'':d<0?', octave down':', octave up'):`${ivShort(d)} ${d>0?'above':'below'} the melody`}
function motion(d){const a=Math.abs(d);return a===0?MOT.common:a<=2?MOT.step:a<=4?MOT.skip:MOT.leap}
function median(a){const s=[...a].sort((x,y)=>x-y);return s[s.length>>1]}
function segment(samples){
 const v=samples.map(x=>x.m);
 const med=v.map((x,i)=>{if(x==null)return null;const w=[];for(let k=Math.max(0,i-4);k<=Math.min(v.length-1,i+4);k++)if(v[k]!=null)w.push(v[k]);return median(w)});
 const fx=v.map((x,i)=>{if(x==null)return null;const d=x-med[i];return Math.abs(Math.abs(d)-12)<1.3?x-Math.sign(d)*12:x});
 const segs=[];let cur=null,pend=[];
 const close=end=>{if(cur&&end-cur.s>=0.09&&cur.vals.length>=3){const mm=median(cur.vals),n=Math.round(mm);segs.push({s:+cur.s.toFixed(3),e:+end.toFixed(3),m:n,c:Math.round((mm-n)*100)})}cur=null;pend=[]};
 const open=(t,vals)=>{cur={s:t,last:t,vals:[...vals],n:Math.round(median(vals))}};
 samples.forEach((sm,i)=>{
  const x=fx[i],t=sm.t;
  if(x==null){if(cur&&t-cur.last>0.12)close(cur.last);return}
  if(!cur){open(t,[x]);return}
  if(t-cur.last>0.12){close(cur.last);open(t,[x]);return}
  if(Math.abs(x-cur.n)<=0.62){cur.vals.push(x);cur.last=t;pend=[];if(cur.vals.length%8===0)cur.n=Math.round(median(cur.vals));return}
  pend.push({x,t});
  if(pend.length>=4){
   const pm=median(pend.map(p=>p.x)),pn=Math.round(pm);
   if(pend.every(p=>Math.abs(p.x-pn)<=0.62)){const st=pend[0].t,vals=pend.map(p=>p.x),lt=pend[pend.length-1].t;close(st);open(st,vals);cur.last=lt}
   else pend.shift();
  }
 });
 if(cur)close(cur.last);
 const out=[];
 segs.forEach(s=>{const p=out[out.length-1];if(p&&p.m===s.m&&s.s-p.e<0.1){p.e=s.e}else out.push(s)});
 return out;
}
function overlapSeg(list,a){
 let best=null,bo=0;
 for(const b of list||[]){const o=Math.min(a.e,b.e)-Math.max(a.s,b.s);if(o>bo){bo=o;best=b}}
 return best;
}
function segAt(list,t){return (list||[]).find(s=>t>=s.s&&t<=s.e)||null}
/* The last chord rings on for one bar after the end, for a last note that is held. */
function chordAt(t){
 const beat=t*S.bpm/60,all=S.chords||[],last=all[all.length-1],end=last?Math.ceil((last.start+last.beats)/S.bpb)*S.bpb:0;
 return all.find(c=>beat>=c.start&&beat<c.start+c.beats)||(last&&beat>=end&&beat<end+S.bpb?last:null);
}
/* True when two notes are the same note name, in any octave. */
function sameNote(a,b){return mod(Math.round(a)-Math.round(b),12)===0}
/* Whole-octave shift that puts most of a line inside the singer's range. Keeps the line where it is on a tie. */
function fitShift(notes,lo,hi){
 let best=0,bc=Infinity;
 for(const k of [0,-12,12,-24,24]){
  const c=notes.reduce((a,n)=>a+(n.e-n.s)*Math.max(0,lo-(n.m+k),n.m+k-hi),0);
  if(c<bc-1e-6){bc=c;best=k}
 }
 return best;
}
/* Moves a take by semitones, or rescales its timing by a factor. */
function shiftTake(t,semi){if(!t||!semi)return;t.segs.forEach(x=>x.m+=semi);t.samples.forEach(x=>{if(x.m!=null)x.m=+(x.m+semi).toFixed(2)});t.shift=(t.shift||0)+semi}
function retimeTake(t,f){if(!t)return;t.segs.forEach(x=>{x.s=+(x.s*f).toFixed(4);x.e=+(x.e*f).toFixed(4)});t.samples.forEach(x=>x.t=+(x.t*f).toFixed(4))}
/* The harmony is worked out next to the melody. When the melody is in the singer's own octave, the line stays on the side that was
   picked, also where it leaves the singer's range: path.out then has its highest or lowest note, and S.flip moves it an octave over.
   When the lead sings in another octave, the whole line moves by octaves to where it fits the singer best. With a female lead and a
   lower voice, "a 3rd above" becomes a 6th below: same harmony note, comfortable octave. */
/* A harmony note the singer changed is kept on the melody note it goes with, once for each part: {d: how far from the melody
   before the line moves by octaves, c: the chord it was picked for}. So it moves along with a new key or tempo, and goes with
   the melody note. When the chord or the melody note is different, the app's own note is back. */
const chordSign=(c,m)=>c?c.tones.map(t=>mod(t.pc-m,12)).sort((a,b)=>a-b).join():'';
function changedNote(sg,c,shift){const h=(sg.own||{})[S.part];return h&&h.c===chordSign(c,sg.m)?sg.m+h.d+shift:null}
/* p is the note to sing, or null for the app's own. */
function changeNote(sg,p,shift){
 const own={...sg.own};delete own[S.part];
 if(p!=null)own[S.part]={d:p-shift-sg.m,c:chordSign(chordAt((sg.s+sg.e)/2),sg.m)};
 if(Object.keys(own).length)sg.own=own;else delete sg.own;
}
/* Up to four notes of the chord to pick from, close to the app's own note and not the melody. */
function noteChoices(n){
 const c=chordAt((n.s+n.e)/2),home=n.was??n.m,scale=scalePcs(),list=[];
 for(let p=home-9;p<=home+9;p++)if(p===home||(c?roleIn(c,p):scale.includes(mod(p,12)))&&!sameNote(p,n.mel)&&p>=S.set.myLow&&p<=S.set.myHigh)list.push(p);
 return list.sort((a,b)=>Math.abs(a-home)-Math.abs(b-home)).slice(0,4).sort((a,b)=>a-b);
}
function suggestLine(segs){
 if(!segs||!segs.length)return [];
 const L=S.set.myLow,H=S.set.myHigh,own=!S.leadUp&&fitShift(segs,L,H)===0;
 const path=own?harmonyAt(segs,S.flip?(S.part==='above'?-12:12):0,true):[0,-12,12,-24,24].map(k=>harmonyAt(segs,k)).reduce((a,b)=>b.cost<a.cost-1e-6?b:a);
 path.forEach((n,i)=>{const c=chordAt((n.s+n.e)/2),p=changedNote(segs[i],c,path.shift);if(p!=null&&p!==n.m){n.was=n.m;n.m=p;n.role=c?roleIn(c,p):null}});
 const hi=Math.max(...path.map(n=>n.m)),lo=Math.min(...path.map(n=>n.m));
 path.own=own;path.out=hi-H>L-lo?(hi>H?hi:null):lo<L?lo:null;
 return path;
}
/* With side, every note of the line stays on one side of the melody. */
function harmonyAt(segs,shift,side){
 const above=S.part==='above',L=S.set.myLow,H=S.set.myHigh,outside=q=>q<L?3+L-q:q>H?3+q-H:0;
 const cand=segs.map(sg=>{
  const c=chordAt((sg.s+sg.e)/2),m=sg.m,list=[];
  const lo=above?m+3:m-9,hi=above?m+9:m-3;
  for(let p=lo;p<=hi;p++){
   const role=c?roleIn(c,p):(scalePcs().includes(mod(p,12))?'d':null);
   if(!role)continue;
   const iv=Math.abs(p-m);
   let cost=(iv===3||iv===4)?0:(iv===8||iv===9)?1.2:(iv===5||iv===7)?1.4:2.4;
   if(role==='7'||role==='2'||role==='4')cost+=0.8;
   list.push({p:p+shift,cost:cost+outside(p+shift),role});
   // The same note an octave away is allowed when it saves a big jump.
   if(!side)for(const q of [p+shift-12,p+shift+12])if(q>=L&&q<=H)list.push({p:q,cost:cost+2.5,role});
  }
  if(!list.length){const p=diatonic(m,above?2:-2);list.push({p:p+shift,cost:4+outside(p+shift),role:c?roleIn(c,p):null})}
  return list;
 });
 const tab=[cand[0].map(x=>({tot:x.cost,back:-1}))];
 for(let i=1;i<cand.length;i++){
  const gap=segs[i].s-segs[i-1].e,w=gap>1.5?0.3:1;
  tab.push(cand[i].map(x=>{
   let best=Infinity,bk=0;
   cand[i-1].forEach((y,j)=>{const d=Math.abs(x.p-y.p),mv=d===0?0:d<=2?d*0.6:d<=4?2+d*0.5:5+d,v=tab[i-1][j].tot+mv*w;if(v<best){best=v;bk=j}});
   return {tot:best+x.cost,back:bk};
  }));
 }
 let i=cand.length-1,j=0;tab[i].forEach((x,k)=>{if(x.tot<tab[i][j].tot)j=k});
 const path=[],total=tab[i][j].tot;
 for(;i>=0;i--){const c=cand[i][j];path[i]={s:segs[i].s,e:segs[i].e,m:c.p,role:c.role,mel:segs[i].m};j=tab[i][j].back}
 path.shift=shift;path.cost=total;
 return path;
}
