'use strict';
function parseES(text) {
  const days = {};
  let previous = '', key, lastDate, tomorrow;
  let duplicates = 0, skipped = 0; const duplicateDates=new Set();
  const lines = text.trim().split('\n');
  if (!lines.shift().trim().startsWith('datetime_et,open,high,low,close,volume')) throw Error('საჭიროა datetime_et,open,high,low,close,volume');
  for (const line of lines) {
    const [stamp,...values] = line.split(',');
    const date = stamp.slice(0,10);
    const minute = Number(stamp.slice(11,13))*60 + Number(stamp.slice(14,16));
    const [o,h,l,c,v] = values.map(Number);
    if (!/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(stamp) || stamp < previous ||
        ![o,h,l,c,v].every(Number.isFinite) || l>Math.min(o,c) || h<Math.max(o,c) || l<=0 || minute>=1440) {
      throw Error('შეამოწმე CSV · '+stamp);
    }
    if (minute>=1020 && minute<1080) { skipped++; continue; }
    if (lastDate!==date) {
      lastDate=date;
      tomorrow=new Date(Date.parse(date)+86400000).toISOString().slice(0,10);
    }
    key=minute>=1080 ? tomorrow : date;
    const day=days[key] ||= [];
    if (stamp===previous) { day.pop(); duplicates++; duplicateDates.add(key); }
    day.push([minute>=1080 ? minute-1440 : minute,o,h,l,c,v]);
    previous=stamp;
  }
  if (!key) throw Error('ცარიელი ფაილი');
  return {days,duplicates,skipped,duplicateDates:[...duplicateDates]};
}
function barsFor(rows,frame) {
  const bars=[];
  for (const row of rows) {
    const [m,o,h,l,c,v]=row;
    const t=Math.floor(m/frame)*frame;
    let b=bars.at(-1);
    if (!b || b.t!==t) {
      b={t,o,h,l,c,v:0,rows:[]};
      bars.push(b);
    }
    b.h=Math.max(b.h,h);
    b.l=Math.min(b.l,l);
    b.c=c;
    b.v+=v;
    b.rows.push(row);
  }
  return bars;
}
function replayCursor(bars, minute){
  if(!bars.length)return {index:0,minute:0};
  let result={index:0,minute:0};
  for(let i=0;i<bars.length;i++)for(let j=0;j<bars[i].rows.length;j++){
    if(bars[i].rows[j][0]>minute)return result;
    result={index:i,minute:j};
  }
  return result;
}
function barStamp(date,minute){return Date.parse(date)/60000+minute}
function valuePerPoint(symbol){return symbol==='MES'?5:50}
function signedPnl(p,price,qty=p.qty){return (price-p.entry)*p.side*qty*valuePerPoint(p.symbol)-(p.fee||0)*qty}
function estimatedRisk(p,stop=p.stop,qty=p.qty){if(!Number.isFinite(stop))return null;return Math.max(0,-signedPnl(p,adversePrice(stop,-p.side,p.slippage),qty))}
function riskQuantity(budget,points,symbol,fee,slippage,cap){const unit=points*valuePerPoint(symbol)+fee+slippage*.25*valuePerPoint(symbol);return budget>0&&unit>0?Math.max(0,Math.min(cap,Math.floor(budget/unit+1e-10))):0}
function newPosition(order,price,time){
 const p={...order,start:time,entry:price,stop:Number.isFinite(order.risk)?price-order.side*order.risk:null,target:Number.isFinite(order.reward)?price+order.side*order.reward:null,maePoints:0,mfePoints:0};
 p.initialRiskPerContract=estimatedRisk(p,p.stop,1);p.tp2=order.tp2Points>0&&order.tp1Qty>0&&order.tp1Qty<order.qty?price+order.side*order.tp2Points:null;
 return p;
}
function excursion(p,price){const n=(price-p.entry)*p.side;p.maePoints=Math.max(p.maePoints||0,-n);p.mfePoints=Math.max(p.mfePoints||0,n)}

function pendingOrders(state){return [state.order,...(state.extraOrders||[])].filter(Boolean)}
function setPendingOrders(state,orders){state.order=orders[0]||null;state.extraOrders=orders.slice(1)}
function removePending(state,order){setPendingOrders(state,pendingOrders(state).filter(o=>o!==order))}
function cancelPendingWhere(state,time,reason,predicate=()=>true,status='Cancelled'){
 const orders=pendingOrders(state);
 for(const o of orders)if(predicate(o))state.orderHistory?.push({...o,status,eventTime:time,reason});
 setPendingOrders(state,orders.filter(o=>!predicate(o)));
}
function managedPending(o){return o.reduceOnly||o.addOnly||o.reverseStop}
function processMultiMinute(state,[time,open,high,low,close]){
 const path=state.position?.side===-1?[open,high,low,close]:[open,low,high,close];
 const blocked=new Set();let targetBlocked=null;
 function candidates(from,to){
  const items=[];
  function add(kind,level,above,order=null,priority=2){
   if(!Number.isFinite(level))return;
   if(above?from>=level:from<=level)items.push({kind,at:from,order,priority});
   else if(above?to>=level:to<=level)items.push({kind,at:level,order,priority});
  }
  const p=state.position;
  if(p){add('sl',p.stop,p.side===-1,null,0);if(targetBlocked!==p)add('tp',p.target,p.side===1,null,1);}
  for(const o of pendingOrders(state)){
   if(blocked.has(o))continue;
   if(managedPending(o)&&(!p||p.symbol!==o.symbol||(o.addOnly?p.side!==o.side:p.side===o.side))){items.push({kind:'cancel',at:from,order:o,priority:0});continue;}
   if(o.kind==='Stop-Limit'&&!o.triggered)add('trigger',o.level,o.side===1,o);
   else if(o.kind==='Stop')add('stop',o.level,o.side===1,o);
   else add('limit',o.kind==='Stop-Limit'?o.limit:o.level,o.side===-1,o);
  }
  return items.sort((a,b)=>Math.abs(a.at-from)-Math.abs(b.at-from)||a.priority-b.priority);
 }
 function event(ev,atOpen){
  const {kind,at,order:o}=ev,p=state.position;
  if(p){excursion(p,at);p.excursionApprox=true;}
  if(kind==='sl'){closeTrade(state,adversePrice(at,-p.side,p.slippage),time,'SL');return}
  if(kind==='tp'){
   const partial=Number.isFinite(p.tp2)&&p.tp1Qty>0&&p.tp1Qty<p.qty,next=p.tp2;
   closeTrade(state,at,time,'TP',partial?p.tp1Qty:p.qty);
   if(partial&&state.position){state.position.target=next;state.position.tp2=null;state.position.tp1Qty=0;}return;
  }
  if(kind==='trigger'){o.triggered=true;if(!atOpen)blocked.add(o);return}
  removePending(state,o);
  function cancel(reason){state.orderHistory?.push({...o,status:'Cancelled',eventTime:time,reason})}
  if(kind==='cancel'){cancel('No matching position');return}
  if(p&&p.symbol!==o.symbol){cancel('Instrument mismatch');return}
  if(managedPending(o)&&(!p||(o.addOnly?p.side!==o.side:p.side===o.side))){cancel('No matching position');return}
  const fill=kind==='stop'?adversePrice(at,o.side,o.slippage):at;
  const qty=o.reduceOnly?Math.min(o.qty,p.qty):o.qty;
  if(Math.abs((p?p.qty*p.side:0)+qty*o.side)>(o.maxQty??Infinity)){cancel('Maximum contracts exceeded at fill');return}
  if(o.reduceOnly)closeTrade(state,fill,time,kind==='stop'?'Stop exit':'Limit exit',qty);
  else executeMarket(state,{...o,qty},fill,time,kind==='stop'?'Stop':'Limit');
  if(state.position){state.position.excursionApprox=true;if(kind==='limit'&&!atOpen&&state.position!==p)targetBlocked=state.position}
  state.orderHistory?.push({...o,qty,requestedQty:o.qty,status:'Filled',fill,eventTime:time});
 }
 let from=open;
 // Deterministic assumed intraminute path, not observed tick order.
 for(let i=0;i<path.length;i++){
  const to=path[i];let guard=pendingOrders(state).length*4+16;
  while(guard-->0){const ev=candidates(from,to)[0];if(!ev)break;from=ev.at;event(ev,i===0);}
  if(state.position)excursion(state.position,to);from=to;
 }
 if(state.position&&Number.isFinite(close)){excursion(state.position,close);updateProtection(state.position,close)}
}

function cancelReduction(state,time,reason){cancelPendingWhere(state,time,reason,managedPending)}
function fillReduction(state,order,fill,time){
 const p=state.position;
 if(!p||p.side===order.side||p.symbol!==order.symbol){cancelReduction(state,time,'No matching position');return;}
 const qty=Math.min(p.qty,order.qty);
 state.order=null;
 closeTrade(state,fill.entry,time,order.kind==='Stop'?'Stop exit':'Limit exit',qty);
 state.orderHistory?.push({...order,qty,requestedQty:order.qty,status:'Filled',fill:fill.entry,eventTime:time});
}
function fillAddition(state,order,fill,time){
 const p=state.position;
 if(!p||p.side!==order.side||p.symbol!==order.symbol){cancelReduction(state,time,'No matching position');return;}
 state.order=null;
 executeMarket(state,order,fill.entry,time);
 state.position.excursionApprox=true;
 state.orderHistory?.push({...order,status:'Filled',fill:fill.entry,eventTime:time});
}
function closeTrade(state,price,time,reason,quantity=state.position?.qty){
 const p=state.position;if(!p)return;
 const qty=Math.min(p.qty,quantity);if(!Number.isInteger(qty)||qty<1)return;
 excursion(p,price);
 const net=signedPnl(p,price,qty),initialRisk=Number.isFinite(p.initialRiskPerContract)?p.initialRiskPerContract*qty:null;
 state.trades.push({...p,qty,price,time,reason,net,initialRisk,actualRisk:Number.isFinite(p.maePoints)?p.maePoints*qty*valuePerPoint(p.symbol):null,realizedR:initialRisk>0?net/initialRisk:null});
 if(qty===p.qty){state.position=null;cancelReduction(state,time,'Position closed');}
 else {p.qty-=qty;if(p.tp1Qty>=p.qty){p.tp2=null;p.tp1Qty=0;}}
}
function executeMarket(state,order,price,time,reason='Market'){
 const p=state.position;
 if(!p){state.position=newPosition(order,price,time);return}
 if(p.symbol!==order.symbol)throw Error('Instrument mismatch');
 if(p.side===order.side){
  const old=p.qty,total=old+order.qty,prior=p.initialRiskPerContract,add=estimatedRisk({...order,entry:price,stop:p.stop},p.stop,1);
  p.entry=(p.entry*old+price*order.qty)/total;p.fee=(p.fee*old+order.fee*order.qty)/total;
  p.initialRiskPerContract=Number.isFinite(prior)&&Number.isFinite(add)?(prior*old+add*order.qty)/total:null;
  // Excursion across changing average entries cannot be reconstructed exactly from aggregate OHLC.
  p.excursionApprox=true;p.qty=total;return;
 }
 const closed=Math.min(p.qty,order.qty);closeTrade(state,price,time,reason,closed);
 if(order.qty>closed)executeMarket(state,{...order,qty:order.qty-closed},price,time,reason);
}
function updateProtection(p,close){
 if(!Number.isFinite(close))return;
 const favorable=(close-p.entry)*p.side,sign=p.side;
 const protective=n=>{n=sign===1?Math.floor(n*4)/4:Math.ceil(n*4)/4;if((close-n)*sign>0&&(!Number.isFinite(p.stop)||(n-p.stop)*sign>0))p.stop=n};
 if(p.autoBE>0&&favorable>=p.autoBE)protective(sign===1?Math.ceil(p.entry*4)/4:Math.floor(p.entry*4)/4);
 if(p.trailing>0&&favorable>=p.trailing)protective(close-sign*p.trailing);
}
function tradeStats(trades,capital=0){
 let net=0,wins=0,losses=0,grossWin=0,grossLoss=0,peak=capital,dd=0;const equity=[capital];
 for(const t of trades){net+=t.net;if(t.net>0){wins++;grossWin+=t.net}else if(t.net<0){losses++;grossLoss-=t.net}const n=capital+net;peak=Math.max(peak,n);dd=Math.max(dd,peak-n);equity.push(n)}
 return {net,wins,losses,count:trades.length,winRate:trades.length?wins/trades.length:0,profitFactor:grossLoss?grossWin/grossLoss:grossWin?Infinity:null,expectancy:trades.length?net/trades.length:0,avgWin:wins?grossWin/wins:0,avgLoss:losses?grossLoss/losses:0,drawdown:dd,equity}
}
function adversePrice(price,side,ticks=0){return Math.round(price*4+side*Math.max(0,Math.floor(ticks||0)))/4}
function pendingFill(order,open,high,low){
 const side=order.side,stop=order.level,limit=order.kind==='Stop-Limit'?order.limit:order.level;
 const gap=side===1?open>=stop:open<=stop,touch=side===1?high>=stop:low<=stop;
 if(order.kind==='Stop-Limit'&&!order.triggered){
  if(!gap&&!touch)return null;
  order.triggered=true;
  if(!gap)return null;
 }
 if(order.kind==='Stop')return gap||touch?{entry:adversePrice(gap?open:stop,side,order.slippage),limit:false,gap}:null;
 if(order.kind==='Market')return {entry:adversePrice(open,side,order.slippage),limit:false,gap:true};
 const lg=side===1?open<=limit:open>=limit,lt=side===1?low<=limit:high>=limit;
 return lg||lt?{entry:lg?open:limit,limit:true,gap:lg}:null;
}
function indicatorValues(bars,kind,period,sessionDate){
 const result=[];let ema,sum=0,volume=0,pv=0,date=null,prev,atr;const window=[];
 for(const b of bars){
  let value=null;
  if(kind==='EMA'){ema=ema==null?b.c:ema+(b.c-ema)*2/(period+1);value=ema}
  else if(kind==='SMA'){window.push(b.c);sum+=b.c;if(window.length>period)sum-=window.shift();if(window.length===period)value=sum/period}
  else if(kind==='VWAP'){const day=b.date||sessionDate;if(day!==date){date=day;pv=volume=0}pv+=(b.h+b.l+b.c)/3*b.v;volume+=b.v;value=volume?pv/volume:null}
  else if(kind==='ATR'){const tr=prev==null?b.h-b.l:Math.max(b.h-b.l,Math.abs(b.h-prev),Math.abs(b.l-prev));if(atr==null){window.push(tr);sum+=tr;if(window.length===period)atr=sum/period}else atr=(atr*(period-1)+tr)/period;value=atr??null;prev=b.c}
  else if(kind==='Volume')value=b.v;
  result.push(value);
 }return result;
}
function sessionGuard(state,price,time){
 if(state.guardLocked)return true;
 const limits=state.limits||{},net=state.trades.reduce((s,t)=>s+t.net,0),pos=state.position;
 const equityPnL=net+(pos?signedPnl(pos,price):0);
 const reason=limits.loss>0&&equityPnL<=-limits.loss?'Daily loss limit':limits.profit>0&&equityPnL>=limits.profit?'Daily profit target':null;
 if(!reason)return false;
 if(pos)closeTrade(state,adversePrice(price,-pos.side,pos.slippage),time,reason);
 cancelPendingWhere(state,time,reason);
 state.guardLocked=reason;return true;
}
function processMinute(state,[time,open,high,low,close]){
 if(state.extraOrders?.length||state.order?.queuedOrder||state.order?.netOrder||state.order?.reverseStop)return processMultiMinute(state,[time,open,high,low,close]);
 let enteredOnLimit=false,intraminute=false,deferredReduction=null,deferredAddition=null;const order=state.order;
 if(order?.reduceOnly){
  const p=state.position;
  if(!p||p.side===order.side||p.symbol!==order.symbol)cancelReduction(state,time,'No matching position');
  else{
   const fill=pendingFill(order,open,high,low),long=p.side===1;
   const stopHit=Number.isFinite(p.stop)&&(long?low<=p.stop:high>=p.stop);
   const stopGap=Number.isFinite(p.stop)&&(long?open<=p.stop:open>=p.stop);
   const targetFirst=Number.isFinite(p.target)&&(long?p.target<order.level&&high>=p.target:p.target>order.level&&low<=p.target);
   if(fill&&order.kind==='Stop'){
    // Stops on the same side of price: the nearer trigger is crossed first.
    const protectiveFirst=stopHit&&(long?p.stop>=order.level:p.stop<=order.level);
    if(!protectiveFirst&&!stopGap){fillReduction(state,order,fill,time);if(state.position&&!fill.gap){state.position.excursionApprox=true;intraminute=true;}}
    else deferredReduction={order,fill};
   }else if(fill){
    // Known open fills first unless the protective stop also gaps; otherwise use conservative stop priority.
    if(fill.gap&&!stopGap&&!(targetFirst&&(long?open>=p.target:open<=p.target)))fillReduction(state,order,fill,time);
    else if(!stopHit&&!targetFirst){fillReduction(state,order,fill,time);if(state.position){state.position.excursionApprox=true;intraminute=true;open=fill.entry;}}
    else deferredReduction={order,fill};
   }
  }
 }else if(order?.addOnly){
  const p=state.position;
  if(!p||p.side!==order.side||p.symbol!==order.symbol)cancelReduction(state,time,'No matching position');
  else{
   const fill=pendingFill(order,open,high,low),long=p.side===1;
   const stopHit=Number.isFinite(p.stop)&&(long?low<=p.stop:high>=p.stop);
   const stopGap=Number.isFinite(p.stop)&&(long?open<=p.stop:open>=p.stop);
   const targetGap=Number.isFinite(p.target)&&(long?open>=p.target:open<=p.target);
   const targetFirst=Number.isFinite(p.target)&&(long?p.target<=order.level:p.target>=order.level)&&(long?high>=p.target:low<=p.target);
   if(fill){
    if(!stopGap&&!targetGap&&!targetFirst&&(fill.gap||!stopHit)){
     fillAddition(state,order,fill,time);if(!fill.gap){intraminute=true;open=fill.entry;}
    }else deferredAddition={order,fill};
   }
  }
 }else if(order){const fill=pendingFill(order,open,high,low);if(fill){
  state.position=newPosition(order,fill.entry,time);
  state.orderHistory?.push({...order,status:'Filled',fill:fill.entry,eventTime:time});state.order=null;
  enteredOnLimit=!fill.gap&&fill.limit;intraminute=!fill.gap;if(intraminute)open=fill.entry;
 }}
 let p=state.position;if(!p)return;
 const long=p.side===1,stop=Number.isFinite(p.stop),target=Number.isFinite(p.target);
 const hitStop=stop&&(long?low<=p.stop:high>=p.stop),gapStop=stop&&(long?open<=p.stop:open>=p.stop);
 const hitTarget=target&&(long?high>=p.target:low<=p.target),gapTarget=target&&(long?open>=p.target:open<=p.target);
 excursion(p,open);
 function take(price){const partial=Number.isFinite(p.tp2)&&p.tp1Qty>0&&p.tp1Qty<p.qty;
  const next=p.tp2;closeTrade(state,price,time,'TP',partial?p.tp1Qty:p.qty);
  if(state.position&&partial){p=state.position;p.target=next;p.tp2=null;p.tp1Qty=0;}
 }
 if(gapStop){closeTrade(state,adversePrice(open,-p.side,p.slippage),time,'SL');return}
 if(gapTarget&&!intraminute){take(open);if(!state.position)return;p=state.position;}
 // If both touch inside a minute, stop is first; do not claim unobserved favorable extremes.
 if(hitStop&&state.position){closeTrade(state,adversePrice(p.stop,-p.side,p.slippage),time,'SL');return}
 if(hitTarget&&!enteredOnLimit&&state.position&&!gapTarget){take(p.target);if(!state.position)return;p=state.position;}
 if(!intraminute){excursion(p,high);excursion(p,low)}else p.excursionApprox=true;
 if(deferredReduction&&state.order===deferredReduction.order&&state.position)fillReduction(state,deferredReduction.order,deferredReduction.fill,time);
 if(deferredAddition&&state.order===deferredAddition.order&&state.position)fillAddition(state,deferredAddition.order,deferredAddition.fill,time);
 if(state.position&&Number.isFinite(close)){excursion(state.position,close);updateProtection(state.position,close)}
}
function weekMonday(date){const t=Date.parse(date),d=new Date(t).getUTCDay();return new Date(t-((d+6)%7)*86400000).toISOString().slice(0,10)}
function priceRange(items,high=1,low=2){if(!items.length)return null;let hi=-Infinity,lo=Infinity;for(const x of items){hi=Math.max(hi,x[high]);lo=Math.min(lo,x[low])}return {high:hi,low:lo,range:hi-lo}}
function chartDayContext(d){return d?{rthEnd:d.rthEnd,priorRanges:d.priorRanges,prevHigh:d.prevHigh,prevLow:d.prevLow,prevClose:d.prevClose,week:d.week}:null}
function buildDayIndex(days,rthEnd=975){
 const expected=(rthEnd-570)/5;
 const out={};let prev=null,ema=null,warm=0;const priorRanges=[],weeks=new Map();
 for(const date of Object.keys(days).sort()){
  const rows=days[date].filter(r=>r[0]>=570&&r[0]<rthEnd);
  if(!rows.length)continue;
  const bars=barsFor(rows,5),seed=ema,ready=warm>=20;
  for(const b of bars){
   b.complete=b.rows.length===5&&b.rows.every((r,i)=>r[0]===b.t+i);
   if(b.complete){ema=ema===null?b.c:ema+(b.c-ema)*2/21;warm++;b.ema20=ema;b.emaReady=warm>=20;}
  }
  const full=bars.length===expected&&bars.every((b,i)=>b.complete&&b.t===570+i*5);
  const open=bars[0]?.t===570&&rows[0][0]===570?bars[0].o:null;
  const gap=prev&&prev.full&&open!==null?open-prev.close:null;
  const week=weekMonday(date),previousWeek=new Date(Date.parse(week)-7*86400000).toISOString().slice(0,10);
  out[date]={date,rthEnd,bars,seed,ready,full,open,gap,gapPct:gap!==null&&prev.close>0?100*gap/prev.close:null,priorRanges:priorRanges.slice(),prevHigh:prev?.full?prev.high:null,prevLow:prev?.full?prev.low:null,prevClose:prev?.full?prev.close:null,week:weeks.get(previousWeek)?{...weeks.get(previousWeek)}:null};
  prev={full,close:bars.at(-1).c,high:Math.max(...bars.map(b=>b.h)),low:Math.min(...bars.map(b=>b.l))};
  if(full){priorRanges.push(prev.high-prev.low);if(priorRanges.length>60)priorRanges.shift();const w=weeks.get(week);weeks.set(week,{high:Math.max(w?.high??-Infinity,prev.high),low:Math.min(w?.low??Infinity,prev.low),sessions:(w?.sessions||0)+1});}
 }
 return out;
}
function openingRangeStats(d,n=18,lookback=8){
 const b=d?.bars?.slice(0,n)||[],history=d?.priorRanges?.slice(-lookback)||[];
 if(b.length!==n||!b.every((x,i)=>x.complete&&x.t===570+i*5)||history.length!==lookback)return null;
 const high=Math.max(...b.map(x=>x.h)),low=Math.min(...b.map(x=>x.l)),range=high-low,adr=history.reduce((s,x)=>s+x,0)/lookback;
 return adr>0?{high,low,range,adr,ratio:100*range/adr}:null;
}
function matchDay(d,f){
 const b=d.bars;
 if(f.orEnabled){const x=openingRangeStats(d,f.orBars,f.adrDays);if(!x||x.ratio>f.orMax+1e-9)return false;}
 if(f.extreme&&f.extreme!=='any'){
  if(!d.full)return false;
  const hi=Math.max(...b.map(x=>x.h)),lo=Math.min(...b.map(x=>x.l));
  const highEarly=b.findIndex(x=>x.h===hi)<f.extremeWindow,lowEarly=b.findIndex(x=>x.l===lo)<f.extremeWindow;
  if(f.extreme==='high'&&!highEarly||f.extreme==='low'&&!lowEarly||f.extreme==='either'&&!highEarly&&!lowEarly)return false;
 }
 if(f.gapEnabled||f.gap&&f.gap!=='any'){
  if(!Number.isFinite(d.gap))return false;
  const minPct=f.minGapPct??0,maxPct=f.maxGapPct??null;
  if(minPct>0||maxPct!==null){if(!Number.isFinite(d.gapPct)||Math.abs(d.gapPct)+1e-9<minPct||maxPct!==null&&Math.abs(d.gapPct)>maxPct+1e-9)return false;}
  if((!f.gap||f.gap==='any')&&Math.abs(d.gap)<(f.minGap??0))return false;
  if(f.gap==='up'&&!(d.gap>0&&d.gap>=f.minGap))return false;
  if(f.gap==='down'&&!(d.gap<0&&-d.gap>=f.minGap))return false;
  if(f.gap==='aboveHigh'&&!(d.open>d.prevHigh&&d.open-d.prevHigh>=f.minGap))return false;
  if(f.gap==='belowLow'&&!(d.open<d.prevLow&&d.prevLow-d.open>=f.minGap))return false;
  if(f.gap==='inside'&&!(d.open>=d.prevLow&&d.open<=d.prevHigh&&Math.abs(d.gap)>=f.minGap))return false;
 }
 if(f.first!=='any'||f.direction!=='any'||f.minDirectional>0){
  const length=f.direction==='any'?1:f.window,opening=b.slice(0,length);
  if(opening.length!==length||!opening.every((x,i)=>x.complete&&x.t===570+5*i))return false;
  const dir=(x,s)=>s==='bull'?x.c>x.o:x.c<x.o;
  const strong=x=>x.h>x.l&&Math.abs(x.c-x.o)/(x.h-x.l)>f.body/100;
  if(f.first!=='any'&&!dir(opening[0],f.first))return false;
  if(f.direction!=='any'){
   const sides=f.direction==='either'?['bull','bear']:[f.direction];
   if(!sides.some(side=>{
    if(opening.filter(x=>dir(x,side)).length<f.minDirectional)return false;
    if(f.run===0)return true;
    for(let i=0;i<=opening.length-f.run;i++){const group=opening.slice(i,i+f.run);if(group.every(x=>dir(x,side))&&group.filter(strong).length>=f.strong)return true}
    return false;
   }))return false;
  }
 }
 if(f.emaSide!=='any'){
  let above=0,below=0,previous=null,found=false;
  for(const x of b){
   if(!x.complete||!x.emaReady||previous!==null&&x.t!==previous+5){above=below=0;if(f.emaFrom==='open')break}
   if(!x.complete||!x.emaReady){previous=null;continue}
   if(f.emaFrom==='open'&&previous===null&&x.t!==570)break;
   above=x.l>x.ema20?above+1:0;below=x.h<x.ema20?below+1:0;previous=x.t;
   const n=f.emaSide==='above'?above:f.emaSide==='below'?below:Math.max(above,below);
   if(n>=f.emaRun){found=true;break}
   if(f.emaFrom==='open'&&n===0)break;
  }
  if(!found)return false;
 }
 return true;
}
function liveSessionStudy(rows,cutoff,meta,seed,settings){
 const rthEnd=meta?.rthEnd??975,expected=(rthEnd-570)/5;
 const seen=rows.filter(r=>r[0]<=cutoff),rth=seen.filter(r=>r[0]>=570&&r[0]<rthEnd),overnight=cutoff>=570?priceRange(seen.filter(r=>r[0]>=-360&&r[0]<570),2,3):null;
 const current=priceRange(rth,2,3),open=rth[0]?.[0]===570?rth[0][1]:null;
 const hist=meta?.priorRanges?.slice(-settings.adrDays)||[],adr=hist.length===settings.adrDays?hist.reduce((s,n)=>s+n,0)/hist.length:null;
 const bars=barsFor(rth,5),complete=bars.filter(b=>b.rows.length===5&&b.rows.every((r,i)=>r[0]===b.t+i));
 let ema=seed,above=0,below=0,prev=null,bull=0,bear=0,strongBull=0,strongBear=0;
 for(const b of complete){
  if(b.c>b.o){bull++;if(b.h>b.l&&(b.c-b.o)/(b.h-b.l)>settings.strong/100)strongBull++}
  if(b.c<b.o){bear++;if(b.h>b.l&&(b.o-b.c)/(b.h-b.l)>settings.strong/100)strongBear++}
  if(prev!==null&&b.t!==prev+5){above=below=0}
  ema=ema==null?b.c:ema+(b.c-ema)*2/21;
  if(seed!=null){above=b.l>ema?above+1:0;below=b.h<ema?below+1:0;}
  prev=b.t;
 }
 const opening=bars.slice(0,settings.orBars),or=opening.length===settings.orBars&&opening.every((b,i)=>b.t===570+i*5&&b.rows.length===5&&b.rows.every((r,j)=>r[0]===b.t+j))?{high:Math.max(...opening.map(b=>b.h)),low:Math.min(...opening.map(b=>b.l))}:null;
 if(or)or.range=or.high-or.low;
 return {current,open,adr:adr>0?adr:null,overnight,or,complete:complete.length,bull,bear,strongBull,strongBear,above,below,emaReady:seed!=null,gap:open!=null&&Number.isFinite(meta?.prevClose)?open-meta.prevClose:null,gapPct:open!=null&&Number.isFinite(meta?.prevClose)&&meta.prevClose>0?100*(open-meta.prevClose)/meta.prevClose:null,expected,elapsed:cutoff>=570?Math.min(expected,Math.floor((Math.min(cutoff,rthEnd-1)-570)/5)+1):0};
}
function studyPriceLevels(meta,s,settings){
 const out=[],add=(id,label,price,color,minute)=>{if(settings.levels[id]&&Number.isFinite(price))out.push({label,price,color,minute})};
 add('pdh','PDH',meta?.prevHigh,'#8464b9',570);add('pdl','PDL',meta?.prevLow,'#8464b9',570);add('pdc','PDC',meta?.prevClose,'#8464b9',570);
 add('overnight','ONH',s.overnight?.high,'#64899b',570);add('overnight','ONL',s.overnight?.low,'#64899b',570);
 add('open','Open',s.open,'#728093',570);
 const o=s.or,t=570+settings.orBars*5;
 if(o){add('or','OR High',o.high,'#b68b35',t);add('or','OR Low',o.low,'#b68b35',t);add('mid','OR 50%',(o.high+o.low)/2,'#a18e60',t);
 for(const n of [1,2]){add('mm'+n,'MM '+n+'× ↑',o.high+n*o.range,'#168c78',t);add('mm'+n,'MM '+n+'× ↓',o.low-n*o.range,'#b35e68',t)}}
 if(s.adr&&s.current){add('adr','ADR ↑',s.current.low+s.adr,'#3887aa',570);add('adr','ADR ↓',s.current.high-s.adr,'#3887aa',570);}
 add('week','PWH',meta?.week?.high,'#6977ae',570);add('week','PWL',meta?.week?.low,'#6977ae',570);
 return out;
}
function studyBarInfo(b,previous,prior,ema,adr){
 const range=b.h-b.l,body=Math.abs(b.c-b.o),avg=prior.length===20?prior.reduce((s,x)=>s+x.h-x.l,0)/20:null;
 return {range,body,bodyPct:range>0?100*body/range:null,upper:b.h-Math.max(b.o,b.c),lower:Math.min(b.o,b.c)-b.l,overlap:previous&&range>0?100*Math.max(0,Math.min(b.h,previous.h)-Math.max(b.l,previous.l))/range:null,emaDistance:Number.isFinite(ema)?b.c-ema:null,adrPct:adr>0?100*range/adr:null,avgPct:avg>0?100*range/avg:null,direction:b.c>b.o?'Bull':b.c<b.o?'Bear':'Doji'};
}
if (typeof WorkerGlobalScope!=='undefined' && self instanceof WorkerGlobalScope) {
  let days,dayIndex,legacyDayIndex,researchEnv=null,researchSource=null;
  const indexFor=end=>end===960?(legacyDayIndex??=buildDayIndex(days,960)):dayIndex;
  const sendDay=(date,end)=>{const d=indexFor(end)[date];return self.postMessage({date,rows:days[date],emaSeed:d?.seed??null,chartContext:chartDayContext(d)});};
  self.onmessage=async ({data})=>{
    try {
      if(data.advancedResearch){
        if(!days)throw Error('History not loaded');
        if(!self.MarketResearch?.run)importScripts('research-engine.js?v=1','research-rules.js?v=1','research-outcomes.js?v=manual-1');
        const R=self.MarketResearch;
        if(data.action==='meta'){
          const filters=Object.values(R.registry).map(d=>{const p=Object.fromEntries(d.params.map(x=>[x.key,x.value]));const at=d.at(p);
          const availability=d.id==='breakout'?{level:true}:d.id==='timeRange'?{time:true}:d.id==='openingBreakout'?{openingBreakout:true}:d.at({...p,n:17})===17?{param:'n'}:{fixed:at};
          return {id:d.id,category:d.category,label:d.label,description:d.description,requirements:d.requirements,params:d.params,availability}});
          return self.postMessage({advancedResearch:true,id:data.id,meta:{filters,outcomes:R.outcomes,priceRefs:R.priceRefIds,source:researchSource}});
        }
        researchEnv??=R.build(days,researchSource);
        const result=data.action==='find'?R.findSessions(researchEnv,data.config):data.action==='run'?R.run(researchEnv,data.config):data.action==='impact'?R.impact(researchEnv,data.config):data.action==='sweep'?R.sweep(researchEnv,data.config,data.spec):data.action==='walk'?R.walkForward(researchEnv,data.config,data.spec):null;
        if(!result)throw Error('Unknown research action');
        return self.postMessage({advancedResearch:true,id:data.id,result});
      }
      if(typeof data==='string')return sendDay(data,975);
      if(data.day)return sendDay(data.day,data.rthEnd);
      if(data.researchStats){const d=indexFor(data.rthEnd)[data.date];return self.postMessage({researchStats:true,id:data.id,date:data.date,stats:openingRangeStats(d,data.orBars,data.adrDays),gap:d?.gap??null,gapPct:d?.gapPct??null,dayRange:d?.full?Math.max(...d.bars.map(b=>b.h))-Math.min(...d.bars.map(b=>b.l)):null});}
      if(data.screener){const matches=Object.values(dayIndex).filter(d=>matchDay(d,data.filters)).map(d=>d.date);return self.postMessage({screener:true,id:data.id,matches,total:Object.keys(dayIndex).length});}
      if(data.futureHistory){
        const endMinute=data.rthEnd===960?960:975,index=indexFor(endMinute);
        const dates=Object.keys(days),start=dates.indexOf(data.after)+1,finish=Math.min(dates.length,start+12),future=[];
        for(const date of dates.slice(start,finish)){
          const rows=days[date].filter(([m])=>m>=570&&m<endMinute);
          const indexed=data.frame===5?index[date]?.bars:null;
          for(const {t,o,h,l,c,v,ema20} of indexed||barsFor(rows,data.frame))future.push({date,t,o,h,l,c,v,ema20});
        }
        return self.postMessage({futureHistory:future,after:finish<dates.length?dates[finish-1]:null,version:data.version});
      }
      if (data.history) {
        const endMinute=data.rthEnd===960?960:975,index=indexFor(endMinute);
        const dates=Object.keys(days);
        const end=dates.indexOf(data.before);
        const from=Math.max(0,end-12);
        const history=[];
        for(const date of dates.slice(from,end)){
          const rows=data.session==='ETH'?days[date]:days[date].filter(([m])=>m>=570&&m<endMinute);
          const indexed=data.session==='RTH'&&data.frame===5?index[date]?.bars:null;
          for(const {t,o,h,l,c,v,ema20} of indexed||barsFor(rows,data.frame))history.push({date,t,o,h,l,c,v,ema20});
        }
        return self.postMessage({history,before:from?dates[from]:null,version:data.version});
      }
      if(!data.dataset)throw Error('Unknown history request');
      const bytes=data.raw?await data.raw.arrayBuffer():await new Response(data.compressed.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
      if(sha!==data.expectedSha)throw Error('ისტორიული მონაცემების SHA-256 არ ემთხვევა');
      const parsed=parseES(new TextDecoder().decode(bytes));
      days=parsed.days;legacyDayIndex=null;researchEnv=null;researchSource={sha,duplicateDates:parsed.duplicateDates,duplicates:parsed.duplicates,session:'09:30–16:15 America/New_York',instrument:'ES continuous; contract metadata unavailable'};dayIndex=buildDayIndex(days,975);
      const dates=Object.keys(days);
      self.postMessage({attempt:data.attempt,dates,rthDates:dates.filter(d=>days[d].some(r=>r[0]>=570&&r[0]<975)),duplicates:parsed.duplicates});
    }
    catch(error) { self.postMessage({error:error.message,attempt:data?.attempt,screener:data?.screener,researchStats:data?.researchStats,advancedResearch:data?.advancedResearch,id:data?.id}); }
  };
}