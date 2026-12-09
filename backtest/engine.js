'use strict';
function parseES(text) {
  const days = {};
  let previous = '', key, lastDate, tomorrow;
  let duplicates = 0, skipped = 0;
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
    if (stamp===previous) { day.pop(); duplicates++; }
    day.push([minute>=1080 ? minute-1440 : minute,o,h,l,c,v]);
    previous=stamp;
  }
  if (!key) throw Error('ცარიელი ფაილი');
  return {days,duplicates,skipped};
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
function closeTrade(state,price,time,reason,quantity=state.position?.qty){
 const p=state.position;if(!p)return;
 const qty=Math.min(p.qty,quantity);if(!Number.isInteger(qty)||qty<1)return;
 excursion(p,price);
 const net=signedPnl(p,price,qty),initialRisk=Number.isFinite(p.initialRiskPerContract)?p.initialRiskPerContract*qty:null;
 state.trades.push({...p,qty,price,time,reason,net,initialRisk,actualRisk:Number.isFinite(p.maePoints)?p.maePoints*qty*valuePerPoint(p.symbol):null,realizedR:initialRisk>0?net/initialRisk:null});
 if(qty===p.qty)state.position=null;
 else {p.qty-=qty;if(p.tp1Qty>=p.qty){p.tp2=null;p.tp1Qty=0;}}
}
function executeMarket(state,order,price,time){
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
 const closed=Math.min(p.qty,order.qty);closeTrade(state,price,time,'Market',closed);
 if(order.qty>closed)executeMarket(state,{...order,qty:order.qty-closed},price,time);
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
 if(state.order){state.orderHistory?.push({...state.order,status:'Cancelled',eventTime:time,reason});state.order=null;}
 state.guardLocked=reason;return true;
}
function processMinute(state,[time,open,high,low,close]){
 let enteredOnLimit=false,intraminute=false;const order=state.order;
 if(order){const fill=pendingFill(order,open,high,low);if(fill){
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
 if(Number.isFinite(close)){excursion(p,close);updateProtection(p,close)}
}
if (typeof WorkerGlobalScope!=='undefined' && self instanceof WorkerGlobalScope) {
  let days;
  self.onmessage=async ({data})=>{
    try {
      if (typeof data==='string') return self.postMessage({date:data,rows:days[data]});
      if (data.history) {
        const dates=Object.keys(days);
        const end=dates.indexOf(data.before);
        const from=Math.max(0,end-12);
        const history=[];
        for(const date of dates.slice(from,end)){
          const rows=data.session==='ETH'?days[date]:days[date].filter(([m])=>m>=570&&m<960);
          for(const {t,o,h,l,c,v} of barsFor(rows,data.frame))history.push({date,t,o,h,l,c,v});
        }
        return self.postMessage({history,before:from?dates[from]:null,version:data.version});
      }
      if(!data.dataset)throw Error('Unknown history request');
      const bytes=data.raw?await data.raw.arrayBuffer():await new Response(data.compressed.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
      if(sha!==data.expectedSha)throw Error('ისტორიული მონაცემების SHA-256 არ ემთხვევა');
      const parsed=parseES(new TextDecoder().decode(bytes));
      days=parsed.days;
      const dates=Object.keys(days);
      self.postMessage({attempt:data.attempt,dates,rthDates:dates.filter(d=>days[d].some(r=>r[0]>=570&&r[0]<960)),duplicates:parsed.duplicates});
    }
    catch(error) { self.postMessage({error:error.message,attempt:data?.attempt}); }
  };
}