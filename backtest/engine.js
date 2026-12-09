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
function closeTrade(state,price,time,reason,quantity=state.position.qty) {
  const p=state.position;
  const qty=Math.min(p.qty,quantity);
  if(!Number.isInteger(qty)||qty<1)return;
  const net=(price-p.entry)*p.side*qty*(p.symbol==='MES'?5:50)-p.fee*qty;
  state.trades.push({...p,qty,price,time,reason,net});
  if(qty===p.qty)state.position=null;
  else p.qty-=qty;
}
function executeMarket(state,order,price,time){
  const p=state.position;
  if(!p){state.position={...order,start:time,entry:price,stop:price-order.side*order.risk,target:price+order.side*order.reward};return;}
  if(p.symbol!==order.symbol)throw Error('Instrument mismatch');
  if(p.side===order.side){
    const total=p.qty+order.qty;
    p.entry=(p.entry*p.qty+price*order.qty)/total;
    p.fee=(p.fee*p.qty+order.fee*order.qty)/total;
    p.qty=total;
    return;
  }
  const closed=Math.min(p.qty,order.qty);
  closeTrade(state,price,time,'Market',closed);
  if(order.qty>closed)executeMarket(state,{...order,qty:order.qty-closed},price,time);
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
function processMinute(state,[time,open,high,low]) {
  let enteredOnLimit=false;
  const order=state.order;
  if (order) {
    const fill=pendingFill(order,open,high,low);
    if(fill){
      const entry=fill.entry;
      state.position={...order,entry,start:time,stop:entry-order.side*order.risk,target:entry+order.side*order.reward};
      state.orderHistory?.push({...order,status:'Filled',fill:entry,eventTime:time});
      state.order=null;
      enteredOnLimit=!fill.gap&&fill.limit;
      if(!fill.gap)open=entry;
    }
  }
  const p=state.position;
  if (!p) return;
  const long=p.side===1;
  if (long ? open<=p.stop : open>=p.stop) closeTrade(state,adversePrice(open,-p.side,p.slippage),time,'SL');
  else if (long ? open>=p.target : open<=p.target) closeTrade(state,open,time,'TP');
  else if (long ? low<=p.stop : high>=p.stop) closeTrade(state,adversePrice(p.stop,-p.side,p.slippage),time,'SL');
  else if (!enteredOnLimit && (long ? high>=p.target : low<=p.target)) closeTrade(state,p.target,time,'TP');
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
      const parsed=parseES(await data.text());
      days=parsed.days;
      self.postMessage({dates:Object.keys(days),duplicates:parsed.duplicates});
    }
    catch(error) { self.postMessage({error:error.message}); }
  };
}