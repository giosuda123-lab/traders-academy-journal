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
 const t=run.trades,c=run.metrics.curve||[];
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
function visualFilter(t,f){return f==='all'||f==='win'&&t.net>0||f==='loss'&&t.net<0||f==='long'&&t.side===1||f==='short'&&t.side===-1||f==='standard'&&['standard','both'].includes(t.signal_type)||f==='ii'&&['II','both'].includes(t.signal_type)||f==='dynamic'&&t.target_changes>0||f==='initial'&&!t.target_changes||f==='ambiguous'&&(t.ambiguous||t.management_ambiguous||t.excursion_ambiguous)}
function visualEventsUntil(day,cutoff){const events=day?.events||[];return cutoff===null?events:cutoff?events.filter(e=>(e.available||e.time)<=cutoff):[];}
const visualPresets={clean:{ema:true,numbers:true,positions:true,history:true,signal:false,touch:false,pullback:false,mae:false,orders:false,debug:false},analysis:{ema:true,numbers:true,positions:true,history:true,signal:true,touch:true,pullback:true,mae:true,orders:false,debug:false},debug:{ema:true,numbers:true,positions:true,history:true,signal:true,touch:true,pullback:true,mae:true,orders:true,debug:true}};
function visualSetPreset(mode){
 if(!visualPresets[mode])return;visual.preset=mode;visual.layers={...visualPresets[mode]};visualUpdateLayers();
}
function visualUpdateLayers(){
 visual.debug=visual.layers.debug;document.documentElement.dataset.visualPreset=visual.preset;
 $('visualPreset').value=visual.preset;for(const el of document.querySelectorAll('[data-visual-layer]'))el.checked=!!visual.layers[el.dataset.visualLayer];
 $('barNumbers').checked=visual.layers.numbers;$('ema').checked=visual.layers.ema;visual.lastTimeline='';if(state){visualRefresh();draw();}
}
function visualLayer(name){return !visual||!!visual.layers[name]}
function visualScopeSet(scope,filter='all'){
 visual.scope=scope;visual.ids=new Set(visualSubset(visual.run,scope));visual.filter=filter;$('visualFilter').value=filter;
 $('visualScopeLabel').textContent=scope==='dd'?'Max DD':filter==='win'?'Winners':filter==='loss'?'Losers':'All Trades';visualRenderList();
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
 visual={id,owner:user.id,run,mode,scope,ids,selected:chosen,byDay,sub:visualQuery.get('visualSub')==='1',initialDate:chosen?.date||Object.keys(run.visual.days)[0],initial:true,focusPending:true,days:Object.keys(run.visual.days).sort(),filter:'all',preset:'clean',layers:{...visualPresets.clean},debug:false,revealManual:false,compares:[],compareMatches:[],compareToken:0,hits:[],shown:[],lastTimeline:'',pendingFocus:null};
 if(!visual.initialDate)throw Error('No sessions in this backtest');
 for(const id of ['researchMode','session','filterDays','randomDay'])$(id).disabled=true;
 document.documentElement.dataset.visual=mode;if(visual.sub)document.documentElement.dataset.visualSub='yes';
 $('visualBar').hidden=visual.sub;$('visualSide').hidden=true;$('visualTimeline').hidden=true;$('visualSummaryBar').hidden=visual.sub||mode!=='inspect';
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
 $('visualFrame').onchange=()=>{$('frame').value=$('visualFrame').value;$('frame').onchange()};
 $('visualPreset').onchange=()=>visualSetPreset($('visualPreset').value);
 $('visualLayers').onclick=()=>$('visualLayersDialog').showModal();
 $('visualMore').onclick=()=>$('visualMoreDialog').showModal();
 $('visualFocus').onclick=()=>{if(visual.mode==='inspect'&&visual.selected){if($('date').value!==visual.selected.date)visualSelect(visual.selected);else{visualFocusTrade(visual.selected);draw();}}};
 $('visualWin').onclick=()=>visualScopeSet('all','win');$('visualLoss').onclick=()=>visualScopeSet('all','loss');$('visualDD').onclick=()=>visualScopeSet('dd');
 for(const el of document.querySelectorAll('[data-visual-layer]'))el.onchange=()=>{visual.layers[el.dataset.visualLayer]=el.checked;visualUpdateLayers()};
 for(const el of document.querySelectorAll('[data-visual-proxy]'))el.onclick=()=>{$('visualMoreDialog').close();$(el.dataset.visualProxy).click()};
 $('visualDateJump').onchange=()=>{const date=$('visualDateJump').value;if(allRthDates.includes(date)){$('date').value=date;visual.focusPending=false;requestDay()}else say('ამ თარიღზე მონაცემები არ არის')};
 $('visualTimelineClose').onclick=()=>{$('visualTimeline').hidden=true;queueDraw()};
 $('visualSideClose').onclick=()=>{$('visualSide').hidden=true;queueDraw()};
 visualUpdateLayers();
 canvas.addEventListener('pointerdown',e=>{visual.focusPending=false;visual.pointerStart={x:e.clientX,y:e.clientY}});
 canvas.addEventListener('wheel',()=>{visual.focusPending=false},{passive:true});
 $('visualNavToggle').hidden=mode!=='inspect';$('visualNavToggle').onclick=()=>{$('visualSide').hidden=!$('visualSide').hidden;queueDraw()};
 $('visualTimelineToggle').onclick=()=>{$('visualTimeline').hidden=!$('visualTimeline').hidden;visual.lastTimeline='';visualRefresh();queueDraw()};
 $('visualFilter').onchange=()=>{visual.filter=$('visualFilter').value;visualRenderList()};$('visualSearch').oninput=visualRenderList;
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
function visualSelect(t){if(!t||!visual||visual.mode!=='inspect')return;visual.selected=t;$('visualReplayAuto').disabled=$('visualReplayManual').disabled=false;visual.focusPending=true;visual.lastTimeline='';for(const b of $('visualTradeList').children)b.setAttribute('aria-current',String(+b.dataset.tradeId===t.id));$('visualTradeList').querySelector('[data-trade-id="'+t.id+'"]')?.scrollIntoView({block:'nearest'});visualMatchComparison();if($('date').value!==t.date){$('date').value=t.date;requestDay()}else{visualFocusTrade(t);visualRefresh();draw()}visualSync(t.date,t.entry_time);}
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
function visualPriceLevelsForRange(visible){
 if(!visual||!visual.layers.positions||!visualAllowsAlgorithm()||!visible.length)return [];
 const t=visual.selected;if(!t)return [];
 const cut=visualCutoff(),day=visual.run.visual.days[t.date],events=visualEventsUntil(day,cut).filter(e=>e.trade_id===t.id),entry=events.find(e=>e.kind==='Order Filled');if(!entry)return [];
 const start=visible[0],end=visible.at(-1),lo=barStamp(start.date||$('date').value,start.t),hi=barStamp(end.date||$('date').value,end.t)+ +$('frame').value;
 const exit=events.find(e=>e.kind==='Position Closed'),a=visualStamp(entry.time),b=visualStamp(exit?.time||cut);if(a>hi||b<lo)return [];
 return [entry.price,entry.stop,entry.initial_target,...events.filter(e=>e.kind==='Target Updated').map(e=>e.new_tp),exit?.price].filter(Number.isFinite);
}
function visualAfterSession(){if(!visual)return;
 if(visual.mode==='inspect'){
  if(visual.pendingViewport){const p=visual.pendingViewport;visual.pendingViewport=null;visualApplyViewport(p)}else if(visual.pendingFocus){const p=visual.pendingFocus;visual.pendingFocus=null;visualFocusTime(p,false)}else if(visual.focusPending&&visual.selected?.date===$('date').value)visualFocusTrade(visual.selected);
 }
 visual.lastTimeline='';visualRefresh();draw();
}
function visualFocusTime(stamp,sync=true){if(!visual||!stamp)return;if(!state||!bars.length){if(visual.mode==='inspect')visual.pendingFocus=stamp;return;}const date=stamp.slice(0,10);if(visual.mode!=='inspect'){const ev=visualEventsUntil(visual.run.visual.days[date],visualCutoff());if(!ev.some(e=>e.time===stamp||e.bar_time===stamp))return;}
 if(date!==$('date').value){if(visual.mode!=='inspect'||!allRthDates.includes(date))return;visual.pendingFocus=stamp;$('date').value=date;requestDay();if(sync)visualSync(date,stamp);return;}
 const m=visualMinute(stamp),i=bars.findIndex(b=>b.rows.some(r=>r[0]===m));if(i<0||i>state.index)return;count=Math.max(20,Math.min(count,100));offset=limitOffset(state.index-i-count*.55);vertical=0;autoScale=true;manualRange=null;zoomY=1;draw();if(sync)visualSync(date,stamp);}
function visualDayEvents(){if(!visualAllowsAlgorithm()||!state)return [];const day=visual.run.visual.days[$('date').value];return visualEventsUntil(day,visualCutoff());}
function visualEventDetail(e){const root=$('visualDetail');root.replaceChildren();if(!e)return;const h=visualNode('strong',e.kind+' · '+visualDisplay(e.time));root.append(h);const values=[['Sequence',e.seq],['Simulated path',e.path],['Segment',e.segment],['Price',e.price],['Previous TP',e.old_tp],['New TP',e.new_tp],['Scheduled TP',e.scheduled_tp],['Actual Risk $',e.actual_risk_usd],['Actual Risk ticks',e.actual_risk_ticks],['MAE pts',e.mae],['MFE pts',e.mfe],['Initial Risk $',e.initial_risk_usd],['AR / IR',e.actual_ratio==null?null:visualFmt(e.actual_ratio*100)+'%'],['Activation',e.kind==='Target Updated'?visualDisplay(e.time):null],['Reason',e.reason],['Body %',e.body==null?null:visualFmt(e.body*100)+'%'],['Closing location %',e.closing_location==null?null:visualFmt(e.closing_location*100)+'%'],['Bars away',e.bars_away],['Signal type',e.order?.signal_type],['Pullback High',e.pullback_high],['Pullback Low',e.pullback_low],['Strategy adverse extreme',e.adverse_extreme],['Pending Entry',e.order?.level],['Stop',e.order?.stop??e.stop],['1m OHLC',e.ohlc?.join(' / ')]];for(const [k,v] of values)if(v!=null)root.append(visualNode('div',k+': '+(typeof v==='number'?visualFmt(v):v)));if(e.pullback_range_basis)root.append(visualNode('small',e.pullback_range_basis));}
function visualRefresh(){if(!visual||!state)return;const day=$('date').value,cut=visualCutoff();if(visual.mode==='manual'&&!finished()){visual.revealManual=false;$('visualManualSummary').textContent='';}if(visual.lastDay!==day||(cut&&visual.lastCut&&cut<visual.lastCut)){visual.lastTimeline='';$('visualDetail').textContent='აირჩიე მოვლენა.';$('visualPaths').textContent='Execution Inspector · OHLC paths';$('visualHover').hidden=true;}visual.lastDay=day;visual.lastCut=cut;const ev=visualDayEvents();$('visualDateSearch').value=day;
 if(visual.mode==='manual')$('visualReveal').disabled=!finished();
 const t=visual.selected,closed=t&&visualAllowsAlgorithm()&&(visual.mode==='inspect'||cut&&t.exit_time<=cut&&t.date===day);
 $('visualSelected').textContent=t&&closed?'#'+t.id+' · '+t.date+' · '+(t.side===1?'Long':'Short')+' · '+visualFmt(t.net)+'$ · '+visualFmt(t.initial_r)+'R · AR '+visualFmt(t.actual_risk_ticks)+'t · '+t.exit_reason:t&&visual.mode!=='inspect'?'Trade #'+t.id+' · '+day:day;
 if(!visual.sub){
 $('visualFrame').value=$('frame').value;$('visualZone').value=$('zone').value;$('visualDateJump').value=day;
 const root=$('visualTradeSummary'),key=[t?.id,cut,closed,$('zone').value,visual.mode].join('|');
 if(root.dataset.trade!==key){
 root.dataset.trade=key;root.replaceChildren();
 if(t&&closed){
 const items=[['Trade','#'+t.id+' · '+(t.side===1?'Long':'Short')],['Entry',visualFmt(t.entry)+' · '+visualDisplay(t.entry_time)],['SL',visualFmt(t.stop)],['TP',visualFmt(t.target)],['Initial Risk','$'+visualFmt(t.initial_risk)],['Actual Risk','$'+visualFmt(t.actual_risk)+' · '+visualFmt(t.actual_risk_ticks)+'t'],['P&L',(t.net>=0?'+':'−')+'$'+visualFmt(Math.abs(t.net))],['R',visualFmt(t.initial_r)+'R'],['Exit',visualDisplay(t.exit_time)+' · '+t.exit_reason]];
 for(const [name,value] of items){const el=visualNode('span',null,'visual-summary-cell');el.append(visualNode('small',name),visualNode('b',value,name==='P&L'||name==='R'?t.net>=0?'positive':'negative':null));root.append(el);}
 }
 }
 $('visualSummaryBar').hidden=visual.sub||visual.mode!=='inspect'||!closed;
 }

 if(!visual.sub){const stamp=[day,cut,visual.debug,visual.revealManual,t?.id,visual.mode,$('zone').value,$('visualTimeline').hidden].join('|');if(stamp!==visual.lastTimeline){visual.lastTimeline=stamp;const root=$('visualEvents');root.replaceChildren();const shown=$('visualTimeline').hidden?[]:ev.filter(e=>visual.debug||!['Signal Rejected','Setup Reset'].includes(e.kind)).filter(e=>visual.debug||e.trade_id==null||e.trade_id===t?.id);const frag=document.createDocumentFragment();for(const e of shown){const b=visualButton(visualDisplay(e.time)+' · '+e.kind+(e.price!=null?' · '+visualFmt(e.price):'')+(e.reason?' · '+e.reason:''),()=>{visualEventDetail(e);visualFocusTime(e.bar_time||(cut&&e.time>cut?e.available:e.time));visualShowPaths(e.time)},'visual-event');frag.append(b)}root.append(frag);if(!shown.length)root.append(visualNode('small',visual.mode==='manual'&&!visual.revealManual?'ალგორითმის შედეგები დაიმალება სესიის დასრულებამდე.':'ამ მონაკვეთში შენახული მოვლენები არ არის.'));if(visual.mode!=='inspect')root.scrollTop=root.scrollHeight;}}
 if(visual.mode==='manual'&&visual.revealManual){const net=state.trades.reduce((s,t)=>s+t.net,0),algo=(visual.byDay.get(day)||[]).reduce((s,t)=>s+t.net,0);$('visualManualSummary').textContent='Manual '+visualFmt(net)+'$ · Algorithm '+visualFmt(algo)+'$ (session total)';}
}
function visualShowPaths(stamp){if(!visual||!visualAllowsAlgorithm())return;const cut=visualCutoff();if(cut&&stamp>cut)return;const amb=visual.run.visual.days[stamp.slice(0,10)]?.ambiguous.find(a=>a.time===stamp);const root=$('visualPaths');root.replaceChildren();if(!amb){root.textContent='ამ წუთზე შენახული განსხვავებული OHLC გზები არ არის.';return;}root.append(visualNode('strong','Ambiguous Execution · '+visualDisplay(amb.time)),visualNode('p','OHLC: '+amb.ohlc.join(' / ')+' · არჩეული გზა '+amb.chosen+'. ეს სიმულირებული გზებია და არა რეალური Tick Data.'));for(const p of amb.paths){const section=visualNode('details');section.open=true;section.append(visualNode('summary',p.path==='H-L'?'Open → High → Low → Close':'Open → Low → High → Close'));for(const e of p.events)section.append(visualNode('div','segment '+e.segment+' · '+e.event+' · '+visualFmt(e.price)+' · MAE '+visualFmt(e.mae)+' · TP '+visualFmt(e.new_tp)));root.append(section)}}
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
function visualChartClick(e){if(!visual||!scale||tool!=='pan'||!visualAllowsAlgorithm())return;if(visual.pointerStart&&Math.hypot(e.clientX-visual.pointerStart.x,e.clientY-visual.pointerStart.y)>7)return;const x=e.offsetX,y=e.offsetY,hit=visualHit(x,y);if(hit){$('visualTimeline').hidden=false;visual.lastTimeline='';visualRefresh();visualEventDetail(hit.event);visualShowPaths(hit.event.time);queueDraw();return;}const b=scale.barAt(scale.indexAt(x));if(!b)return;const day=b.date||$('date').value,m=b.t;if(!Number.isFinite(m)||m<0)return;const stamp=day+'T'+String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');const signal=visualEventsUntil(visual.run.visual.days[day],visualCutoff()).find(e=>e.kind==='Signal Detected'&&e.bar_time&&visualMinute(e.bar_time)<m+ +$('frame').value&&visualMinute(e.bar_time)+visual.run.params.frame>m);if(signal){$('visualTimeline').hidden=false;visual.lastTimeline='';visualRefresh();visualEventDetail(signal);queueDraw();}if(visual.mode==='inspect'){visualSync(day,stamp);const amb=visual.run.visual.days[day]?.ambiguous.find(a=>visualMinute(a.time)>=m&&visualMinute(a.time)<m+ +$('frame').value);visualShowPaths(amb?.time||stamp)}}
/* Map stored NY minute-open timestamps onto the exact Bar Replay coordinate transform. */
function visualX(s){const stamp=visualStamp(s);if(stamp===null||stamp<scale.firstStamp||stamp>scale.lastStamp+ +$('frame').value-1)return null;const i=scale.indexForStamp(stamp);if(i===null)return null;const base=scale.stampAt(Math.floor(i)),frame=+$('frame').value;return scale.xAt(Math.floor(i)+Math.max(0,Math.min(.8,(stamp-base)/frame)));}
function visualDraw(ctx,w,h){
 if(!visual||!scale||!state)return;if(!visualAllowsAlgorithm()){visual.hits=[];$('visualHover').hidden=true;return;}visual.hits=[];
 const frame=+$('frame').value,cut=visualCutoff(),left=plotLeft(),right=plotRight(w);
 const inside=x=>Number.isFinite(x)&&x>=left-15&&x<=right+15;
 const px=(x)=>Math.max(left,Math.min(right,x)),Y=scale.y;
 const line=(x1,y1,x2,y2,c,dash=[],width=1.3)=>{if(![x1,y1,x2,y2].every(Number.isFinite))return;ctx.strokeStyle=c;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();ctx.setLineDash([])};
 const label=(x,y,s,c)=>{if(!inside(x)||y<8||y>h-20)return;ctx.font='11px system-ui';ctx.fillStyle=c;ctx.fillText(s,Math.min(right-95,Math.max(left+2,x+4)),Math.max(12,y-4));};
 const dot=(x,y,c,event)=>{if(!inside(x)||y<0||y>h-18)return;ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,3.5,0,Math.PI*2);ctx.fill();if(event)visual.hits.push({x,y,event})};
 function renderTrade(t,events,compare=null){
  const entry=events.find(e=>e.kind==='Order Filled'&&e.trade_id===t.id);if(!entry)return;
  const exit=events.find(e=>e.kind==='Position Closed'&&e.trade_id===t.id);const latest=exit?.time||cut;if(!latest)return;
  const start=visualX(entry.time),end=visualX(latest);if(start===null||end===null||Math.max(start,end)<left||Math.min(start,end)>right)return;
  const a=px(start),b=px(Math.max(start+Math.min(3,scale.dx*.35),end));const stop=entry.stop,price=entry.price,initial=entry.initial_target;
  const color=compare|| (t.side===1?'#2169dd':'#d94a5d');
  ctx.save();ctx.globalAlpha=compare?.06:.11;ctx.fillStyle='#e25d69';ctx.fillRect(a,Math.min(Y(price),Y(stop)),b-a,Math.abs(Y(price)-Y(stop)));ctx.restore();
  line(a,Y(stop),b,Y(stop),'#d65a61',[5,3]);line(a,Y(price),b,Y(price),color);label(a,Y(price),(entry.side===1?'BUY ':'SELL ')+visualFmt(entry.qty)+' · '+visualFmt(price)+' · '+visualClock(entry.time),color);
  label(a,Y(stop),'SL '+visualFmt(stop)+' · IR $'+visualFmt(entry.initial_risk_usd),'#c75456');
  const updates=events.filter(e=>e.kind==='Target Updated'&&e.trade_id===t.id);let target=initial,prev=start;
  for(const u of [...updates,{time:latest,new_tp:null}]){const next=visualX(u.time);if(next===null)continue;const l=px(prev),r=px(next);if(r>=l){ctx.save();ctx.globalAlpha=compare?.04:.10;ctx.fillStyle='#22a883';ctx.fillRect(l,Math.min(Y(price),Y(target)),r-l,Math.abs(Y(price)-Y(target)));ctx.restore();line(l,Y(target),r,Y(target),compare?compare:'#149d78',compare?[3,3]:[],2);}
   if(u.new_tp!==null){line(px(next),Y(target),px(next),Y(u.new_tp),compare?compare:'#149d78',[2,2]);dot(next,Y(u.new_tp),compare?compare:'#149d78',u);label(next,Y(u.new_tp),'TP '+visualFmt(u.new_tp),compare?compare:'#149d78');target=u.new_tp;prev=next;}}
  label(a,Y(initial),'Initial TP '+visualFmt(initial),'#149d78');
  if(!compare){for(const e of events.filter(e=>e.kind==='New Actual Risk'&&e.trade_id===t.id)){const x=visualX(e.time);if(x===null)continue;dot(x,Y(e.price),'#d78423',e);line(x,Y(price),x,Y(e.price),'#d78423',[2,3]);label(x,Y(e.price),'AR '+visualFmt(e.actual_risk_ticks)+'t · $'+visualFmt(e.actual_risk_usd),'#b77920')}}
  if(exit){line(start,Y(price),end,Y(exit.price),exit.net>=0?'#1a9f7b':'#d65461',[4,4]);dot(end,Y(exit.price),compare?compare:exit.net>=0?'#1a9f7b':'#d65461',exit);label(end,Y(exit.price),(compare?'Compare ':'')+exit.reason+' · $'+visualFmt(exit.net)+' · '+visualFmt(exit.initial_r)+'R',compare?compare:exit.net>=0?'#168b6d':'#c44d5d');}
 }
 ctx.save();ctx.beginPath();ctx.rect(left,0,right-left,h-18);ctx.clip();
 const firstIndex=Math.max(-past.length,scale.indexAt(left)-2),lastIndex=Math.min(state.index+(visualHistoryActive()?visualFuture.length:0),scale.indexAt(right)+2),firstBar=scale.barAt(firstIndex),lastBar=scale.barAt(lastIndex),firstDate=firstBar?.date||$('date').value,lastDate=lastBar?.date||$('date').value;
 const knownDates=visual.days.filter(d=>d>=firstDate&&d<=lastDate);
 // Never paint other sessions in replay (including manual comparison); only revealed day events.
 for(const date of knownDates){if(cut&&date!==$('date').value)continue;const d=visual.run.visual.days[date];if(!d)continue;const ev=visualEventsUntil(d,cut);
  let prior=null;for(const [stamp,value] of d.ema){const ready=visualStamp(stamp)+visual.run.params.frame-1;if(cut&&ready>visualStamp(cut))continue;const x=visualX(stamp);if(x===null)continue;if(prior&&(inside(x)||inside(prior[0])))line(prior[0],prior[1],x,Y(value),'#526bc8',[],1.5);prior=[x,Y(value)];}
  const byTrade=new Map();for(const e of ev)if(e.trade_id!=null){if(!byTrade.has(e.trade_id))byTrade.set(e.trade_id,[]);byTrade.get(e.trade_id).push(e)}
  for(const t of visual.byDay.get(date)||[])renderTrade(t,byTrade.get(t.id)||[]);
  let pending=null;const pendingLine=(orderEvent,endTime)=>{if(!orderEvent)return;const a=visualX(orderEvent.time)??visualX(orderEvent.available),b=visualX(endTime);if(a===null||b===null||Math.max(a,b)<left||Math.min(a,b)>right)return;const price=orderEvent.order.level;line(px(a),Y(price),px(Math.max(a+2,b)),Y(price),'#5482ca',[5,4]);label(px(a),Y(price),'Pending '+(orderEvent.order.side===1?'BUY':'SELL')+' '+visualFmt(price),'#5482ca');};
  for(const e of ev){if(e.kind==='Order Placed'){pending=e;}else if(pending&&['Order Filled','Order Cancelled','Order Rejected'].includes(e.kind)){pendingLine(pending,e.time);pending=null;}}
  if(pending)pendingLine(pending,cut||ev.at(-1)?.time||pending.time);
  for(const e of ev){if(!['Setup Armed','EMA Touch','Signal Detected','Order Placed','Order Cancelled','Order Rejected','Signal Rejected','Setup Reset'].includes(e.kind))continue;if(!visual.debug&&['Signal Rejected','Setup Reset'].includes(e.kind))continue;const x=visualX(e.bar_time||e.available||e.time);if(!inside(x)||!Number.isFinite(e.price??e.order?.level))continue;const v=e.kind==='EMA Touch'&&Number.isFinite(e.ema)?e.ema:e.price??e.order.level,color=e.kind==='Signal Detected'?'#c49a31':e.kind==='EMA Touch'?'#9756cc':e.kind==='Signal Rejected'?'#c65a60':'#7a8699';dot(x,Y(v),color,e);if(scale.dx>=5||e.kind==='Signal Detected'&&e.order?.signal===visual.selected?.signal)label(x,Y(v),e.kind==='Signal Detected'?e.order?.signal_type+' Signal':e.kind==='Setup Armed'?'Armed '+e.bars_away:e.kind,color);
   if(e.kind==='Setup Armed'&&e.away_start){const z=visualX(e.away_start);if(z!==null){line(px(z),20,px(x),20,'#9b8d6e',[4,3]);label(px(z),20,e.bars_away+' bars away','#9b8d6e')}}
   if(e.kind==='Signal Detected'&&e.pivot){const z=visualX(e.pivot);if(z!==null){line(px(z),32,px(x),32,'#c49a31',[3,3]);label(px(z),32,'Pullback','#c49a31');for(const [v,txt] of [[e.pullback_high,'PB High'],[e.pullback_low,'PB Low']])if(Number.isFinite(v)){line(px(z),Y(v),px(x),Y(v),'#b99b53',[2,4]);label(px(z),Y(v),txt,'#a88a45');}}}
  }
 }
 if(visual.mode==='inspect')for(const m of visual.compareMatches){const t=m.trade;if(t)renderTrade(t,m.run.visual.days[t.date]?.events||[],m.color)}
 ctx.restore();
 if(cursor){const hit=visual.hits.find(p=>Math.hypot(p.x-cursor.x,p.y-cursor.y)<11);const box=$('visualHover');box.hidden=!hit;if(hit){const e=hit.event;box.textContent=e.kind+' · '+visualDisplay(e.time)+(e.old_tp!=null?' · '+visualFmt(e.old_tp)+' → '+visualFmt(e.new_tp):'')+(e.actual_risk_ticks!=null?' · AR '+visualFmt(e.actual_risk_ticks)+' ticks / $'+visualFmt(e.actual_risk_usd)+' · IR $'+visualFmt(e.initial_risk_usd)+' · '+visualFmt((e.actual_ratio||0)*100)+'%':'')+(e.kind==='Target Updated'?' · Active '+visualDisplay(e.time):'')+(e.reason?' · '+e.reason:'');box.style.left=Math.max(3,Math.min(w-250,cursor.x+10))+'px';box.style.top=Math.max(3,Math.min(h-60,cursor.y+10))+'px';}}else $('visualHover').hidden=true;
}
