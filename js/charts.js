'use strict';
/* The Charts screens: the list, one chart with its key buttons, and adding or editing one.
   Charts are in the same IndexedDB as the songs, as "chart:<id>". When the app is opened from the home server
   (server/server.py), they are also sent there and other devices' charts come back. */
const CHART_SIZE='harmonyCoach.chartSize',CH_HEAD={'X-Harmony-Coach':'1'};
let charts=new Map(); // id -> {id,changedAt,dirty,data:{title,text,key,to}}, data is null for a deleted chart that still has to be sent
let chartMeta={},chOpen=null,chDraft=null,chReady=null;
let sharing='away'; // 'away', 'signed out', 'no password' or 'shared'
let syncing=null,syncAgain=false,syncTimer=null,chFull=false,chAwake=null;

const chartKey=id=>'chart:'+id;
const chartById=id=>{const c=charts.get(id);return c&&c.data?c:null};
const chartList=()=>[...charts.values()].filter(c=>c.data).sort((a,b)=>a.data.title.localeCompare(b.data.title,undefined,{sensitivity:'base',numeric:true}));
const newId=()=>[...crypto.getRandomValues(new Uint8Array(16))].map(x=>x.toString(16).padStart(2,'0')).join('');
async function loadCharts(){
 try{
  const all=await withStore('readonly',st=>st.getAll(IDBKeyRange.bound('chart:','chart:\uffff')));
  charts=new Map(all.map(c=>[c.id,c]));chartMeta=await get('chartMeta')||{};
 }catch(e){console.warn(e)}
}
/* Saves a change made on this device. The time always moves forward, so a wrong clock can't lose an edit. */
async function putChart(id,data){
 const old=charts.get(id),c={id,changedAt:Math.max(Date.now(),old?old.changedAt+1:0),dirty:true,data};
 charts.set(id,c);
 try{await put(chartKey(id),c)}catch(e){console.warn(e);toast('This browser could not save your chart.','warn');return false}
 clearTimeout(syncTimer);syncTimer=setTimeout(syncCharts,600);
 return true;
}

/* ---------- sharing with the home server ---------- */
const canShare=()=>/^https?:$/.test(location.protocol)&&!/\.github\.io$/.test(location.hostname);
class Away extends Error{constructor(why){super(why);this.why=why}}
async function chartCall(path,body){
 let r;
 try{r=await fetch('api/'+path,{method:'POST',headers:{...CH_HEAD,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)})}catch(e){throw new Away('away')}
 return {status:r.status,data:await r.json().catch(()=>null)};
}
async function syncOnce(){
 const refused=new Set();
 for(;;){
  const batch=[];let size=0;
  for(const c of charts.values())if(c.dirty&&!refused.has(c.id)&&batch.length<100&&size<1e6){batch.push(c);size+=c.data?c.data.text.length:0}
  const {status,data}=await chartCall('sync',{library:chartMeta.library||null,since:chartMeta.since||0,changes:batch.map(c=>c.data?{id:c.id,changedAt:c.changedAt,data:c.data}:{id:c.id,changedAt:c.changedAt,deleted:true})});
  if(status===401)throw new Away(data&&data.choose?'no password':'signed out');
  if(status!==200||!data||!data.library)throw new Away('away');
  data.refused.forEach(r=>refused.add(r.id));
  const got=new Set(data.records.map(r=>r.id)),jobs=[];
  for(const r of data.records){
   const mine=charts.get(r.id),sent=batch.find(c=>c.id===r.id);
   if(mine&&mine.dirty&&mine!==sent)continue; // changed here while this was on its way, so it goes next time
   if(r.data){const c={id:r.id,changedAt:r.changedAt,dirty:false,data:r.data};charts.set(r.id,c);jobs.push(put(chartKey(r.id),c))}
   else{charts.delete(r.id);jobs.push(withStore('readwrite',st=>st.delete(chartKey(r.id))))}
  }
  for(const c of batch){
   if(refused.has(c.id)||got.has(c.id)||charts.get(c.id)!==c)continue;
   if(c.data){const n={...c,dirty:false};charts.set(c.id,n);jobs.push(put(chartKey(c.id),n))}
   else{charts.delete(c.id);jobs.push(withStore('readwrite',st=>st.delete(chartKey(c.id))))}
  }
  // The server went back to an older copy: send everything it did not mention.
  if(chartMeta.library&&chartMeta.library!==data.library){
   const done=new Set([...got,...batch.map(c=>c.id)]);
   for(const c of charts.values())if(!done.has(c.id)&&!c.dirty){const n={...c,dirty:true};charts.set(c.id,n);jobs.push(put(chartKey(c.id),n))}
  }
  await Promise.all(jobs);
  chartMeta={library:data.library,since:data.seq};await put('chartMeta',chartMeta);
  if(got.size)chartsChanged(got);
  if(![...charts.values()].some(c=>c.dirty&&!refused.has(c.id)))break;
 }
 chFull=refused.size>0;
}
function syncCharts(){
 if(!canShare())return Promise.resolve();
 if(syncing){syncAgain=true;return syncing}
 const was=sharing+chFull;
 syncing=(async()=>{
  do{syncAgain=false;try{await syncOnce();sharing='shared'}catch(e){sharing=e.why||'away';if(!e.why)console.warn(e);break}}while(syncAgain);
 })().finally(()=>{syncing=null;if(was!==sharing+chFull)renderShare()});
 return syncing;
}
function chartsChanged(ids){
 if(screenName()!=='charts')return;
 const mode=$('#viewCharts').dataset.mode;
 if(mode==='list')renderChartList();
 else if(mode==='show'&&ids.has(chOpen)){if(chartById(chOpen))renderChart();else{toast('This chart was deleted on another device.');go('charts')}}
}
function renderShare(){
 const el=$('#chShare');
 if(!canShare()){el.innerHTML='<p class="tiny muted">These charts are saved on this device only.</p>';return}
 if(sharing==='shared'){el.innerHTML=chFull?'<p class="err">Some charts could not be saved on your PC. They are still on this device.</p>':'<p class="tiny muted">✓ Saved on your PC and shared with your devices.</p>';return}
 if(sharing==='away'){el.innerHTML='<p class="tiny muted">Your PC can’t be reached right now. Changes are kept on this device and sent later.</p>';return}
 const first=sharing==='no password',old=$('#chSign');
 if(old&&old.dataset.first===String(first))return; // someone may be typing
 el.innerHTML=`<form class="card" id="chSign" data-first="${first}"><h2>${first?'Choose a password':'Sign in to share charts'}</h2><p class="muted tiny">${first?'You type it once on each device that should have your charts. Use at least 8 characters.':'Your charts are saved on your PC. Type the password once on this device to get them here.'}</p>
 <div class="chrow"><input type="password" id="chPass" aria-label="Password" autocomplete="${first?'new-password':'current-password'}" required ${first?'minlength="8"':''} maxlength="200"><button class="btn primary">${first?'Save':'Sign in'}</button></div><div class="err" id="chSignErr" role="alert"></div></form>`;
 $('#chSign').onsubmit=async e=>{
  e.preventDefault();let why='away';
  try{const r=await chartCall(first?'choose-password':'sign-in',{password:$('#chPass').value});why=r.status===200?null:r.data&&r.data.problem||'away'}catch(err){}
  if(why){$('#chSignErr').textContent={wrong:'That password is not right.',wait:'Too many tries. Wait 15 minutes.',busy:'Too many tries. Wait an hour, or sign in at home.',banned:'This connection is blocked after too many wrong passwords.',secure:'Open the app at its https address to sign in away from home.',short:'Use at least 8 characters.',chosen:'A password was already chosen on another device. Type that one.',home:'Choose the password at home, at the PC’s own address.'}[why]||'Your PC can’t be reached right now.';if(why==='chosen'){await syncCharts();renderShare()}return}
  $('#chSign').remove();await syncCharts();renderShare();renderChartList();
 };
}

/* ---------- list ---------- */
function renderChartList(){
 const q=$('#chFind').value.trim().toLowerCase(),all=chartList(),list=all.filter(c=>c.data.title.toLowerCase().includes(q));
 $('#chFind').hidden=all.length<8&&!q;$('#chSave').hidden=!all.length;
 $('#chItems').innerHTML=list.map(({id,data:d})=>`<div class="songcard"><button class="info chopen" data-chart="${id}"><h2>${esc(d.title||'Untitled chart')}</h2><span class="tiny muted">Key of ${esc(d.to)}${d.to!==d.key?` · written in ${esc(d.key)}`:''}</span></button><button class="btn sm danger" data-chdel="${id}" aria-label="Delete ${esc(d.title||'chart')}">✕</button></div>`).join('')
  ||`<div class="emptybox">${q?'No chart with that name.':'Add a chord chart by pasting it or picking a PDF. You can then change its key in one tap.'}</div>`;
}

/* ---------- one chart ---------- */
function lineHTML(l,from,to){
 if(l.type==='section')return `<h3>${esc(l.text)}</h3>`;
 if(l.type==='gap')return '<div class="chgap"></div>';
 const chord=c=>`<b>${esc(moveChord(c,from,to))}</b>`;
 if(l.type==='chords')return `<div class="chl only">${l.parts.map(p=>chord(p.chord)+p.text.replace(/ /g,'\u00a0').replace(/\u00a0$/,' ')).join('')}</div>`;
 const has=l.parts.some(p=>p.chord);
 if(!has)return `<div class="chl">${esc(l.parts[0].text)}</div>`;
 // Words stay whole when a line wraps, even with a chord in the middle of one.
 let html='',word='';const close=()=>{if(word)html+=`<span class="chw">${word}</span>`;word=''};
 l.parts.forEach(p=>{
  const bits=p.text.match(/\S+\s*|\s+/g)||[''];
  bits.forEach((b,i)=>{
   // A chord may reach over the next words when no other chord is in the way.
   const over=i===0&&p.chord&&bits.length>1&&p.text.length>p.chord.length+1;
   word+=`<span class="chc${over?' over':''}">${i===0&&p.chord?chord(p.chord):'<b></b>'}<span>${esc(b).replace(/ /g,'\u00a0')||'\u00a0'}</span></span>`;
   if(/\s$/.test(b))close();
  });
 });
 close();
 return `<div class="chl">${html}</div>`;
}
const chartHTML=(text,from,to)=>parseChart(text).map(l=>lineHTML(l,from,to)).join('');
function keyOptions(sel){
 const list=[...CHART_KEYS[isMinorKey(sel)?'minor':'major']];if(!list.includes(sel))list.push(sel);
 return list.map(k=>`<option${k===sel?' selected':''}>${k}</option>`).join('');
}
function renderChart(){
 const c=chartById(chOpen);if(!c)return;
 const d=c.data;
 $('#chTitle').textContent=d.title||'Untitled chart';
 $('#chTo').innerHTML=keyOptions(d.to);
 $('#chWas').hidden=d.to===d.key;$('#chWas').textContent=`Back to ${d.key}`;
 $('#chBody').innerHTML=chartHTML(d.text,d.key,d.to);
 $('#chBody').style.fontSize=chartSize()+'px';
}
const chartSize=()=>{let n=17;try{n=+localStorage.getItem(CHART_SIZE)||17}catch(e){}return Math.max(12,Math.min(32,n))};
function setChartSize(n){try{localStorage.setItem(CHART_SIZE,Math.max(12,Math.min(32,n)))}catch(e){}$('#chBody').style.fontSize=Math.max(12,Math.min(32,n))+'px'}
function setChartKey(to){const c=chartById(chOpen);if(!c||c.data.to===to)return;putChart(chOpen,{...c.data,to});renderChart()}
function stepChartKey(by){
 const c=chartById(chOpen);if(!c)return;
 const list=CHART_KEYS[isMinorKey(c.data.key)?'minor':'major'];
 setChartKey(list.find(k=>pcOf(k)===mod(pcOf(c.data.to)+by,12)));
}
/* Keeps the screen on while a chart is open. Browsers allow it only at an https address. */
async function keepAwake(on){
 try{
  if(on&&!chAwake&&navigator.wakeLock&&!document.hidden){const w=chAwake=await navigator.wakeLock.request('screen');w.addEventListener('release',()=>{if(chAwake===w)chAwake=null})}
  else if(!on&&chAwake){const w=chAwake;chAwake=null;await w.release()}
 }catch(e){chAwake=null}
}

/* ---------- adding and editing ---------- */
function editChart(id){
 if(!chDraft||chDraft.id!==id){
  const c=chartById(id);
  chDraft={id,isNew:!c,changed:false,keySet:!!c,...(c?c.data:{title:'',text:'',key:'G',to:'G'})};
 }
 $('#chEdTitle').textContent=chDraft.isNew?'Add a chart':'Edit chart';$('#chStatus').textContent='';$('#chStatus').className='tiny muted';
 fillChartForm();
}
function fillChartForm(){
 $('#chName').value=chDraft.title;$('#chText').value=chDraft.text;renderDraft();
}
function renderDraft(){
 const keys=[...new Set([chDraft.key,...CHART_KEYS.major,...CHART_KEYS.minor])];
 $('#chKey').innerHTML=keys.map(k=>`<option${k===chDraft.key?' selected':''}>${k}</option>`).join('');
 const any=!!chDraft.text.trim();
 $('#chPreview').innerHTML=any?chartHTML(chDraft.text,chDraft.key,chDraft.key):'<p class="muted">Your chart will show here.</p>';
 $('#chNoChords').hidden=!any||chartChords(chDraft.text).length>0;
 $('#chDone').disabled=!any;
}
/* Pasted or imported text: take its title and key, unless they were already filled in. */
function takeChart(text,fallback){
 const r=readChart(text);
 chDraft.text=r.text;if(!chDraft.title)chDraft.title=r.title||fallback||'';
 if(!chDraft.keySet)chDraft.key=r.key||guessKey(r.text)||chDraft.key;
 chDraft.changed=true;fillChartForm();
}
async function saveChart(){
 const d=chDraft,old=chartById(d.id),text=d.text.trimEnd();if(!text.trim())return;
 if(text.length>100000){toast('This chart is too long. Split it into two.','warn');return}
 // Keep the key it is shown in, unless the written key was corrected.
 const to=old&&old.data.key===d.key?old.data.to:d.key;
 if(await putChart(d.id,{title:d.title.trim().slice(0,200)||'Untitled chart',text,key:d.key,to})){chDraft=null;location.replace('#chart/'+d.id)}
}
const loadScript=src=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>{s.remove();no(new Error('could not load '+src))};document.head.append(s)});
async function pdfText(file){
 if(!window.pdfjsLib)await loadScript('vendor/pdfjs/pdf.min.js');
 pdfjsLib.GlobalWorkerOptions.workerSrc='vendor/pdfjs/pdf.worker.min.js';
 // Only text is read. isEvalSupported stays off because this version could otherwise run code hidden in a font.
 const task=pdfjsLib.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}),pdf=await task.promise,pages=[];
 const g=document.createElement('canvas').getContext('2d');g.font='100px Arial, sans-serif';
 const widthTo=(s,i)=>g.measureText(s.slice(0,i)).width/(g.measureText(s).width||1);
 try{
  for(let n=1;n<=Math.min(pdf.numPages,20);n++){
   const page=await pdf.getPage(n),view=page.getViewport({scale:1}),content=await page.getTextContent();
   // The viewport also turns pages that were scanned or saved sideways.
   const items=content.items.filter(i=>i.str).map(i=>{const m=pdfjsLib.Util.transform(view.transform,i.transform);return {str:i.str,x:m[4],y:-m[5],w:i.width,h:Math.hypot(m[2],m[3])}});
   pages.push(pageToText(items,view.width,widthTo));
  }
 }finally{task.destroy()}
 return pages.filter(Boolean).join('\n\n');
}
async function importChart(file){
 const say=(t,bad)=>{$('#chStatus').textContent=t;$('#chStatus').className=bad?'err':'tiny muted'},draft=chDraft;
 if(draft.text.trim()&&!confirm('Replace the chart below with this file?'))return;
 say('Reading the file…');
 try{
  const isPdf=/\.pdf$/i.test(file.name)||file.type==='application/pdf',text=isPdf?await pdfText(file):await file.text();
  if(chDraft!==draft)return;
  if(!text.trim()){say(isPdf?'This PDF is a picture of a page, so there is no text to read. Try copy and paste, or a PDF downloaded from your chord site.':'That file is empty.',true);return}
  takeChart(text,file.name.replace(/\.[^.]+$/,'').replace(/_/g,' '));
  say('Check the preview against the original before you save. You can fix chords by moving them in the text.');
 }catch(e){console.warn(e);if(chDraft===draft)say(e.name==='PasswordException'?'This PDF is locked with a password.':'That file could not be read. Try copy and paste.',true)}
}

/* ---------- screens and buttons ---------- */
async function showCharts(hash){
 const [page,id]=hash.split('/');
 await chReady;
 if(location.hash.slice(1)!==hash)return;
 let mode={chart:'show','chart-edit':'edit'}[page]||'list';
 if((mode==='show'&&!chartById(id))||(mode==='edit'&&!/^[0-9a-f]{32}$/.test(id||''))){location.replace('#charts');return}
 $('#viewCharts').dataset.mode=mode;chOpen=mode==='show'?id:null;
 keepAwake(mode==='show');
 if(mode==='show')renderChart();else if(mode==='edit')editChart(id);else{$('#chFind').value='';renderChartList();renderShare()}
 document.body.style.setProperty('--barh',$('.appbar').offsetHeight+'px');
 scrollTo(0,0);syncCharts();
}
function leaveCharts(){keepAwake(false)}
function wireCharts(){
 chReady=loadCharts();
 $('#chAdd').onclick=()=>{if(chDraft&&chDraft.isNew&&chDraft.changed)go('chart-edit/'+chDraft.id);else go('chart-edit/'+newId())};
 $('#chFind').oninput=renderChartList;
 $('#chItems').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.chart)go('chart/'+b.dataset.chart);
  else if(b.dataset.chdel){const c=chartById(b.dataset.chdel);if(c&&confirm(`Delete "${c.data.title}"${sharing==='shared'?' on all your devices':''}?`)){putChart(c.id,null);renderChartList()}}
 };
 $('#chDown').onclick=()=>stepChartKey(-1);$('#chUp').onclick=()=>stepChartKey(1);
 $('#chTo').onchange=e=>setChartKey(e.target.value);
 $('#chWas').onclick=()=>setChartKey(chartById(chOpen).data.key);
 $('#chSmaller').onclick=()=>setChartSize(chartSize()-2);$('#chBigger').onclick=()=>setChartSize(chartSize()+2);
 $('#chEditBtn').onclick=()=>go('chart-edit/'+chOpen);
 $('#chBack').onclick=()=>go('charts');
 $('#chName').oninput=e=>{chDraft.title=e.target.value;chDraft.changed=true};
 $('#chKey').onchange=e=>{chDraft.key=e.target.value;chDraft.keySet=chDraft.changed=true;renderDraft()};
 $('#chText').oninput=e=>{
  const pasted=e.inputType==='insertFromPaste'&&chDraft.isNew&&!chDraft.text.trim();
  if(pasted){takeChart(e.target.value);return}
  chDraft.text=e.target.value;chDraft.changed=true;
  if(!chDraft.keySet)chDraft.key=guessKey(chDraft.text)||chDraft.key;
  renderDraft();
 };
 $('#chFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)importChart(f)};
 $('#chDone').onclick=saveChart;
 $('#chCancel').onclick=()=>{const {id,isNew,changed}=chDraft;if(changed&&!confirm('Leave without saving your changes?'))return;chDraft=null;location.replace(isNew?'#charts':'#chart/'+id)};
 $('#chSave').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({harmonyCoachCharts:chartList().map(c=>({id:c.id,...c.data}))},null,1)],{type:'application/json'}));a.download='chord-charts.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)};
 $('#chLoad').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{
   const list=JSON.parse(await f.text()).harmonyCoachCharts,isKey=k=>/^[A-G][#b]?m?$/.test(k);let n=0;
   for(const c of list){
    if(!/^[0-9a-f]{32}$/.test(c.id)||typeof c.title!=='string'||typeof c.text!=='string'||!isKey(c.key)||!isKey(c.to)||chartById(c.id))continue;
    if(await putChart(c.id,{title:c.title.slice(0,200),text:c.text.slice(0,100000),key:c.key,to:c.to}))n++;
   }
   renderChartList();toast(n?`${n} chart${n===1?'':'s'} added.`:'You already have every chart in that file.','ok');
  }catch(err){console.warn(err);toast('That file has no saved charts in it.','warn')}
 };
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){syncCharts();if(screenName()==='charts'&&chOpen)keepAwake(true)}});
 addEventListener('online',syncCharts);
 setInterval(()=>{if(!document.hidden&&screenName()==='charts')syncCharts()},30000);
 chReady.then(syncCharts);
}
