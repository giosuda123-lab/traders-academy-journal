'use strict';
function mobilePinchView(base,now,available,left,right){
 const span=Math.max(1,right-left),ratio=(base.centerX-left)/span,newRatio=(now.centerX-left)/span;
 const factor=Math.max(.05,Math.min(20,now.distance/Math.max(8,base.distance)));
 const count=Math.max(1,Math.min(available,base.count/factor));
 const offset=base.offset+(base.count-count)*(1-ratio)+(newRatio-ratio)*count;
 return {count,offset,vertical:base.vertical+now.centerY-base.centerY};
}
function inertialDelta(velocity,ms,decay=0.0045){const duration=Math.max(0,Math.min(40,ms));const factor=Math.exp(-decay*duration);return {distance:velocity*(1-factor)/decay,velocity:velocity*factor};}
function updateMobileTradeStatus(p,unreal){const el=$('mobileTradePnl');if(!el)return;el.textContent=p?(unreal>=0?'+':'−')+'$'+Math.abs(unreal).toFixed(2):'Flat';el.dataset.sign=p?(unreal>=0?'positive':'negative'):'flat';$('mobileFlatten').disabled=!state||(!p&&!state.order)||researchMode;}
function setupMobileWorkspace(){
 const media=matchMedia('(max-width: 900px) and (pointer: coarse), (max-width: 760px), (max-width: 1100px) and (max-height: 600px) and (pointer: coarse)');
 const root=$('workspace'),nav=root.querySelector('nav'),menu=$('mobileMenu'),drawings=$('mobileDrawings'),ticket=$('ticketPanel');
 let mobile=false,prior=null;
 function dismissCrosshair(){cursor=null;$('mobileCrosshair').setAttribute('aria-pressed','false');$('chartMenu').hidden=true;hideCrosshairOrder();}
 let motionId=0,velocity=0,lastMotion=null,flingFrame=null;
 function stopFling(){motionId++;if(flingFrame!==null){cancelAnimationFrame(flingFrame);flingFrame=null;}velocity=0;lastMotion=null;}
 function lockViewRange(){if(autoScale&&scale?.range){manualRange={...scale.range};autoScale=false;$('autoScale').setAttribute('aria-pressed','false');}}
 function startFling(v){const token=++motionId,session=state,at=state.index,minute=state.minute;let last=performance.now();if(Math.abs(v)<.12)return;function step(now){if(token!==motionId||!mobile||state!==session||state.index!==at||state.minute!==minute||!scale||drag||shapeDrag||draft||labelDrag||timer){flingFrame=null;return;}const x=inertialDelta(v,now-last);last=now;v=x.velocity;const before=offset;offset=limitOffset(offset+x.distance/scale.dx);draw();if(Math.abs(v)>.015&&Math.abs(offset-before)>.0001)flingFrame=requestAnimationFrame(step);else flingFrame=null;}flingFrame=requestAnimationFrame(step);}
 const editable=el=>!!el?.closest?.('input,textarea,select,[contenteditable=true]');
 root.addEventListener('selectstart',e=>{if(mobile&&!editable(e.target))e.preventDefault()});
 root.addEventListener('contextmenu',e=>{if(mobile&&!editable(e.target)){e.preventDefault();e.stopPropagation()}},true);
 const closeMenu=()=>{if(menu.open)menu.close()};
 const closeTicket=()=>{ticket.hidden=true;root.classList.add('ticket-closed');root.classList.remove('mobile-ticket-open')};
 function layout(){
  if(media.matches===mobile)return;
  stopFling();
  mobile=media.matches;root.classList.toggle('mobile-workspace',mobile);
  if(mobile){
   prior={ticket:ticket.hidden,log:$('log').hidden};
   closeTicket();$('log').hidden=true;root.classList.remove('mobile-log-open');
  }else if(prior){
   closeMenu();if(drawings.open)drawings.close();market.style.left='';market.style.top='';
   ticket.hidden=prior.ticket;$('log').hidden=prior.log;root.classList.toggle('ticket-closed',ticket.hidden);
   root.classList.remove('mobile-ticket-open','mobile-log-open');prior=null;
  }
  $('collapse').textContent=$('log').hidden?'▴ Panel':'▾ Panel';
  if(state){if(mobile&&!researchMode&&count>45){count=defaultChartCount();offset=initialOffset()}draw()}
 }
 const oldTicket=$('ticket').onclick,oldCollapse=$('collapse').onclick;
 $('ticket').onclick=()=>{if(!mobile)return oldTicket();closeMenu();if(researchMode)return;if(ticket.hidden){ticket.hidden=false;root.classList.remove('ticket-closed');root.classList.add('mobile-ticket-open')}else closeTicket()};
 $('collapse').onclick=()=>{if(!mobile)return oldCollapse();stopFling();$('log').hidden=!$('log').hidden;root.classList.toggle('mobile-log-open',!$('log').hidden);$('collapse').textContent=$('log').hidden?'▴ Panel':'▾ Panel'};
 $('mobileTicketClose').onclick=closeTicket;$('mobileBackdrop').onclick=()=>{closeTicket();$('log').hidden=true;root.classList.remove('mobile-log-open');$('collapse').textContent='▴ Panel'};
 $('mobileSettings').onclick=()=>{stopFling();menu.showModal()};$('mobileMenuClose').onclick=closeMenu;
 const favoritesKey='es-mobile-favorites-v2';let favorites=['line','horizontal','box','long','short','measure'];try{const saved=JSON.parse(localStorage.getItem(favoritesKey)||'null');if(Array.isArray(saved))favorites=saved.filter(v=>typeof v==='string').slice(0,10)}catch{}
 const originals=()=>[...$('tools').querySelectorAll('button')];
 function useTool(original){stopFling();if(drawings.open)drawings.close();dismissCrosshair();original.click();renderFavorites();}
 function renderFavorites(){const strip=$('mobileFavoriteStrip');strip.replaceChildren();for(const id of favorites){const original=originals().find(b=>b.dataset.mode===id);if(!original)continue;const b=document.createElement('button');b.type='button';b.textContent=original.textContent;b.title=original.title;b.setAttribute('aria-label',original.title);b.setAttribute('aria-pressed',String(tool===id));b.onclick=()=>useTool(original);strip.append(b)}}
 function toggleFavorite(id){favorites=favorites.includes(id)?favorites.filter(x=>x!==id):favorites.length<10?[...favorites,id]:favorites;try{localStorage.setItem(favoritesKey,JSON.stringify(favorites))}catch{}renderFavorites();renderDrawingMenu();}
 function renderDrawingMenu(){const grid=$('mobileDrawGrid');grid.replaceChildren();const groups=[['Navigation',['pan']],['Lines',['line','horizontal','vertical','ray','channel','arrow']],['Analysis',['measured','label','dateRange','measure','fib','long','short']],['Shapes & text',['box','pen','text']],['Undo / redo',[]]];for(const [title,ids] of groups){const titleEl=document.createElement('h4');titleEl.textContent=title;grid.append(titleEl);for(const original of originals().filter(b=>ids.length?ids.includes(b.dataset.mode):!b.dataset.mode)){const row=document.createElement('div');row.className='mobile-tool-item';const b=document.createElement('button');b.type='button';const icon=document.createElement('strong'),label=document.createElement('span');icon.textContent=original.textContent;label.textContent=original.title;b.append(icon,label);b.classList.toggle('active',original.getAttribute('aria-pressed')==='true');b.onclick=()=>useTool(original);row.append(b);if(original.dataset.mode&&original.dataset.mode!=='pan'){const star=document.createElement('button');star.type='button';star.className='favorite-star';star.textContent=favorites.includes(original.dataset.mode)?'★':'☆';star.setAttribute('aria-label','Toggle favorite '+original.title);star.onclick=()=>toggleFavorite(original.dataset.mode);row.append(star)}grid.append(row)}}}
 $('mobileDraw').onclick=()=>{stopFling();renderDrawingMenu();drawings.showModal()};
 $('mobileFavoritesToggle').onclick=()=>{const strip=$('mobileFavoriteStrip');strip.hidden=!strip.hidden;$('mobileFavoritesToggle').setAttribute('aria-expanded',String(!strip.hidden));};
 renderFavorites();
 $('mobileTradeToggle').onclick=()=>{root.classList.toggle('mobile-trade-minimized');$('mobileTradeToggle').textContent=root.classList.contains('mobile-trade-minimized')?'Trade ▸':'Trade ▾';};
 $('mobileFlatten').onclick=()=>{if(state&&!researchMode&&(state.position||state.order)&&confirm('დაიხუროს პოზიცია და გაუქმდეს ყველა ორდერი?'))$('exit').click()};
 const market=$('chartMarket'),grip=$('mobileTradeGrip');let marketDrag=null;
 grip.onpointerdown=e=>{if(!mobile)return;stopFling();e.preventDefault();e.stopPropagation();marketDrag={id:e.pointerId,x:e.clientX,y:e.clientY,left:market.offsetLeft,top:market.offsetTop};grip.setPointerCapture(e.pointerId)};
 grip.onpointermove=e=>{if(marketDrag?.id!==e.pointerId)return;const parent=market.parentElement;market.style.left=Math.max(0,Math.min(parent.clientWidth-market.offsetWidth,marketDrag.left+e.clientX-marketDrag.x))+'px';market.style.top=Math.max(0,Math.min(parent.clientHeight-market.offsetHeight-22,marketDrag.top+e.clientY-marketDrag.y))+'px';};
 grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=()=>{marketDrag=null};
 new ResizeObserver(()=>{if(!mobile||!market.style.left)return;const p=market.parentElement;market.style.left=Math.max(0,Math.min(p.clientWidth-market.offsetWidth,market.offsetLeft))+'px';market.style.top=Math.max(0,Math.min(p.clientHeight-market.offsetHeight-22,market.offsetTop))+'px';}).observe(canvas);
 $('mobileDrawClose').onclick=()=>drawings.close();
 $('mobileCrosshair').onclick=()=>{stopFling();dismissCrosshair();draw()};
 $('mobileTrade').onclick=()=>{stopFling();$('ticket').click()};$('mobileOrders').onclick=()=>$('collapse').click();
 $('mobileFit').onclick=()=>{stopFling();dismissCrosshair();$('fit').click()};
 // Keep original controls and IDs; temporarily move less-used controls into a modal on mobile.
 const slots=[];
 for(const el of [...nav.children]){
  if(['frame','mobileSettings','mobileDraw','mobileCrosshair'].includes(el.id)){const marker=document.createComment('mobile-dock-control');el.before(marker);slots.push({el,marker,target:'mobileDock'});continue;}
  const marker=document.createComment('mobile-control');el.before(marker);slots.push({el,marker});
 }
 for(const id of ['chartStyle','theme']){const el=$(id),marker=document.createComment('mobile-header-control');el.before(marker);slots.push({el,marker});}
 const replay=$('replayBar');
 for(const el of [...replay.children]){
  if(['play','step','speed','mobileFit','mobileTrade','mobileOrders'].includes(el.id))continue;
  const marker=document.createComment('mobile-replay-control');el.before(marker);slots.push({el,marker});
 }
 function moveControls(){
  for(const {el,marker} of slots){if(media.matches)$(el.id==='mobileSettings'||el.id==='mobileDraw'||el.id==='mobileCrosshair'||el.id==='frame'?'mobileDock':'mobileControlGrid').append(el);else marker.after(el)}
 }
 function onMedia(){moveControls();layout()}
 media.addEventListener?.('change',onMedia);if(!media.addEventListener)media.addListener?.(onMedia);onMedia();
 const original={down:canvas.onpointerdown,move:canvas.onpointermove,up:canvas.onpointerup,cancel:canvas.onpointercancel,leave:canvas.onpointerleave};
 const touches=new Map();let pinch=null,hold=null,first=null,inspecting=false,panStarted=false;
 const clearHold=()=>{if(hold!==null)clearTimeout(hold);hold=null};
 const xy=e=>{const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}};
 const pair=()=>{const [a,b]=[...touches.values()];return {centerX:(a.x+b.x)/2,centerY:(a.y+b.y)/2,distance:Math.hypot(a.x-b.x,a.y-b.y)}};
 const release=e=>{if(canvas.hasPointerCapture?.(e.pointerId))canvas.releasePointerCapture(e.pointerId)};
 canvas.addEventListener('touchstart',e=>{if(mobile&&e.cancelable)e.preventDefault()},{passive:false});
 canvas.onpointerdown=e=>{
  if(e.pointerType!=='touch'||!mobile)return original.down(e);
  if(e.cancelable)e.preventDefault();
  if(!state||!scale||root.inert)return;
  if(touches.size&&(!first||tool!=='pan'||shapeDrag||drag?.handle))return;
  if(!touches.size){stopFling();dismissCrosshair();queueDraw();}touches.set(e.pointerId,xy(e));clearHold();
  if(touches.size===2&&tool==='pan'&&!shapeDrag&&!drag?.handle){
   pause();lockViewRange();drag=null;dismissCrosshair();inspecting=false;pinch={...pair(),count,offset,vertical};for(const id of touches.keys())canvas.setPointerCapture(id);return;
  }
  if(touches.size>1)return;
  inspecting=false;panStarted=false;first={...xy(e),id:e.pointerId};lastMotion={x:first.x,t:performance.now()};
  original.down(e);
  if(tool==='pan'&&drag&&!drag.axis&&!drag.handle&&!shapeDrag){
   // Until the touch crosses the movement slop, reserve it for a possible long press.
   const session=state,index=state.index,minute=state.minute;
   hold=setTimeout(()=>{hold=null;if(touches.size!==1||!first||!drag||drag.handle||panStarted||state!==session||state.index!==index||state.minute!==minute)return;drag=null;inspecting=true;const pos=touches.get(first.id)||first;cursor={x:pos.x,y:pos.y};$('mobileCrosshair').setAttribute('aria-pressed','true');queueDraw()},420);
  }
 };
 canvas.onpointermove=e=>{
  if(e.pointerType!=='touch'||!mobile)return original.move(e);
  if(!touches.has(e.pointerId))return;touches.set(e.pointerId,xy(e));
  if(pinch&&touches.size>=2){
   const perDay=Math.ceil(($('session').value==='RTH'?replayRthEnd()-570:1380)/+$('frame').value),available=Math.max(pinch.count,past.length+state.index+1,allReplayDates.length*perDay);
   const v=mobilePinchView(pinch,pair(),available,plotLeft(),plotRight(canvas.clientWidth));count=v.count;offset=limitOffset(v.offset);vertical=v.vertical;queueDraw();return;
  }
  if(touches.size>1||pinch)return;
  const pos=xy(e);
  if(inspecting){cursor=pos;queueDraw();return}
  if(hold!==null&&!panStarted&&first&&Math.hypot(pos.x-first.x,pos.y-first.y)<=7)return;
  if(first&&Math.hypot(pos.x-first.x,pos.y-first.y)>7){clearHold();panStarted=true;if(drag&&!drag.handle&&!drag.axis&&!shapeDrag&&!draft)lockViewRange();}
  if(drag&&!drag.handle&&!drag.axis&&!shapeDrag&&lastMotion){const now=performance.now(),dt=now-lastMotion.t;if(dt>0){velocity=.65*velocity+.35*Math.max(-3,Math.min(3,(pos.x-lastMotion.x)/dt));lastMotion={x:pos.x,t:now};}}
  original.move(e);
 };
 function endTouch(e,cancelled){
  if(e.pointerType!=='touch'||!mobile)return (cancelled?original.cancel:original.up)(e);
  if(!touches.has(e.pointerId))return;
  clearHold();touches.delete(e.pointerId);
  if(pinch){release(e);if(!touches.size){pinch=null;first=null;dismissCrosshair();draw()}return}
  if(inspecting){release(e);if(!touches.size){inspecting=false;first=null;if(cancelled)dismissCrosshair();draw()}return}
  if(touches.size)return;
  const fling=!cancelled&&drag&&!drag.handle&&!drag.axis&&!shapeDrag&&!draft&&first&&Math.abs(xy(e).x-first.x)>15&&lastMotion&&performance.now()-lastMotion.t<95?velocity:0;
  first=null;(cancelled?original.cancel:original.up)(e);dismissCrosshair();queueDraw();if(fling)startFling(fling);
 }
 canvas.onpointerup=e=>endTouch(e,false);canvas.onpointercancel=e=>endTouch(e,true);
 canvas.onpointerleave=e=>{if(e.pointerType==='touch'&&mobile)return;original.leave(e)};
}
