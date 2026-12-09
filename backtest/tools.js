'use strict';
let tool='pan',draft=null,redoShapes=[],anchor,selectedShape=null,shapeDrag=null,undoHistory=[],shapeClipboard=null,thirdPoint=false;
const cloneShapes=()=>JSON.parse(JSON.stringify(state.shapes));
function rememberShapes(){undoHistory.push(cloneShapes());if(undoHistory.length>100)undoHistory.shift();redoShapes=[];}
function selectedItem(){return state?.shapes[selectedShape]}
function clearSelection(){selectedShape=null;shapeDrag=null;}
function isRiskShape(item){return item?.type==='long'||item?.type==='short'}
function riskShapePoints(item){const [entry,stop,target]=item.points,right=Math.max(entry[0]+1,stop[0]);return [entry.slice(),[right,stop[1]],[right,target?target[1]:entry[1]+3*(entry[1]-stop[1])]];}
function resizeRiskShape(item,original,handle,delta,point){
 const next=original.map(p=>p.slice()),side=item.type==='long'?1:-1;
 if(handle==='rr-stop')next[1][1]=point[1];
 else if(handle==='rr-target')next[2][1]=point[1];
 else if(handle==='rr-width')next[1][0]=next[2][0]=Math.max(next[0][0]+1,point[0]);
 else if(handle==='rr-entry'){const dp=point[1]-next[0][1];for(const p of next)p[1]+=dp;next[0][0]=Math.min(next[1][0]-1,point[0]);}
 else if(handle===-1)for(const p of next){p[0]+=delta[0];p[1]+=delta[1];}
 if((next[0][1]-next[1][1])*side<=0||(next[2][1]-next[0][1])*side<=0||next[1][0]<=next[0][0])return null;
 return next;
}
function riskShapePixels(item){
 const [[x,y],[z,sl],[,tp]]=riskShapePoints(item).map(([i,p])=>[scale.xAt(item.coordinate==='time'?scale.indexForStamp(i):i),scale.y(p)]);
 return {x,z,y,sl,tp,handles:[['rr-entry',x,y],['rr-width',z,y],['rr-stop',x,sl],['rr-target',x,tp]]};
}
function syncShapeActions(){
 const el=$('shapeActions'),item=selectedItem();
 if(!item||!scale||!mobileWorkspace()||shapeDrag){el.hidden=true;return;}
 const p=shapePixels(item);if(!p.length||p.some(v=>!Number.isFinite(v[0])||!Number.isFinite(v[1]))){el.hidden=true;return}
 el.hidden=false;const x=Math.min(...p.map(v=>v[0])),y=Math.min(...p.map(v=>v[1]));
 el.style.left=Math.max(2,Math.min(canvas.clientWidth-el.offsetWidth-3,x))+'px';el.style.top=Math.max(2,Math.min(canvas.clientHeight-el.offsetHeight-24,y-el.offsetHeight-8))+'px';
 $('shapeActionLock').textContent=item.locked?'Unlock':'Lock';
}

function rectangleCorners(points){const [a,b]=points;return [a.slice(),[b[0],a[1]],b.slice(),[a[0],b[1]]];}
function resizeRectangle(original,handle,point){const next=original.map(p=>p.slice());if(handle==='box-0')next[0]=point.slice();else if(handle==='box-2')next[1]=point.slice();else if(handle==='box-1'){next[1][0]=point[0];next[0][1]=point[1];}else if(handle==='box-3'){next[0][0]=point[0];next[1][1]=point[1];}else return null;return next;}
function drawingHandle(ctx,x,y){ctx.beginPath();ctx.arc(x,y,mobileWorkspace()?5.5:4,0,Math.PI*2);ctx.fill();ctx.stroke();}
function rectanglePixels(item){return rectangleCorners(item.points).map(([i,p])=>[scale.xAt(item.coordinate==='time'?scale.indexForStamp(i):i),scale.y(p)]);}
function duplicateSelectedShape(){const item=selectedItem();if(!item)return;rememberShapes();const copy=JSON.parse(JSON.stringify(item)),delta=item.coordinate==='time'?+$('frame').value:1;copy.points=copy.points.map(([x,p])=>[x+delta,p]);copy.locked=false;state.shapes.push(copy);selectShape(state.shapes.length-1);refresh();}

function shapePixels(item){return item.points.map(([i,p])=>[scale.xAt(item.coordinate==='time'?scale.indexForStamp(i):i),scale.y(p)]);}
function distanceSegment(x,y,x1,y1,x2,y2){const dx=x2-x1,dy=y2-y1,q=dx*dx+dy*dy;const t=q?Math.max(0,Math.min(1,((x-x1)*dx+(y-y1)*dy)/q)):0;return Math.hypot(x-x1-t*dx,y-y1-t*dy)}
function drawingTemplates(){try{return JSON.parse(localStorage.getItem((userKey||'es')+':drawing-templates')||'{}')}catch{return {}}}
function updateDrawingTemplates(){const select=$('drawingTemplate'),type=selectedItem()?.type||tool;select.replaceChildren(new Option('Templates',''));for(const name of Object.keys(drawingTemplates()[type]||{}))select.append(new Option(name,name));}
function setupTools(){
  const names={pan:'✥ გაწევა',line:'╱ ხაზი',horizontal:'─ დონე',vertical:'│ დრო',ray:'↗ Ray',channel:'∥ Channel',measured:'↗ ABC',label:'◇ Price',dateRange:'↔ Date Range',arrow:'↗ ისარი',box:'□ ზონა',pen:'✎ ფანქარი',text:'T ტექსტი',measure:'↕ საზომი',fib:'≡ Fibonacci',long:'↑ Long',short:'↓ Short'};
  for(const [id,name] of Object.entries(names)){
    const button=document.createElement('button');
    button.textContent=name.split(' ')[0];button.title=name.slice(name.indexOf(' ')+1);button.setAttribute('aria-label',button.title);
    button.dataset.mode=id;
    button.onclick=()=>{cancelTool();chooseTool(id)};
    $('tools').append(button);
  }
  const color=document.createElement('input');
  color.type='color';
  color.id='ink';
  color.title='ხაზის ფერი';
  color.value=localStorage.getItem('es-drawing-color')||'#202020';
  $('inspector').insertBefore(color,$('width'));
  $('dismiss').onclick=()=>{cancelTool();chooseTool('pan')};
  for(const undo of [true,false]){
    const button=document.createElement('button');
    button.textContent=undo?'↶':'↷';button.title=undo?'გაუქმება':'გამეორება';button.setAttribute('aria-label',button.title);
    button.onclick=()=>{
      if(!state)return;
      const from=undo?undoHistory:redoShapes,to=undo?redoShapes:undoHistory;
      if(from.length){to.push(cloneShapes());state.shapes=from.pop();clearSelection();chooseTool('pan');refresh()}
    };
    $('tools').append(button);
  }
  $('note').onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==='Escape')cancelTool();
    if(e.key==='Enter')$('note').blur();
  };
  $('note').onblur=()=>{
    if(!anchor)return;
    const text=$('note').value.trim();
    if(text)saveShape({...anchor,text});
    cancelTool();
  };
  for(const [id,field,convert] of [['ink','color',String],['width','width',Number],['dash','dash',String],['fontSize','font',Number]]){
    $(id).onchange=()=>{if(id==='ink')localStorage.setItem('es-drawing-color',$(id).value);const item=selectedItem();if(!item)return;rememberShapes();item[field]=convert($(id).value);refresh()};
  }
  $('deleteShape').onclick=()=>{if(!selectedItem())return;rememberShapes();state.shapes.splice(selectedShape,1);clearSelection();chooseTool('pan');refresh()};
  $('lockShape').onclick=()=>{const item=selectedItem();if(!item)return;rememberShapes();item.locked=!item.locked;$('lockShape').textContent=item.locked?'Unlock':'Lock';refresh()};
  $('objectTree').onclick=()=>{if(!state)return;renderObjectTree();$('objectDialog').showModal()};
  $('objectClose').onclick=()=>$('objectDialog').close();
  $('shapeActionDelete').onclick=()=>$('deleteShape').click();$('shapeActionLock').onclick=()=>$('lockShape').click();$('shapeActionSettings').onclick=()=>{$('inspector').hidden=!$('inspector').hidden};$('shapeActionCopy').onclick=duplicateSelectedShape;
  $('editText').onclick=()=>{const item=selectedItem();if(item?.type!=='text')return;const text=prompt('Text',item.text);if(text===null)return;rememberShapes();item.text=text.slice(0,200);refresh()};
  $('saveDrawingTemplate').onclick=()=>{
    if(!state)return;const item=selectedItem(),type=item?.type||tool;if(type==='pan')return;
    const name=prompt('Template name');if(!name?.trim())return;
    const all=drawingTemplates();all[type]??={};all[type][name.trim().slice(0,60)]={color:$('ink').value,width:+$('width').value,dash:$('dash').value,font:+$('fontSize').value};
    localStorage.setItem((userKey||'es')+':drawing-templates',JSON.stringify(all));updateDrawingTemplates();
  };
  $('drawingTemplate').onchange=()=>{
    const item=selectedItem(),type=item?.type||tool,style=drawingTemplates()[type]?.[$('drawingTemplate').value];if(!style)return;
    $('ink').value=style.color;$('width').value=String(style.width);$('dash').value=style.dash;$('fontSize').value=String(style.font);
    if(item){rememberShapes();Object.assign(item,style);refresh()}
  };
  chooseTool('pan');
}
function renderObjectTree(){
 const root=$('objectList');root.replaceChildren();
 state.shapes.forEach((item,i)=>{
  const row=document.createElement('div');row.className='indicator-row';
  const label=document.createElement('button');label.textContent=item.type+(item.text?' · '+item.text.slice(0,30):'');label.onclick=()=>{item.hidden=false;selectShape(i);$('objectDialog').close();refresh()};
  const hide=document.createElement('button');hide.textContent=item.hidden?'Show':'Hide';hide.onclick=()=>{rememberShapes();item.hidden=!item.hidden;if(selectedShape===i){clearSelection();chooseTool('pan')}refresh();renderObjectTree()};
  const remove=document.createElement('button');remove.textContent='×';remove.onclick=()=>{rememberShapes();state.shapes.splice(i,1);clearSelection();chooseTool('pan');refresh();renderObjectTree()};
  row.append(label,hide,remove);root.append(row);
 });
}
function selectShape(i){
 selectedShape=i;tool='pan';
 const item=selectedItem();if(!item)return;
 if(isRiskShape(item))item.points=riskShapePoints(item);
 $('inspector').hidden=mobileWorkspace();$('activeTool').textContent=item.type;
 $('ink').value=item.color||'#397cf6';$('width').value=String(item.width||2);$('dash').value=item.dash||'solid';$('fontSize').value=String(item.font||13);
 $('fontSize').hidden=item.type!=='text';$('dash').hidden=$('width').hidden=item.type==='text';
 updateDrawingTemplates();$('deleteShape').hidden=$('lockShape').hidden=false;$('editText').hidden=item.type!=='text';$('lockShape').textContent=item.locked?'Unlock':'Lock';
 document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode==='pan'));
}
function hitShape(e){
 const x=e.offsetX,y=e.offsetY;
 for(let i=state.shapes.length-1;i>=0;i--){
  const item=state.shapes[i];if(item.hidden||item.legacyFrame&&item.legacyFrame!==+$('frame').value)continue;
  if(item.coordinate==='time'&&item.points.some(([stamp])=>scale.indexForStamp(stamp)===null))continue;
  if(isRiskShape(item)){
   const r=riskShapePixels(item),tol=mobileWorkspace()?16:9;
   if(selectedShape===i&&!item.locked){const hit=r.handles.find(([,a,b])=>Math.hypot(x-a,y-b)<tol);if(hit)return {i,handle:hit[0]};}
   if(x>=Math.min(r.x,r.z)-tol&&x<=Math.max(r.x,r.z)+tol&&y>=Math.min(r.sl,r.tp)-tol&&y<=Math.max(r.sl,r.tp)+tol)return {i,handle:-1};continue;
  }
  const p=shapePixels(item);const [[x1,y1],[x2,y2]]=p;
  if(selectedShape===i&&!item.locked&&item.type==='box'){const corner=rectanglePixels(item).findIndex(([a,b])=>Math.hypot(x-a,y-b)<(mobileWorkspace()?17:9));if(corner>=0)return {i,handle:'box-'+corner};}
  if(selectedShape===i&&!item.locked){const handle=p.findIndex(([a,b])=>Math.hypot(x-a,y-b)<(mobileWorkspace()?15:9));if(handle>=0)return {i,handle}}
  let d=Infinity;
  if(item.type==='horizontal')d=Math.abs(y-y1);
  else if(item.type==='vertical')d=Math.abs(x-x1);
  else if(item.type==='label')d=Math.hypot(x-x1,y-y1);
  else if(item.type==='text')d=x>=x1-6&&x<x1+Math.max(35,(item.text?.length||0)*9)&&Math.abs(y-y1)<18?0:Infinity;
  else if(item.type==='box')d=x>=Math.min(x1,x2)&&x<=Math.max(x1,x2)&&y>=Math.min(y1,y2)&&y<=Math.max(y1,y2)?0:Math.min(distanceSegment(x,y,x1,y1,x2,y1),distanceSegment(x,y,x2,y1,x2,y2),distanceSegment(x,y,x2,y2,x1,y2),distanceSegment(x,y,x1,y2,x1,y1));
  else for(let k=1;k<p.length;k++)d=Math.min(d,distanceSegment(x,y,...p[k-1],...p[k]));
  if(d<(mobileWorkspace()?13:8))return {i,handle:-1};
 }
 return null;
}
function chooseTool(id){
  clearSelection();tool=id;
  $('deleteShape').hidden=$('lockShape').hidden=$('editText').hidden=true;
  $('inspector').hidden=id==='pan';updateDrawingTemplates();
  $('activeTool').textContent=document.querySelector('[data-mode="'+id+'"]').title;
  $('fontSize').hidden=id!=='text';
  $('dash').hidden=$('width').hidden=id==='text';
  document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===id));
}
function resetTools(){
  redoShapes=[];undoHistory=[];clearSelection();
  anchor=draft=null;
  $('note').hidden=true;
  chooseTool('pan');
}
function cancelTool(){
  draft=anchor=null;thirdPoint=false;
  $('note').hidden=true;
  draw();
}
function chartPoint(e){
  const index=scale.indexAt(e.offsetX),bar=scale.barAt(index);
  let price=scale.price(e.offsetY);
  if($('magnet').checked&&bar){const choices=[bar.o,bar.h,bar.l,bar.c];price=choices.reduce((best,p)=>Math.abs(p-price)<Math.abs(best-price)?p:best)}
  return [Math.max(scale.firstStamp,scale.stampAt(index)),price];
}
function saveShape(shape){
  rememberShapes();if(isRiskShape(shape))shape.points=riskShapePoints(shape);state.shapes.push(shape);
  draft=null;
  chooseTool('pan');selectShape(state.shapes.length-1);
  refresh();
}
function startTool(e){
  if(tool==='pan'){
    const hit=hitShape(e);
    if(!hit){if(selectedShape!==null){clearSelection();chooseTool('pan');draw()}return false}
    e.preventDefault();pause();selectShape(hit.i);
    const item=selectedItem();
    if(!item.locked){
      canvas.setPointerCapture(e.pointerId);
      shapeDrag={handle:hit.handle,point:chartPoint(e),original:JSON.parse(JSON.stringify(item.points)),before:cloneShapes(),scale};
    }
    draw();return true;
  }
  e.preventDefault();
  pause();
  const point=chartPoint(e);
  if(thirdPoint&&draft){
    draft.points[2]=point;thirdPoint=false;saveShape(draft);return true;
  }
  const item={coordinate:'time',type:tool,width:+$('width').value,dash:$('dash').value,font:+$('fontSize').value,color:$('ink').value,points:[point,point]};
  if(tool==='text'){
    anchor=item;
    const input=$('note');
    input.value='';
    input.hidden=false;
    input.style.left=Math.max(0,Math.min(e.offsetX,canvas.clientWidth-input.offsetWidth))+'px';
    input.style.top=Math.min(e.offsetY,canvas.clientHeight-42)+'px';
    input.focus({preventScroll:true});
  }else if(tool==='horizontal'||tool==='vertical'||tool==='label')saveShape(item);
  else{
    canvas.setPointerCapture(e.pointerId);
    draft=item;
  }
  return true;
}
function moveTool(e){
  if(shapeDrag){
    const item=selectedItem(),now=chartPoint(e),delta=now.map((v,i)=>v-shapeDrag.point[i]);
    if(item.coordinate!=='time')delta[0]=scale.indexAt(e.offsetX)-scale.indexForStamp(shapeDrag.point[0]);
    if(isRiskShape(item)){const point=item.coordinate==='time'?now:[scale.indexAt(e.offsetX),now[1]],next=resizeRiskShape(item,shapeDrag.original,shapeDrag.handle,delta,point);if(next){item.points=next;queueDraw()}return true;}
    if(item.type==='box'&&typeof shapeDrag.handle==='string'){const point=item.coordinate==='time'?now:[scale.indexAt(e.offsetX),now[1]],next=resizeRectangle(shapeDrag.original,shapeDrag.handle,point);if(next){item.points=next;queueDraw()}return true;}
    const next=shapeDrag.original.map((point,i)=>shapeDrag.handle===-1||shapeDrag.handle===i?point.map((v,k)=>v+delta[k]):point.slice());
    if(item.type==='long'&&next[1][1]>=next[0][1]||item.type==='short'&&next[1][1]<=next[0][1])return true;
    item.points=next;queueDraw();return true;
  }
  if(!draft)return false;
  if(thirdPoint)draft.points[2]=chartPoint(e);
  else if(draft.type==='pen'){const p=chartPoint(e),last=draft.points.at(-1);if(p[0]!==last[0]||p[1]!==last[1])draft.points.push(p);}
  else draft.points[1]=chartPoint(e);
  queueDraw();
  return true;
}
function endTool(e){
  if(shapeDrag){moveTool(e);if(JSON.stringify(shapeDrag.original)!==JSON.stringify(selectedItem().points)){undoHistory.push(shapeDrag.before);redoShapes=[]}shapeDrag=null;refresh();return true}
  if(!draft)return false;
  if(thirdPoint)return true;
  moveTool(e);
  if(isRiskShape(draft)){
   const [[x,a],[z,b]]=draft.points,side=draft.type==='long'?1:-1;
   const stop=(a-b)*side>0?b:a-side*Math.max(.25,Math.abs(a-scale.price(e.offsetY+side*45)));
   const right=z>x?z:scale.stampAt(scale.indexAt(e.offsetX)+6),sl=tick(stop);
   draft.points=[[x,a],[Math.max(x+1,right),sl],[Math.max(x+1,right),tick(a+3*(a-sl))]];saveShape(draft);return true;
  }
  const [[x,a],[z,b]]=draft.points;
  if((draft.type==='long'&&b>=a)||(draft.type==='short'&&b<=a)){
    say('Stop მიუთითე Entry-ის სწორ მხარეს');
    cancelTool();
  }else if(['channel','measured'].includes(draft.type)&&(x!==z||a!==b)){thirdPoint=true;draft.points[2]=draft.points[1].slice();say('მონიშნე მესამე წერტილი');draw()}
  else if(draft.type==='pen'||x!==z||a!==b)saveShape(draft);
  else cancelTool();
  return true;
}
function renderTools(ctx,xAt,y,w,h){
  ctx.save();
  ctx.beginPath();
  ctx.rect(plotLeft(),0,plotRight(w)-plotLeft(),h-18);
  ctx.clip();
  ctx.font='13px system-ui';
  ctx.lineWidth=1.7;
  for(const item of draft?[...state.shapes,draft]:state.shapes){
    if(item.hidden)continue;
    if(item.legacyFrame&&item.legacyFrame!==+$('frame').value)continue;
    const points=item.coordinate==='time'?item.points.map(([stamp,p])=>[scale.indexForStamp(stamp),p]):item.points;
    if(points.some(([index])=>index===null))continue;
    const [[i,a],[j,b]]=points;
    const x=xAt(i),z=xAt(j),u=y(a),v=y(b);
    ctx.font=(item.font||13)+'px system-ui';
    ctx.lineWidth=item.width||1.7;
    ctx.setLineDash(item.dash==='dash'?[7,4]:item.dash==='dot'?[2,3]:[]);
    ctx.strokeStyle=ctx.fillStyle=item.color;
    function segment(x1,y1,x2,y2){
      ctx.beginPath();
      ctx.moveTo(x1,y1);
      ctx.lineTo(x2,y2);
      ctx.stroke();
    }
    if(item.type==='text')ctx.fillText(item.text,x,u);
    else if(item.type==='label'){ctx.fillText(a.toFixed(2),x+7,u-5);segment(x-4,u,x+4,u);segment(x,u-4,x,u+4);}
    else if(item.type==='dateRange'){segment(x,Math.min(u,v),z,Math.min(u,v));segment(x,u-12,x,u+12);segment(z,u-12,z,u+12);ctx.fillText(Math.round(Math.abs(j-i))+' bars',Math.min(x,z)+3,u-6);}
    else if(item.type==='measured'||item.type==='channel'){
      segment(x,u,z,v);if(points[2]){const [k,c]=points[2],q=xAt(k),r=y(c);if(item.type==='channel')segment(q,r,q+z-x,r+v-u);else{const target=c+b-a;segment(q,r,q+z-x,y(target));ctx.fillText('MM '+target.toFixed(2),q+z-x,y(target)-5)}}
    }
    else if(item.type==='horizontal')segment(0,u,w,u);
    else if(item.type==='vertical')segment(x,0,x,h-18);
    else if(item.type==='ray'){const right=z>=x?w-65:0;segment(x,u,right,z===x?v:u+(v-u)*(right-x)/(z-x));}
    else if(item.type==='box'){
      ctx.strokeRect(x,u,z-x,v-u);
      ctx.fillStyle=item.color+'24';
      ctx.fillRect(x,u,z-x,v-u);
    }else if(item.type==='pen'){
      ctx.beginPath();
      for(const [index,price] of points)ctx.lineTo(xAt(index),y(price));
      ctx.stroke();
    }else if(item.type==='fib'){
      for(const f of [0,.236,.382,.5,.618,.786,1]){
        const level=y(b+(a-b)*f);
        segment(x,level,z,level);
        ctx.fillText(Math.round(f*1000)/10+'%',x,level-3);
      }
    }else if(isRiskShape(item)){
      const r=riskShapePixels(item),right=Math.max(r.x+1,r.z),targetPrice=riskShapePoints(item)[2][1],risk=Math.abs(a-b),reward=Math.abs(targetPrice-a);
      ctx.fillStyle='#e453603d';ctx.fillRect(r.x,r.y,right-r.x,r.sl-r.y);
      ctx.fillStyle='#17ad8038';ctx.fillRect(r.x,r.y,right-r.x,r.tp-r.y);
      ctx.fillStyle=item.color;segment(r.x,r.y,right,r.y);segment(r.x,r.sl,right,r.sl);segment(r.x,r.tp,right,r.tp);
      ctx.font=(mobileWorkspace()?10:12)+'px system-ui';
      ctx.fillText('SL '+b.toFixed(2)+' · '+risk.toFixed(2)+' pts',r.x+3,r.sl-4);
      ctx.fillText('Entry '+a.toFixed(2)+' · '+(risk>0?(reward/risk).toFixed(2):'—')+'R',r.x+3,r.y-4);
      ctx.fillText('TP '+targetPrice.toFixed(2)+' · '+reward.toFixed(2)+' pts',r.x+3,r.tp-4);
      if(item===selectedItem()&&!item.locked){ctx.setLineDash([]);ctx.fillStyle='#fff';ctx.strokeStyle='#397cf6';ctx.lineWidth=1.5;for(const [,xx,yy] of r.handles)drawingHandle(ctx,xx,yy);}
    }else{
      segment(x,u,z,v);
      if(item.type==='measure')ctx.fillText((b-a).toFixed(2)+' pts · '+Math.round(Math.abs(j-i))+' bars',x,u-6);
      if(item.type==='arrow'){
        const angle=Math.atan2(v-u,z-x);
        for(const delta of [-.45,.45])segment(z,v,z-11*Math.cos(angle+delta),v-11*Math.sin(angle+delta));
      }
    }
    if(item===selectedItem()&&!item.locked&&!isRiskShape(item)){ctx.setLineDash([]);ctx.fillStyle='#ffffff';ctx.strokeStyle='#397cf6';for(const [xx,yy] of item.type==='box'?rectanglePixels(item):points.map(([index,price])=>[xAt(index),y(price)]))drawingHandle(ctx,xx,yy);}
  }
  ctx.restore();
}