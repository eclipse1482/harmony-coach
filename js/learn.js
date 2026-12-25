'use strict';
/* The Learn page: short sound examples for the text in index.html. Everything here is in C major. */
const LN_LEAD=[64,62,60,62,64]; // E D C D E
const LN_ABOUT={
 2:'Sweet and close. The most common harmony, and the best one to learn first.',
 3:'Open and a little plain. Often used for one note, when a 3rd would miss the chord.',
 4:'Strong and open, almost hollow. Good on single notes, but a whole line of 5ths sounds bare.',
 5:'Sweet like a 3rd, with more space. It is a 3rd turned upside down: C up to E is a 3rd, and E up to C is a 6th.',
 7:'The same note, higher or lower. It makes the melody bigger, but it is not a harmony.'};
let lnSize=2,lnDir=1,lnPlaying=null;
/* Moves a white-key note by scale steps in C, whatever key the current song is in. */
function lnStep(m,steps){const sc=SCALES.major,i=sc.indexOf(mod(m,12))+steps;return m-mod(m,12)+sc[mod(i,7)]+12*Math.floor(i/7)}
const lnName=m=>SHARP[mod(m,12)];
const lnHarm=()=>LN_LEAD.map(m=>lnStep(m,lnSize*lnDir));

/* Each example is a list of moments: the lead note, the harmony note, the chord underneath, and how many beats. */
function lnExample(id){
 const line=(harm,lead=LN_LEAD)=>lead.map((m,i)=>({lead:m,harm:harm&&harm[i],beats:i===lead.length-1?2:1}));
 const C=[48,52,55],Am=[45,48,52],F=[41,45,48],high=LN_LEAD.map(m=>m+12); // lead in a female range
 return {
  lead:()=>line(null,high),octave:()=>line(LN_LEAD,high),sixth:()=>line(high.map(m=>lnStep(m,-5)),high),
  ivLead:()=>line(null),ivHarm:()=>lnHarm().map((m,i)=>({harm:m,beats:i===4?2:1})),ivBoth:()=>line(lnHarm()),
  am:()=>[{lead:69,chord:Am,beats:1},{lead:69,harm:60,chord:Am,beats:3}],
  rub:()=>[{lead:67,chord:C,beats:1},{lead:67,harm:71,chord:C,beats:3}],
  settle:()=>[{lead:67,chord:C,beats:1},{lead:67,harm:72,chord:C,beats:3}],
  hold:()=>[{lead:64,harm:60,chord:Am,beats:2},{lead:65,harm:60,chord:F,beats:2},{lead:67,harm:60,chord:C,beats:3}],
  up3:()=>[{lead:72,beats:1},{lead:72,harm:76,beats:3}],down6:()=>[{lead:72,beats:1},{lead:72,harm:64,beats:3}]
 }[id]();
}
function lnStop(){
 if(!lnPlaying)return;
 clearTimeout(lnPlaying.timer);lnPlaying.nodes.forEach(n=>{try{n.stop(0)}catch(e){}});
 lnPlaying.btn.textContent=lnPlaying.label;lnPlaying=null;
}
async function lnPlay(btn){
 const again=lnPlaying&&lnPlaying.btn===btn;lnStop();if(again)return;
 if(T.mode)stop();
 await ensureAudio();lnStop();
 const beat=0.65,before=scheduled.length;let t=ac.currentTime+0.08;const t0=t;
 for(const x of lnExample(btn.dataset.ex)){
  const d=x.beats*beat;
  if(x.chord)x.chord.forEach(m=>tone(m,t,d,0.05,'triangle',padBus));
  if(x.lead!=null)tone(x.lead,t,d,0.13,'triangle');
  if(x.harm!=null)tone(x.harm,t,d,0.13,'sine');
  t+=d;
 }
 lnPlaying={btn,label:btn.textContent,nodes:scheduled.splice(before),timer:setTimeout(lnStop,(t-t0)*1000+150)};
 btn.textContent='■ Stop';
}
function lnRender(){
 $$('#lnSize button').forEach(b=>b.classList.toggle('on',+b.dataset.v===lnSize));$$('#lnDir button').forEach(b=>b.classList.toggle('on',+b.dataset.v===lnDir));
 const row=(name,ns)=>`<span class="lbl">${name}</span> <b>${ns.map(lnName).join(' ')}</b>`,lead=row('Lead',LN_LEAD),harm=row('Harmony',lnHarm());
 $('#lnNotes').innerHTML=lnDir>0?`${harm}<br>${lead}`:`${lead}<br>${harm}`;
 $('#lnAbout').textContent=LN_ABOUT[lnSize];
}
document.addEventListener('DOMContentLoaded',()=>{
 $('#lnSize').onclick=$('#lnDir').onclick=e=>{const b=e.target.closest('button');if(!b)return;e.stopPropagation();lnStop();if(b.parentElement.id==='lnSize')lnSize=+b.dataset.v;else lnDir=+b.dataset.v;lnRender()};
 $('#viewLearn').addEventListener('click',e=>{
  const ex=e.target.closest('[data-ex]'),jump=e.target.closest('[data-jump]');
  if(ex)lnPlay(ex);
  if(jump){e.preventDefault();$('#'+jump.dataset.jump).scrollIntoView({block:'start',behavior:'smooth'})}
 });
 lnRender();
});
