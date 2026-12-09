'use strict';
let labelDrag=null,blindDay=false;
const signedMoney=n=>(n<0?'−':n>0?'+':'')+'$'+Math.abs(n).toFixed(2);
function currentQuote(){return state&&revealed().at(-1)?.c}
function getTicket(side){
 const kind=$('kind').value,symbol=$('symbol').value,last=currentQuote(),fee=$('fee').valueAsNumber,slippage=$('slippage').valueAsNumber;
 const level=kind==='Market'?last:$('level').valueAsNumber;
 const limit=$('limitPrice').valueAsNumber;
 const entry=kind==='Market'?adversePrice(level,side,slippage):kind==='Stop'?adversePrice(level,side,slippage):kind==='Stop-Limit'?limit:level;
 let qty=$('qty').valueAsNumber;
 const cap=$('maxContracts').valueAsNumber;
 const riskMode=$('sizeMode').value,slUnit=$('slUnit').value,tpUnit=$('tpUnit').value;
 const position=state?.position;
 const sl=$('risk').valueAsNumber,tp=$('reward').valueAsNumber,v=valuePerPoint(symbol);
 const validMoney=Number.isFinite(fee)&&fee>=0&&Number.isInteger(slippage)&&slippage>=0;
 if(!validMoney||!Number.isFinite(entry)||entry<=0||!Number.isInteger(cap)||cap<1)return {error:'Check price, fees and contract limit'};
 if(position&&position.side!==side&&(['Limit','Stop','Market'].includes(kind))&&riskMode==='qty'&&qty<=position.qty){
  if(!Number.isInteger(qty)||qty<1||qty>cap||state.guardLocked)return {error:'Invalid closing quantity or session locked'};
  const order={symbol:position.symbol,kind,side,qty,level,fee,slippage,risk:null,reward:null,tp2Points:0,tp1Qty:0,autoBE:0,trailing:0,...(kind!=='Market'?{reduceOnly:true}:{})};
  return {order,closing:true,closePnL:signedPnl(position,entry,qty)};
 }
 if(position&&kind==='Stop'&&side===position.side){
  if(riskMode!=='qty'||!Number.isInteger(qty)||qty<1||position.qty+qty>cap||state.guardLocked)return {error:'Invalid add-on quantity, contract limit or session locked'};
  const order={symbol:position.symbol,kind,side,qty,level,fee,slippage,risk:null,reward:null,tp2Points:0,tp1Qty:0,autoBE:0,trailing:0,addOnly:true};
  const planned={...position,qty:position.qty+qty,entry:(position.entry*position.qty+entry*qty)/(position.qty+qty),fee:((position.fee||0)*position.qty+fee*qty)/(position.qty+qty)};
  const loss=estimatedRisk(planned),gain=Number.isFinite(planned.target)?signedPnl(planned,planned.target):null;
  return {order,loss,gain,rr:loss>0&&gain!==null?gain/loss:null,note:' · add to existing position; existing brackets'};
 }
 if(position&&kind!=='Market'&&!(kind==='Stop'&&position.side!==side&&riskMode==='qty'&&qty>position.qty))return {error:'Use a Stop or opposite Limit'};
 if(riskMode!=='qty'&&(state?.position||!$('useSL').checked||slUnit==='usd'))return {error:'Risk sizing requires a new position and SL in price, points or ticks'};
 const convert=(n,unit,isStop)=>unit==='price'?(n-entry)*side*(isStop?-1:1):unit==='ticks'?n*.25:unit==='usd'?n/(qty*v):n;
 const risk=$('useSL').checked?convert(sl,slUnit,true):null;
 if(riskMode!=='qty'){
   const net=state.trades.reduce((s,t)=>s+t.net,0),equity=state.capital+net;
   const budget=$('riskBudget').valueAsNumber*(riskMode==='percent'?equity/100:1);
   qty=riskQuantity(budget,risk,symbol,fee,slippage,cap);
 }
 const reward=$('useTP').checked?(tpUnit==='r'?risk==null?NaN:tp*risk:convert(tp,tpUnit,false)):null;
 if(!Number.isInteger(qty)||qty<1||qty>cap)return {error:'Risk budget or contract quantity is invalid'};
 if([risk,reward].some(x=>x!==null&&(!Number.isFinite(x)||x<=0||Math.abs(x*4-Math.round(x*4))>1e-7)))return {error:'SL/TP must be positive multiples of 0.25 points'};
 if(state.guardLocked)return {error:state.guardLocked+' · start a new session'};
 const p=state.position;const nextQty=p?(p.side===side?p.qty+qty:Math.abs(p.qty-qty)):qty;
 if(nextQty>cap)return {error:'Maximum contracts exceeded'};
 const tp2Points=$('tp2Points').valueAsNumber,tp1Qty=$('tp1Qty').valueAsNumber;
 if(!Number.isFinite(tp2Points)||tp2Points<0||!Number.isInteger(tp1Qty)||tp1Qty<0||(tp2Points>0&&(reward==null||tp2Points<=reward||tick(tp2Points)!==tp2Points||tp1Qty<1||tp1Qty>=qty)))return {error:'TP2 needs a farther target and TP1 quantity below total'};
 const autoBE=$('autoBE').valueAsNumber,trailing=$('trailing').valueAsNumber;
 if(![autoBE,trailing].every(n=>Number.isFinite(n)&&n>=0))return {error:'Check automatic protection'};
 const order={symbol,kind,side,qty,risk,reward,fee,slippage,level,maxQty:cap,...(position&&kind==='Stop'&&side!==position.side&&qty>position.qty?{reverseStop:true}:{}),...(kind==='Stop-Limit'?{limit,triggered:false}:{}),tp2Points,tp1Qty,autoBE,trailing,setup:$('setupTag').value.trim(),style:$('tradeStyle').value};
 let planned=newPosition(order,entry,0),note='';
 if(p){
   if(side===p.side){
     planned={...p,qty:p.qty+qty,entry:(p.entry*p.qty+entry*qty)/(p.qty+qty),fee:((p.fee||0)*p.qty+fee*qty)/(p.qty+qty)};
     note=' · whole position; existing brackets';
   }else if(qty<=p.qty){
     const closePnL=signedPnl(p,entry,qty);
     return {order,closing:true,closePnL};
   }else{
     planned=newPosition({...order,qty:qty-p.qty},entry,0);
     note=' · new reversed position';
   }
 }
 const loss=estimatedRisk(planned),gain=Number.isFinite(planned.target)?signedPnl(planned,planned.target):null;
 return {order,loss,gain,rr:loss>0&&gain!==null?gain/loss:null,note};
}
function updateTicket(){
 if(!state)return;
 if(document.activeElement!==$('quickQty'))$('quickQty').value=$('qty').value;
 $('quickQty').max=$('maxContracts').value;
 const out=$('riskPreview');
 const format=(side,name)=>{const x=getTicket(side);if(x.error)return name+' · '+x.error;const {loss,gain,rr,order}=x;if(x.closing)return name+' '+order.qty+' · estimated close '+signedMoney(x.closePnL);return name+' '+order.qty+' · SL '+(loss==null?'—':signedMoney(-loss))+' · TP '+(gain==null?'—':signedMoney(gain))+' · '+(rr==null?'—':rr.toFixed(2)+'R')+(x.note||'')};
 out.textContent=format(1,'BUY')+'\n'+format(-1,'SELL');
 $('riskBudget').disabled=$('sizeMode').value==='qty';
}
function orderForLevel(name){
 const match=/^ord:([^:]+):(level|limit|pendingSL|pendingTP)$/.exec(name);
 return match?{order:pendingOrders(state).find(o=>String(o.id)===match[1]),field:match[2]}:null;
}
function bracketLevels(){
 const p=state?.position,l={};
 if(p){l.entry=p.entry;if(Number.isFinite(p.stop))l.stop=p.stop;if(Number.isFinite(p.target))l.target=p.target;if(Number.isFinite(p.tp2))l.tp2=p.tp2;}
 if(!state)return l;
 for(const o of pendingOrders(state)){
  const prefix='ord:'+o.id+':',base=o.kind==='Stop-Limit'?o.limit:o.level;
  l[prefix+'level']=o.level;if(o.kind==='Stop-Limit')l[prefix+'limit']=o.limit;
  if(Number.isFinite(o.risk))l[prefix+'pendingSL']=base-o.side*o.risk;
  if(Number.isFinite(o.reward))l[prefix+'pendingTP']=base+o.side*o.reward;
 }
 return l;
}
function setBracketLevel(name,n){
 const p=state.position,parsed=orderForLevel(name),o=parsed?.order,last=currentQuote();if(!Number.isFinite(n)||n<=0)return false;
 if(parsed){name=parsed.field;if(!o)return false;}
 if(name==='level'&&o&&!o.triggered&&(n-last)*o.side*(o.kind==='Limit'?-1:1)>0&&(o.kind!=='Stop-Limit'||(o.limit-n)*o.side>=0)){o.level=n;return true}
 if(name==='limit'&&o&&(n-o.level)*o.side>=0){o.limit=n;return true}
 if((name==='pendingSL'||name==='pendingTP')&&o){const base=o.kind==='Stop-Limit'?o.limit:o.level;const delta=(n-base)*o.side*(name==='pendingSL'?-1:1);if(delta>0){o[name==='pendingSL'?'risk':'reward']=delta;return true}}
 if(p&&['stop','target','tp2'].includes(name)&&(n-last)*p.side*(name==='stop'?-1:1)>0){
  if(name==='target'&&Number.isFinite(p.tp2)&&(p.tp2-n)*p.side<=0)return false;
  if(name==='tp2'&&Number.isFinite(p.target)&&(n-p.target)*p.side<=0)return false;
  p[name]=n;return true;
 }return false;
}
function changeBracket(name,order=null){
 const p=order?null:state.position,item=order||p,last=currentQuote();if(!item)return;
 const field=p?name:name==='stop'?'risk':'reward';
 if(Number.isFinite(item[field])){item[field]=null;if(name==='target'&&p){p.tp2=null;p.tp1Qty=0}}
 else if(p){const distance=name==='stop'?4:8;item[field]=tick(last+item.side*(name==='stop'?-1:1)*distance)}
 else item[field]=name==='stop'?4:8;
 refresh();
}
function breakEven(){
 const p=state.position,last=currentQuote();if(!p)return;
 const cost=(p.fee||0)/valuePerPoint(p.symbol)+(p.slippage||0)*.25;
 const raw=p.entry+p.side*cost,n=p.side===1?Math.ceil(raw*4-1e-8)/4:Math.floor(raw*4+1e-8)/4;
 if(!setBracketLevel('stop',n))return say('Break-even requires sufficient favorable movement');
 refresh();
}
function cancelPending(id=null){
 if(!state.order)return;const b=revealed().at(-1);cancelPendingWhere(state,b.rows.at(-1)[0],'User cancelled',o=>id===null||String(o.id)===String(id));refresh();
}
function bindBracketHandle(button,field,toggle){
 let held=null,skipClick=false;
 button.title+=' · drag to set price';
 button.onclick=()=>{if(skipClick){skipClick=false;return;}toggle()};
 button.onpointerdown=e=>{if(e.button!==0||!state?.position||!scale||researchMode)return;e.stopPropagation();skipClick=false;pause();held={id:e.pointerId,y:e.clientY,position:state.position,original:state.position[field],scale,moved:false};button.setPointerCapture(e.pointerId);};
 button.onpointermove=e=>{if(!held||held.id!==e.pointerId||state.position!==held.position)return;if(!held.moved&&Math.abs(e.clientY-held.y)<5)return;held.moved=true;labelDrag={name:field,scale:held.scale,original:held.original,pointer:e.pointerId};const rect=canvas.getBoundingClientRect();setBracketLevel(field,held.scale.price(e.clientY-rect.top));queueDraw();};
 function finish(e,cancelled){if(!held||e.pointerId!==held.id)return;const before=held;held=null;if(!before.moved)return;skipClick=true;if(cancelled&&state.position===before.position)before.position[field]=before.original;labelDrag=null;refresh();}
 button.onpointerup=e=>finish(e,false);button.onpointercancel=e=>finish(e,true);button.onlostpointercapture=e=>finish(e,true);
}
function writeTradeLabel(el,text){if(el.textContent!==text)el.textContent=text;}

function renderTradeLabels(y,w,h){
 const root=$('tradeLabels'),p=state.position,last=currentQuote(),levels=bracketLevels();
 const items=Object.entries(levels).map(([name,price])=>({name,price,top:y(price)})).filter(x=>x.top>=10&&x.top<h-24).sort((a,b)=>a.top-b.top);
 const used=new Set();let previous=-100;
 for(const item of items){
  const {name,price}=item,parsed=orderForLevel(name),field=parsed?.field||name,o=parsed?.order;
  if(parsed&&!o)continue;
  used.add(name);let el=root.querySelector('[data-level="'+name+'"]');
  if(!el){el=document.createElement('div');el.className='trade-label';el.dataset.level=name;
   const text=document.createElement('span');text.className='trade-label-text';el.append(text);
   const controls=document.createElement('span');controls.className='trade-label-actions';el.append(controls);
   const add=(label,tip,action)=>{const b=document.createElement('button');b.textContent=label;b.title=tip;b.onclick=action;controls.append(b);return b};
   const currentOrder=()=>orderForLevel(name)?.order;
   if(field==='entry'||field==='level'){
    if(field==='entry'||(!o?.reduceOnly&&!o?.addOnly)){const sl=()=>changeBracket('stop',currentOrder()),tp=()=>changeBracket('target',currentOrder());const slButton=add('SL','Add / remove stop loss',sl),tpButton=add('TP','Add / remove take profit',tp);if(field==='entry'){bindBracketHandle(slButton,'stop',sl);bindBracketHandle(tpButton,'target',tp);}}
    if(field==='entry'){add('BE','Break-even',breakEven);add('½','Partial close',()=>$('partial').click());}
    add('×',field==='entry'?'Close position':'Cancel order',()=>{if(field==='entry')$('exit').click();else{const item=currentOrder();if(item)cancelPending(item.id)}});
   }else if(['stop','target','pendingSL','pendingTP','tp2'].includes(field)){add('×','Remove bracket',()=>{if(field==='tp2'){state.position.tp2=null;state.position.tp1Qty=0;refresh()}else changeBracket(['stop','pendingSL'].includes(field)?'stop':'target',currentOrder())});}
   if(field!=='entry'){text.style.cursor='ns-resize';text.onpointerdown=e=>{e.preventDefault();e.stopPropagation();pause();labelDrag={name,scale,original:bracketLevels()[name],pointer:e.pointerId};text.setPointerCapture(e.pointerId)};
    text.onpointermove=e=>{if(labelDrag?.name!==name)return;const rect=canvas.getBoundingClientRect();setBracketLevel(name,labelDrag.scale.price(e.clientY-rect.top));queueDraw()};
    text.onpointerup=()=>{if(labelDrag?.name===name){labelDrag=null;refresh()}};
    text.onpointercancel=()=>{if(labelDrag?.name===name){setBracketLevel(name,labelDrag.original);labelDrag=null;refresh()}};}
   root.append(el);
  }
  const top=Math.min(h-25,Math.max(13,item.top,previous+22));previous=top;
  el.style.top=top+'px';el.style.right=referenceChart?'10%':'78px';el.dataset.kind=['stop','pendingSL'].includes(field)?'stop':['target','tp2','pendingTP'].includes(field)?'target':(o||p)?.side===-1?'sell':'entry';
  const text=el.firstElementChild;
  if(field==='entry')writeTradeLabel(text,p.qty+' '+p.symbol+' · '+signedMoney(signedPnl(p,last)));
  else if(field==='level'||field==='limit')writeTradeLabel(text,(o.side===1?'BUY ':'SELL ')+o.qty+' '+o.symbol+' · '+(field==='limit'?'LIMIT':o.kind)+(o.reverseStop?' · REVERSE':o.reduceOnly?' · CLOSE':o.addOnly?' · ADD':'')+(o.triggered?' ✓':''));
  else{
   const q=o?o.qty:field==='target'&&Number.isFinite(p.tp2)?p.tp1Qty:field==='tp2'?p.qty-p.tp1Qty:p.qty;
   const base=o?{...o,entry:o.kind==='Stop-Limit'?o.limit:o.level}:p;
   const stop=['stop','pendingSL'].includes(field),net=signedPnl(base,stop?adversePrice(price,-base.side,base.slippage):price,q);
   const denominator=Number.isFinite(base.initialRiskPerContract)?base.initialRiskPerContract*q:estimatedRisk(base,o?Number.isFinite(o.risk)?base.entry-base.side*o.risk:null:p.stop,q);
   writeTradeLabel(text,(stop?'SL':field==='tp2'?'TP2':'TP')+' · '+signedMoney(net)+(denominator>0?' · '+(net/denominator).toFixed(2)+'R':''));
  }
 }
 for(const el of [...root.children])if(!used.has(el.dataset.level)&&labelDrag?.name!==el.dataset.level)el.remove();
}

function showAnalytics(){
 const x=tradeStats(state.trades,state.capital),root=$('analyticsMetrics');root.replaceChildren();
 const entries=[['Net profit',signedMoney(x.net)],['Win rate',(x.winRate*100).toFixed(1)+'%'],['Profit factor',x.profitFactor===null?'—':x.profitFactor===Infinity?'∞':x.profitFactor.toFixed(2)],['Expectancy',signedMoney(x.expectancy)],['Average win',money(x.avgWin)],['Average loss',money(x.avgLoss)],['Realized max DD',money(x.drawdown)],['Closed fills',String(x.count)]];
 for(const [label,value] of entries){const box=document.createElement('div'),a=document.createElement('small'),b=document.createElement('strong');a.textContent=label;b.textContent=value;box.append(a,b);root.append(box)}
 const canvas=$('equityCanvas'),ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height,min=Math.min(...x.equity),max=Math.max(...x.equity),range=Math.max(1,max-min);
 ctx.clearRect(0,0,w,h);ctx.strokeStyle='#3a90ee';ctx.lineWidth=2;ctx.beginPath();x.equity.forEach((n,i)=>{const px=12+i*(w-24)/Math.max(1,x.equity.length-1),py=h-12-(n-min)/range*(h-24);if(i)ctx.lineTo(px,py);else ctx.moveTo(px,py)});ctx.stroke();
 const groups=$('analyticsGroups');groups.replaceChildren();
 const grouped=new Map();
 for(const t of state.trades){for(const [label,val] of [['Direction',t.side===1?'Long':'Short'],['Style',t.style||'Unclassified'],['Setup',t.setup||'Unclassified'],['NY time',t.start<0?'Overnight':t.start<630?'Before 10:30':t.start<780?'10:30–13:00':'After 13:00']]){
  const k=label+' · '+val;if(!grouped.has(k))grouped.set(k,[]);grouped.get(k).push(t);
 }}
 for(const [label,trades] of grouped){const r=document.createElement('tr'),x=tradeStats(trades);for(const v of [label,x.count,signedMoney(x.net),(x.winRate*100).toFixed(0)+'%'])r.insertCell().textContent=v;groups.append(r)}
 const body=$('analyticsTrades');body.replaceChildren();
 state.trades.forEach((t,i)=>{const row=document.createElement('tr');for(const v of [i+1,t.side===1?'Long':'Short',t.qty,signedMoney(t.net),t.initialRisk==null?'—':money(t.initialRisk),t.actualRisk==null?'—':money(t.actualRisk),t.realizedR==null?'—':t.realizedR.toFixed(2),t.mfePoints==null?'—':t.mfePoints.toFixed(2),t.maePoints==null?'—':t.maePoints.toFixed(2),t.setup||'—',t.style||'—']){row.insertCell().textContent=v}const btn=document.createElement('button');btn.textContent='Chart';btn.onclick=()=>{const frame=+$('frame').value,index=bars.findIndex(b=>b.t===Math.floor(t.start/frame)*frame);if(index>=0){offset=limitOffset(state.index-index-Math.floor(count/2));$('analyticsDialog').close();draw()}};row.insertCell().append(btn);const note=document.createElement('input');note.value=t.mistake||'';note.placeholder='Mistake / notes';note.onchange=()=>{t.mistake=note.value.slice(0,200);refresh()};row.insertCell().append(note);body.append(row)});
 $('analyticsDialog').showModal();
}
const presetIds=['qty','risk','reward','fee','slippage','slUnit','tpUnit','sizeMode','riskBudget','useSL','useTP','maxContracts','tp2Points','tp1Qty','autoBE','trailing'];
function savePreset(){
 if(!userKey)return;const data=Object.fromEntries(presetIds.map(id=>[id,$(id).type==='checkbox'?$(id).checked:$(id).value]));
 localStorage.setItem(userKey+':orderPreset',JSON.stringify(data));say('Order preset saved');
}
function loadPreset(){
 if(!userKey)return;const data=JSON.parse(localStorage.getItem(userKey+':orderPreset')||'{}');
 for(const id of presetIds)if(id in data){if($(id).type==='checkbox')$(id).checked=!!data[id];else $(id).value=data[id]}
 updateTicket();
}
function loadLimits(){
 state.limits??={loss:0,profit:0};
 $('dailyLoss').value=state.limits.loss;$('dailyProfit').value=state.limits.profit;
}
function changeLimits(){
 if(!state)return;
 const loss=$('dailyLoss').valueAsNumber,profit=$('dailyProfit').valueAsNumber;
 if(![loss,profit].every(v=>Number.isFinite(v)&&v>=0)){loadLimits();return}
 state.limits={loss,profit};const b=revealed().at(-1);
 if(b&&sessionGuard(state,b.c,b.rows.at(-1)[0]))say(state.guardLocked);
 refresh();
}
function setupPremium(){
 $('savePreset').onclick=savePreset;$('loadPreset').onclick=loadPreset;
 $('dailyLoss').onchange=$('dailyProfit').onchange=changeLimits;
 for(const id of ['qty','kind','symbol','level','limitPrice','risk','reward','fee','slippage','slUnit','tpUnit','sizeMode','riskBudget','useSL','useTP','maxContracts','tp2Points','tp1Qty','autoBE','trailing'])$(id).addEventListener('input',updateTicket);
 $('analytics').onclick=()=>{if(state)showAnalytics()};$('analyticsClose').onclick=()=>$('analyticsDialog').close();
 $('be').onclick=breakEven;$('cancelOrders').onclick=()=>cancelPending();
 $('reverse').onclick=()=>{if(!state?.position||state.guardLocked||state.order)return;const p=state.position,last=currentQuote(),time=revealed().at(-1).rows.at(-1)[0];const order={...p,kind:'Market',qty:p.qty*2,side:-p.side,risk:p.risk,reward:p.reward};executeMarket(state,order,adversePrice(last,order.side,p.slippage),time);state.orderHistory.push({...order,status:'Filled',eventTime:time});refresh()};
 const dateMove=delta=>{const select=$('date'),next=select.selectedIndex+delta;if(next>=0&&next<select.options.length){blindDay=false;select.classList.remove('blind');select.disabled=false;select.selectedIndex=next;requestDay()}};
 $('prevDay').onclick=()=>dateMove(-1);$('nextDay').onclick=()=>dateMove(1);
 $('randomDay').onclick=()=>{const select=$('date');if(!select.options.length)return;blindDay=true;select.classList.add('blind');select.disabled=true;select.selectedIndex=Math.floor(Math.random()*select.options.length);requestDay()};
 $('revealDate').onclick=()=>{blindDay=false;$('date').disabled=false;$('date').classList.remove('blind');syncDateEntry();draw();refresh()};
}
