/* Conditional research, outcomes and audit statistics. */
(function(root){
'use strict';
const R=typeof module!=='undefined'&&module.exports?require('./research-engine.js'):root.MarketResearch;
if(typeof module!=='undefined'&&module.exports)require('./research-rules.js');
const {START,END,BARS,registry,mean,ir}=R,F=Number.isFinite;
const outcomes={bullClose:'Bull daily close',bearClose:'Bear daily close',gapFill:'Gap fill after cutoff',prevHigh:'Previous high reached',prevLow:'Previous low reached',irUp:'IR breakout up',irDown:'IR breakout down',irFailedUp:'IR failed breakout up',irFailedDown:'IR failed breakout down',emaTouch:'EMA touch (completed 5m)',upFirst:'X points up before Y down',downFirst:'Y points down before X up',targetUp:'Up target reached',targetDown:'Down target reached',highForms:'High of day forms in window',lowForms:'Low of day forms in window',closeUp:'Window closes above reference',closeDown:'Window closes below reference'};
const priceRefIds=['cutoff','open','prevHigh','prevLow','prevClose','irHigh','irLow','barOpen','barClose','barHigh','barLow','custom'];
const {N,S,full}=R.helpers;
R.add('manualTradingRange','Trading Range','სავაჭრო რეინჯის დღე','პირველი N ბარის რეინჯი; დარჩენილი ბარების Close-ების მინიმალური წილი და მაქსიმალური გადაცდენა. მთელი დღის დასრულების შემდეგ განისაზღვრება.',[N('n','საწყისი რეინჯის ბარები',12,1,80),N('contain','რეინჯში დახურვის მინიმუმი %',80,0,100,.1),N('upper','ზედა გადაცდენის მაქსიმუმი %',25,0,1000,.1),N('lower','ქვედა გადაცდენის მაქსიმუმი %',25,0,1000,.1),S('inside','დღის Close შიგნით','any',[['any','არ აქვს მნიშვნელობა'],['yes','აუცილებელია']])],full,(c,p)=>{
 const x=R.irStats(c.d,p.n);return !x?null:x.close>=p.contain&&x.upper<=p.upper&&x.lower<=p.lower&&(p.inside!=='yes'||x.endInside===1);
});
const targetIds=['upFirst','downFirst','targetUp','targetDown','closeUp','closeDown'];
function normalize(input,manual=false){
 const cfg={name:String(input.name||'Research').slice(0,120),mode:input.mode,cutoff:input.cutoff,from:input.from||'',to:input.to||'',rawGap:input.rawGap===true,excludedDates:Array.isArray(input.excludedDates)?[...new Set(input.excludedDates.filter(x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)))].slice(0,1000):[],conditions:[],outcomes:[]};
 if(!['predictive','descriptive'].includes(cfg.mode)||!Number.isInteger(cfg.cutoff)||cfg.cutoff<0||cfg.cutoff>80)throw Error('Invalid mode / cutoff (0–80 closed bars)');
 if((cfg.from&&!/^\d{4}-\d{2}-\d{2}$/.test(cfg.from))||(cfg.to&&!/^\d{4}-\d{2}-\d{2}$/.test(cfg.to))||(cfg.from&&cfg.to&&cfg.from>cfg.to))throw Error('Invalid date range');
 if(!Array.isArray(input.conditions)||input.conditions.length>40||!Array.isArray(input.outcomes)||(!manual&&!input.outcomes.length)||input.outcomes.length>5)throw Error('Maximum 40 conditions / 5 outcomes');
 for(const x of input.conditions){const d=Object.hasOwn(registry,x.id)?registry[x.id]:null;if(!d||!Number.isInteger(x.offset)||x.offset>0||x.offset< -30||!['AND','OR'].includes(x.join||'AND'))throw Error('Invalid condition');
 const p=R.params(d,x.params);if(x.enabled!==false&&cfg.mode==='predictive'&&x.offset===0&&d.at(p)>cfg.cutoff)throw Error(d.label+' requires '+d.at(p)+' completed bars; cutoff is '+cfg.cutoff+'. Use D-1 or later cutoff.');
 cfg.conditions.push({id:x.id,offset:x.offset,join:x.join||'AND',not:x.not===true,enabled:x.enabled!==false,params:p})}
 for(const x of input.outcomes){
 if(!Object.hasOwn(outcomes,x.id))throw Error('Unknown outcome');
 const val=(k,v)=>Object.hasOwn(x,k)?x[k]:v;const o={id:x.id,reference:x.reference||'cutoff',up:val('up',4),down:val('down',4),n:val('n',12),period:val('period',20),horizon:val('horizon',0),until:val('until',975),window:val('window',5),bar:val('bar',1),price:val('price',1),tie:x.tie||'first'};
 if(!priceRefIds.includes(o.reference)||!F(o.up)||o.up<=0||o.up>10000||!F(o.down)||o.down<=0||o.down>10000||!F(o.price)||o.price<=0||!Number.isInteger(o.n)||o.n<1||o.n>81||!Number.isInteger(o.period)||o.period<1||o.period>200||!Number.isInteger(o.horizon)||o.horizon< -2||o.horizon>81||!Number.isInteger(o.until)||o.until<START||o.until>END||!Number.isInteger(o.window)||o.window<1||o.window>81||!Number.isInteger(o.bar)||o.bar<1||o.bar>81||!['first','last'].includes(o.tie))throw Error('Invalid outcome parameters');
 if((['irUp','irDown','irFailedUp','irFailedDown'].includes(o.id)||['irHigh','irLow'].includes(o.reference)&&targetIds.includes(o.id))&&o.n>cfg.cutoff)throw Error('Outcome IR must be known at cutoff');
 if(targetIds.includes(o.id)&&o.reference.startsWith('bar')&&o.bar>cfg.cutoff)throw Error('Reference bar must be closed at cutoff');
 if(['bullClose','bearClose','highForms','lowForms','irFailedUp','irFailedDown','emaTouch'].includes(o.id)&&o.horizon===-1)throw Error('This outcome does not support next-day horizon');
 if(['bullClose','bearClose'].includes(o.id)&&o.horizon!==0)throw Error('Daily close requires session-end horizon');
 if(o.horizon>0&&cfg.cutoff+o.horizon>BARS)throw Error('Requested bars exceed remaining RTH session');
 if(o.horizon===-2&&o.until<=START+cfg.cutoff*5)throw Error('End time must be after cutoff');
 cfg.outcomes.push(o)}
 return cfg;
}
function condition(env,d,x,cfg){
 const t=env.sessions[d.i+x.offset],def=registry[x.id];if(!t?.full)return null;
 const v=def.calc({...env,d:t,rawGap:cfg.rawGap,excluded:cfg._excluded},x.params);
 return v===null||v===undefined?null:x.not?!v:!!v;
}
function result(env,d,o,cfg){
 const begin=START+cfg.cutoff*5,end=o.horizon===-2?o.until:o.horizon>0?Math.min(END,begin+o.horizon*5):END;
 const missing=reason=>({status:'missing',reason,reference:null,time:null,minutes:null,mfe:null,mae:null,move:null});
 const rows=d.rows.slice(begin-START,end-START).map(r=>({r,date:d.date,minutes:r[0]+1-begin}));
 if(o.horizon===-1){const next=env.sessions[d.i+1];if(!next?.full||cfg.to&&next.date>cfg.to||cfg._excluded.has(next.date))return missing('Next complete session outside eligible date range or unavailable');for(const r of next.rows)rows.push({r,date:next.date,minutes:END-begin+r[0]+1-START})}
 if(!rows.length)return missing('Empty window');
 const prior=env.prev(d),initial=ir(d,o.n),bar=d.bars[o.bar-1];
 const anchor=cfg.cutoff?d.bars[cfg.cutoff-1].c:d.o;
 const refs={cutoff:anchor,open:d.o,prevHigh:prior?.h,prevLow:prior?.l,prevClose:prior?.c,irHigh:initial?.h,irLow:initial?.l,barOpen:bar?.o,barClose:bar?.c,barHigh:bar?.h,barLow:bar?.l,custom:o.price};
 let level=targetIds.includes(o.id)?refs[o.reference]:anchor;
 if(o.id==='gapFill'){const gap=R.gap({...env,d,rawGap:cfg.rawGap,excluded:cfg._excluded});if(gap===null||gap===0)return missing('Gap unavailable / zero');level=prior.c;if(d.rows.slice(0,begin-START).some(r=>gap>0?r[3]<=level:r[2]>=level))return missing('Gap already filled before cutoff')}
 if(o.id==='prevHigh')level=prior?.h;if(o.id==='prevLow')level=prior?.l;
 if(['irUp','irFailedUp'].includes(o.id))level=initial?.h;
 if(['irDown','irFailedDown'].includes(o.id))level=initial?.l;
 if(!F(level))return missing('Reference unavailable');
 const short=['downFirst','targetDown','prevLow','irDown','irFailedDown','bearClose','lowForms','closeDown'].includes(o.id)||o.id==='gapFill'&&d.o>level;
 const hi=Math.max(...rows.map(x=>x.r[2])),lo=Math.min(...rows.map(x=>x.r[3])),last=rows.at(-1).r[4];
 // Excursions are full-window excursions around cutoff anchor, independent of reference or hit time.
 const base={reference:level,anchor,mfe:Math.max(0,short?anchor-lo:hi-anchor),mae:Math.max(0,short?hi-anchor:anchor-lo),move:(last-anchor)*(short?-1:1),direction:short?'down':'up'};
 const out=(status,x=null,reason='')=>({...base,status,time:x?x.date+' '+String(Math.floor((x.r[0]+1)/60)).padStart(2,'0')+':'+String((x.r[0]+1)%60).padStart(2,'0'):null,minutes:x?.minutes??null,reason});
 if(o.id==='bullClose'||o.id==='bearClose')return out(o.id==='bullClose'?d.c>d.o?'success':'failure':d.c<d.o?'success':'failure',rows.at(-1));
 if(o.id==='highForms'||o.id==='lowForms'){
 const matches=d.rows.filter(r=>o.id==='highForms'?r[2]===d.h:r[3]===d.l),r=o.tie==='first'?matches[0]:matches.at(-1);
 const hit=rows.find(x=>x.r[0]===r[0]);return out(hit?'success':'failure',hit||null);
 }
 if(o.id==='emaTouch'){const e=env.ema(d,o.period),b=d.bars;for(let i=cfg.cutoff;i<BARS&&b[i].t+5<=end;i++){if(!F(e[i]))return missing('EMA warm-up');if(b[i].l<=e[i]&&b[i].h>=e[i])return out('success',rows.find(x=>x.r[0]===b[i].t+4))}return out('failure')}
 if(o.id==='closeUp'||o.id==='closeDown')return out((o.id==='closeUp'?last>level:last<level)?'success':'failure',rows.at(-1));
 if(o.id==='irFailedUp'||o.id==='irFailedDown'){
 const up=o.id==='irFailedUp',b=d.bars.slice(cfg.cutoff).filter(x=>x.t+5<=end),i=b.findIndex(x=>up?x.h>level:x.l<level);if(i<0)return out('failure');
 for(let j=i+1;j<b.length&&j<=i+o.window;j++)if(up?b[j].c<=level:b[j].c>=level)return out('success',rows.find(x=>x.r[0]===b[j].t+4));
 return out(b.length-1-i<o.window?'unresolved':'failure');
 }
 for(const x of rows){const r=x.r;
 if(o.id==='gapFill'&&(d.o>level?r[3]<=level:r[2]>=level)||o.id==='prevHigh'&&r[2]>=level||o.id==='prevLow'&&r[3]<=level||o.id==='irUp'&&r[2]>level||o.id==='irDown'&&r[3]<level||o.id==='targetUp'&&r[2]>=level+o.up||o.id==='targetDown'&&r[3]<=level-o.down)return out('success',x);
 if(o.id==='upFirst'||o.id==='downFirst'){
 const u=level+o.up,l=level-o.down;let h=r[2]>=u,low=r[3]<=l;if(!h&&!low)continue;
 if(r[1]>=u)low=false;else if(r[1]<=l)h=false;
 if(h&&low)return out('ambiguous',x,'Both targets in the same 1m candle; order unknown');
 return out((h&&o.id==='upFirst'||low&&o.id==='downFirst')?'success':'failure',x);
 }}
 return out(['upFirst','downFirst'].includes(o.id)?'unresolved':'failure');
}
function quantile(a,p){if(!a.length)return null;const s=a.slice().sort((x,y)=>x-y),i=(s.length-1)*p,j=Math.floor(i);return s[j]+(s[Math.ceil(i)]-s[j])*(i-j)}
function stats(rows,idx){const a=rows.map(r=>r.outcomes[idx]),count=k=>a.filter(x=>x.status===k).length,s=count('success'),f=count('failure'),n=s+f,p=n?s/n:null,z=1.95996398454,den=n?1+z*z/n:1,center=n?(p+z*z/(2*n))/den:null,half=n?z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/den:null;
 const usable=a.filter(x=>x.status!=='missing'),moves=usable.map(x=>x.move).filter(F),avg=mean(moves);
 return {success:s,failure:f,ambiguous:count('ambiguous'),unresolved:count('unresolved'),missing:count('missing'),n,prob:p===null?null:100*p,ci:n?[100*Math.max(0,center-half),100*Math.min(1,center+half)]:null,avg,median:quantile(moves,.5),sd:moves.length>1?Math.sqrt(moves.reduce((s,v)=>s+(v-avg)**2,0)/(moves.length-1)):null,mfe:mean(usable.map(x=>x.mfe).filter(F)),mae:mean(usable.map(x=>x.mae).filter(F)),time:mean(a.filter(x=>x.status==='success'&&F(x.minutes)).map(x=>x.minutes)),percentiles:[.1,.25,.5,.75,.9].map(p=>quantile(moves,p))};
}
function chartAudit(env,d,cfg){
 const levels=[],keys=new Set(),add=(label,price,minute)=>{if(F(price)&&!keys.has(label)&&levels.length<14){keys.add(label);levels.push({label,price,minute})}};
 const a=env.prev(d);if(a){add('PDH',a.h,START);add('PDL',a.l,START);add('PDC',a.c,START)}
 add('Open',d.o,START);
 const ns=new Set();for(const c of cfg.conditions){if(!c.enabled||c.offset!==0)continue;if(c.id.startsWith('ir_')||c.id==='openingRange'||c.id==='manualTradingRange')ns.add(c.params.n);if(c.id==='openingBreakout')ns.add(c.params.irBars);if(c.id==='breakout'){const q={...env,d};add('Breakout '+c.params.level,R.reference(q,c.params),START+R.referenceAt(c.params)*5)}}
 for(const o of cfg.outcomes)if(['irUp','irDown','irFailedUp','irFailedDown'].includes(o.id)||targetIds.includes(o.id)&&['irHigh','irLow'].includes(o.reference))ns.add(o.n);
 for(const n of ns){const x=ir(d,n);if(x){add('IR '+n+' H',x.h,START+n*5);add('IR '+n+' L',x.l,START+n*5)}}
 return {levels,cutoff:START+cfg.cutoff*5};
}
function findSessions(env,input){
 const cfg=normalize({...input,mode:'descriptive',cutoff:0,outcomes:[]},true);
 cfg._excluded=new Set(cfg.excludedDates);
 const active=cfg.conditions.filter(c=>c.enabled),rows=[];let total=0,incomplete=0,unknown=0,excluded=0;
 if(active.some(c=>c.id.startsWith('gap')||c.id==='adr'&&c.params.metric==='ATR')&&!cfg.rawGap)throw Error('Raw gap research requires explicit consent');
 for(const d of env.sessions){
 if(cfg.from&&d.date<cfg.from||cfg.to&&d.date>cfg.to)continue;
 total++;if(cfg._excluded.has(d.date)){excluded++;continue}if(!d.full){incomplete++;continue}
 const checks=active.map(c=>condition(env,d,c,cfg));if(checks.some(x=>x===null)){unknown++;continue}
 let match=checks.length?checks[0]:true;for(let i=1;i<checks.length;i++)match=active[i].join==='OR'?match||checks[i]:match&&checks[i];
 if(match){const chart=chartAudit(env,d,cfg);delete chart.cutoff;rows.push({date:d.date,chart,outcomes:[]})}
 }
 return {rows,total,incomplete,unknown,excluded,matched:rows.length};
}
function run(env,input,options={}){
 const cfg=normalize(input);cfg._excluded=new Set(cfg.excludedDates);
 const active=cfg.conditions.filter(x=>x.enabled),rows=[],baseline=[];
 const outcomeCache=options.outcomeCache,cacheKey=JSON.stringify([cfg.cutoff,cfg.outcomes,cfg.rawGap,cfg.excludedDates,cfg.to]);
 let cached=outcomeCache?.get(cacheKey);if(outcomeCache&&!cached){cached=new Map();outcomeCache.set(cacheKey,cached)}let incomplete=0,unknown=0,total=0,excluded=0;
 for(const d of env.sessions){
 if(cfg.from&&d.date<cfg.from||cfg.to&&d.date>cfg.to||options.cohort&&!options.cohort.has(d.date))continue;total++;if(cfg._excluded.has(d.date)){excluded++;continue}if(!d.full){incomplete++;continue}
 const checks=active.map(x=>condition(env,d,x,cfg));if(checks.some(x=>x===null)){unknown++;continue}
 // Ordered, left-to-right AND/OR; unknown is never false, not even with NOT.
 let matched=checks.length?checks[0]:true;for(let i=1;i<checks.length;i++)matched=active[i].join==='OR'?matched||checks[i]:matched&&checks[i];
 const r={date:d.date,checks,availability:active.map(x=>({offset:x.offset,date:env.sessions[d.i+x.offset].date,bar:registry[x.id].at(x.params)})),outcomes:cached?.get(d.date)||cfg.outcomes.map(o=>result(env,d,o,cfg))};
 if(cached&&!cached.has(d.date))cached.set(d.date,r.outcomes);
 const adr=env.adr(d,8),g=R.gap({...env,d,rawGap:cfg.rawGap,excluded:cfg._excluded}),opening=ir(d,18);
 r.context={gap:g,adr,volatility:adr>0?100*d.size/adr:null,openingRatio:adr>0?100*(opening.h-opening.l)/adr:null};
 baseline.push(r);if(matched){if(!options.compact)r.chart=chartAudit(env,d,cfg);rows.push(r)}
 }
 const summaries=cfg.outcomes.map((o,i)=>{const a=stats(rows,i),b=stats(baseline,i);return {id:o.id,...a,baseline:b.prob,baselineN:b.n,difference:a.prob===null||b.prob===null?null:a.prob-b.prob,lift:a.prob===null||!(b.prob>0)?null:a.prob/b.prob}});
 const group=key=>{const m=new Map();for(const r of rows){const k=key(r);if(!m.has(k))m.set(k,[]);m.get(k).push(r)}return [...m].map(([label,a])=>({label,n:a.length,stats:cfg.outcomes.map((_,i)=>stats(a,i))}))};
 const band=(v,lo,hi)=>!F(v)?'Unavailable':v<lo?'Low':v>hi?'High':'Normal';
 delete cfg._excluded;
 return {version:R.VERSION,config:cfg,total,incomplete,unknown,excluded,eligible:baseline.length,matched:rows.length,frequency:baseline.length?100*rows.length/baseline.length:null,eligibleDates:options.cohortDates?baseline.map(r=>r.date):undefined,summaries,rows:options.compact?[]:rows,groups:options.compact?{}:{year:group(r=>r.date.slice(0,4)),month:group(r=>r.date.slice(0,7)),weekday:group(r=>['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(r.date+'T00:00:00Z').getUTCDay()]),gap:group(r=>band(Math.abs(r.context.gap??NaN),2,10)),volatility:group(r=>band(r.context.volatility,75,125)),opening:group(r=>band(r.context.openingRatio,35,65))},data:env.metadata};
}
function impact(env,cfg){
 const a=normalize(cfg),outcomeCache=new Map(),base=run(env,a,{compact:true,cohortDates:true,outcomeCache}),cohort=new Set(base.eligibleDates),summary=(label,r)=>({label,eligible:r.eligible,matched:r.matched,summaries:r.summaries});
 return [summary('All enabled',base),...a.conditions.flatMap((c,i)=>c.enabled?[(()=>{const x=structuredClone(a);x.conditions[i].enabled=false;return summary('Without D'+c.offset+' '+registry[c.id].label,run(env,x,{compact:true,cohort,outcomeCache}))})()]:[])];
}
function sweepConfigs(a,spec){
 function axis(x){if(!x||!Number.isInteger(x.index)||!a.conditions[x.index]?.enabled||!Array.isArray(x.values)||!x.values.length||x.values.length>30||x.values.some(v=>!F(v)))throw Error('Select an enabled numeric condition and 1–30 numeric values');
 const p=registry[a.conditions[x.index].id].params.find(p=>p.key===x.key&&p.type==='number');if(!p)throw Error('Invalid sweep parameter');
 if(x.values.some(v=>v<p.min||v>p.max||p.step===1&&!Number.isInteger(v)))throw Error('Sweep value outside parameter bounds: '+p.label);return {...x,values:[...new Set(x.values)]}}
 const x=axis(spec),y=spec.axis2?axis(spec.axis2):null;if(y&&x.index===y.index&&x.key===y.key)throw Error('Choose distinct parameters');
 if(x.values.length*(y?.values.length||1)>100)throw Error('Maximum 100 parameter combinations');
 const configs=[];for(const v of x.values)for(const w of y?.values||[null]){const c=structuredClone(a);c.conditions[x.index].params[x.key]=v;if(y)c.conditions[y.index].params[y.key]=w;configs.push({value:v,value2:w,config:c})}
 return configs;
}
function sweep(env,cfg,spec){
 const a=normalize(cfg),configs=sweepConfigs(a,spec),outcomeCache=new Map(),hold=spec.holdout||'';
 if(hold&&(!/^\d{4}-\d{2}-\d{2}$/.test(hold)||a.from&&hold<=a.from||a.to&&hold>a.to))throw Error('Holdout must split selected date range');
 return configs.map(({value,value2,config:x})=>{
 const base=run(env,x,{compact:true,outcomeCache});let train=null,test=null;
 if(hold){const day=new Date(hold+'T00:00:00Z');day.setUTCDate(day.getUTCDate()-1);const end=day.toISOString().slice(0,10);train=run(env,{...x,to:end},{compact:true,outcomeCache});test=run(env,{...x,from:hold},{compact:true,outcomeCache})}
 return {value,value2,eligible:base.eligible,matched:base.matched,summaries:base.summaries,train:train&&{matched:train.matched,summaries:train.summaries},test:test&&{matched:test.matched,summaries:test.summaries}};
 });
}
function walkForward(env,cfg,spec){
 const a=normalize(cfg),configs=sweepConfigs(a,spec),train=spec.trainSessions,test=spec.testSessions,min=spec.minSample;
 if(!Number.isInteger(train)||train<30||train>1000||!Number.isInteger(test)||test<5||test>250||!Number.isInteger(min)||min<1||min>1000)throw Error('Walk-forward: train 30–1000, test 5–250, minimum sample 1–1000');
 const dates=env.sessions.filter(d=>d.full&&(!a.from||d.date>=a.from)&&(!a.to||d.date<=a.to)&&!a.excludedDates.includes(d.date)).map(d=>d.date);
 const folds=Math.floor((dates.length-train)/test);if(folds<1)throw Error('Not enough complete sessions for a walk-forward fold');
 if(folds>30||folds*configs.length>400)throw Error('Maximum 30 folds and 400 train comparisons; reduce combinations or date range');
 const out=[],testRows=[];
 for(let i=0;i<folds;i++){
 const start=i*test,trainFrom=dates[start],trainTo=dates[start+train-1],testFrom=dates[start+train],testTo=dates[start+train+test-1],cache=new Map();
 let best=null;
 for(const x of configs){const r=run(env,{...x.config,from:trainFrom,to:trainTo},{compact:true,outcomeCache:cache}),s=r.summaries[0];
 if(s.n<min||s.prob===null)continue;
 // Select solely by first outcome training probability, ties by larger resolved sample, then input order.
 if(!best||s.prob>best.summary.prob||s.prob===best.summary.prob&&s.n>best.summary.n)best={...x,summary:s,matched:r.matched}}
 if(!best){out.push({trainFrom,trainTo,testFrom,testTo,selected:null,reason:'No training combination met minimum resolved sample'});continue}
 const r=run(env,{...best.config,from:testFrom,to:testTo});testRows.push(...r.rows);
 out.push({trainFrom,trainTo,testFrom,testTo,value:best.value,value2:best.value2,selected:true,train:best.summary,trainMatched:best.matched,test:r.summaries[0],testMatched:r.matched});
 }
 return {folds:out,summary:stats(testRows,0),selection:'First outcome training probability; tie: resolved sample size; non-overlapping test blocks'};
}
const presets={strict:[90,10,true],standard:[80,25,false],broad:[65,50,false]};
function trPreset(name,offset=-1){const p=presets[name];if(!p)throw Error('Unknown preset');return [['ir_close','gte',p[0]],['ir_upper','lte',p[1]],['ir_lower','lte',p[1]],...(p[2]?[['ir_endInside','eq',1]]:[])].map(([id,op,value])=>({id,offset,join:'AND',enabled:true,not:false,params:{n:12,episodes:'episode',op,value}}))}
Object.assign(R,{outcomes,priceRefIds,normalize,run,findSessions,impact,sweep,walkForward,trPreset,stats});
if(typeof module!=='undefined'&&module.exports)module.exports=R;
})(typeof self!=='undefined'?self:globalThis);
