'use strict';
const $=id=>document.getElementById(id);
const canvas=$('chart'), ctx=canvas.getContext('2d');
const worker=new Worker('engine.js?v=2');
let past=[],before,version=0,loading=false;
function loadEarlier(){
  if(!before||loading)return;
  loading=true;
  worker.postMessage({history:true,before,version,session:$('session').value,frame:+$('frame').value});
}
function revealed(){
  const bar=bars[state.index];
  if(!bar)return [];
  const partial=barsFor(bar.rows.slice(0,state.minute+1),+$('frame').value)[0];
  return [...bars.slice(0,state.index),partial];
}
function finished(){
  return !bars.length || (state.index===bars.length-1 && state.minute===bars[state.index].rows.length-1);
}
let userKey,db,source,rows=[],bars=[],state,key,timer,offset=0,count=80,scale,drag,cursor;
const say=text=>$('message').textContent=text;
const tick=n=>Math.round(n*4)/4;
const time=m=>new Date(((m+1440)%1440)*60000).toISOString().slice(11,16);
const money=n=>'$'+n.toFixed(2);
function setTheme(value){
  document.documentElement.dataset.theme=value;
  $('theme').value=value;
  localStorage.setItem('es-theme',value);
  draw();
}
$('theme').onchange=()=>setTheme($('theme').value);
$('ema').onchange=draw;
setTheme(localStorage.getItem('es-theme')==='light'?'light':'dark');
setupTools();
async function init(){
  const user=await TA.getUser();
  if(!user){say('ჯერ შედი ანგარიშში');return}
  userKey='replay:'+user.id;
  TA.sb.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')location.reload()});
  const request=indexedDB.open('academy-es',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('files');
  request.onsuccess=()=>{
    db=request.result;
    const read=db.transaction('files').objectStore('files').get(userKey);
    read.onsuccess=()=>{
      $('file').disabled=false;
      if(read.result)load(read.result);
      else say('აირჩიე წუთიანი ფაილი');
    };
  };
  request.onerror=()=>say('ბრაუზერის საცავი მიუწვდომელია');
}
function load(file){
  pause();
  source=file;
  $('workspace').hidden=true;
  $('file').disabled=true;
  say('მონაცემები მუშავდება…');
  worker.postMessage(file);
}
$('file').onchange=e=>{if(e.target.files.length)load(e.target.files[0])};
worker.onmessage=({data})=>{
  if(data.history){
    if(data.version!==version)return;
    past=data.history.concat(past);
    before=data.before;
    loading=false;
    draw();
    return;
  }
  if(data.error){say(data.error);$('file').disabled=false;return}
  if(data.dates){
    const write=db.transaction('files','readwrite').objectStore('files').put(source,userKey);
    write.onerror=()=>say('ფაილი ვერ შეინახა');
    $('file').disabled=false;
    $('date').replaceChildren(...data.dates.map(d=>new Option(d,d)));
    const saved=JSON.parse(localStorage.getItem(userKey)||'{}');
    $('date').value=data.dates.includes(saved.date)?saved.date:data.dates[0];
    $('session').value=saved.session||'RTH';
    $('frame').value=saved.frame||'5';
    say(data.dates.length+' დღე · ET');
    requestDay();
  }else if(data.date===$('date').value){
    rows=data.rows;
    $('workspace').hidden=false;
    openSession();
  }
};
function requestDay(){
  pause();
  $('workspace').inert=true;
  worker.postMessage($('date').value);
}
function openSession(){
  pause();
  $('workspace').inert=false;
  const date=$('date').value,session=$('session').value,frame=$('frame').value;
  const active=session==='ETH'?rows:rows.filter(([m])=>m>=570&&m<960);
  bars=barsFor(active,+frame);
  key=[userKey,source.name,source.size,source.lastModified,date,session,frame].join(':');
  localStorage.setItem(userKey,JSON.stringify({date,session,frame}));
  state=JSON.parse(localStorage.getItem(key)||'null')||{index:0,trades:[]};
  if(state.minute==null){
    state.minute=bars.length&&localStorage.getItem(key)?bars[state.index].rows.length-1:0;
  }
  state.shapes??=[];
  version++;
  past=[];
  loading=false;
  before=date;
  loadEarlier();
  resetTools();
  offset=0;
  cursor=drag=null;
  $('level').value=revealed().at(-1)?.c??'';
  refresh();
}
$('date').onchange=requestDay;
$('session').onchange=$('frame').onchange=openSession;
function pause(){
  clearInterval(timer);
  timer=null;
  $('play').textContent='▶ დაწყება';
}
function advance(){
  if(finished())return pause();
  if(state.minute===bars[state.index].rows.length-1){
    state.index++;
    state.minute=0;
  }else state.minute++;
  const bar=bars[state.index];
  const stop=$('stride').value==='minute'?state.minute:bar.rows.length-1;
  for(;state.minute<=stop;state.minute++)processMinute(state,bar.rows[state.minute]);
  state.minute=stop;
  if(finished()){
    pause();
    state.order=null;
    if(state.position)closeTrade(state,bar.c,bar.rows.at(-1)[0],'End');
  }
  offset=0;
  refresh();
}
$('play').onclick=()=>{
  if(timer)return pause();
  timer=setInterval(advance,+$('speed').value);
  $('play').textContent='Ⅱ პაუზა';
};
$('speed').onchange=()=>{if(timer){pause();$('play').click()}};
$('step').onclick=()=>{pause();advance()};
$('reset').onclick=()=>{
  pause();
  if(confirm('ამ სესიის შედეგები გასუფთავდეს?')){
    localStorage.removeItem(key);
    openSession();
  }
};
$('fit').onclick=()=>{offset=0;count=80;draw()};
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();
$('kind').onchange=()=>{$('level').disabled=$('kind').value==='Market'};
function submit(side){
  const kind=$('kind').value;
  const [level,qty,risk,reward,fee]=['level','qty','risk','reward','fee'].map(id=>$(id).valueAsNumber);
  const last=revealed().at(-1).c;
  if(!Number.isInteger(qty)||qty<1||!(fee>=0)||![risk,reward].every(n=>n>0&&tick(n)===n))
    return say('შეამოწმე რაოდენობა, ხარჯი და SL/TP');
  if(kind!=='Market'&&(!(level>0)||tick(level)!==level||(level-last)*side*(kind==='Stop'?1:-1)<=0))
    return say('ფასი არასწორია · შეცვალე დონე ან Stop / Limit');
  state.order={kind,level:kind==='Market'?last:level,side,qty,risk,reward,fee};
  say('ორდერი მიღებულია');
  refresh();
}
$('buy').onclick=()=>submit(1);
$('sell').onclick=()=>submit(-1);
$('exit').onclick=()=>{
  const b=revealed().at(-1);
  if(state.position)closeTrade(state,b.c,b.rows.at(-1)[0],'Manual');
  state.order=null;
  refresh();
};
function refresh(){
  try{localStorage.setItem(key,JSON.stringify(state))}catch{pause();say('შედეგი ვერ შეინახა')}
  const b=revealed().at(-1),p=state.position,o=state.order,t=state.trades;
  $('clock').textContent=b?time(b.rows.at(-1)[0])+' ET':'მონაცემები არ არის';
  $('step').disabled=$('play').disabled=finished();
  $('buy').disabled=$('sell').disabled=!!(p||o)||$('step').disabled;
  $('exit').disabled=!p&&!o;
  $('exit').textContent=p?'პოზიციის დახურვა':'ორდერის გაუქმება';
  const side=(p||o)?.side===1?'Buy':'Sell';
  $('position').textContent=p?side+' × '+p.qty+' · '+p.entry+' · '+money((b.c-p.entry)*p.side*p.qty*50-p.fee*p.qty):o?side+' '+o.kind+' × '+o.qty:'ღია პოზიცია არ არის';
  const net=t.reduce((sum,x)=>sum+x.net,0);
  $('stats').textContent=t.length+' გარიგება · მოგებული '+(t.length?Math.round(100*t.filter(x=>x.net>0).length/t.length):0)+'% · წმინდა '+money(net);
  updatePanel();
  $('log').replaceChildren(...t.slice().reverse().map(x=>{
    const line=document.createElement('p');
    line.textContent=time(x.start)+' – '+time(x.time)+' · '+(x.side===1?'Long':'Short')+' × '+x.qty+' · '+x.entry+' → '+x.price+' · '+x.reason+' · '+money(x.net);
    return line;
  }));
  draw();
}
function updatePanel(){
  const mode=$('panel').value;
  $('log').hidden=mode!=='history';
  $('summary').hidden=mode==='history';
  const p=state.position,o=state.order;
  if(mode==='open'){
    $('summary').textContent=p?$('position').textContent+' · Entry '+p.entry+' · SL '+p.stop+' · TP '+p.target:'ღია პოზიცია არ არის';
  }else if(mode==='pending'){
    $('summary').textContent=o?$('position').textContent+(o.kind==='Market'?' · შემდეგ გახსნაზე':' · '+o.level)+' · SL '+o.risk+' pts · TP '+o.reward+' pts':'მომლოდინე ორდერი არ არის';
  }
}
$('panel').onchange=updatePanel;
$('export').onclick=()=>{
  const csv=['date,session,frame,start,end,side,qty,entry,exit,reason,netUSD',...state.trades.map(x=>[$('date').value,$('session').value,$('frame').value,time(x.start),time(x.time),x.side,x.qty,x.entry,x.price,x.reason,x.net.toFixed(2)].join(','))];
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([csv.join('\n')],{type:'text/csv'}));
  a.download='ES-'+$('date').value+'.csv';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};

function draw(){
  const w=canvas.clientWidth,h=canvas.clientHeight,d=devicePixelRatio;
  if(!w||!state)return;
  if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
    canvas.width=Math.round(w*d);
    canvas.height=Math.round(h*d);
  }
  ctx.setTransform(d,0,0,d,0,0);
  ctx.clearRect(0,0,w,h);
  $('quote').textContent='';
  if(!bars.length){scale=null;return}
  const end=state.index-offset;
  const start=Math.max(-past.length,end-count+1);
  if(start<=-past.length+25)loadEarlier();
  const visible=past.slice(past.length+Math.min(0,start),past.length+Math.min(0,end+1));
  if(end>=0)visible.push(...revealed().slice(Math.max(0,start),end+1));
  const origin=count-visible.length;
  const xAt=index=>(index-start+origin+.6)*dx;
  const levels={};
  const p=state.position,o=state.order;
  if(p)Object.assign(levels,{entry:p.entry,stop:p.stop,target:p.target});
  if(o&&o.kind!=='Market')levels.level=o.level;
  const low=Math.min(...visible.map(b=>b.l),...Object.values(levels));
  const high=Math.max(...visible.map(b=>b.h),...Object.values(levels));
  const pad=Math.max(2,(high-low)*.12);
  const top=high+pad,unit=(h-54)/(high-low+2*pad);
  const dx=(w-78)/count;
  scale=drag?.scale||{y:n=>30+(top-n)*unit,price:y=>tick(top-(y-30)/unit),dx,levels};
  const {y,price}=scale;
  function line(x1,y1,x2,y2,color){
    ctx.strokeStyle=color;
    ctx.beginPath();
    ctx.moveTo(x1,y1);
    ctx.lineTo(x2,y2);
    ctx.stroke();
  }
  const colors=getComputedStyle(document.documentElement);
  const axis=colors.getPropertyValue('--axis');
  const grid=colors.getPropertyValue('--grid');
  ctx.font='11px monospace';
  ctx.fillStyle=axis;
  for(let i=1;i<9;i++){
    const n=price(30+i*(h-54)/9);
    line(0,y(n),w-65,y(n),grid);
    ctx.fillText(n.toFixed(2),w-61,y(n)+4);
  }
  let hover=visible.at(-1);
  if($('ema').checked){
    let ema;
    for(const b of [...past.slice(Math.max(0,past.length+start-120),past.length+Math.min(0,start)),...revealed().slice(Math.max(0,start-120),Math.max(0,start)),...visible]){
      ema=ema===undefined?b.c:ema+(b.c-ema)*2/21;
      b.ema=ema;
    }
  }
  visible.forEach((b,i)=>{
    const x=xAt(start+i);
    const date=b.date||$('date').value;
    if(!i||date!==(visible[i-1].date||$('date').value)){
      line(x-dx/2,25,x-dx/2,h-18,'#887445');
      ctx.fillStyle='#d7b97e';
      ctx.fillText(date.slice(5),x,40);
    }
    if($('ema').checked && b.ema!==undefined && i && visible[i-1].ema!==undefined)
      line(x-dx,y(visible[i-1].ema),x,y(b.ema),'#e7aa41');
    if(cursor&&Math.abs(cursor.x-x)<dx/2)hover=b;
    const color=b.c>=b.o?'#36bda0':'#eb6572';
    line(x,y(b.h),x,y(b.l),color);
    ctx.fillStyle=color;
    ctx.fillRect(x-dx*.34,y(Math.max(b.o,b.c)),Math.max(1,dx*.68),Math.max(1,Math.abs(y(b.c)-y(b.o))));
    if(i%Math.ceil(65/dx)===0){
      ctx.fillStyle=axis;
      ctx.fillText(time(b.t),Math.max(0,x-14),h-7);
    }
  });
  $('quote').textContent=(hover.date||$('date').value)+' '+time(hover.t)+' O '+hover.o+' H '+hover.h+' L '+hover.l+' C '+hover.c;
  function mark(label,n,color){
    line(0,y(n),w,y(n),color);
    ctx.fillStyle=color;
    ctx.fillRect(w-108,y(n)-9,108,18);
    ctx.fillStyle='#101318';
    ctx.fillText(label+' '+n.toFixed(2),w-104,y(n)+4);
  }
  mark('ES',visible.at(-1).c,'#a6b7cb');
  for(const [name,n] of Object.entries(levels)){
    mark(({entry:'Entry',stop:'SL',target:'TP',level:o?.kind})[name],n,name==='stop'?'#ff7883':name==='target'?'#45d4ac':'#e9c37b');
  }
  scale.indexAt=x=>Math.round(x/dx-.6)+start-origin;
  renderTools(ctx,xAt,y,w,h);
  if(cursor&&!drag?.handle){
    ctx.setLineDash([4,4]);
    line(cursor.x,0,cursor.x,h,'#8493a8');
    mark('',price(cursor.y),'#bec7d3');
    ctx.setLineDash([]);
  }
}
new ResizeObserver(draw).observe(canvas);
canvas.onwheel=e=>{
  e.preventDefault();
  count=Math.max(12,Math.min(300,Math.round(count*(e.deltaY>0?1.15:.87))));
  draw();
};
canvas.onpointerdown=e=>{
  if(!scale||drag)return;
  if(startTool(e))return;
  pause();
  canvas.setPointerCapture(e.pointerId);
  const handle=Object.keys(scale.levels).find(k=>k!=='entry'&&Math.abs(scale.y(scale.levels[k])-e.offsetY)<10);
  drag={x:e.offsetX,y:e.offsetY,offset,handle,scale};
};
canvas.onpointermove=e=>{
  cursor={x:e.offsetX,y:e.offsetY};
  if(moveTool(e))return;
  if(drag){
    const n=scale.price(cursor.y);
    const p=state.position,o=state.order;
    if(drag.handle==='level'){
      if(o&&n>0&&(n-revealed().at(-1).c)*o.side*(o.kind==='Stop'?1:-1)>0)o.level=n;
    }else if(drag.handle){
      if(p&&(n-revealed().at(-1).c)*p.side*(drag.handle==='stop'?-1:1)>0)p[drag.handle]=n;
    }else offset=Math.max(0,Math.min(Math.max(0,past.length+state.index-5),drag.offset+Math.round((cursor.x-drag.x)/scale.dx)));
  }
  draw();
};
canvas.onpointerup=e=>{
  if(endTool(e))return;
  if(!drag)return;
  if(!drag.handle&&Math.hypot(e.offsetX-drag.x,e.offsetY-drag.y)<5)$('level').value=scale.price(e.offsetY);
  drag=null;
  cursor=null;
  refresh();
};
canvas.onpointercancel=()=>{cancelTool();drag=cursor=null;refresh()};
canvas.onpointerleave=()=>{cursor=null;draw()};
window.addEventListener('keydown',e=>{
  if(!state||e.target.closest('input,select,textarea')||$('workspace').inert)return;
  if(e.key==='Escape')cancelTool();
  if(e.key==='ArrowRight')$('step').click();
  if(e.code==='Space'&&!e.target.closest('button')){e.preventDefault();$('play').click()}
});
init().catch(()=>say('ანგარიში ვერ გაიხსნა'));
