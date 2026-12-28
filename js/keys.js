'use strict';
/* One song can have recordings in several keys. S.melody, S.harmony and S.harmony2 are for the key the song is in now.
   S.keys holds the sets for the other keys: {"7":{melody,harmony}} is what was recorded in G.
   take.key is the key a take was recorded in. In a key without a recording, the notes are moved over from another key:
   those takes have take.moved = the key they came from, play as guide tones, and are made again when they are needed. */
const KEY_NAMES={major:['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B'],minor:['C','C#','D','Eb','E','F','F#','G','G#','A','Bb','B']};
const keyLabel=(k,mode=S.mode)=>KEY_NAMES[mode][mod(k,12)]+(mode==='minor'?'m':'');
const isOwn=t=>!!t&&(t.moved==null||!!t.edited); // recorded in this key, or corrected by hand in it
const copyTake=t=>JSON.parse(JSON.stringify(t));
/* Every take of a song, in any key. */
const everyTake=st=>[st,...Object.values(st.keys||{})].flatMap(set=>TAKES.map(w=>set[w]).filter(Boolean));

/* Songs saved before keys were kept: work out the key from how far the notes were moved. Returns true if anything changed. */
function addKeys(st){
 let changed=false;
 if(!st.keys){st.keys={};changed=true}
 for(const w of TAKES){
  const t=st[w];if(!t||t.key!=null)continue;
  changed=true;t.key=mod(st.key-(t.shift||0),12);
  if(t.key===st.key)continue;
  // The notes were moved to another key, so put the recording back in its own.
  const own=copyTake(t),back=mod(t.shift+5,12)-5;
  shiftTake(own,-back);(st.keys[t.key]=st.keys[t.key]||{})[w]=own;
  t.moved=t.key;delete t.audio;
 }
 return changed;
}
function moveTake(from,k){
 const t=copyTake(from.take);shiftTake(t,mod(k-from.key+5,12)-5);
 t.key=k;t.moved=from.key;delete t.audio;delete t.edited;return t;
}
/* Which key's take to move: the last one used, or else the nearest. */
function sourceFor(st,w,k){
 const now=st[w],from=now&&(isOwn(now)?st.key:now.moved),sets={...st.keys,[st.key]:{...(st.keys[st.key]||{}),[w]:isOwn(now)?now:null}};
 const own=Object.keys(sets).filter(q=>+q!==k&&sets[q][w]).map(Number);
 if(!own.length)return null;
 const key=own.includes(from)?from:own.sort((a,b)=>Math.abs(mod(k-a+5,12)-5)-Math.abs(mod(k-b+5,12)-5))[0];
 return {key,take:sets[key][w]};
}
/* Puts the song in another key: its recordings in that key come back, and what is missing is moved over. */
function switchKey(st,k){
 if(k===st.key)return;
 const src=Object.fromEntries(TAKES.map(w=>[w,sourceFor(st,w,k)])),own={};
 for(const w of TAKES)if(isOwn(st[w]))own[w]=st[w];
 delete st.keys[st.key];if(Object.keys(own).length)st.keys[st.key]=own;
 const next=st.keys[k]||{};delete st.keys[k];
 for(const w of TAKES)st[w]=next[w]||(src[w]?moveTake(src[w],k):null);
 st.key=k;
}
/* The keys with recordings, the lowest first: [{key:7,takes:['melody','harmony']}]. */
function recordedKeys(st){
 const out=Object.entries(st.keys||{}).map(([k,set])=>({key:+k,takes:TAKES.filter(w=>set[w])}));
 out.push({key:st.key,takes:TAKES.filter(w=>isOwn(st[w]))});
 return out.filter(x=>x.takes.length).sort((a,b)=>a.key-b.key);
}
