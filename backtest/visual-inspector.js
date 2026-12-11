/* Visual Backtest adapter for the existing Bar Replay canvas. It only renders persisted Python output. */
'use strict';
let visual=null;
const visualQuery=new URLSearchParams(location.search);
const visualFmt=n=>n===null||n===undefined||!Number.isFinite(+n)?'—':Number(n).toLocaleString('en-US',{maximumFractionDigits:3});
const visualClock=s=>String(s||'').slice(11,16);
const visualDisplay=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)?localStamp(visualMinute(s),s.slice(0,10)):String(s||'');
const visualMinute=s=>{const x=visualClock(s);return +x.slice(0,2)*60+ +x.slice(3,5)};
const visualStamp=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)?barStamp(s.slice(0,10),visualMinute(s)):null;
const visualMatchKey=t=>[t.instrument,t.signal,t.side,t.entry_time,t.entry].join('|');
function visualSubset(run,scope){
 const t=run.trades,c=run.metrics.curve_r||run.metrics.curve||[];
 if(scope==='worst')return [...t].sort((a,b)=>a.net-b.net).slice(0,10).map(x=>x.id);
 if(scope==='streak'){let begin=0,best=[];for(let i=0;i<t.length;i++){if(t[i].net>=0){begin=i+1;continue}if(i-begin+1>best.length)best=t.slice(begin,i+1);}return best.map(x=>x.id)}
 if(scope==='dd'||scope==='recovery'){
  if(!c.length)return [];
  let trough=0;for(let i=1;i<c.length;i++)if(c[i].drawdown<c[trough].drawdown)trough=i;
  if(c[trough].drawdown>=0)return [];
  let peak=trough;while(peak>=0&&c[peak].drawdown<0)peak--;
  let end=trough+1;while(end<c.length&&c[end].drawdown<0)end++;
  return (scope==='dd'?t.slice(peak+1,trough+1):t.slice(trough+1,Math.min(t.length,end+1))).map(x=>x.id);
 }
 return t.map(x=>x.id);
}
function visualFilter(t,f){return f==='all'||f==='win'&&t.net>0||f==='loss'&&t.net<0||f==='long'&&t.side===1||f==='short'&&t.side===-1||f==='standard'&&(t.signal_type==='both'||t.signal_type.split('+').includes('standard'))||f==='ii'&&(t.signal_type==='both'||t.signal_type.split('+').includes('II'))||f==='alternative'&&t.signal_type.split('+').includes('alternative')||f==='dynamic'&&t.target_changes>0||f==='initial'&&!t.target_changes||f==='ambiguous'&&(t.ambiguous||t.management_ambiguous||t.excursion_ambiguous)}
function visualEventsUntil(day,cutoff){const events=day?.events||[];return cutoff===null?events:cutoff?events.filter(e=>(e.available||e.time)<=cutoff):[];}
const visualPresets={clean:{ema:true,numbers:true,positions:true,history:true,signal:false,touch:false,pullback:false,mae:false,orders:false,debug:false},analysis:{ema:true,numbers:true,positions:true,history:true,signal:true,touch:true,pullback:true,mae:true,orders:false,debug:false},debug:{ema:true,numbers:true,positions:true,history:true,signal:true,touch:true,pullback:true,mae:true,orders:true,debug:true}};
for(const [name,preset] of Object.entries(visualPresets))Object.assign(preset,{proximity:false,slope:false,penetration:false,closes:false,rejected:name==='debug',invalidation:name==='debug'});
function visualQualificationLines(e){
 const q=e?.qualification;if(!q)return [];
 const pct=n=>n==null?'—':visualFmt(n*100)+'%',pass=v=>v?'PASS':'FAIL';
 return [
  'State: '+q.state+' · '+(q.entry_status||''),
  'Body '+pct(q.body_ratio)+' / '+visualFmt(q.body_ticks)+'t · Close from low '+pct(q.closing_location),
  'EMA '+visualFmt(q.ema)+' · ATR '+visualFmt(q.atr),
  'Signed distance '+visualFmt(q.distance_points)+' pts / '+visualFmt(q.distance_ticks)+'t / '+pct(q.distance_atr),
  'Slope ('+q.slope_lookback+' bars) '+pct(q.slope)+' ATR · Tolerance '+visualFmt(q.tolerance)+' pts',
  'Away '+q.bars_away+' · Since touch '+q.bars_since_touch,
  'Max penetration '+visualFmt(q.max_penetration)+' pts / '+pct(q.max_penetration_ratio),
  'Opposite closes '+q.consecutive_closes+' consecutive / '+q.total_closes+' total',
  'Standard '+pass(q.standard_valid)+' · Alternative '+pass(q.alternative_valid)+' · II '+pass(q.inside_inside_valid),
  ...Object.entries(q.filters||{}).map(([k,v])=>k.replaceAll('_',' ')+': '+v),
  ...(q.reason?['Reason: '+q.reason]:[])
 ];
}
function visualRejectEvents(day,query=''){
 const cut=visualCutoff(),d=visual.run.visual.days[day],s=query.toLowerCase().trim();
 return visualEventsUntil(d,cut).filter(e=>['Signal Rejected','Setup Reset','Order Cancelled','Order Rejected'].includes(e.kind)&&(!s||[e.kind,e.reason,e.qualification?.reason,e.side===1?'long':e.side===-1?'short':''].join(' ').toLowerCase().includes(s)));
}
function visualRenderRejected(){
 if(!visual||visual.mode!=='inspect')return;
 const root=$('visualRejectList'),day=$('visualRejectDate').value,events=visualRejectEvents(day,$('visualRejectSearch').value),page=Math.max(0,Math.min(visual.rejectPage||0,Math.ceil(events.length/100)-1));
 visual.rejectPage=page;root.replaceChildren();$('visualRejectCount').textContent=events.length+' events · '+(page+1)+' / '+Math.max(1,Math.ceil(events.length/100));$('visualRejectPrev').disabled=page<=0;$('visualRejectNext').disabled=(page+1)*100>=events.length;
 for(const e of events.slice(page*100,page*100+100)){const b=visualButton(visualDisplay(e.bar_time||e.time)+' · '+(e.side===1?'Long':e.side===-1?'Short':'')+' · '+e.kind+' · '+(e.reason||e.qualification?.reason||''),()=>{
  $('visualRejectDialog').close();$('visualTimeline').hidden=false;$('visualTimelineToggle').setAttribute('aria-expanded','true');visual.lastTimeline='';visual.layers.rejected=true;visual.layers.invalidation=true;visual.pendingDetail=e;
  visualFocusTime(e.bar_time||e.available||e.time);if(day===visual.lastDay&&day===$('date').value&&!$('workspace').inert){visualRefresh();visualEventDetail(e);visual.pendingDetail=null;draw();}
 },'visual-event');root.append(b);}
 if(!events.length)root.append(visualNode('small','No saved rejection events for this date and search.'));
}
function visualOpenRejected(){
 if(!visual||visual.mode!=='inspect')return;if($('visualMoreDialog').open)$('visualMoreDialog').close();$('visualRejectDate').value=$('date').value;visual.rejectPage=0;visualRenderRejected();$('visualRejectDialog').showModal();
}
function visualSetPreset(mode){
 if(!visualPresets[mode])return;visual.preset=mode;visual.layers={...visualPresets[mode]};if(!visual.sub&&(mode==='debug'||mode==='clean')){$('visualTimeline').hidden=mode==='clean';$('visualTimelineToggle').setAttribute('aria-expanded',String(mode==='debug'));}visualUpdateLayers();
}
function visualUpdateLayers(){
 visual.debug=visual.layers.debug;document.documentElement.dataset.visualPreset=visual.preset;
 $('visualPreset').value=visual.preset;for(const el of document.querySelectorAll('[data-visual-layer]'))el.checked=!!visual.layers[el.dataset.visualLayer];
 $('barNumbers').checked=visual.layers.numbers;$('ema').checked=visual.layers.ema;visual.lastTimeline='';if(state){visualRefresh();draw();}
}
function visualLayer(name){return !visual||!!visual.layers[name]}
function visualScopeSet(scope,filter='all'){
 visual.scope=scope;visual.ids=new Set(visualSubset(visual.run,scope));visual.filter=filter;$('visualFilter').value=filter;
 $('visualScopeLabel').textContent=scope==='dd'?'Max DD':filter==='win'?'Winners':filter==='loss'?'Losers':'All Trades';$('visualQuickScope').value=scope==='dd'?'dd':filter==='win'?'win':filter==='loss'?'loss':scope==='all'?'all':'custom';visualRenderList();
 if(visual.shown.length&&!visual.shown.some(t=>t.id===visual.selected?.id))visualSelect(visual.shown[0]);
}
function visualBlocksManual(){return !!visual&&visual.mode!=='manual'}
function visualAllowsAlgorithm(){return !!visual&&(visual.mode!=='manual'||(visual.revealManual&&state&&finished()))}
function visualCutoff(){if(!visual||visual.mode==='inspect')return null;const m=bars[state.index]?.rows[state.minute]?.[0];if(!Number.isFinite(m))return '';return $('date').value+'T'+String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')}
function visualLink(mode,trade=visual.selected,sub=false){const q=new URLSearchParams({visualRun:visual.id,visualMode:mode,visualScope:visual.scope});if(trade)q.set('visualTrade',trade.id);if(sub){q.set('visualSub','1');q.set('visualFrame','1');}return '/backtest/?'+q;}
function visualNode(tag,txt,cls){const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n;}
function visualButton(txt,fn,cls){const b=visualNode('button',txt,cls);b.type='button';b.onclick=fn;return b;}
async function visualInit(user){
 const id=visualQuery.get('visualRun');if(!id)return;
 const run=await VisualStore.get(user.id,id);if(!run?.visual?.days||!run.shared||run.datasetId!=='es-history-v1')throw Error('Visual run unavailable. Open Strategy Lab and run the backtest again.');
 const mode=['inspect','auto','manual'].includes(visualQuery.get('visualMode'))?visualQuery.get('visualMode'):'inspect',scope=visualQuery.get('visualScope')||'all';
 const ids=new Set(visualSubset(run,scope)),chosen=run.trades.find(t=>String(t.id)===visualQuery.get('visualTrade'))||run.trades.find(t=>ids.has(t.id))||null;
 const byDay=new Map();for(const t of run.trades){if(!byDay.has(t.date))byDay.set(t.date,[]);byDay.get(t.date).push(t)}
 visual={id,owner:user.id,run,mode,scope,ids,selected:chosen,byDay,sub:visualQuery.get('visualSub')==='1',initialDate:chosen?.date||Object.keys(run.visual.days)[0],initial:true,focusPending:true,days:Object.keys(run.visual.days).sort(),filter:'all',preset:'clean',layers:{...visualPresets.clean},eventIndex:new WeakMap(),signalIndex:new WeakMap(),debug:false,revealManual:false,compares:[],compareMatches:[],compareToken:0,hits:[],shown:[],lastTimeline:'',pendingFocus:null};
 if(!visual.initialDate)throw Error('No sessions in this backtest');
 for(const id of ['researchMode','session','filterDays','randomDay'])$(id).disabled=true;
 document.documentElement.dataset.visual=mode;if(visual.sub)document.documentElement.dataset.visualSub='yes';
 $('visualLegacyNotice').hidden=run.params.ii!=='directional';$('visualBar').hidden=visual.sub;$('visualSide').hidden=true;$('visualTimeline').hidden=true;$('visualSummaryBar').hidden=visual.sub||mode!=='inspect';
 $('visualLabLink').href='/strategy-lab/?visualRun='+encodeURIComponent(id);
 $('visualConfigLabel').textContent='EMA '+run.params.ema+' · Signal '+run.params.frame+'m · '+(run.params.dynamic_enabled===false?'Fixed':run.params.target_timing||'path');
 $('visualModeLabel').textContent=mode==='inspect'?'Visual Backtest':mode==='auto'?'Automatic Strategy Replay':'Manual Comparison Replay';
 $('visualScopeLabel').textContent=mode==='inspect'?scope==='all'?'All Trades':scope==='dd'?'Maximum Drawdown':scope==='worst'?'Worst 10 trades':scope==='streak'?'Longest Losing Streak':'Drawdown Recovery (or remaining unrecovered interval)':'';
 $('visualReplayAuto').hidden=$('visualReplayManual').hidden=mode!=='inspect';$('visualReplayAuto').disabled=$('visualReplayManual').disabled=!chosen;$('visualReturn').hidden=mode==='inspect';$('visualReveal').hidden=mode!=='manual';$('visualPreset').disabled=mode==='manual';$('visualSplit').hidden=mode!=='inspect'||visual.sub;
 $('visualReturn').onclick=()=>location.assign(visualLink('inspect'));
 $('visualReplayAuto').onclick=()=>{if(visual.selected)location.assign(visualLink('auto'))};$('visualReplayManual').onclick=()=>{if(visual.selected)location.assign(visualLink('manual'))};
 $('visualReveal').onclick=()=>{if(!finished())return say('შედარება ხელმისაწვდომია სესიის დასრულების შემდეგ');visual.revealManual=true;visual.lastTimeline='';visualRefresh();draw();};
 $('zone').value='America/New_York';$('visualZone').value=$('zone').value;
 $('visualZone').onchange=()=>{$('zone').value=$('visualZone').value;$('zone').onchange()};
 $('zone').onchange=()=>{const detail=visual.detailEvent,paths=visual.pathStamp;visual.lastTimeline='';refresh();if(detail&&visual.detailEvent===detail)visualEventDetail(detail);if(paths&&visual.pathStamp===paths)visualShowPaths(paths);};
 $('visualMobileZone').onchange=()=>{$('zone').value=$('visualMobileZone').value;$('zone').onchange()};
 $('visualMobileDate').onchange=()=>{$('visualDateJump').value=$('visualMobileDate').value;$('visualDateJump').onchange();$('visualMoreDialog').close()};
 $('visualFrame').onchange=()=>{$('frame').value=$('visualFrame').value;$('frame').onchange()};
 $('visualQuickScope').value=scope==='dd'?'dd':scope==='all'?'all':'custom';
 $('visualQuickScope').onchange=()=>{const v=$('visualQuickScope').value;if(v==='custom')return;visualScopeSet(v==='dd'?'dd':'all',['win','loss'].includes(v)?v:'all')};
 $('visualDrawMobile').onclick=()=>$('mobileDraw').click();
 $('visualSummaryExpand').onclick=()=>{const bar=$('visualSummaryBar'),open=bar.dataset.expanded!=='yes';bar.dataset.expanded=open?'yes':'no';$('visualSummaryExpand').setAttribute('aria-expanded',String(open));queueDraw()};
 $('visualNavToggle').setAttribute('aria-expanded','false');$('visualTimelineToggle').setAttribute('aria-expanded','false');
 $('visualPreset').onchange=()=>visualSetPreset($('visualPreset').value);
 $('visualLayers').onclick=()=>$('visualLayersDialog').showModal();
 $('visualMore').onclick=()=>$('visualMoreDialog').showModal();
 $('visualRejected').onclick=visualOpenRejected;$('visualRejected').hidden=mode!=='inspect';$('visualRejectDate').onchange=$('visualRejectSearch').oninput=()=>{visual.rejectPage=0;visualRenderRejected()};$('visualRejectPrev').onclick=()=>{visual.rejectPage--;visualRenderRejected()};$('visualRejectNext').onclick=()=>{visual.rejectPage++;visualRenderRejected()};
 $('visualFocus').onclick=()=>{if(visual.mode==='inspect'&&visual.selected){if($('date').value!==visual.selected.date)visualSelect(visual.selected);else{visualFocusTrade(visual.selected);draw();}}};
 $('visualWin').onclick=()=>visualScopeSet('all','win');$('visualLoss').onclick=()=>visualScopeSet('all','loss');$('visualDD').onclick=()=>visualScopeSet('dd');
 for(const el of document.querySelectorAll('[data-visual-layer]'))el.onchange=()=>{visual.layers[el.dataset.visualLayer]=el.checked;visualUpdateLayers()};
 for(const el of document.querySelectorAll('[data-visual-proxy]'))el.onclick=()=>{$('visualMoreDialog').close();$(el.dataset.visualProxy).click()};
 $('visualDateJump').onchange=()=>{const date=$('visualDateJump').value;if(allRthDates.includes(date)){$('date').value=date;visual.focusPending=false;requestDay()}else say('ამ თარიღზე მონაცემები არ არის')};
 $('visualTimelineClose').onclick=()=>{$('visualTimeline').hidden=true;$('visualTimelineToggle').setAttribute('aria-expanded','false');queueDraw()};
 $('visualSideClose').onclick=()=>{$('visualSide').hidden=true;$('visualNavToggle').setAttribute('aria-expanded','false');queueDraw()};
 visualUpdateLayers();
 canvas.addEventListener('pointerdown',e=>{visual.focusPending=false;visual.pointerStart={x:e.clientX,y:e.clientY}});
 canvas.addEventListener('wheel',()=>{visual.focusPending=false},{passive:true});
 $('visualNavToggle').hidden=mode!=='inspect';$('visualNavToggle').onclick=()=>{$('visualSide').hidden=!$('visualSide').hidden;$('visualNavToggle').setAttribute('aria-expanded',String(!$('visualSide').hidden));if(!$('visualSide').hidden&&visual.selected)$('visualTradeList').querySelector('[data-trade-id="'+visual.selected.id+'"]')?.scrollIntoView({block:'nearest'});queueDraw()};
 $('visualTimelineToggle').onclick=()=>{$('visualTimeline').hidden=!$('visualTimeline').hidden;$('visualTimelineToggle').setAttribute('aria-expanded',String(!$('visualTimeline').hidden));visual.lastTimeline='';visualRefresh();queueDraw()};
 $('visualFilter').onchange=()=>{visual.filter=$('visualFilter').value;visualRenderList();if(visual.shown.length&&!visual.shown.some(t=>t.id===visual.selected?.id))visualSelect(visual.shown[0]);$('visualQuickScope').value=visual.scope==='dd'?'dd':visual.scope==='all'&&['all','win','loss'].includes(visual.filter)?visual.filter:'custom'};$('visualSearch').oninput=visualRenderList;
 $('visualPrev').onclick=()=>visualNavigate(-1);$('visualNext').onclick=()=>visualNavigate(1);
 $('visualPrevWin').onclick=()=>visualNavigate(-1,t=>t.net>0);$('visualNextWin').onclick=()=>visualNavigate(1,t=>t.net>0);
 $('visualPrevLoss').onclick=()=>visualNavigate(-1,t=>t.net<0);$('visualNextLoss').onclick=()=>visualNavigate(1,t=>t.net<0);
 $('visualAll').onclick=()=>visualScopeSet('all');
 $('visualSplit').onclick=visualToggleSplit;$('visualFull').onclick=()=>$('full').click();
 $('visualCompare').onchange=visualLoadComparison;
 $('visualDateSearch').onchange=()=>{const date=$('visualDateSearch').value;if(date&&allRthDates.includes(date)){visual.pendingFocus=null;$('date').value=date;requestDay()}else say('ამ თარიღზე მონაცემები არ არის')};
 if(mode==='inspect'&&!visual.sub){visualRenderList();try{const choices=await VisualStore.list(user.id);for(const r of choices.filter(x=>x.id!==id&&x.permanent&&x.datasetId===run.datasetId&&x.hasVisual))$('visualCompare').append(new Option(r.savedAt.slice(0,16)+' · '+r.params.instrument+' · '+visualConfigText(r.params)+' · '+visualFmt(r.metrics.net_initial_r)+'R',r.id));}catch(e){$('visualComparisonStatus').textContent=e.message}}
 window.addEventListener('keydown',e=>{if(visual?.mode!=='inspect'||visual.sub||e.target.closest?.('input,select,textarea,button')||e.ctrlKey||e.metaKey||e.altKey)return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();e.stopImmediatePropagation();visualNavigate(e.key==='ArrowLeft'?-1:1)}},true);
 canvas.addEventListener('click',e=>visualChartClick(e));
 window.addEventListener('message',visualReceiveSync);
}
function visualRenderList(){if(!visual||visual.mode!=='inspect'||visual.sub)return;const search=$('visualSearch').value.trim().toLowerCase();visual.shown=visual.run.trades.filter(t=>visual.ids.has(t.id)&&visualFilter(t,visual.filter)&&(!search||String(t.id).includes(search)||t.date.includes(search)));const root=$('visualTradeList');root.replaceChildren();const frag=document.createDocumentFragment();for(const t of visual.shown){const b=visualButton('',()=>visualSelect(t),'visual-trade');b.dataset.tradeId=t.id;b.setAttribute('aria-current',String(visual.selected?.id===t.id));const a=visualNode('span','#'+t.id+' · '+t.date+' · '+(t.side===1?'Long':'Short')),p=visualNode('strong',(t.net>0?'+':'')+'$'+visualFmt(t.net)+' · '+visualFmt(t.initial_r)+'R',t.net>=0?'positive':'negative');b.append(a,p);frag.append(b)}root.append(frag);$('visualCount').textContent=visual.shown.length+' / '+visual.run.trades.length;}
function visualNavigate(dir,predicate=()=>true){if(!visual||$('workspace').inert)return;const rows=visual.shown.filter(predicate),cur=visual.selected?.id??(dir>0?-Infinity:Infinity);const candidates=rows.filter(t=>dir>0?t.id>cur:t.id<cur);const target=dir>0?candidates[0]:candidates.at(-1);if(target)visualSelect(target);}
function visualSelect(t){if(!t||!visual||visual.mode!=='inspect')return;visual.selected=t;$('visualReplayAuto').disabled=$('visualReplayManual').disabled=false;visual.focusPending=true;visual.pendingViewport=null;visual.pendingFocus=null;visual.lastTimeline='';visual.detailEvent=null;visual.pathStamp=null;$('visualDetail').textContent='აირჩიე მოვლენა.';$('visualPaths').textContent='Execution Inspector · OHLC paths';for(const b of $('visualTradeList').children)b.setAttribute('aria-current',String(+b.dataset.tradeId===t.id));$('visualTradeList').querySelector('[data-trade-id="'+t.id+'"]')?.scrollIntoView({block:'nearest'});visualMatchComparison();if($('date').value!==t.date){$('date').value=t.date;requestDay()}else{visualFocusTrade(t);visualRefresh();draw()}visualSync(t.date,t.entry_time);}
function visualFocusWindow(first,last,beforeCount,afterCount,pastCount,futureEnd){
 const start=Math.max(-pastCount,first-beforeCount),end=Math.min(futureEnd,last+afterCount);
 return {start,end,count:Math.max(1,end-start+1)};
}
function visualFocusTrade(t){
 if(!t||t.date!==$('date').value||!bars.length||visual.mode!=='inspect')return;
 const first=bars.findIndex(b=>b.rows.some(r=>r[0]===visualMinute(t.entry_time))),last=bars.findIndex(b=>b.rows.some(r=>r[0]===visualMinute(t.exit_time)));if(first<0||last<0)return;
 const f=visualFocusWindow(first,last,28,13,past.length,state.index+visualFuture.length);
 count=f.count;offset=limitOffset(state.index-f.end);vertical=0;zoomY=1;autoScale=true;manualRange=null;$('autoScale').setAttribute('aria-pressed','true');
 visual.focusPending=(first-28 < -past.length&&!!before)||(last+13>state.index+visualFuture.length&&!!visualAfter);
}
function visualHistoryRefocus(){if(visual?.mode==='inspect'&&visual.focusPending&&visual.selected?.date===$('date').value)visualFocusTrade(visual.selected)}
function visualRememberViewport(){
 if(visual?.mode!=='inspect'||!state||!scale)return;
 const msg=visualViewport();if(msg){msg.span=count*(visual.lastFrame||5);visual.pendingViewport=msg;}
}
function visualIndexEvents(d,cut){
 if(!d)return new Map();
 if(cut===null&&visual.eventIndex.has(d))return visual.eventIndex.get(d);
 const result=new Map();for(const e of visualEventsUntil(d,cut))if(e.trade_id!=null){if(!result.has(e.trade_id))result.set(e.trade_id,[]);result.get(e.trade_id).push(e);}
 if(cut===null)visual.eventIndex.set(d,result);return result;
}
function visualPriceLevelsForRange(visible){
 if(!visual||!visual.layers.positions||!visualAllowsAlgorithm()||!visible.length)return [];
 const t=visual.selected;if(!t)return [];
 const cut=visualCutoff(),day=visual.run.visual.days[t.date],events=visualIndexEvents(day,cut).get(t.id)||[],entry=events.find(e=>e.kind==='Order Filled');if(!entry)return [];
 const start=visible[0],end=visible.at(-1),lo=barStamp(start.date||$('date').value,start.t),hi=barStamp(end.date||$('date').value,end.t)+ +$('frame').value;
 const exit=events.find(e=>e.kind==='Position Closed'),a=visualStamp(entry.time),b=visualStamp(exit?.time||cut);if(a>hi||b<lo)return [];
 return [entry.price,entry.stop,entry.initial_target,...events.filter(e=>e.kind==='Target Updated').map(e=>e.new_tp),exit?.price].filter(Number.isFinite);
}
function visualAfterSession(){if(!visual)return;
 if(visual.mode==='inspect'){
  if(visual.pendingViewport){const p=visual.pendingViewport;visual.pendingViewport=null;visualApplyViewport(p)}else if(visual.pendingFocus){const p=visual.pendingFocus;visual.pendingFocus=null;visualFocusTime(p,false)}else if(visual.focusPending&&visual.selected?.date===$('date').value)visualFocusTrade(visual.selected);
 }
 visual.lastTimeline='';visualRefresh();if(visual.pendingDetail){visualEventDetail(visual.pendingDetail);visual.pendingDetail=null;}draw();
}
function visualFocusTime(stamp,sync=true){if(!visual||!stamp)return;if(!state||!bars.length){if(visual.mode==='inspect')visual.pendingFocus=stamp;return;}const date=stamp.slice(0,10);if(visual.mode!=='inspect'){const ev=visualEventsUntil(visual.run.visual.days[date],visualCutoff());if(!ev.some(e=>e.time===stamp||e.bar_time===stamp))return;}
 if(date!==$('date').value){if(visual.mode!=='inspect'||!allRthDates.includes(date))return;visual.pendingFocus=stamp;$('date').value=date;requestDay();if(sync)visualSync(date,stamp);return;}
 const m=visualMinute(stamp),i=bars.findIndex(b=>b.rows.some(r=>r[0]===m));if(i<0||i>state.index)return;count=Math.max(20,Math.min(count,100));offset=limitOffset(state.index-i-count*.55);vertical=0;autoScale=true;manualRange=null;zoomY=1;draw();if(sync)visualSync(date,stamp);}
function visualDayEvents(){if(!visualAllowsAlgorithm()||!state)return [];const day=visual.run.visual.days[$('date').value];return visualEventsUntil(day,visualCutoff());}
function visualIIText(e){
 if(!e)return [];
 const a=e.inside_inside;
 if(!a)return ['II evidence was not saved. Rerun this backtest with the corrected engine.'];
 const pass=v=>v?'PASS':'FAIL',lines=['Inside Inside: '+(a.pattern_valid?'VALID':'INVALID')+(a.enabled?'':' (disabled)'), 'Standard signal: '+pass(e.standard_valid)];
 for(let i=0;i<a.bars.length;i++){
  const b=a.bars[i];lines.push('Bar '+(i+1)+' · '+visualDisplay(b.time)+' · O '+visualFmt(b.ohlc[0])+' H '+visualFmt(b.ohlc[1])+' L '+visualFmt(b.ohlc[2])+' C '+visualFmt(b.ohlc[3]));
  if(i){const c=a.checks[i-1];lines.push('  H'+(i+1)+' ≤ H'+i+': '+pass(c.high_le_previous)+' · L'+(i+1)+' ≥ L'+i+': '+pass(c.low_ge_previous));}
 }
 if(a.bars.length<3)lines.push('Fewer than three closed signal bars.');
 return lines;
}
function visualSignalAt(x,y){
 if(!visual||!scale||!cursor||!visualAllowsAlgorithm()||x<plotLeft()||x>=plotRight(canvas.clientWidth))return null;
 const b=scale.barAt(scale.indexAt(x));if(!b)return null;
 const top=scale.y(b.h),bottom=scale.y(b.l);if(y<Math.min(top,bottom)-10||y>Math.max(top,bottom)+10)return null;
 const day=b.date||$('date').value,d=visual.run.visual.days[day];if(!d)return null;
 let es=visual.signalIndex.get(d);
 if(!es){es=d.events.filter(e=>e.bar_time&&(e.kind==='Signal Detected'||e.kind==='Signal Rejected'||e.kind==='Setup Reset'));visual.signalIndex.set(d,es);}
 const cut=visualCutoff(),m=b.t,frame=+$('frame').value,signalFrame=visual.run.params.frame;
 const matches=es.filter(e=>(cut===null||cut&&(e.available||e.time)<=cut)&&visualMinute(e.bar_time)<m+frame&&visualMinute(e.bar_time)+signalFrame>m);
 const detected=matches.filter(e=>e.kind==='Signal Detected');
 const chosen=detected.find(e=>e.order?.signal===visual.selected?.signal&&e.side===visual.selected?.side)||detected[0]||(visual.debug||visual.layers.rejected||visual.layers.invalidation?matches.find(e=>e.side===visual.selected?.side)||matches[0]:null);
 return chosen||null;
}
function visualEventDetail(e){visual.detailEvent=e;const root=$('visualDetail');root.replaceChildren();if(!e)return;const h=visualNode('strong',e.kind+' · '+visualDisplay(e.time));root.append(h);const values=[['Sequence',e.seq],['Simulated path',e.path],['Segment',e.segment],['Price',e.price],['Previous TP',e.old_tp],['New TP',e.new_tp],['Scheduled TP',e.scheduled_tp],['Actual Risk $',e.actual_risk_usd],['Actual Risk ticks',e.actual_risk_ticks],['MAE pts',e.mae],['MFE pts',e.mfe],['Initial Risk $',e.initial_risk_usd],['AR / IR',e.actual_ratio==null?null:visualFmt(e.actual_ratio*100)+'%'],['Activation',e.kind==='Target Updated'?visualDisplay(e.time):null],['Reason',e.reason],['Body %',e.body==null?null:visualFmt(e.body*100)+'%'],['Closing location %',e.closing_location==null?null:visualFmt(e.closing_location*100)+'%'],['Bars away',e.bars_away],['Signal type',e.order?.signal_type],['Pullback High',e.pullback_high],['Pullback Low',e.pullback_low],['Strategy adverse extreme',e.adverse_extreme],['Pending Entry',e.order?.level],['Stop',e.order?.stop??e.stop],['1m OHLC',e.ohlc?.join(' / ')]];for(const [k,v] of values)if(v!=null)root.append(visualNode('div',k+': '+(typeof v==='number'?visualFmt(v):v)));if(e.pullback_range_basis)root.append(visualNode('small',e.pullback_range_basis));if(e.inside_inside||['Signal Detected','Signal Rejected'].includes(e.kind))for(const line of visualIIText(e))root.append(visualNode('div',line));for(const line of visualQualificationLines(e))root.append(visualNode('div',line));}
function visualRefresh(){if(!visual||!state)return;const day=$('date').value,cut=visualCutoff();if(visual.mode==='manual'&&!finished()){visual.revealManual=false;$('visualManualSummary').textContent='';}if(visual.lastDay!==day||(cut&&visual.lastCut&&cut<visual.lastCut)){visual.lastTimeline='';visual.detailEvent=null;visual.pathStamp=null;$('visualDetail').textContent='აირჩიე მოვლენა.';$('visualPaths').textContent='Execution Inspector · OHLC paths';$('visualHover').hidden=true;}visual.lastDay=day;visual.lastCut=cut;const ev=visualDayEvents();$('visualDateSearch').value=day;
 if(visual.mode==='manual')$('visualReveal').disabled=!finished();
 const t=visual.selected,closed=t&&visualAllowsAlgorithm()&&(visual.mode==='inspect'||cut&&t.exit_time<=cut&&t.date===day);
 $('visualSelected').textContent=t&&closed?'#'+t.id+' · '+t.date+' · '+(t.side===1?'Long':'Short')+' · '+visualFmt(t.net)+'$ · '+visualFmt(t.initial_r)+'R · AR '+visualFmt(t.actual_risk_ticks)+'t · '+t.exit_reason:t&&visual.mode!=='inspect'?'Trade #'+t.id+' · '+day:day;
 if(!visual.sub){
 $('visualFrame').value=$('frame').value;$('visualZone').value=$('zone').value;$('visualMobileZone').value=$('zone').value;$('visualDateJump').value=$('visualMobileDate').value=day;visual.lastFrame=+$('frame').value;
 const root=$('visualTradeSummary'),key=[t?.id,closed,$('zone').value,visual.mode].join('|');
 if(root.dataset.trade!==key){
 root.dataset.trade=key;root.replaceChildren();
 if(t&&closed){
 const items=[['Trade','#'+t.id+' · '+(t.side===1?'Long':'Short')],['Entry',visualFmt(t.entry)+' · '+visualDisplay(t.entry_time)],['SL',visualFmt(t.stop)],['TP',visualFmt(t.target)],['Initial Risk','$'+visualFmt(t.initial_risk)],['Actual Risk','$'+visualFmt(t.actual_risk)+' · '+visualFmt(t.actual_risk_ticks)+'t'],['P&L',(t.net>=0?'+':'−')+'$'+visualFmt(Math.abs(t.net))],['R',visualFmt(t.initial_r)+'R'],['Exit',visualDisplay(t.exit_time)+' · '+t.exit_reason]];
 for(const [name,value] of items){const el=visualNode('span',null,'visual-summary-cell');el.dataset.label=name;el.append(visualNode('small',name),visualNode('b',value,name==='P&L'||name==='R'?t.net>=0?'positive':'negative':null));root.append(el);}
 }
 }
 $('visualSummaryBar').hidden=visual.sub||visual.mode!=='inspect'||!closed;
 }

 if(!visual.sub){const stamp=[day,cut,visual.debug,visual.revealManual,t?.id,visual.mode,$('zone').value,$('visualTimeline').hidden].join('|');if(stamp!==visual.lastTimeline){visual.lastTimeline=stamp;const root=$('visualEvents');root.replaceChildren();const shown=$('visualTimeline').hidden?[]:ev.filter(e=>visual.debug||!['Signal Rejected','Setup Reset'].includes(e.kind)).filter(e=>visual.debug||e.trade_id==null||e.trade_id===t?.id);const frag=document.createDocumentFragment();for(const e of shown){const b=visualButton(visualDisplay(e.time)+' · '+e.kind+(e.price!=null?' · '+visualFmt(e.price):'')+(e.reason?' · '+e.reason:''),()=>{visualEventDetail(e);visualFocusTime(e.bar_time||(cut&&e.time>cut?e.available:e.time));visualShowPaths(e.time)},'visual-event');frag.append(b)}root.append(frag);if(!shown.length)root.append(visualNode('small',visual.mode==='manual'&&!visual.revealManual?'ალგორითმის შედეგები დაიმალება სესიის დასრულებამდე.':'ამ მონაკვეთში შენახული მოვლენები არ არის.'));if(visual.mode!=='inspect')root.scrollTop=root.scrollHeight;}}
 if(visual.mode==='manual'&&visual.revealManual){const net=state.trades.reduce((s,t)=>s+t.net,0),algo=(visual.byDay.get(day)||[]).reduce((s,t)=>s+t.net,0);$('visualManualSummary').textContent='Manual '+visualFmt(net)+'$ · Algorithm '+visualFmt(algo)+'$ (session total)';}
}
function visualShowPaths(stamp){if(!visual||!visualAllowsAlgorithm())return;const cut=visualCutoff();if(cut!==null&&(!cut||stamp>cut))return;visual.pathStamp=stamp;const amb=visual.run.visual.days[stamp.slice(0,10)]?.ambiguous.find(a=>a.time===stamp);const root=$('visualPaths');root.replaceChildren();if(!amb){root.textContent='ამ წუთზე შენახული განსხვავებული OHLC გზები არ არის.';return;}root.append(visualNode('strong','Ambiguous Execution · '+visualDisplay(amb.time)),visualNode('p','OHLC: '+amb.ohlc.join(' / ')+' · არჩეული გზა '+amb.chosen+'. ეს სიმულირებული გზებია და არა რეალური Tick Data.'));for(const p of amb.paths){const section=visualNode('details');section.open=true;section.append(visualNode('summary',p.path==='H-L'?'Open → High → Low → Close':'Open → Low → High → Close'));for(const e of p.events)section.append(visualNode('div','segment '+e.segment+' · '+e.event+' · '+visualFmt(e.price)+' · MAE '+visualFmt(e.mae)+' · TP '+visualFmt(e.new_tp)));root.append(section)}}
const visualComparisonColors=['#9756cc','#d08225','#268eaa','#bc467e'];
function visualConfigText(p){return (p.dynamic_enabled===false?'Fixed '+p.initial_r+'R':'AR '+p.actual_mult+'x · '+(p.min_mode==='ratio'?'min '+visualFmt(p.min_ratio*100)+'%':p.min_mode==='ticks'?'min '+p.min_ticks+'t':'no min')+' · B'+p.buffer)+' · '+(p.target_timing||'path');}
async function visualLoadComparison(){
 if(!visual||visual.mode!=='inspect')return;
 const select=$('visualCompare'),options=[...select.selectedOptions].filter(x=>x.value),chosen=options.slice(0,4),token=++visual.compareToken;
 for(const opt of options.slice(4))opt.selected=false;
 visual.compares=[];visual.compareMatches=[];
 try{const runs=await Promise.all(chosen.map(o=>VisualStore.get(visual.owner,o.value)));if(token!==visual.compareToken)return;visual.compares=runs.filter(r=>r?.visual&&r.datasetId===visual.run.datasetId);visualMatchComparison();draw();}
 catch(e){if(token===visual.compareToken)$('visualComparisonStatus').textContent=e.message;}
}
function visualMatchComparison(){
 if(!visual)return;const t=visual.selected;visual.compareMatches=visual.compares.map((run,i)=>({run,trade:t?run.trades.find(x=>visualMatchKey(x)===visualMatchKey(t)):null,color:visualComparisonColors[i]}));
 const root=$('visualComparisonStatus');root.replaceChildren();
 for(const m of visual.compareMatches){const text=visualNode('div',visualConfigText(m.run.params)+' · '+(m.trade?'#'+m.trade.id+' · '+visualFmt(m.trade.net)+'$ · '+visualFmt(m.trade.initial_r)+'R':'No matching entry'));text.style.color=m.color;root.append(text);}
}
function visualSync(date,stamp){if(!visual||visual.mode!=='inspect')return;const msg={type:'ta-visual-focus',run:visual.id,date,stamp};if(visual.sub)parent.postMessage(msg,location.origin);else $('visualExecutionFrame').contentWindow?.postMessage(msg,location.origin);}
function visualReceiveSync(e){if(!visual||visual.mode!=='inspect'||e.origin!==location.origin||!['ta-visual-focus','ta-visual-viewport'].includes(e.data?.type)||e.data.run!==visual.id||e.source!==(visual.sub?parent:$('visualExecutionFrame').contentWindow))return;if(typeof e.data.stamp!=='string')return;if(e.data.type==='ta-visual-viewport')visualApplyViewport(e.data);else{visual.suppressViewport=true;try{visualFocusTime(e.data.stamp,false)}finally{visual.suppressViewport=false;}}}
function visualViewport(){
 if(!visual||visual.mode!=='inspect'||!state||!scale)return null;
 const center=(plotLeft()+plotRight(canvas.clientWidth))/2,i=Math.max(-past.length,Math.min(state.index+visualFuture.length,scale.indexAt(center))),b=scale.barAt(i);if(!b)return null;
 const date=b.date||$('date').value,m=b.t,stamp=date+'T'+String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
 return {type:'ta-visual-viewport',run:visual.id,date,stamp,span:Math.max(1,count*+$('frame').value)};
}
function visualPublishViewport(){
 if(!visual||visual.mode!=='inspect'||$('workspace').inert||(!visual.sub&&$('visualExecution').hidden))return;
 const msg=visualViewport();if(!msg)return;const sig=msg.stamp+'|'+Math.round(msg.span);
 if(visual.suppressViewport){visual.viewportSignature=sig;return;}
 if(sig===visual.viewportSignature)return;visual.viewportSignature=sig;
 if(visual.sub)parent.postMessage(msg,location.origin);else $('visualExecutionFrame').contentWindow?.postMessage(msg,location.origin);
}
function visualApplyViewport(msg){
 if(!visual||visual.mode!=='inspect'||!Number.isFinite(msg.span)||msg.span<=0||msg.span>2000000)return;
 if(!state||!scale||!bars.length||$('workspace').inert){visual.pendingViewport=msg;return;}
 const stamp=visualStamp(msg.stamp);if(stamp===null)return;
 const i=stamp>=scale.firstStamp&&stamp<=scale.lastStamp+ +$('frame').value-1?scale.indexForStamp(stamp):null;
 const b=i===null?null:scale.barAt(Math.floor(i)),date=msg.stamp.slice(0,10);
 if(!b||(b.date||$('date').value)!==date){
  if(allRthDates.includes(date)&&date!==$('date').value){visual.pendingViewport=msg;$('date').value=date;requestDay();}return;
 }
 visual.suppressViewport=true;
 try{count=Math.max(1,msg.span/+$('frame').value);offset=limitOffset(state.index-i-count/2);draw();}
 finally{visual.suppressViewport=false;}
}
function visualToggleSplit(){if(!visual||visual.mode!=='inspect'||visual.sub)return;const pane=$('visualExecution');pane.hidden=!pane.hidden;if(!pane.hidden){if($('frame').value!=='5'){$('frame').value='5';$('frame').onchange();}$('visualExecutionFrame').src=visualLink('inspect',visual.selected,true);$('visualExecutionFrame').onload=()=>{visual.viewportSignature=null;visualPublishViewport()}}else{$('visualExecutionFrame').removeAttribute('src');}queueDraw();}
function visualChartClick(e){if(!visual||!scale||tool!=='pan'||!visualAllowsAlgorithm())return;if(visual.pointerStart&&Math.hypot(e.clientX-visual.pointerStart.x,e.clientY-visual.pointerStart.y)>7)return;const x=e.offsetX,y=e.offsetY,hit=visualHit(x,y);if(hit){$('visualTimeline').hidden=false;$('visualTimelineToggle').setAttribute('aria-expanded','true');visual.lastTimeline='';visualRefresh();visualEventDetail(hit.event);visualShowPaths(hit.event.time);queueDraw();return;}const b=scale.barAt(scale.indexAt(x));if(!b)return;const day=b.date||$('date').value,m=b.t;if(!Number.isFinite(m)||m<0)return;const stamp=day+'T'+String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');const signal=visualEventsUntil(visual.run.visual.days[day],visualCutoff()).find(e=>(e.kind==='Signal Detected'||(visual.debug||visual.layers.rejected)&&e.kind==='Signal Rejected'||(visual.debug||visual.layers.invalidation)&&e.kind==='Setup Reset')&&e.bar_time&&visualMinute(e.bar_time)<m+ +$('frame').value&&visualMinute(e.bar_time)+visual.run.params.frame>m);if(signal){$('visualTimeline').hidden=false;$('visualTimelineToggle').setAttribute('aria-expanded','true');visual.lastTimeline='';visualRefresh();visualEventDetail(signal);queueDraw();}if(visual.mode==='inspect'){visualSync(day,stamp);const amb=visual.run.visual.days[day]?.ambiguous.find(a=>visualMinute(a.time)>=m&&visualMinute(a.time)<m+ +$('frame').value);visualShowPaths(amb?.time||stamp)}}
/* Map stored NY minute-open timestamps onto the exact Bar Replay coordinate transform. */
function visualX(s){const stamp=visualStamp(s);if(stamp===null||stamp<scale.firstStamp||stamp>scale.lastStamp+ +$('frame').value-1)return null;const i=scale.indexForStamp(stamp);if(i===null)return null;const base=scale.stampAt(Math.floor(i)),frame=+$('frame').value;return scale.xAt(Math.floor(i)+Math.max(0,Math.min(.8,(stamp-base)/frame)));}
/* Geometry and labels are projections of recorded events, never strategy recalculation. */
function visualHit(x,y){
 if(!visual)return null;let best=null,dist=9;
 for(const p of visual.hits){const dx=p.x2===undefined?x-p.x:x-Math.max(Math.min(p.x,p.x2),Math.min(Math.max(p.x,p.x2),x));const d=Math.hypot(dx,y-p.y);if(d<=dist){best=p;dist=d;}}
 return best;
}
function visualTargetSegments(entry,updates,end){
 let from=entry.time,price=entry.initial_target,event=entry;const segments=[];
 for(const u of updates){if(u.time<from||u.time>end)continue;segments.push({from,to:u.time,price,event,initial:event===entry,next:u});from=u.time;price=u.new_tp;event=u;}
 segments.push({from,to:end,price,event,initial:event===entry,next:null});return segments;
}
function visualLayoutAxis(items,min,max,gap=18){
 const sorted=items.filter(x=>Number.isFinite(x.y)&&x.y>=min&&x.y<=max).sort((a,b)=>a.y-b.y);
 if(!sorted.length)return [];
 const limit=Math.max(1,Math.floor((max-min)/gap)+1);if(sorted.length>limit)sorted.length=limit;
 for(let i=0;i<sorted.length;i++)sorted[i].labelY=Math.max(sorted[i].y,i?sorted[i-1].labelY+gap:min);
 if(sorted.at(-1).labelY>max){sorted.at(-1).labelY=max;for(let i=sorted.length-2;i>=0;i--)sorted[i].labelY=Math.min(sorted[i].labelY,sorted[i+1].labelY-gap);}
 return sorted;
}
function visualDrawAxis(ctx,w,h){
 if(!visual||!visual.axisLevels?.length||!visualAllowsAlgorithm())return;
 const x=referenceChart?0:plotRight(w),width=referenceChart?plotLeft():w-x;
 ctx.save();ctx.font='10px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
 for(const item of visualLayoutAxis(visual.axisLevels,10,h-29,18)){
  ctx.fillStyle=item.color;ctx.fillRect(x,item.labelY-8,width,16);ctx.fillStyle='#fff';
  const full=item.label+' '+Number(item.price).toFixed(2),text=ctx.measureText(full).width<width-3?full:Number(item.price).toFixed(2);
  ctx.fillText(text,x+width/2,item.labelY);
  if(Math.abs(item.y-item.labelY)>1){ctx.strokeStyle=item.color;ctx.lineWidth=1;ctx.beginPath();const edge=referenceChart?width-1:x+1;ctx.moveTo(edge,item.labelY);ctx.lineTo(edge,item.y);ctx.stroke();}
 }
 ctx.restore();
}
function visualDraw(ctx,w,h){
 if(!visual||!scale||!state)return;visual.hits=[];visual.axisLevels=[];
 if(!visualAllowsAlgorithm()){$('visualHover').hidden=true;return;}
 const cut=visualCutoff(),left=plotLeft(),right=plotRight(w),bottom=h-18,Y=scale.y;
 const inside=x=>Number.isFinite(x)&&x>=left-8&&x<=right+8,px=x=>Math.max(left,Math.min(right,x));
 const line=(x1,y1,x2,y2,c,dash=[],width=1.2)=>{if(![x1,y1,x2,y2].every(Number.isFinite))return;ctx.strokeStyle=c;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();ctx.setLineDash([])};
 const hit=(x,y,event,x2)=>{if(event&&Number.isFinite(y)&&y>=0&&y<=bottom&&Number.isFinite(x))visual.hits.push({x,y,x2,event})};
 const dot=(x,y,c,event,r=3)=>{if(!inside(x)||y<0||y>bottom)return;ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();hit(x,y,event)};
 const arrow=(x,y,side,c,event)=>{if(!inside(x)||y<0||y>bottom)return;const size=Math.max(3,Math.min(6,scale.dx*.28)),tip=x+side*Math.max(2,Math.min(8,scale.dx*.36));ctx.fillStyle=c;ctx.beginPath();ctx.moveTo(tip,y);ctx.lineTo(tip+side*size,y-size*.65);ctx.lineTo(tip+side*size,y+size*.65);ctx.closePath();ctx.fill();hit(tip,y,event)};
 const shade=(a,b,p,q,color,alpha)=>{if(b<=a||![a,b,p,q].every(Number.isFinite))return;ctx.save();ctx.globalAlpha=alpha;ctx.fillStyle=color;ctx.fillRect(a,Math.min(Y(p),Y(q)),b-a,Math.abs(Y(p)-Y(q)));ctx.restore();};
 const occupied=[];const labels=[];
 function pill(x,y,text,color,priority=false){
  if(!inside(x)||scale.dx<2&&!priority)return;ctx.font='600 10px system-ui';const width=ctx.measureText(text).width+12;if(width>right-left-6)return;
  const a=Math.max(left+3,Math.min(right-width-3,x-width/2));
  for(const d of [-23,13,-42,32,-61,51]){const top=Math.max(3,Math.min(bottom-18,y+d));const box={x:a,y:top,w:width,h:17};if(occupied.some(b=>box.x<b.x+b.w+3&&box.x+box.w+3>b.x&&box.y<b.y+b.h+3&&box.y+box.h+3>b.y))continue;
   occupied.push(box);ctx.fillStyle=color;ctx.fillRect(a,top,width,17);ctx.fillStyle='#fff';ctx.textBaseline='middle';ctx.textAlign='left';ctx.fillText(text,a+6,top+8.5);ctx.textBaseline='alphabetic';return;}
 }
 function renderTrade(t,events,compare=null){
  const entry=events.find(e=>e.kind==='Order Filled'&&e.trade_id===t.id);if(!entry)return;
  const exit=events.find(e=>e.kind==='Position Closed'&&e.trade_id===t.id),latest=exit?.time||cut;if(!latest)return;
  const start=visualX(entry.time),end=visualX(latest);if(start===null||end===null||end<left||start>right)return;
  const a=px(start),b=px(end),price=entry.price,stop=entry.stop,selected=visual.selected?.id===t.id&&!compare;
  const color=t.side===1?'#2465d8':'#d34b58',tpColor=compare||'#15936d',stopColor='#d34b58',entryColor='#586779';
  const updates=events.filter(e=>e.kind==='Target Updated'&&e.trade_id===t.id);
  const segments=visualTargetSegments(entry,updates,latest);
  if(!compare){
   shade(a,b,price,stop,stopColor,selected?.12:.075);
   line(a,Y(stop),b,Y(stop),stopColor,[],selected?1.4:1);
   line(a,Y(price),b,Y(price),entryColor,[],selected?1.4:1);
   hit(a,Y(price),entry,b);hit(a,Y(stop),entry,b);
   arrow(start,Y(price),t.side===1?-1:1,color,entry);
  }
  for(let i=0;i<segments.length;i++){
   const seg=segments[i],x1=visualX(seg.from),x2=visualX(seg.to);if(x1===null||x2===null||x2<left||x1>right)continue;
   const l=px(x1),r=px(x2);
   if(!compare)shade(l,r,price,seg.price,tpColor,selected?.13:.075);
   if(visual.layers.history||i===segments.length-1){
    line(l,Y(seg.price),r,Y(seg.price),tpColor,seg.initial?[5,4]:[],selected?1.8:1.2);hit(l,Y(seg.price),seg.event,r);
    if(seg.next&&visual.layers.history){line(r,Y(seg.price),r,Y(seg.next.new_tp),tpColor,[],1.4);hit(r,Y(seg.next.new_tp),seg.next);}
   }
  }
  if(selected){const visibleSegments=segments.filter(seg=>{const x=visualX(seg.from);return x!==null&&x<=right});const active=visibleSegments.at(-1);for(const [label,p,c] of [['E',price,entryColor],['SL',stop,stopColor],['TP',active?.price,tpColor]])if(Number.isFinite(p))visual.axisLevels.push({label,price:p,color:c,y:Y(p)});}
  if(!compare&&visual.layers.mae&&(selected||visual.preset==='debug'||visual.mode==='auto'))for(const e of events.filter(e=>e.kind==='New Actual Risk'&&e.trade_id===t.id)){
   const x=visualX(e.time);if(x===null)continue;dot(x,Y(e.price),'#c28a29',e);line(x,Y(price),x,Y(e.price),'#c28a29',[2,4],.9);
  }
  if(exit){
   const c=compare|| (exit.net>=0?'#16876b':'#c44755');arrow(end,Y(exit.price),t.side===1?1:-1,c,exit);
   if(!compare&&(selected||scale.dx>=15))labels.push({x:end,y:Y(exit.price),text:(exit.net>=0?'+':'−')+'$'+visualFmt(Math.abs(exit.net))+' · '+(exit.initial_r>0?'+':'')+visualFmt(exit.initial_r)+'R',c,priority:selected});
  }
 }
 ctx.save();ctx.beginPath();ctx.rect(left,0,right-left,bottom);ctx.clip();
 const firstIndex=Math.max(-past.length,scale.indexAt(left)-2),lastIndex=Math.min(state.index+(visualHistoryActive()?visualFuture.length:0),scale.indexAt(right)+2),firstBar=scale.barAt(firstIndex),lastBar=scale.barAt(lastIndex),firstDate=firstBar?.date||$('date').value,lastDate=lastBar?.date||$('date').value;
 for(const date of visual.days.filter(d=>d>=firstDate&&d<=lastDate)){
  if(cut!==null&&date!==$('date').value)continue;const d=visual.run.visual.days[date];if(!d)continue;const ev=visualEventsUntil(d,cut);
  if(visual.layers.proximity&&d.context){let prev=null;for(const a of d.context){const ready=visualStamp(a.time)+visual.run.params.frame-1;if(cut!==null&&(!cut||ready>visualStamp(cut)))continue;const x=visualX(a.time);if(x===null||!Number.isFinite(a.tolerance))continue;if(prev&&(inside(x)||inside(prev.x))){line(prev.x,Y(prev.ema+prev.tolerance),x,Y(a.ema+a.tolerance),'#9ba9dd',[3,4],.9);line(prev.x,Y(prev.ema-prev.tolerance),x,Y(a.ema-a.tolerance),'#9ba9dd',[3,4],.9);}prev={...a,x};}}
  if(visual.layers.ema){let prior=null;for(const [stamp,value] of d.ema){const ready=visualStamp(stamp)+visual.run.params.frame-1;if(cut!==null&&(!cut||ready>visualStamp(cut)))continue;const x=visualX(stamp);if(x===null)continue;if(prior&&(inside(x)||inside(prior[0])))line(prior[0],prior[1],x,Y(value),'#526bc8',[],1.35);prior=[x,Y(value)];}}
  const byTrade=visualIndexEvents(d,cut);
  if(visual.layers.positions)for(const t of visual.byDay.get(date)||[])renderTrade(t,byTrade.get(t.id)||[]);
  if(visual.layers.orders){
   let pending=null;const pendingLine=(e,endTime)=>{const a=visualX(e.time)??visualX(e.available),b=visualX(endTime),p=e.order?.level;if(a===null||b===null||b<left||a>right||!Number.isFinite(p))return;line(px(a),Y(p),px(b),Y(p),'#6384bd',[5,4]);hit(px(a),Y(p),e,px(b));};
   for(const e of ev){if(e.kind==='Order Placed')pending=e;else if(pending&&['Order Filled','Order Cancelled','Order Rejected'].includes(e.kind)){pendingLine(pending,e.time);pending=null;}}
   if(pending)pendingLine(pending,cut||ev.at(-1)?.time||pending.time);
  }
  if(visual.layers.signal||visual.layers.touch||visual.layers.pullback||visual.layers.debug||visual.layers.orders||visual.layers.rejected||visual.layers.invalidation||visual.layers.slope||visual.layers.closes||visual.layers.penetration)for(const e of ev){
   const kind=e.kind,signal=kind==='Signal Detected',touch=kind==='EMA Touch',armed=kind==='Setup Armed',order=['Order Placed','Order Cancelled','Order Rejected'].includes(kind),reject=kind==='Signal Rejected',invalid=kind==='Setup Reset',q=e.qualification,extra=q&&(visual.layers.slope||visual.layers.penetration||visual.layers.closes),debug=['Signal Rejected','Setup Reset','Target Unchanged','Target Update Scheduled','Positive Zone Re-entry'].includes(kind);
   if(!(signal&&visual.layers.signal||touch&&visual.layers.touch||armed&&visual.layers.pullback||order&&visual.layers.orders||debug&&visual.layers.debug||reject&&visual.layers.rejected||invalid&&visual.layers.invalidation||extra||signal&&visual.layers.pullback))continue;
   if(!visual.layers.debug&&visual.mode==='inspect'&&visual.selected&&e.order?.signal&&e.order.signal!==visual.selected.signal)continue;
   const x=visualX(e.bar_time||e.available||e.time),p=touch&&Number.isFinite(e.ema)?e.ema:e.price??e.order?.level;if(x===null||!inside(x)||!Number.isFinite(p))continue;
   const color=signal?'#bc9434':touch?'#8b65b7':debug?'#a45f64':'#778799';
   if(signal&&visual.layers.signal||touch&&visual.layers.touch||armed&&visual.layers.pullback||order&&visual.layers.orders||debug&&visual.layers.debug||reject&&visual.layers.rejected||invalid&&visual.layers.invalidation)dot(x,Y(p),invalid?'#c44d4d':reject?'#bc7d45':color,e,Math.max(2,Math.min(4,scale.dx*.25)));
   if(q&&visual.layers.slope&&Number.isFinite(q.slope)&&Number.isFinite(q.ema))dot(x,Y(q.ema),q.filters.slope==='FAIL'?'#c44d4d':'#4b85b9',e,2);
   if(q&&visual.layers.penetration&&q.distance_points<0&&Number.isFinite(q.ema)){const adverse=e.side===1?q.ohlc[2]:q.ohlc[1];line(x,Y(q.ema),x,Y(adverse),'#bd984b',[2,3],1);dot(x,Y(adverse),'#bd984b',e,2);}
   if(q&&visual.layers.closes&&q.consecutive_closes>0)dot(x,Y(q.ohlc[3]),'#b45590',e,2.5);
   if(armed&&visual.layers.pullback&&e.away_start){const z=visualX(e.away_start);if(z!==null){line(px(z),24,px(x),24,color,[3,3]);hit(px(z),24,e,px(x));}}
   if(signal&&visual.layers.pullback&&e.pivot){const z=visualX(e.pivot);if(z!==null)for(const p of [e.pullback_high,e.pullback_low])if(Number.isFinite(p)){line(px(z),Y(p),px(x),Y(p),'#b99b53',[3,4]);hit(px(z),Y(p),e,px(x));}}
  }
 }
 if(visual.mode==='inspect'&&visual.layers.positions)for(const m of visual.compareMatches){const t=m.trade;if(t)renderTrade(t,visualIndexEvents(m.run.visual.days[t.date],null).get(t.id)||[],m.color)}
 labels.sort((a,b)=>Number(b.priority)-Number(a.priority));for(const p of labels)pill(p.x,p.y,p.text,p.c,p.priority);
 ctx.restore();
 const hover=$('visualHover'),p=cursor?visualHit(cursor.x,cursor.y):null,signal=cursor?visualSignalAt(cursor.x,cursor.y):null;
 const event=signal||p?.event;hover.hidden=!event;
 if(event){const e=event;hover.style.whiteSpace='pre-line';hover.style.maxWidth=Math.min(420,Math.max(180,w-12))+'px';hover.style.maxHeight=Math.max(60,h-8)+'px';hover.textContent=e.kind+' · '+visualDisplay(e.time)+(e.old_tp!=null?' · TP '+visualFmt(e.old_tp)+' → '+visualFmt(e.new_tp):e.initial_target!=null?' · Initial TP '+visualFmt(e.initial_target):'')+(e.actual_risk_ticks!=null?' · AR '+visualFmt(e.actual_risk_ticks)+'t / $'+visualFmt(e.actual_risk_usd):'')+(e.reason?' · '+e.reason:'')+(['Signal Detected','Signal Rejected','Setup Reset'].includes(e.kind)?'\n'+visualIIText(e).join('\n'):'')+(e.qualification?'\n'+visualQualificationLines(e).join('\n'):'');const hw=hover.offsetWidth||Math.min(370,w-12),hh=hover.offsetHeight||80;hover.style.left=Math.max(3,Math.min(w-hw-3,cursor.x+12))+'px';hover.style.top=Math.max(3,Math.min(h-hh-3,cursor.y+12))+'px';}
}
