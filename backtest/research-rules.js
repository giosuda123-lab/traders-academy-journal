/* Supplemental quantitative research rules. Names describe algorithms, not Brooks signals. */
(function(root){
'use strict';
const R=typeof module!=='undefined'&&module.exports?require('./research-engine.js'):root.MarketResearch;
const {N,S,open,full,opening,range,inside,outside,maxRun,timeRange}=R.helpers;
const F=Number.isFinite,pct=R.pct,mean=R.mean;
const count=(a,f)=>a.filter(f).length;
const side=(x,p)=>p==='up'?x.c>x.o:x.c<x.o;
const n=N('n','ბარები',12,1,81),period=N('period','პერიოდი (სესიები)',8,1,60);
function ref(c,p){
 const d=c.d,a=c.prev(d),ir=p.irBars<=81?R.ir(d,p.irBars):null;
 switch(p.level){case'prevHigh':return a?.h;case'prevLow':return a?.l;case'prevClose':return a?.c;case'prevMid':return a?(a.h+a.l)/2:null;case'open':return d.o;case'irHigh':return ir?.h;case'irLow':return ir?.l;
 case'overnightHigh':case'overnightLow':{const q=timeRange(d,-360,570);return q?.[p.level==='overnightHigh'?'h':'l']}
 case'timeHigh':case'timeLow':{const q=timeRange(d,p.start,p.end);return q?.[p.level==='timeHigh'?'h':'l']}
 case'priorNHigh':case'priorNLow':{const a=c.prior(d,p.days);return a?p.level==='priorNHigh'?Math.max(...a.map(x=>x.h)):Math.min(...a.map(x=>x.l)):null}
 default:return null}
}
const levelParams=[S('level','Reference level','prevHigh',['prevHigh','prevLow','prevClose','prevMid','open','irHigh','irLow','overnightHigh','overnightLow','timeHigh','timeLow','priorNHigh','priorNLow']),N('irBars','IR bars',12,1,80),N('days','Prior N sessions',5,1,60),N('start','Custom start NY minute',540,-360,974),N('end','Custom end NY minute',600,-359,975)];
function levelAt(p){return ['irHigh','irLow'].includes(p.level)?p.irBars:['timeHigh','timeLow'].includes(p.level)?Math.max(0,Math.ceil((p.end-R.START)/5)):0}
function breakout(c,p){
 const level=ref(c,p),begin=levelAt(p),end=p.n;
 if(!F(level)||end<=begin||p.end<=p.start&&['timeHigh','timeLow'].includes(p.level))return null;
 const bars=c.d.bars.slice(begin,end),sign=p.direction==='up'?1:-1;
 let first=-1,extension=0,failed=false,retest=false,follow=0;
 for(let i=0;i<bars.length;i++){const b=bars[i],beyond=p.confirm==='close'?sign*(b.c-level):sign*(p.direction==='up'?b.h-level:b.l-level);
 if(first<0&&beyond>0&&beyond>=p.min){first=i;continue}
 if(first>=0){if(i-first<=p.window&&sign*(b.c-level)<=0)failed=true;if(b.l<=level&&b.h>=level&&sign*(b.c-level)>0)retest=true;}
 }
 if(first>=0){const after=bars.slice(first);extension=Math.max(0,...after.map(b=>sign*((p.direction==='up'?b.h:b.l)-level)));for(const b of after.slice(1)){if(sign*(b.c-level)>0&&side(b,p.direction))follow++;else break}}
 return {exists:first>=0,failed,retest,extension,follow,bar:first<0?false:begin+first+1};
}
R.metric('breakout','Breakout','Reference-level breakout','Known level first; wick/close breakout above/below by threshold; failure = close back within N later bars. Retest = later touch and close beyond. Not a strategy entry.',[...levelParams,N('n','Observe through bar',40,1,81),S('direction','Direction','up',['up','down']),S('confirm','Confirmation','wick',['wick','close']),N('min','Min extension points',.25,0,1000,.25),N('window','Failure window bars',5,1,81),S('metric','Metric','exists',['exists','failed','retest','extension','follow','bar'])],p=>Math.max(p.n,levelAt(p)),(c,p)=>{const a=breakout(c,p);return !a?null:p.metric==='bar'&&a[p.metric]===false?false:typeof a[p.metric]==='boolean'?Number(a[p.metric]):a[p.metric]},1);
R.metric('openingBreakout','Opening','Opening range breakout behavior','Breakouts are strict wick beyond IR; ties in same 5m bar are counted as simultaneous.',[N('irBars','IR bars',12,1,80),N('n','Observe through bar',40,1,81),S('metric','Metric','both',['up','down','both','neither','upFirst','downFirst','simultaneous'])],p=>Math.max(p.n,p.irBars),(c,p)=>{
 const a=R.ir(c.d,p.irBars);if(!a||p.n<=p.irBars)return null;const b=c.d.bars.slice(p.irBars,p.n),u=b.findIndex(x=>x.h>a.h),d=b.findIndex(x=>x.l<a.l);return Number(({up:u>=0,down:d>=0,both:u>=0&&d>=0,neither:u<0&&d<0,upFirst:u>=0&&(d<0||u<d),downFirst:d>=0&&(u<0||d<u),simultaneous:u>=0&&u===d})[p.metric]);
},1);
R.metric('gapBehavior','Gap','Gap behavior after open','Raw continuous gap requires opt-in. Continuation/opposition measured from open; previous range entry uses overlap.',[n,S('metric','Metric','continuation',['continuation','opposition','priorRangeTouch','outsideEntireWindow','fillAfterMidpoint'])],opening,(c,p)=>{
 const v=R.gap(c),a=c.prev(c.d),x=R.ir(c.d,p.n);if(v===null||v===0||!a||!x)return null;
 if(p.metric==='continuation')return Math.max(0,v>0?x.h-c.d.o:c.d.o-x.l);
 if(p.metric==='opposition')return Math.max(0,v>0?c.d.o-x.l:x.h-c.d.o);
 if(p.metric==='priorRangeTouch')return Number(c.d.bars.slice(0,p.n).some(b=>b.h>=a.l&&b.l<=a.h));
 if(p.metric==='outsideEntireWindow')return Number(x.l>a.h||x.h<a.l);
 const first=c.d.bars.slice(0,p.n).findIndex(b=>v>0?b.l<=a.c:b.h>=a.c);return Number(first>=Math.ceil(R.BARS/2));
},1);
R.metric('adr','Volatility','Prior ADR / ATR points','ADR = mean prior session range. ATR = simple mean true range, not Wilder smoothing. ATR requires raw-gap opt-in.',[period,S('metric','Metric','ADR',['ADR','ATR'])],open,(c,p)=>p.metric==='ADR'?c.adr(c.d,p.period):c.rawGap&&c.prior(c.d,p.period)?.every(d=>!c.excluded.has(d.date))?c.atr(c.d,p.period):null,10);
R.metric('volPercentile','Volatility','Range percentile versus prior sessions','Percent of prior N ranges <= current range at observation bar.',[N('n','Observe bars',81,1,81),N('period','Prior sessions',20,1,60)],opening,(c,p)=>{const a=c.prior(c.d,p.period),x=R.ir(c.d,p.n);return a&&x?100*count(a,d=>d.size<=x.h-x.l)/a.length:null},75);
R.metric('emaFirstTouch','EMA','EMA first touch after run','EMA values at completed closes; first full-bar non-touch run from session open followed by touch. Return touch bar number or missing if none.',[N('period','EMA period',20,1,200),N('n','Observe through bar',40,1,81),N('run','Min opening no-touch bars',18,1,80),S('side','Side','either',['above','below','either'])],opening,(c,p)=>{
 const b=c.d.bars.slice(0,p.n),e=c.ema(c.d,p.period).slice(0,p.n);if(!e.length||e.some(x=>x===null))return null;let direction=0,run=0;
 for(let i=0;i<b.length;i++){const x=b[i],s=x.l>e[i]?1:x.h<e[i]?-1:0;if(!s)return run>=p.run?i+1:false;if(p.side==='above'&&s!==1||p.side==='below'&&s!==-1||direction&&direction!==s)return false;direction=s;run++}return false
},40,'lte');
R.metric('priorEma','Previous Day','Previous close distance to EMA','Prior session closing price minus RTH bar EMA; warm-up required.',[N('period','EMA period',20,1,200)],open,(c,p)=>{const a=c.prev(c.d);if(!a)return null;const e=c.ema(a,p.period).at(-1);return F(e)?a.c-e:null},0);
R.metric('pullback','Pullback','Confirmed close-sequence pullback','Mechanical research pattern: initial N bars trend by close; countertrend close run, then first trend-direction close. Confirmation only at resuming close; no future bars. Not Brooks H1/H2.',[N('n','Observe through bar',40,3,81),N('initial','Initial bars',5,2,80),S('direction','Direction','up',['up','down']),N('ordinal','Pullback number',1,1,20),N('period','ADR sessions',8,1,60),S('metric','Metric','duration',['duration','points','retracement%','ADR%','confirmationBar','count'])],opening,(c,p)=>{
 const b=c.d.bars.slice(0,p.n);if(p.initial>=b.length)return null;const sign=p.direction==='up'?1:-1,initial=sign*(b[p.initial-1].c-b[0].o);if(initial<=0)return false;
 let run=0,depth=0,start=0,found=[];
 for(let i=p.initial;i<b.length;i++){const delta=sign*(b[i].c-b[i-1].c);if(delta<0){if(!run)start=b[i-1].c;run++;depth=Math.max(depth,sign*(start-b[i].c))}else if(delta>0&&run){found.push({duration:run,points:depth,confirmationBar:i+1});run=depth=0}else if(run&&delta===0)run++}
 if(p.metric==='count')return found.length;const x=found[p.ordinal-1];if(!x)return false;if(p.metric==='retracement%')return pct(x.points,initial);if(p.metric==='ADR%')return pct(x.points,c.adr(c.d,p.period));return x[p.metric];
},3,'lte');
R.add('calendar','Time','Calendar session filter','Session date in New York source; no exchange holiday calendar assumed.',[S('mode','Type','month',['month','year']),N('value','Month or year',12,1,2100)],open,(c,p)=>Number(p.mode==='year'?c.d.date.slice(0,4):c.d.date.slice(5,7))===p.value);
R.metric('rangeStructure','Trend','Opening trend / reversal structure','Explicit numerical proxies: direction, initial move and subsequent opposite move. Not official Brooks classifications.',[N('n','Observe through bar',81,2,81),N('initial','Opening bars',6,1,80),S('direction','Initial direction','up',['up','down']),S('metric','Metric','reversal',['initialMove','reversal','netContinuation','countertrendRun','maxPullback','directionalEfficiency'])],opening,(c,p)=>{
 const b=c.d.bars.slice(0,p.n);if(p.initial>=b.length)return null;const s=p.direction==='up'?1:-1,init=b[p.initial-1].c-b[0].o;let peak=s*b[0].o,dd=0;
 for(const x of b){peak=Math.max(peak,s*x.c);dd=Math.max(dd,peak-s*x.c)}
 const initial=s*init,tail=s*(b.at(-1).c-b[p.initial-1].c),den=Math.abs(b[0].c-b[0].o)+b.slice(1).reduce((v,x,i)=>v+Math.abs(x.c-b[i].c),0);
 return ({initialMove:initial,reversal:initial>0?-tail:null,netContinuation:tail,countertrendRun:maxRun(b,x=>!side(x,p.direction)&&x.c!==x.o),maxPullback:dd,directionalEfficiency:pct(Math.abs(b.at(-1).c-b[0].o),den)})[p.metric];
},4);
R.reference=ref;R.referenceAt=levelAt;R.levelParams=levelParams;R.breakout=breakout;
})(typeof self!=='undefined'?self:globalThis);
