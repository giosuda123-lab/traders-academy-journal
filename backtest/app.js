'use strict';
const $=id=>document.getElementById(id);
const canvas=$('chart'), ctx=canvas.getContext('2d');
const worker=new Worker('engine.js?v=manual-1');
let researchLab=null,researchAudit=null;
let past=[],before,version=0,loading=false;
let visualFuture=[],visualAfter=null,visualLoadingFuture=false;
function visualHistoryActive(){return visual?.mode==='inspect';}
function visualLoadFuture(){if(!visualHistoryActive()||!visualAfter||visualLoadingFuture)return;visualLoadingFuture=true;worker.postMessage({futureHistory:true,after:visualAfter,version,rthEnd:replayRthEnd(),frame:+$('frame').value});}
function loadEarlier(){
  if(!before||loading)return;
  loading=true;
  worker.postMessage({history:true,before,version,rthEnd:replayRthEnd(),session:$('session').value,frame:+$('frame').value});
}
let revealCache=null,researchMode=false,allReplayDates=[],allRthDates=[],dayEmaSeed=null,filterRequest=0,filterActive=false;
const labQuery=new URLSearchParams(location.search);
const journalDate=labQuery.get('journalDate')||'';
const forumDate=labQuery.get('forumDate')||'';
const forumPreviewRequested=labQuery.has('forumDate')&&!journalDate&&!labQuery.has('labDate')&&!labQuery.has('visualRun');
const forumFrame=labQuery.get('forumFrame'),forumSession=labQuery.get('forumSession'),forumSymbol=labQuery.get('forumSymbol');
const forumBar=Number(labQuery.get('forumBar')),forumMinute=Number(labQuery.get('forumMinute'));
const forumReferenceValid=/^\d{4}-\d{2}-\d{2}$/.test(forumDate)&&['1','5','10','15','30'].includes(forumFrame)&&['RTH','ETH'].includes(forumSession)&&['ES','MES'].includes(forumSymbol)&&/^\d+$/.test(labQuery.get('forumBar')||'')&&/^\d+$/.test(labQuery.get('forumMinute')||'')&&Number.isInteger(forumBar)&&forumBar>=1&&forumBar<=1440&&Number.isInteger(forumMinute)&&forumMinute>=0&&forumMinute<=1439;
let forumInitialSeek=false;
const labDate=labQuery.get('labDate')||journalDate||(forumPreviewRequested?forumDate:''),labTime=labQuery.get('labTime')||'';
const journalPreviewRequested=Boolean(journalDate&&!labQuery.get('labDate'));
let labPreview=false,labInitialSeek=false;
// Preserve the original 78-bar Strategy Lab result session; ordinary Replay/Research uses 81 bars.
function replayRthEnd(){return labPreview&&!journalPreviewRequested&&!forumPreviewRequested?960:975;}
function labMinute(value){const m=/^(\d{2}):(\d{2})$/.exec(value);if(!m||+m[1]>23||+m[2]>59)return null;return +m[1]*60+ +m[2];}

function revealed(){
  if(revealCache?.bars===bars&&revealCache.index===state.index&&revealCache.minute===state.minute)return revealCache.data;
  const bar=bars[state.index];
  if(!bar)return [];
  const partial=barsFor(bar.rows.slice(0,state.minute+1),+$('frame').value)[0];
  const data=[...bars.slice(0,state.index),partial];
  revealCache={bars,index:state.index,minute:state.minute,data};return data;
}
function finished(){
  return researchMode||!bars.length || (state.index===bars.length-1 && state.minute===bars[state.index].rows.length-1);
}
let userKey,db,source,rows=[],bars=[],state,key,timer,offset=0,count=80,scale,drag,cursor,autoScale=true,manualRange=null;
let crosshairOrderPrice=null,chartKnownCache=null;
function chartKnown(){const current=revealed(),future=visualHistoryActive()?visualFuture:null;if(chartKnownCache?.past===past&&chartKnownCache.current===current&&chartKnownCache.future===future)return chartKnownCache.data;const data=future?past.concat(current,future):past.concat(current);chartKnownCache={past,current,future,data,stamps:null};return data;}
function chartStamps(known,date){if(chartKnownCache?.data===known&&chartKnownCache.date===date&&chartKnownCache.stamps)return chartKnownCache.stamps;const stamps=known.map(b=>barStamp(b.date||date,b.t));if(chartKnownCache?.data===known)Object.assign(chartKnownCache,{date,stamps});return stamps;}
const say=text=>$('message').textContent=text;
const tick=n=>Math.round(n*4)/4;
let referenceChart=localStorage.getItem('es-chart-style')!=='classic';
const plotLeft=()=>referenceChart?(mobileWorkspace()?53:68):0;
const plotRight=w=>referenceChart?w-10:w-(mobileWorkspace()?54:65);
function applyChartStyle(){document.documentElement.dataset.chartStyle=referenceChart?'reference':'classic';$('chartStyle').value=referenceChart?'reference':'classic';$('chart').style.background=referenceChart?'#fff':'';}
function mobileWorkspace(){return matchMedia('(max-width: 900px) and (pointer: coarse), (max-width: 760px), (max-width: 1100px) and (max-height: 600px) and (pointer: coarse)').matches;}
function defaultChartCount(){return mobileWorkspace()?Math.max(16,Math.min(45,Math.round((canvas.clientWidth||390)/12))):80;}
function initialOffset(){return referenceChart?-Math.round(count*(mobileWorkspace()?.22:.34)):0;}
$('chartStyle').onchange=()=>{referenceChart=$('chartStyle').value==='reference';localStorage.setItem('es-chart-style',referenceChart?'reference':'classic');applyChartStyle();$('fit').click()};
applyChartStyle();
const time=(m,date)=>localStamp(m,date).slice(-5);
const money=n=>'$'+n.toFixed(2);
function setTheme(value){
  document.documentElement.dataset.theme=value;
  $('theme').value=value;
  localStorage.setItem('es-theme',value);
  draw();
}
$('theme').onchange=()=>setTheme($('theme').value);
$('ema').onchange=()=>{localStorage.setItem(userKey+':ema',$('ema').checked?'1':'0');draw()};
setTheme(localStorage.getItem('es-theme')==='light'?'light':'dark');
setupTools();
async function init(){
  const user=await TA.getUser();
  if(!user){say('ჯერ შედი ანგარიშში');return}
  userKey='replay:'+user.id;
  setupIndicators();loadChartStudies();
  await visualInit(user);
  TA.sb.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')location.reload()});
  db=await historyDB();
  await openSharedHistory();
}
$('historyRetry').onclick=()=>openSharedHistory(true);
if($('forumShare'))$('forumShare').onclick=()=>{
 if(!userKey||!state||!bars.length||$('workspace').inert||$('workspace').hidden||visual){say('ფორუმზე გაზიარებისთვის გახსენი ჩვეულებრივი Replay ან Research.');return}
 pause();
 const draft={kind:researchMode?'research':'chart',title:(researchMode?'დღის კვლევა':'Replay-ის განხილვა')+' · ES · '+$('date').value,body:'',instrument:researchMode?'ES':$('symbol').value,date:$('date').value,timeframe:$('frame').value+'m',session:$('session').value};
 if(!researchMode){const minute=bars[state.index]?.rows[state.minute]?.[0];if(!Number.isInteger(minute))return say('ბარი არ არის მზად');draft.bar=String(state.index+1);draft.minute=String(minute);draft.replay='1'}
 if(!confirm('ფორუმის მონახაზში გადაიტანოს მხოლოდ ისტორიული დღის კონტექსტი'+(researchMode?'?':' და მიმდინარე ბარი?')+' პოზიციები, თანხები და პირადი ანოტაციები არ გადაიტანება. არაფერი გამოქვეყნდება დადასტურებამდე.'))return;
 try{sessionStorage.setItem('ta-forum-share',JSON.stringify({owner:userKey.slice('replay:'.length),draft}));location.href='/forum/?compose=1';}catch(e){say('ფორუმის მონახაზის შექმნა ვერ მოხერხდა')}
};
worker.onerror=()=>historyFail('ისტორიის დამუშავების შეცდომა · განაახლე გვერდი');
worker.onmessage=({data})=>{
  if(data.advancedResearch){researchLab?.receive(data);return;}
  if(data.researchStats){renderResearchStats(data);return;}
  if(data.screener){if(data.id===filterRequest)receiveDayFilter(data);return;}
  if(data.futureHistory){if(data.version!==version||!visualHistoryActive())return;visualFuture=visualFuture.concat(data.futureHistory);visualAfter=data.after;visualLoadingFuture=false;visualHistoryRefocus();draw();return;}
  if(data.history){
    if(data.version!==version)return;
    past=data.history.concat(past);
    before=data.before;
    loading=false;
    visualHistoryRefocus();draw();
    return;
  }
  if(data.error){if(data.attempt!=null)historyWorkerError(data);else say(data.error);return}
  if(data.dates){
    if(!historyParsed(data))return;
    researchLab?.reset();researchAudit=null;
    allReplayDates=data.dates;allRthDates=data.rthDates;filterActive=false;
    $('date').replaceChildren(...data.dates.map(d=>new Option(d,d)));
    const saved=JSON.parse(localStorage.getItem(userKey)||'{}');
    labPreview=/^\d{4}-\d{2}-\d{2}$/.test(labDate)&&data.rthDates.includes(labDate);
    if(forumPreviewRequested){labPreview=forumReferenceValid&&(forumSession==='RTH'?data.rthDates:data.dates).includes(forumDate);if(!labPreview){historyFail('ფორუმის მითითებული Replay არ არის ხელმისაწვდომი.');return;}forumInitialSeek=true;}
    labInitialSeek=labPreview&&!visual&&!forumPreviewRequested;
    if(journalPreviewRequested&&!labPreview&&!visual){historyFail('ჟურნალის თარიღზე ES-ის RTH ისტორია არ მოიძებნა. გახსენით ჩვეულებრივი Replay.');return;}
    if(visual){if(!data.rthDates.includes(visual.initialDate)){say('Visual Backtest: historical date unavailable');return}labPreview=true;researchMode=visual.mode==='inspect';$('researchMode').value=researchMode?'research':'replay';document.documentElement.dataset.research=researchMode?'yes':'no';}
    $('date').value=visual?visual.initialDate:labPreview?labDate:data.dates.includes(saved.date)?saved.date:data.dates.find(d=>data.rthDates.includes(d))||data.dates[0];
    $('session').value=forumPreviewRequested?forumSession:labPreview?'RTH':saved.session||'RTH';
    $('frame').value=visual?(visual.sub?'1':['1','5','10','15','30'].includes(String(visual.run.params.frame))?String(visual.run.params.frame):'5'):forumPreviewRequested?forumFrame:labPreview?'5':saved.frame||'5';
    if(labPreview){$('labPreviewNotice').hidden=false;if(journalPreviewRequested)$('labPreviewNotice').textContent='Trade Journal · იზოლირებული დღის Replay';if(forumPreviewRequested)$('labPreviewNotice').textContent='Forum · იზოლირებული Replay';$('seekTime').value=labMinute(labTime)!==null?labTime:'09:30';}
    if(visual){$('labPreviewNotice').textContent='Python Visual Backtest · isolated';$('session').value='RTH';}
    if(forumPreviewRequested&&labQuery.get('researchPreview')==='1')$('labPreviewNotice').textContent='Research Lab · isolated Replay';
    $('advancedResearch').hidden=!!visual||labPreview;

    historyStatus(data.dates.length+' დღე · ES ისტორია მზადაა');
    requestDay();
  }else if(data.date===$('date').value){
    rows=data.rows;dayEmaSeed=data.emaSeed??null;studyMeta=data.chartContext??null;studyCache=barInfoCache=null;
    $('workspace').hidden=false;
    openSession();
  }
};
function syncDateEntry(){
 const manual=$('manualDate'),select=$('date');
 const allowed=!filterActive&&!blindDay;
 manual.hidden=!allowed;manual.disabled=!allowed;select.hidden=allowed;
 if(allowed){manual.value=select.value;manual.min=allReplayDates[0]||'';manual.max=allReplayDates.at(-1)||'';manual.removeAttribute('aria-invalid');}
}
function applyManualDate(){
 const manual=$('manualDate'),select=$('date');
 if(filterActive||blindDay||manual.disabled)return;
 const value=manual.value;
 if(!allReplayDates.includes(value)||($('session').value==='RTH'&&!allRthDates.includes(value))){
  manual.setAttribute('aria-invalid','true');say('ამ თარიღზე არჩეული სესიის მონაცემები არ არის');return;
 }
 manual.removeAttribute('aria-invalid');
 if(value!==select.value){select.value=value;requestDay();}
}

function requestDay(){
  cursor=null;$('chartMenu').hidden=true;hideCrosshairOrder();syncDateEntry();
  pause();
  $('workspace').inert=true;
  worker.postMessage({day:$('date').value,rthEnd:replayRthEnd()});
}
function freshReplayCursor(bars){return {index:0,minute:Math.max(0,(bars[0]?.rows.length??1)-1)}}
function replayStepDelay(speed,remaining){return Math.max(8,Math.min(90,Math.floor(Math.min(360,speed*.72)/Math.max(1,remaining))))}
function openSession(){
  cursor=null;$('chartMenu').hidden=true;hideCrosshairOrder();pause();
  $('workspace').inert=false;
  const date=$('date').value,session=$('session').value,frame=$('frame').value;
  const active=session==='ETH'?rows:rows.filter(([m])=>m>=570&&m<replayRthEnd());
  bars=barsFor(active,+frame);
  const prefix=[userKey,source.name,source.size,source.lastModified,date,session].join(':');
  key=prefix+(visual?':visual:'+visual.id+':'+visual.mode+':'+(visual.sub?'sub':'main')+':'+(visual.mode==='inspect'?'all':visual.selected?.id||'day'):labPreview?(forumPreviewRequested?':forum-preview:'+forumFrame+':'+forumBar+':'+forumMinute:journalPreviewRequested?':journal-preview':':strategy-lab-preview'):'')+(researchMode?':research-v1':':timeline-v1');
  if(!labPreview)localStorage.setItem(userKey,JSON.stringify({date,session,frame}));
  const legacy=researchMode||labPreview?null:localStorage.getItem(prefix+':'+frame);
  state=JSON.parse(localStorage.getItem(key)||legacy||'null')||{...freshReplayCursor(bars),trades:[]};
  if(forumInitialSeek){forumInitialSeek=false;const bar=bars[forumBar-1];if(!bar||!bar.rows.some(row=>row[0]===forumMinute)){$('workspace').hidden=true;historyFail('გაზიარებული ბარი/წუთი ამ მონაცემებში არ მოიძებნა.');return;}state={...freshReplayCursor(bars),replayMinute:forumMinute,shapes:[],trades:[],orderHistory:[],extraOrders:[],capital:10000};}
  if(labInitialSeek){labInitialSeek=false;const m=labMinute(labTime);state={...freshReplayCursor(bars),replayMinute:m===null?null:Math.max(570,m-1),shapes:[],trades:[],orderHistory:[],extraOrders:[],capital:10000};}
  if(visual?.initial){visual.initial=false;if(visual.mode!=='inspect'){const m=visual.selected?visualMinute(visual.selected.entry_time):570;state={...freshReplayCursor(bars),replayMinute:Math.max(bars[0]?.rows[0]?.[0]??570,m-50*visual.run.params.frame-1),shapes:[],trades:[],orderHistory:[],extraOrders:[],capital:10000};}}
  if(researchMode){state.position=null;state.order=null;state.extraOrders=[];state.trades=[];state.orderHistory=[];state.guardLocked=null;}
  state.shapes??=[];
  state.orderHistory??=[];
  state.extraOrders??=[];for(const [i,o] of pendingOrders(state).entries())o.id??='legacy-'+i;
  state.capital??=10000;
  $('capital').value=state.capital;loadLimits();
  if(state.replayMinute==null){
    const oldBar=bars[Math.max(0,Math.min(bars.length-1,state.index||0))];
    state.replayMinute=oldBar?.rows[Math.max(0,Math.min(oldBar.rows.length-1,state.minute??oldBar.rows.length-1))]?.[0]??null;
    for(const shape of state.shapes){
      if(shape.coordinate==='time')continue;
      if(shape.points.every(([i])=>i>=0&&i<bars.length)){
        shape.points=shape.points.map(([i,p])=>[barStamp(date,bars[i].t),p]);
        shape.coordinate='time';
      }else shape.legacyFrame=+frame;
    }
  }
  Object.assign(state,researchMode?{index:Math.max(0,bars.length-1),minute:Math.max(0,(bars.at(-1)?.rows.length??1)-1)}:replayCursor(bars,state.replayMinute??bars[0]?.rows[0][0]));
  version++;
  past=[];
  loading=false;
  before=date;
  visualFuture=[];visualAfter=visualHistoryActive()?date:null;visualLoadingFuture=false;
  loadEarlier();visualLoadFuture();
  resetTools();
  if(researchMode){count=Math.max(12,bars.length+4);offset=-2;}else{count=defaultChartCount();offset=initialOffset();}
  vertical=0;zoomY=1;manualRange=null;autoScale=true;$('autoScale').setAttribute('aria-pressed','true');
  $('symbol').value=contract(state.position||state.order||{symbol:forumPreviewRequested?forumSymbol:localStorage.getItem('es-symbol')||'MES'});
  cursor=drag=null;
  $('level').value=revealed().at(-1)?.c??'';
  refresh();if(visual)visualAfterSession();
}
$('date').onchange=()=>{blindDay=false;$('date').disabled=false;$('date').classList.remove('blind');requestDay()};
$('manualDate').onchange=applyManualDate;
$('manualDate').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();applyManualDate()}else if(e.key==='Escape'){e.stopPropagation();syncDateEntry()}};
$('session').onchange=()=>{if(visual)$('session').value='RTH';openSession()};$('frame').onchange=()=>{if(visual){visualRememberViewport();visual.focusPending=visual.mode==='inspect'&&!visual.pendingViewport;}openSession()};
let stepTimer=null;
function pause(){
  if(stepTimer!==null){clearTimeout(stepTimer);stepTimer=null;}
  clearInterval(timer);
  timer=null;
  $('play').textContent='▶ დაწყება';
}
function advanceMinute(){
  if(finished()||state.guardLocked)return pause();
  if(mobileWorkspace()){cursor=null;$('chartMenu').hidden=true;hideCrosshairOrder();}
  const wasPending=!!state.order;
  const closed=state.trades.length;
  const oldIndex=state.index;
  if(state.minute===bars[state.index].rows.length-1){
    state.index++;
    state.minute=0;
  }else state.minute++;
  const bar=bars[state.index];
  const row=bar.rows[state.minute];
  if(!visualBlocksManual())processMinute(state,row);
  if(!visualBlocksManual()&&sessionGuard(state,row[4],row[0])){pause();say(state.guardLocked);}
  if(finished()){
    pause();
    cancelPendingWhere(state,bar.rows.at(-1)[0],'Session ended',()=>true,'Expired');
    if(state.position)closeTrade(state,adversePrice(bar.c,-state.position.side,state.position.slippage),bar.rows.at(-1)[0],'End');
  }
  if(state.trades.length>closed)tab=state.position?'open':'history';
  else if(wasPending&&state.position)tab='open';
  if(offset>0)offset+=state.index-oldIndex;
  refresh();
}
function advance(){
  if(stepTimer!==null)return;
  if(finished()||state.guardLocked)return pause();
  advanceMinute();
  if($('stride').value!=='bar'||finished()||state.guardLocked)return;
  const targetIndex=state.index,targetBar=bars[targetIndex],sessionState=state;
  const remaining=targetBar.rows.length-1-state.minute;
  if(remaining<=0)return;
  const delay=replayStepDelay(Number($('speed').value)||1000,remaining);
  function nextMinute(){
    stepTimer=null;
    if(state!==sessionState||bars[targetIndex]!==targetBar||state.index!==targetIndex||finished()||state.guardLocked)return;
    advanceMinute();
    if(!finished()&&!state.guardLocked&&state.index===targetIndex&&state.minute<targetBar.rows.length-1)stepTimer=setTimeout(nextMinute,delay);
  }
  stepTimer=setTimeout(nextMinute,delay);
}
$('play').onclick=()=>{
  if(timer||stepTimer!==null)return pause();
  timer=setInterval(advance,+$('speed').value);
  $('play').textContent='Ⅱ პაუზა';
};
$('speed').onchange=()=>{if(timer){pause();$('play').click()}};
$('stride').onchange=()=>pause();
$('step').onclick=()=>{pause();advance()};
$('reset').onclick=()=>{
  if(researchMode)return;
  pause();
  if(confirm('დაიწყოს ახალი სავარჯიშო? არსებული ცდა შეინახება არქივში.')){
    try{localStorage.setItem(key+':archive:'+Date.now(),JSON.stringify(state))}catch{return say('არქივი ვერ შეინახა')}
    state={...freshReplayCursor(bars),shapes:[],trades:[],orderHistory:[],capital:state.capital,limits:{...state.limits}};
    resetTools();offset=initialOffset();vertical=0;zoomY=1;cursor=drag=null;tab='open';loadLimits();refresh();
  }
};
$('fit').onclick=()=>{count=researchMode?Math.max(12,bars.length+4):defaultChartCount();offset=researchMode?-2:initialOffset();vertical=0;zoomY=1;autoScale=true;manualRange=null;$('autoScale').setAttribute('aria-pressed','true');draw()};
$('autoScale').onclick=()=>{autoScale=!autoScale;manualRange=null;vertical=0;zoomY=1;$('autoScale').setAttribute('aria-pressed',String(autoScale));draw()};
$('capital').onchange=()=>{
 if(!state)return;
 if(!Number.isFinite($('capital').valueAsNumber)||$('capital').valueAsNumber<=0){$('capital').value=state.capital;return;}
 state.capital=$('capital').valueAsNumber;refresh();
};
$('seek').onclick=()=>{
 if(researchMode||!state||!bars.length)return;
 const match=/^(\d\d):(\d\d)$/.exec($('seekTime').value);
 if(!match||+match[1]>23||+match[2]>59)return say('მიუთითე HH:MM (New York)');
 let minute=+match[1]*60+ +match[2];
 if($('session').value==='ETH'&&minute>=1080)minute-=1440;
 if(!bars.some(b=>b.rows.some(r=>r[0]===minute)))return say('ეს წუთი სესიაში არ არის');
 if(!confirm('დაიწყოს ახალი Replay? მიმდინარე ცდა შეინახება ლოკალურ არქივად.'))return;
 pause();
 try{localStorage.setItem(key+':archive:'+Date.now(),JSON.stringify(state))}catch{return say('არქივი ვერ შეინახა')}
 const startingCursor=minute===bars[0]?.rows[0]?.[0]?freshReplayCursor(bars):replayCursor(bars,minute);
 state={...startingCursor,shapes:[],trades:[],orderHistory:[],capital:state.capital,limits:{...state.limits}};
 loadLimits();resetTools();offset=initialOffset();vertical=0;zoomY=1;cursor=drag=null;tab='open';refresh();
};
$('collapse').onclick=()=>{const hidden=!$('log').hidden;$('log').hidden=hidden;$('collapse').textContent=hidden?'▴ Panel':'▾ Panel';localStorage.setItem('es-panel-hidden',hidden?'1':'0');};
function openChartOrderMenu(price,x,y){
 if(!state||!scale||finished()||state.guardLocked||researchMode||visualBlocksManual()||$('workspace').inert||!Number.isFinite(price)||price<=0)return false;
 pause();const menu=$('chartMenu'),last=revealed().at(-1)?.c;if(!Number.isFinite(last))return false;
 $('contextPrice').textContent=price.toFixed(2);
 for(const button of menu.querySelectorAll('[data-order-side]')){
  const side=+button.dataset.orderSide,kind=(price-last)*side>0?'Stop':'Limit';
  button.textContent=(side===1?'Buy ':'Sell ')+kind+' · '+price.toFixed(2);
  button.disabled=price===last||!!(state.position&&kind==='Limit'&&side===state.position.side);
  button.onclick=()=>{menu.hidden=true;if(mobileWorkspace())cursor=null;$('sizeMode').value='qty';$('qty').value=$('quickQty').value;$('kind').value=kind;$('kind').onchange();$('level').value=price;submit(side);draw()};
 }
 menu.hidden=false;menu.style.left=Math.max(0,Math.min(x,canvas.clientWidth-(menu.offsetWidth||190)-4))+'px';menu.style.top=Math.max(0,Math.min(y,canvas.clientHeight-(menu.offsetHeight||160)-22))+'px';hideCrosshairOrder();return true;
}
$('chart').oncontextmenu=e=>{e.preventDefault();if(!scale||e.pointerType==='touch'||e.sourceCapabilities?.firesTouchEvents)return;openChartOrderMenu(scale.price(e.offsetY),e.offsetX,e.offsetY)};
$('crosshairOrderPlus').onpointerdown=e=>{e.preventDefault();e.stopPropagation()};
$('crosshairOrderPlus').onclick=e=>{e.preventDefault();e.stopPropagation();if(crosshairOrderPrice!==null&&cursor)openChartOrderMenu(crosshairOrderPrice,referenceChart?plotLeft()+8:cursor.x,cursor.y)};
$('crosshairOrderPlus').onpointerleave=e=>{if(e.pointerType==='touch'||e.relatedTarget===canvas||!$('chartMenu').hidden)return;cursor=null;draw()};
$('contextClose').onclick=()=>{$('chartMenu').hidden=true;if(mobileWorkspace())cursor=null;draw()};
$('ticket').onclick=()=>{const hidden=!$('ticketPanel').hidden;$('ticketPanel').hidden=hidden;$('workspace').classList.toggle('ticket-closed',hidden);localStorage.setItem('es-ticket-hidden',hidden?'1':'0');};

$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();
$('kind').onchange=()=>{$('level').disabled=$('kind').value==='Market';$('limitField').hidden=$('kind').value!=='Stop-Limit';if(state)refresh()};
function submit(side){
  if(researchMode||visualBlocksManual()||$('workspace').inert)return;
  const kind=$('kind').value;
  const ticket=getTicket(side);if(ticket.error)return say(ticket.error);
  const order=ticket.order,{level,qty,risk,reward,fee,limit,slippage,symbol}=order;
  const last=revealed().at(-1)?.c;
  if(!Number.isFinite(last)||finished()||(state.position&&kind!=='Market'&&!order.reduceOnly&&!order.addOnly&&!order.reverseStop))return;

  if(kind!=='Market'&&(!(level>0)||tick(level)!==level||(level-last)*side*(kind==='Limit'?-1:1)<=0))
    return say('ფასი არასწორია · შეცვალე დონე ან Stop / Limit');
  if(kind==='Stop-Limit'&&(!(limit>0)||tick(limit)!==limit||(limit-level)*side<0))return say('Stop-Limit: შეამოწმე Limit ფასი');

  if(kind==='Market'){
    const start=bars[state.index].rows[state.minute][0];
    const fill=adversePrice(last,side,slippage);
    executeMarket(state,order,fill,start);
    state.orderHistory.push({...order,status:'Filled',fill,eventTime:start});
    tab=state.position?'open':'history';
    say(symbol+' · შესრულდა '+last);
  }else{
    const pending={...order,queuedOrder:true,maxQty:$('maxContracts').valueAsNumber,id:Date.now()+'-'+Math.random().toString(36).slice(2,9),...(!state.position?{netOrder:true}:{})};
    setPendingOrders(state,[...pendingOrders(state),pending]);
    state.orderHistory.push({...pending,status:'Pending',eventTime:bars[state.index].rows[state.minute][0]});
    tab='pending';
    say('ორდერი მიღებულია');
  }
  const b=revealed().at(-1);if(b&&sessionGuard(state,b.c,b.rows.at(-1)[0]))say(state.guardLocked);
  refresh();
}
$('buy').onclick=()=>submit(1);
$('sell').onclick=()=>submit(-1);
function quickMarket(side){$('qty').value=$('quickQty').value;$('sizeMode').value='qty';$('kind').value='Market';$('kind').onchange();submit(side)}
$('quickQty').oninput=()=>{$('qty').value=$('quickQty').value;$('sizeMode').value='qty';updateTicket()};
$('quickBuy').onclick=()=>quickMarket(1);$('quickSell').onclick=()=>quickMarket(-1);
$('exit').onclick=()=>{
  const b=revealed().at(-1);
  if(state.position){closeTrade(state,adversePrice(b.c,-state.position.side,state.position.slippage),b.rows.at(-1)[0],'Manual');tab='history'}
  cancelPendingWhere(state,b?.rows.at(-1)[0],'Manual close / cancel');
  refresh();
};
function refresh(){
  const quote=revealed().at(-1);
  if(!researchMode&&!visualBlocksManual()&&quote&&sessionGuard(state,quote.c,quote.rows.at(-1)[0])){pause();say(state.guardLocked)}
  state.replayMinute=bars[state.index]?.rows[state.minute]?.[0]??null;
  try{localStorage.setItem(key,JSON.stringify(state))}catch{pause();say('შედეგი ვერ შეინახა')}
  const b=revealed().at(-1),p=state.position,o=state.order,t=state.trades;
  $('clock').textContent=b?(blindDay?time(b.rows.at(-1)[0]):localStamp(b.rows.at(-1)[0])):'მონაცემები არ არის';
  $('replayClock').textContent=$('clock').textContent;
  $('quickBuy').disabled=$('quickSell').disabled=!!o||finished();
  $('quickBuy').textContent=b?'Buy '+b.c.toFixed(2):'Buy · Market';$('quickSell').textContent=b?'Sell '+b.c.toFixed(2):'Sell · Market';
  $('step').disabled=$('play').disabled=finished()||!!state.guardLocked;
  $('quickBuy').disabled=$('quickSell').disabled=$('step').disabled||visualBlocksManual();
  $('guardStatus').textContent=state.guardLocked||'';
  const allowed=side=>!visualBlocksManual()&&!$('step').disabled&&(!p||['Market','Stop'].includes($('kind').value)||($('kind').value==='Limit'&&p.side!==side));
  $('buy').disabled=!allowed(1);$('sell').disabled=!allowed(-1);
  $('partial').disabled=!p;
  $('symbol').disabled=!!(p||o);
  $('exit').disabled=!p&&!o;
  $('exit').textContent=p?'პოზიციის დახურვა':'ორდერის გაუქმება';
  const side=(p||o)?.side===1?'Buy':'Sell';
  $('position').textContent=p?side+' × '+p.qty+' · '+p.entry+' · '+money((b.c-p.entry)*p.side*p.qty*pointValue(p)-p.fee*p.qty):o?side+' '+o.kind+' × '+o.qty:'ღია პოზიცია არ არის';
  const net=t.reduce((sum,x)=>sum+x.net,0);
  $('stats').textContent=t.length+' გარიგება · მოგებული '+(t.length?Math.round(100*t.filter(x=>x.net>0).length/t.length):0)+'% · წმინდა '+money(net);
  const balance=state.capital+net,unreal=p&&b?(b.c-p.entry)*p.side*p.qty*pointValue(p)-p.fee*p.qty:0;
  $('accountSummary').textContent='Balance '+money(balance)+' · Equity '+money(balance+unreal)+' · Realized '+money(net)+' · Open '+money(unreal);
  updateTicket();
  $('be').disabled=!p||!!state.guardLocked;$('reverse').disabled=!p||!!o||!!state.guardLocked;$('cancelOrders').disabled=!o;
  updatePanel();
  if(typeof updateMobileTradeStatus==='function')updateMobileTradeStatus(p,unreal);
  visualRefresh();draw();
}
$('partial').onclick=()=>{
  const p=state.position,b=revealed().at(-1),qty=$('qty').valueAsNumber;
  if(!p||!b||!Number.isInteger(qty)||qty<1||qty>p.qty)return say('შეამოწმე დასახური კონტრაქტების რაოდენობა');
  closeTrade(state,adversePrice(b.c,-p.side,p.slippage),b.rows.at(-1)[0],'Partial',qty);
  tab=state.position?'open':'history';
  refresh();
};
$('symbol').onchange=()=>localStorage.setItem('es-symbol',$('symbol').value);
setupDesk();
$('export').onclick=()=>{
  const csv=['symbol,zone,date,session,frame,start,end,side,qty,entry,exit,reason,netUSD',...state.trades.map(x=>[contract(x),$('zone').value,$('date').value,$('session').value,$('frame').value,localStamp(x.start),localStamp(x.time),x.side,x.qty,x.entry,x.price,x.reason,x.net.toFixed(2)].join(','))];
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([csv.join('\n')],{type:'text/csv'}));
  a.download='ES-'+$('date').value+'.csv';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};

let indicators=[],indicatorCache=null;
function setupIndicators(){
 try{indicators=JSON.parse(localStorage.getItem(userKey+':indicators')||'[]')}catch{indicators=[]}
 $('ema').checked=localStorage.getItem(userKey+':ema')!=='0';
 $('barNumbers').checked=localStorage.getItem(userKey+':barNumbers')!=='0';
 $('barNumbers').onchange=()=>{localStorage.setItem(userKey+':barNumbers',$('barNumbers').checked?'1':'0');draw()};
 $('magnet').checked=localStorage.getItem(userKey+':magnet')==='1';
 $('magnet').onchange=()=>localStorage.setItem(userKey+':magnet',$('magnet').checked?'1':'0');
 const root=$('indicatorList');
 function save(){localStorage.setItem(userKey+':indicators',JSON.stringify(indicators));indicatorCache=null;draw()}
 function render(){
  root.replaceChildren();
  for(const item of indicators){
   const row=document.createElement('div');row.className='indicator-row';
   const label=document.createElement('span');label.textContent=item.kind;
   const period=document.createElement('input');period.type='number';period.min=1;period.max=500;period.value=item.period;period.title='Period';period.disabled=['VWAP','Volume'].includes(item.kind);
   period.onchange=()=>{item.period=Math.max(1,Math.min(500,Math.floor(+period.value||20)));period.value=item.period;save()};
   const color=document.createElement('input');color.type='color';color.value=item.color;color.title='Color';color.oninput=()=>{item.color=color.value;save()};
   const visibility=document.createElement('button');visibility.textContent=item.visible?'Hide':'Show';visibility.onclick=()=>{item.visible=!item.visible;save();render()};
   const remove=document.createElement('button');remove.textContent='×';remove.title='Remove indicator';remove.onclick=()=>{indicators=indicators.filter(i=>i!==item);save();render()};
   row.append(label,period,color,visibility,remove);root.append(row);
  }
 }
 const search=$('indicatorSearch'),choices=$('indicatorChoices');
 function filter(){choices.replaceChildren();for(const k of ['EMA','SMA','VWAP','ATR','Volume'].filter(x=>x.toLowerCase().includes(search.value.toLowerCase()))){
  const btn=document.createElement('button');btn.textContent=k;btn.onclick=()=>{if(indicators.length>=12)return say('Maximum 12 indicators');indicators.push({kind:k,period:k==='ATR'?14:20,color:['#e7aa41','#4285f4','#a776e8','#26a69a'][indicators.length%4],visible:true});save();render()};choices.append(btn)
 }}
 search.oninput=filter;filter();render();
 $('indicators').onclick=()=>$('indicatorDialog').showModal();
 $('indicatorClose').onclick=()=>$('indicatorDialog').close();
}
function activeIndicatorSeries(){
 const config=[$('ema').checked&&!visualAllowsAlgorithm()?{kind:'EMA',period:20,color:referenceChart?'#4d64d9':'#e7aa41',visible:true}:null,...indicators].filter(x=>x?.visible);
 const signature=JSON.stringify([version,past.length,visualHistoryActive()?visualFuture.length:0,state.index,state.minute,config]);
 if(indicatorCache?.signature===signature)return indicatorCache.series;
 const known=chartKnown();
 const series=config.map(item=>{const values=indicatorValues(known,item.kind,item.period,$('date').value);
 if(item.kind==='EMA'&&item.period===20&&$('session').value==='RTH'&&+$('frame').value===5){let ema=dayEmaSeed;for(let i=0;i<past.length;i++)if(Number.isFinite(past[i].ema20))values[i]=past[i].ema20;for(let i=past.length;i<known.length;i++){const b=known[i],previousEma=ema;ema=ema===null?b.c:ema+(b.c-ema)*2/21;values[i]=ema;if(i<known.length-1&&!(b.rows?.length===5&&b.rows.every((r,j)=>r[0]===b.t+j))){ema=previousEma;}}}
 let max=1;for(const n of values)if(n>max)max=n;return {...item,values,max}});
 indicatorCache={signature,series};return series;
}
let paintFrame;
function queueDraw(){
  if(!paintFrame)paintFrame=requestAnimationFrame(()=>{paintFrame=null;draw()});
}
function hideCrosshairOrder(){crosshairOrderPrice=null;$('crosshairOrderPlus').hidden=true;}
function renderCrosshairOrder(w,h){
 const button=$('crosshairOrderPlus'),size=mobileWorkspace()?34:23;
 if(!cursor||!scale||drag||shapeDrag||draft||tool!=='pan'||labelDrag||researchMode||visualBlocksManual()||finished()||state.guardLocked||$('workspace').inert||!$('chartMenu').hidden||cursor.x<plotLeft()||cursor.x>=plotRight(w)||cursor.y<0||cursor.y>=h-18){hideCrosshairOrder();return}
 const n=scale.price(cursor.y);if(!Number.isFinite(n)||n<=0){hideCrosshairOrder();return}
 crosshairOrderPrice=n;button.style.left=(referenceChart?plotLeft():plotRight(w)-size)+'px';button.style.top=Math.max(0,Math.min(h-18-size,cursor.y-size/2))+'px';button.hidden=false;button.title='Order at '+n.toFixed(2);button.setAttribute('aria-label',button.title);
}
function draw(){
  const w=canvas.clientWidth,h=canvas.clientHeight,d=devicePixelRatio;
  if(w<=100||h<=80||!state){hideCrosshairOrder();$('shapeActions').hidden=true;return;}
  if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
    canvas.width=Math.round(w*d);
    canvas.height=Math.round(h*d);
  }
  ctx.setTransform(d,0,0,d,0,0);
  ctx.clearRect(0,0,w,h);
  if(!bars.length){scale=null;$('tradeLabels').replaceChildren();hideCrosshairOrder();$('shapeActions').hidden=true;return}
  const shift=Math.floor(offset);
  const end=state.index-shift;
  const start=Math.max(-past.length,Math.floor(end-count+1));
  if(start<=-past.length+25)loadEarlier();
  const chartEnd=state.index+(visualHistoryActive()?visualFuture.length:0);
  if(visualHistoryActive()&&end>=chartEnd-25)visualLoadFuture();
  const visible=visualHistoryActive()?chartKnown().slice(Math.max(0,start+past.length),Math.max(0,Math.min(end,chartEnd)+past.length+1)):past.slice(past.length+Math.min(0,start),past.length+Math.min(0,end+1));
  if(!visualHistoryActive()&&end>=0)for(const b of revealed().slice(Math.max(0,start),end+1))visible.push(b);
  if(!visible.length){scale=null;$('tradeLabels').replaceChildren();hideCrosshairOrder();$('shapeActions').hidden=true;return}
  const origin=visualHistoryActive()?start-(end-count+1)+offset-shift:count-visible.length+Math.min(0,shift)+offset-shift;
  const xAt=index=>plotLeft()+(index-start+origin+.6)*dx;
  const levels=bracketLevels();
  const p=state.position,o=state.order;
  let low=Infinity,high=-Infinity;
  for(const b of visible){low=Math.min(low,b.l);high=Math.max(high,b.h)}
  for(const n of [...Object.values(levels),...visualPriceLevelsForRange(visible)]){low=Math.min(low,n);high=Math.max(high,n)}
  if(!autoScale){manualRange??={low,high};({low,high}=manualRange)}
  const pad=Math.max(2,(high-low)*.12);
  const unit=(h-54)/(high-low+2*pad)*zoomY;
  const top=(high+low)/2+(h-54)/2/unit+vertical/unit;
  const dx=(plotRight(w)-plotLeft())/count;
  const frozen=(drag?.handle&&drag.scale)||labelDrag?.scale||shapeDrag?.scale;
  scale=frozen?{...frozen,levels}:{y:n=>30+(top-n)*unit,price:y=>tick(top-(y-30)/unit),dx,levels,range:{low,high}};
  const {y,price}=scale;
  function line(x1,y1,x2,y2,color){
    ctx.strokeStyle=color;
    ctx.beginPath();
    ctx.moveTo(x1,y1);
    ctx.lineTo(x2,y2);
    ctx.stroke();
  }
  const colors=getComputedStyle(document.documentElement);
  const axis=referenceChart?'#333842':colors.getPropertyValue('--axis');
  const grid=colors.getPropertyValue('--grid');
  ctx.font='11px system-ui';
  ctx.fillStyle=axis;
  for(let i=1;i<9;i++){
    const py=30+i*(h-54)/9,n=price(py);
    if(!referenceChart)line(0,py,plotRight(w),py,grid);
    ctx.fillText(n.toFixed(2),referenceChart?5:w-61,py+4);
  }
  ctx.save();ctx.beginPath();ctx.rect(plotLeft(),0,plotRight(w)-plotLeft(),h-18);ctx.clip();
  if(state.position&&(drag?.handle||labelDrag)){
    const p=state.position,entry=y(p.entry);
    for(const [level,color] of [[p.stop,'#e8a63a'],[p.target,'#26a69a']])if(Number.isFinite(level)){ctx.fillStyle=color;ctx.globalAlpha=.14;ctx.fillRect(plotLeft(),Math.min(entry,y(level)),plotRight(w)-plotLeft(),Math.abs(entry-y(level)));ctx.globalAlpha=1;}
  }
  let hover=visible.at(-1),hoverIndex=start+visible.length-1+past.length;
  const series=activeIndicatorSeries();
  for(const s of series){if(s.kind==='Volume'||s.kind==='ATR')continue;ctx.strokeStyle=s.color;ctx.beginPath();let connected=false;for(let i=0;i<visible.length;i++){const n=s.values[start+i+past.length];if(!Number.isFinite(n)){connected=false;continue}const x=xAt(start+i);if(connected)ctx.lineTo(x,y(n));else ctx.moveTo(x,y(n));connected=true;}ctx.stroke();}
  visible.forEach((b,i)=>{
    const x=xAt(start+i);
    const date=b.date||$('date').value;
    if(!i||date!==(visible[i-1].date||$('date').value)){
      if(!referenceChart){line(x-dx/2,25,x-dx/2,h-18,'#887445');ctx.fillStyle='#d7b97e';ctx.fillText(blindDay?'Session':date.slice(5),x,40);}
    }
    if(cursor&&Math.abs(cursor.x-x)<dx/2){hover=b;hoverIndex=start+i+past.length;}
    const bull=b.c>=b.o,color=referenceChart?'#171717':bull?'#36bda0':'#eb6572';
    line(x,y(b.h),x,y(b.l),color);
    const bw=Math.max(1,dx*.66),by=y(Math.max(b.o,b.c)),bh=Math.max(1,Math.abs(y(b.c)-y(b.o)));
    ctx.fillStyle=referenceChart&&bull?'#ffffff':color;
    ctx.fillRect(x-bw/2,by,bw,bh);
    if(referenceChart&&bull){ctx.strokeStyle=color;ctx.strokeRect(x-bw/2,by,bw,bh)}
    if($('barNumbers').checked&&visualLayer('numbers')&&dx>=6){
      const first=$('session').value==='RTH'?570:-360;
      const number=Math.floor((b.t-first)/+$('frame').value)+1;
      if(number>0&&(number%2===0||dx>=28)){ctx.fillStyle=axis;ctx.font='9px system-ui';ctx.textAlign='center';ctx.fillText(String(number),x,y(b.l)+12);ctx.textAlign='start';ctx.font='11px system-ui';}
    }
  });
  ctx.restore();
  ctx.fillStyle=axis;
  visible.forEach((b,i)=>{if(i%Math.ceil(65/dx)===0){const x=xAt(start+i);if(x>=plotLeft()&&x<plotRight(w)-25)ctx.fillText(time(b.t,b.date||$('date').value),Math.max(plotLeft(),x-14),h-7)}});
  for(const s of series.filter(i=>['Volume','ATR'].includes(i.kind))){
    const paneHeight=48,baseline=h-23-series.filter(i=>['Volume','ATR'].includes(i.kind)).indexOf(s)*55;
    let max=1;for(let i=0;i<visible.length;i++)max=Math.max(max,s.values[start+i+past.length]||0);
    ctx.fillStyle=referenceChart?'#fff':colors.getPropertyValue('--bg');ctx.globalAlpha=.88;ctx.fillRect(0,baseline-paneHeight-8,w-65,paneHeight+8);ctx.globalAlpha=1;
    visible.forEach((b,i)=>{
      const n=s.values[start+i+past.length],prev=s.values[start+i+past.length-1],x=xAt(start+i);if(n==null)return;
      if(s.kind==='Volume'){ctx.fillStyle=s.color;ctx.fillRect(x-dx*.32,baseline-n/max*paneHeight,dx*.64,n/max*paneHeight)}
      else if(i&&prev!=null)line(x-dx,baseline-prev/max*paneHeight,x,baseline-n/max*paneHeight,s.color);
    });
    ctx.fillStyle=s.color;ctx.fillText(s.kind+(s.kind==='ATR'?' '+s.period:'')+' · '+(s.values[end+past.length]??0).toFixed(2),5,baseline-paneHeight+4);
  }
  const quoteText=(blindDay?time(hover.t,hover.date):localStamp(hover.t,hover.date))+' O '+hover.o+' H '+hover.h+' L '+hover.l+' C '+hover.c;
  if($('quote').textContent!==quoteText)$('quote').textContent=quoteText;
  function mark(label,n,color,dashed=false){
    ctx.setLineDash(dashed?[5,4]:[]);line(plotLeft(),y(n),plotRight(w),y(n),color);ctx.setLineDash([]);
    ctx.fillStyle=color;
    const width=referenceChart?(mobileWorkspace()?plotLeft():65):(mobileWorkspace()?w-plotRight(w):78),x=referenceChart?0:w-width;
    ctx.fillRect(x,y(n)-8,width,16);ctx.fillStyle='#ffffff';
    ctx.fillText(n.toFixed(2),x+4,y(n)+4);
  }
  if(!visualHistoryActive())mark($('symbol').value,revealed().at(-1).c,referenceChart?'#474b52':'#a6b7cb',true);
  for(const [name,n] of Object.entries(levels)){
    const parsed=orderForLevel(name),field=parsed?.field||name;mark('',n,['stop','pendingSL'].includes(field)?(referenceChart?'#df9b32':'#e75163'):['target','tp2','pendingTP'].includes(field)?'#20a884':(parsed?.order||state.position)?.side===-1?'#e53950':'#3286fa',field!=='entry'&&field!=='level');
  }
  scale.xAt=xAt;
  scale.indexAt=x=>Math.round((x-plotLeft())/dx-.6+start-origin);
  const frame=+$('frame').value,date=$('date').value,known=chartKnown(),stamps=chartStamps(known,date);
  const firstStamp=stamps[0];
  scale.firstStamp=firstStamp;
  const lastStamp=stamps.at(-1);
  scale.lastStamp=lastStamp;
  scale.barAt=index=>known[index+past.length];
  scale.stampAt=index=>{
    const b=known[index+past.length];
    if(b)return stamps[index+past.length];
    return index < -past.length ? firstStamp+(index+past.length)*frame : lastStamp+(index-chartEnd)*frame;
  };
  scale.indexForStamp=stamp=>{
    if(stamp<firstStamp)return null;
    if(stamp>lastStamp)return chartEnd+(stamp-lastStamp)/frame;
    let lo=0,hi=known.length-1;
    while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(stamps[mid]<=stamp)lo=mid;else hi=mid-1}
    return lo-past.length;
  };
  const sessionStudy=currentSessionStudy();
  drawStudyLevels(ctx,xAt,y,w,h,sessionStudy);
  drawResearchAudit(ctx,xAt,y,w,h);
  renderChartStudies(sessionStudy,hover,known,hoverIndex);
  renderTradeLabels(y,w,h);
  ctx.save();ctx.beginPath();ctx.rect(plotLeft(),0,plotRight(w)-plotLeft(),h-18);ctx.clip();
  markers(ctx,xAt,y,w,h);
  visualDraw(ctx,w,h);
  renderTools(ctx,xAt,y,w,h);ctx.restore();visualDrawAxis(ctx,w,h);syncShapeActions();
  if(cursor&&!drag?.handle){
    ctx.setLineDash([4,4]);
    if(cursor.x>=plotLeft()&&cursor.x<plotRight(w)){
      const index=scale.indexAt(cursor.x),stamp=crosshairTimeAt(index,known,past.length,frame,$('session').value,date);
      line(cursor.x,0,cursor.x,h-18,'#9399a3');
      if(stamp){
        const label=blindDay?time(stamp.minute,stamp.date):localStamp(stamp.minute,stamp.date);
        ctx.save();ctx.setLineDash([]);ctx.font='11px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
        const width=ctx.measureText(label).width+14,cx=Math.max(plotLeft()+width/2,Math.min(plotRight(w)-width/2,cursor.x));
        ctx.fillStyle='#454a53';ctx.fillRect(cx-width/2,h-18,width,18);ctx.fillStyle='#fff';ctx.fillText(label,cx,h-9);ctx.restore();
      }
    }
    mark('',price(cursor.y),'#606773',true);
    ctx.setLineDash([]);
  }
  renderCrosshairOrder(w,h);visualPublishViewport();
}
function crosshairTimeAt(index,known,pastLength,frame,session,date){
 const b=known[index+pastLength];
 if(b)return {minute:b.t,date:b.date||date};
 const last=known.at(-1);
 if(!last||index+pastLength<known.length)return null;
 const minute=last.t+(index+pastLength-known.length+1)*frame;
 if(minute>=(session==='RTH'?replayRthEnd():1020))return null;
 return {minute,date:last.date||date};
}
function priceZoom(current,logDelta){ // Numerical safety only: prevent overflow/underflow in Canvas price transforms.
 return Math.exp(Math.max(-14,Math.min(14,Math.log(current)+logDelta)));
}
function candleZoom(current,direction,available){const factor=direction>0?1.15:1/1.15;return Math.max(1,Math.min(Math.max(1,available),direction>0?Math.ceil(current*factor):Math.floor(current*factor)))}
new ResizeObserver(queueDraw).observe(canvas);
canvas.onwheel=e=>{
  e.preventDefault();
  if(!scale)return;
  if(referenceChart?e.offsetX<plotLeft():e.offsetX>plotRight(canvas.clientWidth)){
    if(autoScale){autoScale=false;manualRange=null;$('autoScale').setAttribute('aria-pressed','false')}
    zoomY=priceZoom(zoomY,e.deltaY>0?-Math.log(1.15):Math.log(1.15));
    draw();
    return;
  }
  const old=count;
  // The maximum view is the dataset's available time span, not a fixed candle count.
  const perDay=Math.ceil(($('session').value==='RTH'?replayRthEnd()-570:1380)/+$('frame').value);
  const available=Math.max(count,past.length+state.index+1,$('date').options.length*perDay);
  count=candleZoom(count,e.deltaY,available);
  offset=limitOffset(offset+(old-count)*(1-(e.offsetX-plotLeft())/(plotRight(canvas.clientWidth)-plotLeft())));
  queueDraw();
};
function limitOffset(n){
  return Math.max(-(visualHistoryActive()?visualFuture.length:0)-Math.max(0,count-1),Math.min(Math.max(0,past.length+state.index),n));
}
canvas.onpointerdown=e=>{
  if(e.button===2)return;
  $('chartMenu').hidden=true;
  if(!scale||drag)return;
  const axis=referenceChart?e.offsetX<plotLeft():e.offsetX>plotRight(canvas.clientWidth);
  if(!axis&&startTool(e))return;
  pause();
  canvas.setPointerCapture(e.pointerId);
  const handle=axis||(mobileWorkspace()&&e.pointerType==='touch')?undefined:Object.keys(scale.levels).find(k=>k!=='entry'&&Math.abs(scale.y(scale.levels[k])-e.offsetY)<10);
  if(axis&&autoScale){autoScale=false;manualRange=scale.range?{...scale.range}:null;$('autoScale').setAttribute('aria-pressed','false')}
  drag={x:e.offsetX,y:e.offsetY,offset,vertical,handle,scale,axis,zoomY};
};
canvas.onpointermove=e=>{
  const point={x:e.offsetX,y:e.offsetY};
  cursor=e.pointerType==='touch'&&mobileWorkspace()?null:point;
  if(moveTool(e))return;
  if(drag){
    const n=scale.price(point.y);
    const p=state.position,o=state.order;
    if(drag.handle){setBracketLevel(drag.handle,n);
    }else if(drag.axis){
      zoomY=priceZoom(drag.zoomY,(drag.y-point.y)/180);
    }else{
      offset=limitOffset(drag.offset+(point.x-drag.x)/drag.scale.dx);
      vertical=drag.vertical+point.y-drag.y;
    }
  }
  queueDraw();
};
canvas.onpointerup=e=>{
  if(endTool(e))return;
  if(!drag)return;
  if(!drag.handle&&!drag.axis&&Math.hypot(e.offsetX-drag.x,e.offsetY-drag.y)<5)$('level').value=scale.price(e.offsetY);
  drag=null;
  cursor=e.pointerType==='touch'?null:{x:e.offsetX,y:e.offsetY};
  refresh();
};
canvas.onpointercancel=()=>{if(shapeDrag&&selectedItem())selectedItem().points=shapeDrag.original;clearSelection();chooseTool('pan');cancelTool();drag=cursor=null;refresh()};
canvas.onpointerleave=e=>{if(e?.relatedTarget===$('crosshairOrderPlus'))return;cursor=null;draw()};
window.addEventListener('keydown',e=>{
  if(!state||e.target.closest('input,select,textarea')||$('workspace').inert)return;
  if(e.key==='Escape'){$('chartMenu').hidden=true;cancelTool();clearSelection();chooseTool('pan');draw()}
  if(e.key==='Delete'&&selectedItem())$('deleteShape').click();
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='c'&&selectedItem()){e.preventDefault();shapeClipboard=JSON.parse(JSON.stringify(selectedItem()))}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='v'&&shapeClipboard){e.preventDefault();rememberShapes();const item=JSON.parse(JSON.stringify(shapeClipboard));item.locked=false;item.points=item.points.map(([i,p])=>[i,p+.5]);state.shapes.push(item);selectShape(state.shapes.length-1);refresh()}
  if(e.key==='ArrowRight')$('step').click();
  if(e.code==='Space'&&!e.target.closest('button')){e.preventDefault();$('play').click()}
});
const filterGroups=['gap','first','opening','ema','extreme','or'];
function filterEnabled(id){return $('enable-'+id).checked;}
function syncFilterUI(){
 let n=0;
 for(const id of filterGroups){const on=filterEnabled(id);$('fields-'+id).hidden=!on;if(on)n++;}
 $('filterResult').textContent=n+' აქტიური ფილტრი';
}
function filterValues(){
 const num=(id,min,max)=>{const n=$(id).valueAsNumber;if(!Number.isFinite(n)||n<min||n>max)throw Error('შეამოწმე პარამეტრები');return n};
 const integer=(id,min,max)=>{const n=num(id,min,max);if(!Number.isInteger(n))throw Error('ბარების რაოდენობა მთელი რიცხვი უნდა იყოს');return n};
 const f={gap:'any',gapEnabled:false,minGap:0,minGapPct:0,maxGapPct:null,first:'any',direction:'any',window:5,run:0,strong:0,body:50,minDirectional:0,emaSide:'any',emaRun:20,emaFrom:'anywhere',extreme:'any',extremeWindow:7,orEnabled:false,orBars:18,adrDays:8,orMax:51};
 if(filterEnabled('gap')){f.gapEnabled=true;f.gap=$('filterGap').value;f.minGap=num('filterMinGap',0,100000);f.minGapPct=num('filterMinGapPct',0,1000);f.maxGapPct=$('filterMaxGapPct').value.trim()===''?null:num('filterMaxGapPct',0,1000);if(f.maxGapPct!==null&&f.maxGapPct<f.minGapPct)throw Error('Gap-ის მაქსიმალური % მინიმუმზე ნაკლებია');}
 if(filterEnabled('first'))f.first=$('filterFirst').value;
 if(filterEnabled('opening')){f.direction=$('filterDirection').value;f.window=integer('filterWindow',1,81);f.run=integer('filterRun',0,f.window);f.strong=integer('filterStrong',0,f.run);f.body=num('filterBody',0,100);f.minDirectional=integer('filterCount',0,f.window);}
 if(filterEnabled('ema')){f.emaSide=$('filterEmaSide').value;f.emaRun=integer('filterEmaRun',1,81);f.emaFrom=$('filterEmaFrom').value;}
 if(filterEnabled('extreme')){f.extreme=$('filterExtreme').value;f.extremeWindow=integer('filterExtremeWindow',1,81);}
 if(filterEnabled('or')){f.orEnabled=true;f.orBars=integer('filterORBars',1,81);f.adrDays=integer('filterADRDays',1,60);f.orMax=num('filterORMax',0,1000);}
 return f;
}
let statsRequest=0;
function renderResearchStats(data){
 if(!researchMode||data.date!==$('date').value||data.id!==statsRequest)return;
 const root=$('researchStatsContent');root.replaceChildren();
 const fmt=x=>Number.isFinite(x)?x.toFixed(2):'—';
 for(const [label,value] of [['Opening range',fmt(data.stats?.range)+' pts'],['ADR',fmt(data.stats?.adr)+' pts'],['OR / ADR',data.stats?fmt(data.stats.ratio)+'%':'—'],['Opening gap',fmt(data.gap)+' pts · '+fmt(data.gapPct)+'%'],['Day range',fmt(data.dayRange)+' pts'],['Day / ADR',data.stats&&Number.isFinite(data.dayRange)?fmt(data.dayRange/data.stats.adr*100)+'%':'—']]){
  const box=document.createElement('div'),small=document.createElement('small'),b=document.createElement('strong');small.textContent=label;b.textContent=value;box.append(small,b);root.append(box);
 }
 if(data.error)root.textContent=data.error;
}
function drawResearchAudit(ctx,xAt,y,w,h){
 const enabled=researchMode&&!visual&&!labPreview&&$('session').value==='RTH'&&+$('frame').value===5&&!!researchAudit?.has($('date').value);
 const audit=enabled?researchAudit.get($('date').value):null;
 for(const id of ['researchPrevMatch','researchNextMatch','researchOverlay'])$(id).hidden=!audit;
 if(!audit)return;
 const sel=$('date');$('researchPrevMatch').disabled=sel.selectedIndex<=0;$('researchNextMatch').disabled=sel.selectedIndex>=sel.options.length-1;
 if($('researchOverlay').getAttribute('aria-pressed')!=='true')return;
 const left=plotLeft(),right=plotRight(w),bottom=h-18,dx=scale.dx;
 ctx.save();ctx.beginPath();ctx.rect(left,0,right-left,bottom);ctx.clip();ctx.font='10px system-ui';ctx.lineWidth=1;
 const xMinute=m=>xAt((m-570)/5)-dx/2;
 const labels=[];
 for(const l of audit.chart?.levels||[]){const yy=y(l.price),xx=Math.max(left,xMinute(l.minute));if(yy<10||yy>bottom-8||xx>=right)continue;
 ctx.strokeStyle='#b69855';ctx.setLineDash([3,4]);ctx.beginPath();ctx.moveTo(xx,yy);ctx.lineTo(right,yy);ctx.stroke();ctx.setLineDash([]);labels.push({label:l.label+' '+l.price.toFixed(2),yy});}
 labels.sort((a,b)=>a.yy-b.yy);let last=-100;for(const l of labels){const yy=Math.max(l.yy,last+12);if(yy>bottom-7)continue;last=yy;const width=ctx.measureText(l.label).width+8;ctx.fillStyle=referenceChart?'#fff':'#161b23';ctx.fillRect(right-width-3,yy-8,width,12);ctx.fillStyle='#b69855';ctx.fillText(l.label,right-width+1,yy+2)}
 function marker(m,label,color,row){const x=xMinute(m);if(x<left||x>right)return;ctx.strokeStyle=color;ctx.globalAlpha=.75;ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(x,24);ctx.lineTo(x,bottom);ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1;ctx.fillStyle=color;ctx.fillText(label,Math.max(left,Math.min(right-95,x+4)),16+row*12)}
 if(Number.isFinite(audit.chart?.cutoff))marker(audit.chart.cutoff,'Research cutoff','#b69855',0);
 (audit.outcomes||[]).forEach((o,i)=>{if(!o.time||!o.time.startsWith(audit.date+' '))return;const t=o.time.slice(11).split(':').map(Number);if(t.length===2&&t.every(Number.isFinite))marker(t[0]*60+t[1],'O'+(i+1)+' '+o.status,o.status==='success'?'#209d82':o.status==='failure'?'#c56b78':'#9d8eba',i+1)});
 ctx.restore();
}
function stepResearchMatch(delta){const select=$('date'),index=select.selectedIndex+delta;if(index>=0&&index<select.options.length){select.selectedIndex=index;requestDay()}}

function receiveDayFilter(data){
 $('runFilter').disabled=false;
 if(data.error){$('filterResult').textContent=data.error;return}
 $('filterResult').textContent=data.matches.length+' / '+data.total+' RTH დღე';
 if(!data.matches.length){$('filterResult').textContent+=' · არსებული არჩევანი უცვლელია';return;}
 const select=$('date'),old=select.value;
 researchAudit=null;$('advancedResearch').textContent='ბაზრის კვლევა';filterActive=true;select.replaceChildren(...data.matches.map(d=>new Option(d,d)));
 select.value=data.matches.includes(old)?old:data.matches[0];$('filterDays').textContent='Filter · '+data.matches.length;
 blindDay=false;select.disabled=false;select.classList.remove('blind');
 $('session').value='RTH';$('filterDialog').close();requestDay();
}
function setupResearch(){
 for(const id of filterGroups)$('enable-'+id).onchange=syncFilterUI;
 syncFilterUI();
 $('researchSummary').onclick=()=>{if(!researchMode||$('workspace').inert)return;const n=Number($('filterORBars').value),k=Number($('filterADRDays').value);$('researchStatsContent').textContent='იტვირთება…';$('researchStatsDialog').showModal();worker.postMessage({researchStats:true,id:++statsRequest,date:$('date').value,rthEnd:replayRthEnd(),orBars:Number.isInteger(n)&&n>=1&&n<=(replayRthEnd()-570)/5?n:18,adrDays:Number.isInteger(k)&&k>=1&&k<=60?k:8})};
 $('researchStatsClose').onclick=()=>$('researchStatsDialog').close();
 $('filterDays').onclick=()=>{if(visual)return;syncFilterUI();$('filterDialog').showModal()};
 $('filterClose').onclick=()=>$('filterDialog').close();
 $('runFilter').onclick=()=>{if(!filterGroups.some(filterEnabled)){$('clearFilter').click();return;}try{const filters=filterValues();pause();$('runFilter').disabled=true;$('filterResult').textContent='ძებნა…';worker.postMessage({screener:true,id:++filterRequest,filters})}catch(e){$('filterResult').textContent=e.message}};
 $('clearFilter').onclick=()=>{researchAudit=null;$('advancedResearch').textContent='ბაზრის კვლევა';for(const id of filterGroups)$('enable-'+id).checked=false;syncFilterUI();filterRequest++;$('runFilter').disabled=false;const select=$('date'),old=select.value;filterActive=false;select.replaceChildren(...allReplayDates.map(d=>new Option(d,d)));select.value=allReplayDates.includes(old)?old:allReplayDates[0];$('filterDays').textContent='Day filters';$('filterResult').textContent='ყველა დღე';$('filterDialog').close();requestDay()};
 $('researchMode').onchange=()=>{
  if(visual){$('researchMode').value=visual.mode==='inspect'?'research':'replay';return;}
  if(!state||$('workspace').inert)return;
  pause();statsRequest++;researchMode=$('researchMode').value==='research';
  document.documentElement.dataset.research=researchMode?'yes':'no';
  if(researchMode){blindDay=false;$('date').disabled=false;$('date').classList.remove('blind');}
  syncDateEntry();openSession();
 };
}

setupPremium();setupResearch();setupChartStudies();
$('researchPrevMatch').onclick=()=>stepResearchMatch(-1);$('researchNextMatch').onclick=()=>stepResearchMatch(1);$('researchOverlay').onclick=()=>{const b=$('researchOverlay');b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));draw()};
researchLab=ResearchLabUI.setup({worker,canOpen:()=>!!state&&!$('workspace').inert&&!visual&&!labPreview,getKey:()=>userKey,clearDays:()=>{$('clearFilter').click()},
 openDay(date,records){
   const matches=records.map(r=>r.date);
   if(!allRthDates.includes(date)||visual||labPreview)return;
   pause();filterRequest++;$('runFilter').disabled=false;filterActive=true;blindDay=false;researchMode=true;researchAudit=new Map(records.map(r=>[r.date,r]));
   $('researchMode').value='research';document.documentElement.dataset.research='yes';$('session').value='RTH';$('frame').value='5';
   const select=$('date');select.replaceChildren(...matches.filter(d=>allRthDates.includes(d)).map(d=>new Option(d,d)));select.value=date;select.disabled=false;select.classList.remove('blind');
   $('filterDays').textContent='Filter · '+select.options.length;$('advancedResearch').textContent='ბაზრის კვლევა · '+select.options.length;requestDay();
 },
 openReplay(date,cutoff){
   if(!allRthDates.includes(date))return;
   const minute=cutoff?570+cutoff*5-1:570,bar=cutoff||1;
   const q=new URLSearchParams({forumDate:date,forumFrame:'5',forumSession:'RTH',forumSymbol:'ES',forumBar:String(bar),forumMinute:String(minute),researchPreview:'1'});
   window.open('/backtest/?'+q,'_blank','noopener');
 }
});
{const panel=localStorage.getItem('es-panel-hidden'),ticket=localStorage.getItem('es-ticket-hidden');$('log').hidden=panel==null?referenceChart:panel==='1';$('collapse').textContent=$('log').hidden?'▴ Panel':'▾ Panel';$('ticketPanel').hidden=ticket==null?referenceChart:ticket==='1';$('workspace').classList.toggle('ticket-closed',$('ticketPanel').hidden)}
setupMobileWorkspace();
init().catch(e=>say(visualQuery.has('visualRun')?'Visual Backtest: '+e.message:'ანგარიში ვერ გაიხსნა'));
