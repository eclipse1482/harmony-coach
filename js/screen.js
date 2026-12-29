'use strict';
/* Keeps the screen from going dark while it is needed. Browsers allow this only at an https address,
   and take it back whenever the app is not in front, so it is asked for again every time. */
let screenLock=null,screenAsking=false,lastTouch=0;
const IDLE_AFTER=10*60000; // a phone left lying on Practice may sleep after this long
function screenNeeded(){
 if(T.mode||lnPlaying||recs.play||singOpen()||rangeOpen()||$('#working').open||!$('#songAudio').paused){lastTouch=Date.now();return true}
 if(screenName()==='charts')return !!chOpen;
 return ['practice','edit'].includes(screenName())&&Date.now()-lastTouch<IDLE_AFTER;
}
async function keepScreenOn(){
 if(!screenNeeded()){const l=screenLock;screenLock=null;if(l)l.release().catch(()=>{});return}
 if(screenLock||screenAsking||!navigator.wakeLock||document.hidden)return;
 screenAsking=true;
 try{const l=screenLock=await navigator.wakeLock.request('screen');l.addEventListener('release',()=>{if(screenLock===l)screenLock=null})}
 catch(e){} // refused, for example while the battery is low: the next round asks again
 screenAsking=false;
}
function wireScreen(){
 lastTouch=Date.now();
 for(const ev of ['pointerdown','keydown'])addEventListener(ev,()=>{lastTouch=Date.now()},true);
 document.addEventListener('visibilitychange',keepScreenOn);
 setInterval(keepScreenOn,2000);
}
