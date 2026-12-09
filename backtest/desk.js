'use strict';
const pointValue=p=>p.symbol==='MES'?5:50;
const contract=p=>p.symbol||'ES';
let tab='open',vertical=0,zoomY=1;
const dates=new Map();
function localStamp(m,date=$('date').value){
  const zone=$('zone').value;
  const key=date+zone+m;
  if(dates.has(key))return dates.get(key);
  // ES sessions run Sunday evening through Friday. NY changes offset on Sunday before open.
  const day=Date.parse(date);
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hour:'2-digit'}).format(day+12*3600000));
  const instant=day+((12-hour)*60+m)*60000;
  const value=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(instant);
  dates.set(key,value);
  return value;
}
function updatePanel(){
  const {position:p,order:o,trades}=state;
  for(const button of document.querySelectorAll('[data-tab]')){
    button.setAttribute('aria-pressed',button.dataset.tab===tab);
    button.querySelector('b').textContent=({open:+!!p,pending:+!!o,history:trades.length,orders:state.orderHistory?.length||0})[button.dataset.tab];
  }
  const items=tab==='open'?(p?[p]:[]):tab==='pending'?(o?[o]:[]):tab==='orders'?(state.orderHistory||[]).slice().reverse():trades.slice().reverse();
  const table=$('ledger');
  const stamp=[key,tab,trades.length,$('zone').value].join('|');
  if(tab==='history'&&table.dataset.stamp===stamp&&table.lastTrade===trades.at(-1))return;
  table.lastTrade=trades.at(-1);
  table.dataset.stamp=stamp;
  const body=document.createDocumentFragment();
  const last=revealed().at(-1)?.c;
  for(const item of items){
    const row=document.createElement('tr');
    const net=item.net??(item.entry!=null?(last-item.entry)*item.side*item.qty*pointValue(item)-item.fee*item.qty:null);
    const price=item.entry??item.level;
    const fields=[contract(item),item.side===1?'Buy':'Sell',item.qty,item.kind,
      item.start==null?'—':localStamp(item.start),price.toFixed(2),
      item.stop??(Number.isFinite(item.risk)&&item.entry==null?price-item.side*item.risk:'—'),item.target??(Number.isFinite(item.reward)&&item.entry==null?price+item.side*item.reward:'—'),
      (item.time??item.eventTime)==null?'—':localStamp(item.time??item.eventTime),item.price??item.fill??last,item.status||item.reason||'—',net==null?'—':money(net)];
    fields.forEach((value,i)=>{
      const cell=row.insertCell();
      cell.textContent=value;
      if(i===1||i===11&&net!=null)cell.className=(i===1?item.side:net)>=0?'positive':'negative';
    });
    body.append(row);
  }
  table.tBodies[0].replaceChildren(body);
  table.hidden=!items.length;
  $('empty').hidden=!!items.length;
  $('empty').textContent={open:'ღია პოზიცია არ არის',pending:'მომლოდინე ორდერი არ არის',history:'დასრულებული გარიგებები აქ გამოჩნდება',orders:'ორდერების ისტორია ცარიელია'}[tab];
}
function setTab(name){
  tab=name;
  updatePanel();
}
function markers(ctx,xAt,y,w,h){
  if(!$('marks').checked)return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(plotLeft(),0,plotRight(w)-plotLeft(),h-18);
  ctx.clip();
  function point(m,price){
    return [xAt(bars.findIndex(b=>b.t===Math.floor(m/+$('frame').value)*+$('frame').value)),y(price)];
  }
  function arrow([x,v],side){
    ctx.fillStyle=side===1?'#3286fa':'#f35368';
    ctx.beginPath();
    ctx.moveTo(x,v);
    ctx.lineTo(x-6,v+side*9);
    ctx.lineTo(x+6,v+side*9);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(x-2,v+side*9,4,side*6);
  }
  for(const t of state.trades){
    const start=point(t.start,t.entry),end=point(t.time,t.price);
    ctx.strokeStyle=t.net>=0?'#159d83':'#e95969';
    ctx.setLineDash([4,3]);
    ctx.beginPath();
    ctx.moveTo(...start);
    ctx.lineTo(...end);
    ctx.stroke();
    arrow(start,t.side);
    arrow(end,-t.side);
  }
  if(state.position)arrow(point(state.position.start,state.position.entry),state.position.side);
  ctx.restore();
}
function setupDesk(){
  for(const button of document.querySelectorAll('[data-tab]'))button.onclick=()=>setTab(button.dataset.tab);
  $('zone').value=localStorage.getItem('es-zone')||'America/New_York';
  $('zone').onchange=()=>{localStorage.setItem('es-zone',$('zone').value);refresh()};
  $('marks').checked=localStorage.getItem('es-marks')!=='off';
  $('marks').onchange=()=>{localStorage.setItem('es-marks',$('marks').checked?'on':'off');draw()};
  $('kind').onchange();
  $('chart').ondblclick=()=>$('fit').click();
}