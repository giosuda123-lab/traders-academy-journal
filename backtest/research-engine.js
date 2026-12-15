/* Research engine, ES RTH 09:30–16:15 ET. Pure calculations; no network. */
(function(root){
'use strict';
const START=570,END=975,BARS=81,VERSION='1.0.0',F=Number.isFinite;
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const pct=(a,b)=>F(a)&&F(b)&&b>0?100*a/b:null;
const range=a=>a.length?{o:a[0].o,h:Math.max(...a.map(b=>b.h)),l:Math.min(...a.map(b=>b.l)),c:a.at(-1).c}:null;
const N=(key,label,value,min=1,max=81,step=1)=>({key,label,value,min,max,step,type:'number'});
const S=(key,label,value,options)=>({key,label,value,options:options.map(x=>Array.isArray(x)?x:[x,x]),type:'select'});
const registry={};
function add(id,category,label,description,params,at,calc){registry[id]={id,category,label,description,params,at,calc,requirements:'Complete 405-minute RTH; prior complete sessions where needed'}}
function metric(id,cat,label,desc,params,at,calc,defaultValue=50,defaultOp='gte'){
 add(id,cat,label,desc,[...params,S('op','შედარება',defaultOp,[['gte','≥'],['lte','≤'],['eq','='],['gt','>'],['lt','<']]),N('value','ზღვარი',defaultValue,-1000000,1000000,.01)],at,(c,p)=>{
 const x=calc(c,p);if(x===false)return false;if(!F(x))return null;return {gte:x>=p.value,lte:x<=p.value,eq:Math.abs(x-p.value)<1e-9,gt:x>p.value,lt:x<p.value}[p.op];
 });
}
const open=()=>0,full=()=>BARS,opening=p=>p.n;
const nBars=N('n','ბარები',12,1,80),nDays=N('n','სესიები',8,1,60);
function build(days,metadata={}){
 const duplicates=new Set(metadata.duplicateDates||[]),sessions=[],emaCache=new Map();
 for(const date of Object.keys(days).sort()){
  const allRows=days[date],rows=allRows.filter(r=>r[0]>=START&&r[0]<END);if(!rows.length)continue;
  const complete=rows.length===405&&!duplicates.has(date)&&rows.every((r,i)=>r[0]===START+i&&r.length>=6&&r.slice(1,6).every(F)&&r[3]>0&&r[3]<=Math.min(r[1],r[4])&&r[2]>=Math.max(r[1],r[4]));
  const bars=[];if(complete)for(let j=0;j<405;j+=5){const a=rows.slice(j,j+5);bars.push({t:a[0][0],o:a[0][1],h:Math.max(...a.map(r=>r[2])),l:Math.min(...a.map(r=>r[3])),c:a.at(-1)[4]})}
  const d={date,rows,allRows,bars,full:complete,i:sessions.length,cache:new Map()};
  if(complete){Object.assign(d,range(bars));d.size=d.h-d.l;d.body=pct(Math.abs(d.c-d.o),d.size);d.loc=pct(d.c-d.l,d.size);d.openLoc=pct(d.o-d.l,d.size);const sum=Math.abs(bars[0].c-d.o)+bars.slice(1).reduce((s,b,i)=>s+Math.abs(b.c-bars[i].c),0);d.eff=pct(Math.abs(d.c-d.o),sum)}
  sessions.push(d);
 }
 const prev=(d,k=1)=>sessions[d.i-k]?.full?sessions[d.i-k]:null;
 const prior=(d,k)=>{const a=sessions.slice(Math.max(0,d.i-k),d.i);return a.length===k&&a.every(x=>x.full)?a:null};
 const adr=(d,k)=>{const key='adr'+k;if(!d.cache.has(key)){const a=prior(d,k);d.cache.set(key,a?mean(a.map(x=>x.size)):null)}return d.cache.get(key)};
 const atr=(d,k)=>{const key='atr'+k;if(!d.cache.has(key)){const a=prior(d,k);d.cache.set(key,a&&prev(a[0])?mean(a.map(x=>Math.max(x.size,Math.abs(x.h-prev(x).c),Math.abs(x.l-prev(x).c)))):null)}return d.cache.get(key)};
 function ema(d,period){if(!emaCache.has(period)){let e=null,w=0;const map=new Map();for(const x of sessions){if(!x.full){e=null;w=0;continue}map.set(x.i,x.bars.map(b=>{e=e===null?b.c:e+(b.c-e)*2/(period+1);return ++w>=period?e:null}))}emaCache.set(period,map)}return emaCache.get(period).get(d.i)||[]}
 return {sessions,prev,prior,adr,atr,ema,metadata};
}
function ir(d,n){const k='ir'+n;if(!d.cache.has(k))d.cache.set(k,n<=d.bars.length?range(d.bars.slice(0,n)):null);return d.cache.get(k)}
function irStats(d,n,episodes=true){
 const k='irs'+n+episodes;if(d.cache.has(k))return d.cache.get(k);
 const a=ir(d,n),b=d.bars.slice(n);if(!a||a.h<=a.l||!b.length)return null;
 const size=a.h-a.l,inside=x=>x>=a.l&&x<=a.h,mid=(a.h+a.l)/2;
 let upper=0,lower=0,cross=0,run=0,maxRun=0,lastHigh=false,lastLow=false,lastSide=Math.sign(d.bars[n-1].c-mid),returns=[],breakout=-1;
 for(let i=0;i<b.length;i++){const x=b[i],hi=x.h>=a.h&&x.l<=a.h,lo=x.l<=a.l&&x.h>=a.l;
 if(hi&&(!episodes||!lastHigh))upper++;if(lo&&(!episodes||!lastLow))lower++;lastHigh=hi;lastLow=lo;
 const side=Math.sign(x.c-mid);if(side&&lastSide&&side!==lastSide)cross++;if(side)lastSide=side;
 if(!inside(x.c)){run++;maxRun=Math.max(maxRun,run);if(breakout<0)breakout=i}else{run=0;if(breakout>=0){returns.push(i-breakout);breakout=-1}}
 }
 const out={close:100*b.filter(x=>inside(x.c)).length/b.length,full:100*b.filter(x=>inside(x.h)&&inside(x.l)).length/b.length,
 overlap:mean(b.map(x=>x.h===x.l?(inside(x.h)?100:0):100*Math.max(0,Math.min(a.h,x.h)-Math.max(a.l,x.l))/(x.h-x.l))),
 upper:pct(Math.max(0,Math.max(...b.map(x=>x.h))-a.h),size),lower:pct(Math.max(0,a.l-Math.min(...b.map(x=>x.l))),size),endInside:inside(d.c)?1:0,touchHigh:upper,touchLow:lower,midCross:cross,outsideRun:maxRun,returnBars:returns.length?Math.min(...returns):null,dayRatio:pct(d.size,size)};
 d.cache.set(k,out);return out;
}
const gap=(c,d=c.d)=>c.rawGap&&c.prev(d)&&!c.excluded.has(d.date)?d.o-c.prev(d).c:null;
add('gap','Gap','Gap direction / structure','Unverified continuous ES gaps; requires explicit opt-in. Exclude known contract transition dates.',[S('mode','ტიპი','up',['up','down','none','aboveHigh','belowLow','upInside','downInside','aboveN','belowN','same','opposite','withPriorBody','againstPriorBody']),N('n','სესიები',2,2,60),N('tol','No gap tolerance (pts)',0,0,100,.25)],open,(c,p)=>{
 const d=c.d,a=c.prev(d),v=gap(c);if(v===null||!a)return null;const s=Math.sign(v),inside=d.o>=a.l&&d.o<=a.h;
 switch(p.mode){case'up':return v>0;case'down':return v<0;case'none':return Math.abs(v)<=p.tol;case'aboveHigh':return d.o>a.h;case'belowLow':return d.o<a.l;case'upInside':return v>0&&inside;case'downInside':return v<0&&inside;
 case'aboveN':case'belowN':{const h=c.prior(d,p.n);return h?p.mode==='aboveN'?d.o>Math.max(...h.map(x=>x.h)):d.o<Math.min(...h.map(x=>x.l)):null}
 case'same':case'opposite':{const h=c.prior(d,p.n-1);if(!h)return null;const values=[...h,d].map(x=>gap(c,x));if(values.some(x=>x===null))return null;const signs=values.map(Math.sign);return signs.every(Boolean)&&signs.slice(1).every((x,i)=>p.mode==='same'?x===signs[i]:x!==signs[i])}
 case'withPriorBody':case'againstPriorBody':return s!==0&&Math.sign(a.c-a.o)!==0&&(p.mode==='withPriorBody'?s===Math.sign(a.c-a.o):s!==Math.sign(a.c-a.o));default:return null}
});
metric('gapSize','Gap','Gap size','Signed or absolute gap, prior close denominator. ATR = simple mean prior true ranges.',[S('unit','ერთეული','points',['points','ticks','percent','prevRange%','ADR%','ATR×']),S('sign','მნიშვნელობა','absolute',['absolute','signed']),N('period','ADR / ATR period',8,1,60)],open,(c,p)=>{
 const x=gap(c);if(x===null)return null;const v=p.sign==='absolute'?Math.abs(x):x,a=c.prev(c.d);if(p.unit==='points')return v;if(p.unit==='ticks')return v/.25;if(p.unit==='percent')return pct(v,a.c);if(p.unit==='prevRange%')return pct(v,a.size);if(p.unit==='ADR%')return pct(v,c.adr(c.d,p.period));const den=c.prior(c.d,p.period)?.every(x=>!c.excluded.has(x.date))?c.atr(c.d,p.period):null;return den>0?v/den:null
},1);
metric('gapFill','Gap','Gap fill % by N bars','Maximum movement toward prior close, capped at 100%. Zero gap undefined.',[N('n','ბარები',12,1,81)],opening,(c,p)=>{const v=gap(c),a=ir(c.d,p.n);return v===null||v===0||!a?null:Math.min(100,pct(Math.max(0,v>0?c.d.o-a.l:a.h-c.d.o),Math.abs(v)))},100);
for(const [id,label] of Object.entries({close:'Close containment %',full:'Full candle containment %',overlap:'Mean candle overlap %',upper:'Upper excursion %',lower:'Lower excursion %',endInside:'Session close inside (1/0)',touchHigh:'IR high touches',touchLow:'IR low touches',midCross:'Midpoint close crosses',outsideRun:'Max consecutive outside closes',returnBars:'Fastest close breakout return (bars)',dayRatio:'Daily range / IR %'})){
 const lower=['upper','lower','outsideRun','returnBars','dayRatio'].includes(id);
 metric('ir_'+id,'Trading Range',label,'Bars after first N only, inclusive boundaries. Zero IR undefined. No return = missing for return metric.',[nBars,S('episodes','Touch count','episode',[['episode','continuous episode'],['each','each bar']])],full,(c,p)=>{const a=irStats(c.d,p.n,p.episodes==='episode');return !a?null:id==='returnBars'&&a[id]===null?false:a[id]},id==='endInside'?1:lower?25:80,id==='endInside'?'eq':lower?'lte':'gte');
}
metric('openingRange','Opening','Opening range size','First N completed 5m bars; ADR excludes current session.',[N('n','ბარები',18,1,81),S('unit','ერთეული','ADR%',['points','ADR%','prevRange%']),N('period','ADR sessions',8,1,60)],opening,(c,p)=>{const a=ir(c.d,p.n);return !a?null:p.unit==='points'?a.h-a.l:pct(a.h-a.l,p.unit==='ADR%'?c.adr(c.d,p.period):c.prev(c.d)?.size)},51,'lte');
const body=x=>pct(Math.abs(x.c-x.o),x.h-x.l),loc=x=>pct(x.c-x.l,x.h-x.l),dir=(x,s)=>s==='bull'?x.c>x.o:x.c<x.o;
const strength=[N('body','Body / range %',50,0,100,.1),N('location','Close toward end %',65,0,100,.1),N('upper','Max upper tail %',100,0,100,.1),N('lower','Max lower tail %',100,0,100,.1),N('minSize','Min size points',0,0,1000,.25)];
function strong(x,p,s){return dir(x,s)&&body(x)!==null&&body(x)>=p.body&&(s==='bull'?loc(x)>=p.location:loc(x)<=100-p.location)&&pct(x.h-Math.max(x.o,x.c),x.h-x.l)<=p.upper&&pct(Math.min(x.o,x.c)-x.l,x.h-x.l)<=p.lower&&x.h-x.l>=p.minSize}
function inside(x,y){return x.h<=y.h&&x.l>=y.l&&(x.h<y.h||x.l>y.l)}
function outside(x,y){return x.h>=y.h&&x.l<=y.l&&(x.h>y.h||x.l<y.l)}
function maxRun(a,fn){let n=0,m=0;for(const x of a){n=fn(x)?n+1:0;m=Math.max(m,n)}return m}
metric('openingCount','Opening','Opening bar count','First N bars; strong criteria editable. Inside/outside compare preceding bar in window.',[N('n','ბარები',5,1,81),S('mode','ტიპი','strongBear',['bull','bear','strongBull','strongBear','doji','inside','outside','overlap','microGapUp','microGapDown','closeNearHigh','closeNearLow','bullRun','bearRun']),...strength,N('doji','Doji max body %',10,0,100,.1)],opening,(c,p)=>{
 const b=c.d.bars.slice(0,p.n);if(p.mode==='bullRun'||p.mode==='bearRun')return maxRun(b,x=>dir(x,p.mode==='bullRun'?'bull':'bear'));
 return b.filter((x,i)=>{const y=b[i-1];switch(p.mode){case'bull':case'bear':return dir(x,p.mode);case'strongBull':case'strongBear':return strong(x,p,p.mode==='strongBull'?'bull':'bear');case'doji':return x.h===x.l||body(x)<=p.doji;case'inside':return !!y&&inside(x,y);case'outside':return !!y&&outside(x,y);case'overlap':return !!y&&x.h>=y.l&&x.l<=y.h;case'microGapUp':return i>=2&&x.l>b[i-2].h;case'microGapDown':return i>=2&&x.h<b[i-2].l;case'closeNearHigh':return loc(x)!==null&&loc(x)>=p.location;case'closeNearLow':return loc(x)!==null&&loc(x)<=100-p.location;default:return false}}).length;
},2);
const dayMetric={body:d=>d.body,closeLocation:d=>d.loc,openLocation:d=>d.openLoc,efficiency:d=>d.eff,bullBars:d=>100*d.bars.filter(x=>dir(x,'bull')).length/BARS,bearBars:d=>100*d.bars.filter(x=>dir(x,'bear')).length/BARS,upperTail:d=>pct(d.h-Math.max(d.o,d.c),d.size),lowerTail:d=>pct(Math.min(d.o,d.c)-d.l,d.size),range:d=>d.size};
metric('dayMetric','Trend','Daily structure metric','Efficiency % = |C−O| / sum absolute 5m close changes starting at O. Daily metrics known only at close.',[S('metric','მეტრიკა','body',Object.keys(dayMetric))],full,(c,p)=>dayMetric[p.metric](c.d));
add('dayType','Trend','Day type','Research labels, not official Brooks definitions. Trend uses editable body, close location and efficiency.',[S('mode','ტიპი','bull',['bull','bear','doji','bullTrend','bearTrend','inside','outside','narrow','wide','NR4','NR7','breakHigh','breakLow','failedHigh','failedLow','closeAboveHigh','closeBelowLow']),N('body','Body threshold %',60,0,100,.1),N('location','Close toward end %',75,0,100,.1),N('eff','Efficiency min %',35,0,100,.1),N('period','ADR period',8,1,60),N('rangePct','Range / ADR threshold %',75,0,1000,.1)],full,(c,p)=>{
 const d=c.d,a=c.prev(d);switch(p.mode){case'bull':return d.c>d.o;case'bear':return d.c<d.o;case'doji':return d.size===0||d.body<=p.body;
 case'bullTrend':case'bearTrend':return d.body===null||d.eff===null?null:dir(d,p.mode==='bullTrend'?'bull':'bear')&&d.body>=p.body&&d.eff>=p.eff&&(p.mode==='bullTrend'?d.loc>=p.location:d.loc<=100-p.location);
 case'narrow':case'wide':{const x=pct(d.size,c.adr(d,p.period));return x===null?null:p.mode==='narrow'?x<=p.rangePct:x>=p.rangePct}
 case'NR4':case'NR7':{const h=c.prior(d,p.mode==='NR4'?3:6);return h?h.every(x=>d.size<x.size):null}}
 if(!a)return null;return ({inside:inside(d,a),outside:outside(d,a),breakHigh:d.h>a.h,breakLow:d.l<a.l,failedHigh:d.h>a.h&&d.c<=a.h,failedLow:d.l<a.l&&d.c>=a.l,closeAboveHigh:d.c>a.h,closeBelowLow:d.c<a.l})[p.mode]??null;
});
add('sequence','Multi-Day','Consecutive prior days','N prior complete sessions; HH/HL etc require an additional prior session.',[nDays,S('mode','ტიპი','bull',['bull','bear','HH','HL','LH','LL','inside','expanding','contracting'])],open,(c,p)=>{
 const a=c.prior(c.d,p.n);if(!a)return null;if(['bull','bear'].includes(p.mode))return a.every(x=>dir(x,p.mode));if(!c.prev(a[0]))return null;
 return a.every(x=>{const y=c.prev(x);return ({HH:x.h>y.h,HL:x.l>y.l,LH:x.h<y.h,LL:x.l<y.l,inside:inside(x,y),expanding:x.size>y.size,contracting:x.size<y.size})[p.mode]})
});
metric('priorMove','Multi-Day','Prior N-session cumulative move','First prior open to last prior close.',[nDays,S('unit','ერთეული','points',['points','percent','ADR%'])],open,(c,p)=>{const a=c.prior(c.d,p.n);if(!a)return null;const v=a.at(-1).c-a[0].o;return p.unit==='points'?v:pct(v,p.unit==='percent'?a[0].o:c.adr(c.d,p.n))});
metric('priorPosition','Multi-Day','Open location in prior N-day range','Below 0 / above 100 means outside.',[nDays],open,(c,p)=>{const a=c.prior(c.d,p.n);if(!a)return null;return pct(c.d.o-Math.min(...a.map(x=>x.l)),Math.max(...a.map(x=>x.h))-Math.min(...a.map(x=>x.l)))});
metric('volatility','Volatility','Range / ADR %','Current range after N bars / N prior complete session ranges.',[N('n','ბარები',81,1,81),N('period','ADR period',8,1,60)],opening,(c,p)=>{const a=ir(c.d,p.n);return a?pct(a.h-a.l,c.adr(c.d,p.period)):null});
metric('ema','EMA','EMA condition','RTH 5m EMA across complete sessions; reset after incomplete session. Warm-up required. Run = longest consecutive run in first N bars.',[N('period','EMA period',20,1,200),N('n','დაკვირვების ბარები',18,1,81),S('mode','ტიპი','aboveFull',['aboveFull','belowFull','aboveClose','belowClose','noTouch','touchCount','crossCount','slope','distance'])],opening,(c,p)=>{
 const e=c.ema(c.d,p.period).slice(0,p.n),b=c.d.bars.slice(0,p.n);if(e.length!==b.length||e.some(x=>x===null))return null;
 if(p.mode==='slope')return e.at(-1)-e[0];if(p.mode==='distance')return b.at(-1).c-e.at(-1);
 if(p.mode==='touchCount')return b.filter((x,i)=>x.l<=e[i]&&x.h>=e[i]&&(i===0||b[i-1].l>e[i-1]||b[i-1].h<e[i-1])).length;
 if(p.mode==='crossCount'){let last=0,count=0;for(let i=0;i<b.length;i++){const s=Math.sign(b[i].c-e[i]);if(s&&last&&s!==last)count++;if(s)last=s}return count}
 return maxRun(b.map((x,i)=>[x,e[i]]),([x,y])=>({aboveFull:x.l>y,belowFull:x.h<y,aboveClose:x.c>y,belowClose:x.c<y,noTouch:x.l>y||x.h<y})[p.mode]);
},18);
metric('pattern','Price Action','Simple OHLC pattern count','Inside/outside require one strict inequality; no subjective Brooks pattern inference.',[N('n','ბარები',12,1,81),S('mode','ტიპი','II',['inside','outside','II','IOI','OO','microDoubleTop','microDoubleBottom','bullRun','bearRun']),N('tolerance','Double top/bottom tolerance pts',.25,0,100,.25)],opening,(c,p)=>{
 const b=c.d.bars.slice(0,p.n);if(p.mode==='bullRun'||p.mode==='bearRun')return maxRun(b,x=>dir(x,p.mode==='bullRun'?'bull':'bear'));
 return b.filter((x,i)=>{const y=b[i-1],z=b[i-2],w=b[i-3];if(!y)return false;return ({inside:inside(x,y),outside:outside(x,y),II:!!z&&inside(y,z)&&inside(x,y),IOI:!!w&&inside(z,w)&&outside(y,z)&&inside(x,y),OO:!!z&&outside(y,z)&&outside(x,y),microDoubleTop:Math.abs(x.h-y.h)<=p.tolerance,microDoubleBottom:Math.abs(x.l-y.l)<=p.tolerance})[p.mode]}).length;
},1);
metric('extreme','Time','High / Low of day bar number','Final extreme available only after close. Ties configurable.',[S('side','ექსტრემუმი','high',['high','low']),S('tie','თანაბარი','first',['first','last'])],full,(c,p)=>{const d=c.d,a=d.bars.map((x,i)=>((p.side==='high'?x.h===d.h:x.l===d.l)?i+1:null)).filter(x=>x!==null);return p.tie==='first'?a[0]:a.at(-1)},7,'lte');
add('weekday','Time','Day of week','NY session date.',[S('day','დღე','1',[['1','Monday'],['2','Tuesday'],['3','Wednesday'],['4','Thursday'],['5','Friday']])],open,(c,p)=>new Date(c.d.date+'T00:00:00Z').getUTCDay()===Number(p.day));
function timeRange(d,start,end){const a=d.allRows.filter(r=>r[0]>=start&&r[0]<end);return end>start&&a.length===end-start&&a.every((r,i)=>r[0]===start+i)?{h:Math.max(...a.map(r=>r[2])),l:Math.min(...a.map(r=>r[3]))}:null}
metric('timeRange','Time','Custom NY time range size','Minute of day; pre-open uses ETH if present. Missing minutes invalid.',[N('start','Start NY minute',540,0,974),N('end','End NY minute',600,1,975)],p=>Math.max(0,Math.ceil((p.end-START)/5)),(c,p)=>{const a=timeRange(c.d,p.start,p.end);return a?a.h-a.l:null});
function params(def,p={}){const out={};for(const x of def.params){const v=Object.hasOwn(p,x.key)?p[x.key]:x.value;if(x.type==='number'){if(typeof v!=='number'||!F(v)||v<x.min||v>x.max||(x.step===1&&!Number.isInteger(v)))throw Error(def.label+': '+x.label)}else if(!x.options.some(a=>a[0]===v))throw Error(def.label+': '+x.label);out[x.key]=v}if(def.id==='timeRange'&&out.end<=out.start)throw Error('Time range end must be after start');return out}
const api={VERSION,START,END,BARS,registry,build,ir,irStats,gap,mean,pct,params,add,metric,helpers:{N,S,open,full,opening,range,inside,outside,maxRun,timeRange}};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.MarketResearch=api;
})(typeof self!=='undefined'?self:globalThis);
