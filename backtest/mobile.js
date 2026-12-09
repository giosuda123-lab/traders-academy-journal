'use strict';
function mobilePinchView(base,now,available,left,right){
 const span=Math.max(1,right-left),ratio=(base.centerX-left)/span,newRatio=(now.centerX-left)/span;
 const factor=Math.max(.05,Math.min(20,now.distance/Math.max(8,base.distance)));
 const count=Math.max(1,Math.min(available,Math.round(base.count/factor)));
 const offset=base.offset+(base.count-count)*(1-ratio)+(newRatio-ratio)*count;
 return {count,offset,vertical:base.vertical+now.centerY-base.centerY};
}
function setupMobileWorkspace(){
 const media=matchMedia('(max-width: 900px) and (pointer: coarse), (max-width: 760px), (max-width: 1100px) and (max-height: 600px) and (pointer: coarse)');
 const root=$('workspace'),nav=root.querySelector('nav'),menu=$('mobileMenu'),drawings=$('mobileDrawings'),ticket=$('ticketPanel');
 let mobile=false,prior=null,crosshair=false;
 const editable=el=>!!el?.closest?.('input,textarea,select,[contenteditable=true]');
 root.addEventListener('selectstart',e=>{if(mobile&&!editable(e.target))e.preventDefault()});
 root.addEventListener('contextmenu',e=>{if(mobile&&!editable(e.target)){e.preventDefault();e.stopPropagation()}},true);
 const closeMenu=()=>{if(menu.open)menu.close()};
 const closeTicket=()=>{ticket.hidden=true;root.classList.add('ticket-closed');root.classList.remove('mobile-ticket-open')};
 function layout(){
  if(media.matches===mobile)return;
  mobile=media.matches;root.classList.toggle('mobile-workspace',mobile);
  if(mobile){
   prior={ticket:ticket.hidden,log:$('log').hidden};
   closeTicket();$('log').hidden=true;root.classList.remove('mobile-log-open');
  }else if(prior){
   closeMenu();if(drawings.open)drawings.close();
   ticket.hidden=prior.ticket;$('log').hidden=prior.log;root.classList.toggle('ticket-closed',ticket.hidden);
   root.classList.remove('mobile-ticket-open','mobile-log-open');prior=null;
  }
  $('collapse').textContent=$('log').hidden?'▴ Panel':'▾ Panel';
  if(state){if(mobile&&!researchMode&&count>45){count=defaultChartCount();offset=initialOffset()}draw()}
 }
 const oldTicket=$('ticket').onclick,oldCollapse=$('collapse').onclick;
 $('ticket').onclick=()=>{if(!mobile)return oldTicket();closeMenu();if(researchMode)return;if(ticket.hidden){ticket.hidden=false;root.classList.remove('ticket-closed');root.classList.add('mobile-ticket-open')}else closeTicket()};
 $('collapse').onclick=()=>{if(!mobile)return oldCollapse();$('log').hidden=!$('log').hidden;root.classList.toggle('mobile-log-open',!$('log').hidden);$('collapse').textContent=$('log').hidden?'▴ Panel':'▾ Panel'};
 $('mobileTicketClose').onclick=closeTicket;$('mobileBackdrop').onclick=()=>{closeTicket();$('log').hidden=true;root.classList.remove('mobile-log-open');$('collapse').textContent='▴ Panel'};
 $('mobileSettings').onclick=()=>menu.showModal();$('mobileMenuClose').onclick=closeMenu;
 $('mobileDraw').onclick=()=>{const grid=$('mobileDrawGrid');grid.replaceChildren();for(const original of $('tools').querySelectorAll('button')){const b=document.createElement('button');b.type='button';const icon=document.createElement('strong'),label=document.createElement('span');icon.textContent=original.textContent;label.textContent=original.title;b.append(icon,label);b.classList.toggle('active',original.getAttribute('aria-pressed')==='true');b.onclick=()=>{drawings.close();crosshair=false;$('mobileCrosshair').setAttribute('aria-pressed','false');cursor=null;original.click()};grid.append(b)}drawings.showModal()};
 $('mobileDrawClose').onclick=()=>drawings.close();
 $('mobileCrosshair').onclick=()=>{crosshair=!crosshair;$('mobileCrosshair').setAttribute('aria-pressed',String(crosshair));if(crosshair){cancelTool();chooseTool('pan')}else{cursor=null;$('chartMenu').hidden=true;draw()}};
 $('mobileTrade').onclick=()=>$('ticket').click();$('mobileOrders').onclick=()=>$('collapse').click();
 $('mobileFit').onclick=()=>$('fit').click();
 // Keep original controls and IDs; temporarily move less-used controls into a modal on mobile.
 const slots=[];
 for(const el of [...nav.children]){
  if(['researchMode','manualDate','date','frame','mobileSettings','mobileDraw','mobileCrosshair'].includes(el.id))continue;
  const marker=document.createComment('mobile-control');el.before(marker);slots.push({el,marker});
 }
 const replay=$('replayBar');
 for(const el of [...replay.children]){
  if(['play','step','speed','mobileFit','mobileTrade','mobileOrders'].includes(el.id))continue;
  const marker=document.createComment('mobile-replay-control');el.before(marker);slots.push({el,marker});
 }
 function moveControls(){
  for(const {el,marker} of slots){if(media.matches)$('mobileControlGrid').append(el);else marker.after(el)}
 }
 function onMedia(){moveControls();layout()}
 media.addEventListener?.('change',onMedia);if(!media.addEventListener)media.addListener?.(onMedia);onMedia();
 const original={down:canvas.onpointerdown,move:canvas.onpointermove,up:canvas.onpointerup,cancel:canvas.onpointercancel,leave:canvas.onpointerleave};
 const touches=new Map();let pinch=null,hold=null,held=false,first=null,inspecting=false;
 const clearHold=()=>{if(hold!==null)clearTimeout(hold);hold=null};
 const xy=e=>({x:e.offsetX,y:e.offsetY});
 const pair=()=>{const [a,b]=[...touches.values()];return {centerX:(a.x+b.x)/2,centerY:(a.y+b.y)/2,distance:Math.hypot(a.x-b.x,a.y-b.y)}};
 const release=e=>{if(canvas.hasPointerCapture?.(e.pointerId))canvas.releasePointerCapture(e.pointerId)};
 canvas.addEventListener('touchstart',e=>{if(mobile&&e.cancelable)e.preventDefault()},{passive:false});
 canvas.onpointerdown=e=>{
  if(e.pointerType!=='touch'||!mobile)return original.down(e);
  if(e.cancelable)e.preventDefault();
  if(!state||!scale||root.inert)return;
  if(touches.size&&(!first||tool!=='pan'||shapeDrag||drag?.handle||held))return;
  touches.set(e.pointerId,xy(e));clearHold();
  if(touches.size===2&&tool==='pan'&&!shapeDrag&&!drag?.handle){
   pause();drag=null;cursor=null;inspecting=false;pinch={...pair(),count,offset,vertical};for(const id of touches.keys())canvas.setPointerCapture(id);return;
  }
  if(touches.size>1)return;
  held=false;first={...xy(e),id:e.pointerId};
  if(crosshair&&tool==='pan'&&!hitShape(e)&&e.offsetX>=plotLeft()&&e.offsetX<plotRight(canvas.clientWidth)){
   pause();$('chartMenu').hidden=true;inspecting=true;canvas.setPointerCapture(e.pointerId);cursor=xy(e);queueDraw();return;
  }
  original.down(e);
  if(tool==='pan'&&drag&&!drag.axis&&!drag.handle&&!shapeDrag){
   hold=setTimeout(()=>{hold=null;if(touches.size!==1||!first||!drag||drag.handle)return;drag=null;crosshair=true;$('mobileCrosshair').setAttribute('aria-pressed','true');inspecting=true;cursor={x:first.x,y:first.y};queueDraw()},420);
  }
 };
 canvas.onpointermove=e=>{
  if(e.pointerType!=='touch'||!mobile)return original.move(e);
  if(!touches.has(e.pointerId))return;touches.set(e.pointerId,xy(e));
  if(pinch&&touches.size>=2){
   const perDay=Math.ceil(($('session').value==='RTH'?390:1380)/+$('frame').value),available=Math.max(pinch.count,past.length+state.index+1,allReplayDates.length*perDay);
   const v=mobilePinchView(pinch,pair(),available,plotLeft(),plotRight(canvas.clientWidth));count=v.count;offset=limitOffset(v.offset);vertical=v.vertical;queueDraw();return;
  }
  if(touches.size>1||held||pinch)return;
  if(first&&Math.hypot(e.offsetX-first.x,e.offsetY-first.y)>7)clearHold();
  if(inspecting){cursor=xy(e);queueDraw();return}
  original.move(e);
 };
 function endTouch(e,cancelled){
  if(e.pointerType!=='touch'||!mobile)return (cancelled?original.cancel:original.up)(e);
  if(!touches.has(e.pointerId))return;
  clearHold();touches.delete(e.pointerId);
  if(pinch){release(e);if(!touches.size){pinch=null;first=null;cursor=null;draw()}return}
  if(held||inspecting){release(e);if(!touches.size){held=false;inspecting=false;first=null;if(cancelled){cursor=null;draw()}}return}
  if(touches.size)return;
  first=null;(cancelled?original.cancel:original.up)(e);
 }
 canvas.onpointerup=e=>endTouch(e,false);canvas.onpointercancel=e=>endTouch(e,true);
 canvas.onpointerleave=e=>{if(e.pointerType==='touch'&&mobile&&(touches.size||crosshair))return;original.leave(e)};
}
