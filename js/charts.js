'use strict';
/* The Charts screens: the list, one chart with its key buttons, and adding or editing one.
   Charts are in the same IndexedDB as the songs, as "chart:<id>". share.js sends them to the home server. */
const CHART_SIZE='harmonyCoach.chartSize';
let charts=new Map(); // id -> {id,changedAt,dirty,data:{title,text,key,to}}, data is null for a deleted chart that still has to be sent
let chOpen=null,chDraft=null,chReady=null;

const chartKey=id=>'chart:'+id;
const chartById=id=>{const c=charts.get(id);return c&&c.data?c:null};
const chartList=()=>[...charts.values()].filter(c=>c.data).sort((a,b)=>a.data.title.localeCompare(b.data.title,undefined,{sensitivity:'base',numeric:true}));
async function loadCharts(){
 try{
  const all=await withStore('readonly',st=>st.getAll(IDBKeyRange.bound('chart:','chart:\uffff')));
  charts=new Map(all.map(c=>[c.id,c]));
 }catch(e){console.warn(e)}
}
/* Saves a change made on this device. The time always moves forward, so a wrong clock can't lose an edit. */
async function putChart(id,data){
 const old=charts.get(id),c={id,changedAt:Math.max(Date.now(),old?old.changedAt+1:0),dirty:true,data};
 charts.set(id,c);
 try{await put(chartKey(id),c)}catch(e){console.warn(e);toast('This browser could not save your chart.','warn');return false}
 syncSoon();
 return true;
}

function chartsChanged(ids){
 if(screenName()!=='charts')return;
 const mode=$('#viewCharts').dataset.mode;
 if(mode==='list')renderChartList();
 else if(mode==='show'&&ids.has('charts/'+chOpen)){if(chartById(chOpen))renderChart();else{toast('This chart was deleted on another device.');go('charts')}}
}
/* ---------- list ---------- */
function renderChartList(){
 const q=$('#chFind').value.trim().toLowerCase(),all=chartList(),list=all.filter(c=>c.data.title.toLowerCase().includes(q));
 $('#chFind').hidden=all.length<8&&!q;
 $('#chItems').innerHTML=list.map(({id,data:d})=>`<div class="songcard"><button class="info chopen" data-chart="${id}"><h2>${esc(d.title||'Untitled chart')}</h2><span class="tiny muted">Key of ${esc(d.to)}${d.to!==d.key?` · written in ${esc(d.key)}`:''}</span></button><button class="btn sm danger" data-chdel="${id}" aria-label="Delete ${esc(d.title||'chart')}">✕</button></div>`).join('')
  ||`<div class="emptybox">${q?'No chart with that name.':'Add a chord chart by pasting it or picking a PDF. You can then change its key in one tap.'}</div>`;
}

/* ---------- one chart ---------- */
/* bar gives the number of bars for each printed chord, when they are shown: {k,bars,bpb,tap}. With tap they can be changed. */
function lineHTML(l,from,to,bar){
 if(l.type==='section')return `<h3>${esc(l.text)}</h3>`;
 if(l.type==='note')return `<p class="chnote">${esc(l.text)}</p>`;
 if(l.type==='gap')return '<div class="chgap"></div>';
 const chord=c=>{
  const name=esc(moveChord(c,from,to)),n=bar&&bar(c);
  return n?`<b class="chart-chord"${n.tap?` data-bar="${n.k}" role="button" tabindex="0"`:''} aria-label="${name}, ${sayCounts(n.bars,n.bpb)}"><span>${name}</span>${barBlocks(n.bars)}</b>`:`<b class="chart-chord"><span>${name}</span></b>`;
 };
 if(l.type==='chords')return `<div class="chl only">${l.parts.map(p=>chord(p.chord)+p.text.replace(/ /g,'\u00a0').replace(/\u00a0$/,' ')).join('')}</div>`;
 const wide=c=>{const n=bar&&bar(c,true);return Math.max(c.length,n?1.7*Math.ceil(n.bars>8?2:n.bars):0)}; // in letters, with the blocks
 const has=l.parts.some(p=>p.chord);
 if(!has)return `<div class="chl">${esc(l.parts[0].text)}</div>`;
 // Words stay whole when a line wraps, even with a chord in the middle of one.
 let html='',word='';const close=()=>{if(word)html+=`<span class="chw">${word}</span>`;word=''};
 l.parts.forEach(p=>{
  const bits=p.text.match(/\S+\s*|\s+/g)||[''];
  bits.forEach((b,i)=>{
   // A chord may reach over the next words when no other chord is in the way.
   const over=i===0&&p.chord&&bits.length>1&&p.text.length>wide(p.chord)+1;
   word+=`<span class="chc${over?' over':''}">${i===0&&p.chord?chord(p.chord):'<b></b>'}<span>${esc(b).replace(/ /g,'\u00a0')||'\u00a0'}</span></span>`;
   if(/\s$/.test(b))close();
  });
 });
 close();
 return `<div class="chl">${html}</div>`;
}
function chartHTML(text,from,to,bars,bpb,tap=true){
 let k=0;const bar=bars&&((c,peek)=>c.split(/[-–|]+/).some(chordIn)?{k,bars:bars[peek?k:k++],bpb,tap}:null);
 return parseChart(text).map(l=>lineHTML(l,from,to,bar)).join('');
}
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
 $('#chBody').innerHTML=chartHTML(d.text,d.key,d.to,barsShown()?chartBars(d.text).bars:null,meterCounts(chartMeter(c.id,d.text).name));
 $('#chBody').style.fontSize=chartSize()+'px';renderBars();renderUndo();
}
const chartSize=()=>{let n=17;try{n=+localStorage.getItem(CHART_SIZE)||17}catch(e){}return Math.max(12,Math.min(32,n))};
function setChartSize(n){try{localStorage.setItem(CHART_SIZE,Math.max(12,Math.min(32,n)))}catch(e){}$('#chBody').style.fontSize=Math.max(12,Math.min(32,n))+'px'}
function setChartKey(to){const c=chartById(chOpen);if(!c||c.data.to===to)return;changeChart(chOpen,{...c.data,to},'Key change');renderChart()}
function stepChartKey(by){
 const c=chartById(chOpen);if(!c)return;
 const list=CHART_KEYS[isMinorKey(c.data.key)?'minor':'major'];
 setChartKey(list.find(k=>pcOf(k)===mod(pcOf(c.data.to)+by,12)));
}
/* ---------- adding and editing ---------- */
function editChart(id){
 if(!chDraft||chDraft.id!==id){
  const c=chartById(id);
  const own=chNewFor&&chNewFor.id===id?chNewFor.song:null;
  chDraft={id,isNew:!c,changed:false,keySet:!!c,song:own&&own.id,...(c?c.data:{title:own&&own.title||'',text:'',key:'G',to:'G'})};
  Object.assign(chDraft,splitBars(chDraft.text));keepBase();chDraft.past=newHistory();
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
 $('#chPreview').innerHTML=any?chartHTML(chDraft.text,chDraft.key,chDraft.key,chartBars(joinBars(chDraft)).bars,meterCounts(chartMeter(chDraft.id,chDraft.text).name)):'<p class="muted">Your chart will show here.</p>';
 $('#chNoChords').hidden=!any||chartChords(chDraft.text).length>0;
 $('#chDone').disabled=!any;renderBars();renderUndo();
}
/* Lengths set by hand are kept while the text changes. base is the text they were set in. */
function keepBase(){chDraft.base=chDraft.bars?{info:chartBars(joinBars(chDraft)),key:chDraft.key}:null}
function draftText(text){
 const cut=splitBars(text);chDraft.text=cut.text;chDraft.changed=true;barSel=null;
 if(cut.bars){chDraft.bars=cut.bars;chDraft.line=cut.line;keepBase()}
}
function draftBars(){if(chDraft.base)chDraft.bars=carryBars(chDraft.base.info,chDraft.base.key,chDraft.text,chDraft.key)}
/* Pasted or imported text: take its title and key, unless they were already filled in. */
function takeChart(text,fallback){
 const r=readChart(text);draftStep();
 draftText(r.text);if(!chDraft.title)chDraft.title=r.title||fallback||'';
 if(!chDraft.keySet)chDraft.key=r.key||guessKey(r.text)||chDraft.key;
 draftBars();fillChartForm();
}
async function saveChart(){
 const d=chDraft,old=chartById(d.id),text=joinBars(d);if(!d.text.trim())return;
 if(text.length>100000){toast('This chart is too long. Split it into two.','warn');return}
 // Keep the key it is shown in, unless the written key was corrected.
 const to=old&&old.data.key===d.key?old.data.to:d.key;
 if(await changeChart(d.id,{title:d.title.trim().slice(0,200)||'Untitled chart',text,key:d.key,to},'Edit')){
  chDraft=chNewFor=null;
  if(d.isNew&&d.song&&entry()&&entry().id===d.song){linkChart(d.id);location.replace('#edit')}else location.replace('#chart/'+d.id);
 }
}
let chNewFor=null; // the song a new chart is for
function addChartFor(song){const id=newId();chNewFor={id,song};go('chart-edit/'+id)}
const loadScript=src=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>{s.remove();no(new Error('could not load '+src))};document.head.append(s)});
/* Draws the page and returns a function that looks for a sharp or flat in it, for signs that are not in the text. */
async function signFinder(page){
 try{
  const Z=3,view=page.getViewport({scale:Z}),c=document.createElement('canvas');c.width=Math.ceil(view.width);c.height=Math.ceil(view.height);
  const g=c.getContext('2d',{willReadFrequently:true});await page.render({canvasContext:g,viewport:view,background:'#fff'}).promise;
  return (x0,x1,y,h)=>{
   const L=Math.round((x0+0.02*h)*Z),W=Math.round((x1-x0-0.04*h)*Z),top=Math.round((-y-1.1*h)*Z),H=Math.round(1.35*h*Z);if(W<3||L<0||top<0)return null;
   const d=g.getImageData(L,top,W,H).data,ink=(x,y)=>{const i=(y*W+x)*4;return d[i]+d[i+1]+d[i+2]<480};
   // The first shape after the letter: columns with ink, up to a clear gap.
   const cols=[...Array(W).keys()].map(x=>{for(let y=0;y<H;y++)if(ink(x,y))return true;return false});
   let a=cols.indexOf(true);if(a<0)return null;let e=a;while(e+1<W&&(cols[e+1]||cols[e+2]))e++;
   let t=H,b=0;for(let y=0;y<H;y++)for(let x=a;x<=e;x++)if(ink(x,y)){t=Math.min(t,y);b=Math.max(b,y)}
   const w=e-a+1,tall=b-t+1;
   if(a>0.45*h*Z||w<0.12*h*Z||tall<0.35*h*Z||w>tall*1.3)return null;
   // A sharp reaches the top right corner, a flat has only its stem on the left there.
   let n=0,all=0;for(let y=t;y<t+tall*0.4;y++)for(let x=a+Math.ceil(w*0.55);x<=e;x++){all++;if(ink(x,y))n++}
   return n/all>0.1?'#':'b';
  };
 }catch(err){console.warn('page not drawn',err);return ()=>null}
}
async function pdfText(file){
 if(!window.pdfjsLib)await loadScript('vendor/pdfjs/pdf.min.js');
 pdfjsLib.GlobalWorkerOptions.workerSrc='vendor/pdfjs/pdf.worker.min.js';
 // Only text is read. isEvalSupported stays off because this version could otherwise run code hidden in a font.
 const task=pdfjsLib.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}),pdf=await task.promise,pages=[];
 const g=document.createElement('canvas').getContext('2d');
 const widthTo=(s,i,it)=>{g.font='100px '+(it.font||'sans-serif');return g.measureText(s.slice(0,i)).width/(g.measureText(s).width||1)};
 try{
  for(let n=1;n<=Math.min(pdf.numPages,20);n++){
   const page=await pdf.getPage(n),view=page.getViewport({scale:1}),content=await page.getTextContent();
   // The viewport also turns pages that were scanned or saved sideways.
   const items=content.items.filter(i=>i.str).map(i=>{const m=pdfjsLib.Util.transform(view.transform,i.transform);return {font:(content.styles[i.fontName]||{}).fontFamily,str:i.str,x:m[4],y:-m[5],w:i.width,h:Math.hypot(m[2],m[3])}});
   pages.push(pageToText(items,view.width,widthTo,await signFinder(page)));
  }
 }finally{task.destroy()}
 // The title printed again on top of every page is left out.
 const first=l=>l.split('\n')[0].trim(),title=first(pages[0]||'');
 return pages.map((p,i)=>i&&title.length>3&&first(p)===title?p.slice(p.indexOf(title)+title.length).replace(/^\s*\n/,''):p).filter(Boolean).join('\n\n');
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
 $('#viewCharts').dataset.mode=mode;barSel=null;chOpen=mode==='show'?id:null;
 if(mode==='show')renderChart();else if(mode==='edit')editChart(id);else{$('#chFind').value='';renderChartList();renderShare()}
 document.body.style.setProperty('--barh',$('.appbar').offsetHeight+'px');
 scrollTo(0,0);
}
function leaveCharts(){chOpen=barSel=null;document.body.classList.remove('bartool')}
function wireCharts(){
 chReady=loadCharts();
 wireBars();wireUndo();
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
 $('#chName').oninput=e=>{draftStep('title');chDraft.title=e.target.value;chDraft.changed=true;renderUndo()};
 $('#chKey').onchange=e=>{draftStep();chDraft.key=e.target.value;chDraft.keySet=chDraft.changed=true;if(chDraft.base)chDraft.base.key=chDraft.key;renderDraft()};
 $('#chText').oninput=e=>{
  const pasted=e.inputType==='insertFromPaste'&&chDraft.isNew&&!chDraft.text.trim();
  if(pasted){takeChart(e.target.value);return}
  draftStep(/Paste|Drop|Cut|LineBreak|Paragraph/.test(e.inputType)?null:'text');
  draftText(e.target.value);
  if(!chDraft.keySet)chDraft.key=guessKey(chDraft.text)||chDraft.key;
  draftBars();renderDraft();
 };
 $('#chFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)importChart(f)};
 $('#chDone').onclick=saveChart;
 $('#chCancel').onclick=()=>{const {id,isNew,changed,song}=chDraft;if(changed&&!confirm('Leave without saving your changes?'))return;chDraft=chNewFor=null;location.replace(song?'#edit':isNew?'#charts':'#chart/'+id)};
}
