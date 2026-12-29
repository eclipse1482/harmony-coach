'use strict';
/* Finds the singer's comfortable range from held notes: first the lowest, then the highest. */
const HOLD_SEC=1,WOBBLE=0.8,GAP=0.2;
/* Follows the voice and reports only notes held steady for a second, so slides, slips and short octave misreads don't count.
   push() gets a time in seconds and a pitch or null, and gives {part: how much of the hold is done, note: the held note or null}. */
function holdFinder(){
 let run=[];
 const mid=()=>{const v=run.map(x=>x.m).sort((a,b)=>a-b);return v[v.length>>1]};
 return {push(t,m){
  if(m!=null&&(!run.length||Math.abs(m-mid())<=WOBBLE))run.push({t,m});
  else if(run.length&&t-run[run.length-1].t>GAP)run=m!=null?[{t,m}]:[];
  if(!run.length)return {part:0,note:null};
  while(run[run.length-1].t-run[0].t>HOLD_SEC*1.5)run.shift();
  const part=Math.min(1,(run[run.length-1].t-run[0].t)/HOLD_SEC);
  return {part,note:part>=1&&run.length>=8?Math.round(mid()):null};
 },clear(){run=[]}};
}

const finder={step:0,low:null,high:null,hold:null,timer:null};
const rangeOpen=()=>$('#rangeDlg').open;
async function openRange(){
 if(T.mode)stop();lnStop();
 $('#rangeDlg').showModal();rangeStep(1);
 if(!await ensureMic()){closeRange();return}
 if(!rangeOpen())return;
 finder.hold=holdFinder();clearInterval(finder.timer);finder.timer=setInterval(rangeListen,30);
}
function closeRange(){clearInterval(finder.timer);finder.timer=null;if(rangeOpen())$('#rangeDlg').close()}
function rangeStep(n){
 finder.step=n;if(n===1)finder.low=finder.high=null;if(n===2)finder.high=null;
 if(finder.hold)finder.hold.clear();$('#rgHold').style.width='0';setHTML($('#rgNow'),'—');renderRange();
}
function rangeListen(){
 if(finder.step>2)return;
 const m=live.raw,h=finder.hold.push(performance.now()/1000,m);
 setHTML($('#rgNow'),m==null?'—':letterName(m));$('#rgHold').style.width=h.part*100+'%';
 if(h.note==null)return;
 const low=finder.step===1,was=low?finder.low:finder.high;
 if(was==null||(low?h.note<was:h.note>was)){finder[low?'low':'high']=h.note;renderRange()}
}
const RANGE_MIN=7;
function renderRange(){
 const {step,low,high}=finder,got=step===1?low:high,done=step===3,tight=done&&high-low<RANGE_MIN;
 $('#rgListen').hidden=done;$('#rgResult').hidden=!done;$('#rgSave').hidden=!done;$('#rgSave').disabled=tight;
 $('#rgNext').hidden=done;$('#rgNext').disabled=got==null;$('#rgBack').hidden=step===1;
 $('#rgTitle').textContent=done?'Your comfortable range':step===1?'1 of 2: your lowest note':'2 of 2: your highest note';
 $('#rgText').textContent=done?'Listen and adjust it if you like, then save.':step===1?'Sing down until it stops being easy, then hold the last note that felt comfortable.':'Now sing up the same way, and hold the highest note that felt comfortable.';
 setHTML($('#rgGot'),got==null?'Hold a note steady until the bar is full.':`${step===1?'Lowest':'Highest'} so far: <b>${letterName(got)}</b>. Go ${step===1?'lower':'higher'} if it still feels easy.`);
 if(!done)return;
 $('#rgLow').textContent=letterName(low);$('#rgHigh').textContent=letterName(high);
 $('#rgTight').hidden=!tight;
}
function wireRange(){
 $('#findRange').onclick=openRange;
 $('#rangeDlg').addEventListener('close',closeRange);
 $('#rgClose').onclick=closeRange;
 $('#rgNext').onclick=()=>rangeStep(finder.step+1);
 $('#rgBack').onclick=()=>rangeStep(1);
 $('#rgHand').onclick=()=>{closeRange();if(!$('#dlg').open)$('#settingsBtn').click();$('#myHigh').scrollIntoView({block:'center'})};
 $('#rgResult').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;const k=b.dataset.end;
  if(b.dataset.by){finder[k]=Math.max(28,Math.min(96,finder[k]+ +b.dataset.by));renderRange()}
  hearOne({m:finder[k],s:0,e:1});
 });
 $('#rgSave').onclick=()=>{const {low,high}=finder;closeRange();setMyRange(low,high);syncSettings();$('#myLow').value=S.set.myLow;$('#myHigh').value=S.set.myHigh;toast(`Your range is now ${letterName(low)} to ${letterName(high)}.`,'ok')};
}
