'use strict';
let tool='pan',draft=null,redoShapes=[],anchor;
function setupTools(){
  const names={pan:'✥ გაწევა',line:'╱ ხაზი',horizontal:'─ დონე',arrow:'↗ ისარი',box:'□ ზონა',pen:'✎ ფანქარი',text:'T ტექსტი',measure:'↕ საზომი',fib:'≡ Fibonacci',long:'↑ Long',short:'↓ Short'};
  for(const [id,name] of Object.entries(names)){
    const button=document.createElement('button');
    button.textContent=name;
    button.dataset.mode=id;
    button.onclick=()=>{cancelTool();chooseTool(id)};
    $('tools').append(button);
  }
  const color=document.createElement('input');
  color.type='color';
  color.id='ink';
  color.title='ხაზის ფერი';
  color.value='#397cf6';
  $('inspector').insertBefore(color,$('width'));
  $('dismiss').onclick=()=>{cancelTool();chooseTool('pan')};
  for(const undo of [true,false]){
    const button=document.createElement('button');
    button.textContent=undo?'↶ გაუქმება':'↷ გამეორება';
    button.onclick=()=>{
      const from=undo?state.shapes:redoShapes;
      const to=undo?redoShapes:state.shapes;
      if(from.length){to.push(from.pop());refresh()}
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
  chooseTool('pan');
}
function chooseTool(id){
  tool=id;
  $('inspector').hidden=id==='pan';
  $('activeTool').textContent=document.querySelector('[data-mode="'+id+'"]').textContent;
  $('fontSize').hidden=id!=='text';
  $('dash').hidden=$('width').hidden=id==='text';
  document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===id));
}
function resetTools(){
  redoShapes=[];
  anchor=draft=null;
  $('note').hidden=true;
  chooseTool('pan');
}
function cancelTool(){
  draft=anchor=null;
  $('note').hidden=true;
  draw();
}
function chartPoint(e){
  return [scale.stampAt(scale.indexAt(e.offsetX)),scale.price(e.offsetY)];
}
function saveShape(shape){
  state.shapes.push(shape);
  redoShapes=[];
  draft=null;
  chooseTool('pan');
  refresh();
}
function startTool(e){
  if(tool==='pan')return false;
  e.preventDefault();
  pause();
  const point=chartPoint(e);
  const item={coordinate:'time',type:tool,width:+$('width').value,dash:$('dash').value,font:+$('fontSize').value,color:$('ink').value,points:[point,point]};
  if(tool==='text'){
    anchor=item;
    const input=$('note');
    input.value='';
    input.hidden=false;
    input.style.left=Math.max(0,Math.min(e.offsetX,canvas.clientWidth-input.offsetWidth))+'px';
    input.style.top=Math.min(e.offsetY,canvas.clientHeight-42)+'px';
    input.focus({preventScroll:true});
  }else if(tool==='horizontal')saveShape(item);
  else{
    canvas.setPointerCapture(e.pointerId);
    draft=item;
  }
  return true;
}
function moveTool(e){
  if(!draft)return false;
  if(draft.type==='pen')draft.points.push(chartPoint(e));
  else draft.points[1]=chartPoint(e);
  draw();
  return true;
}
function endTool(e){
  if(!draft)return false;
  moveTool(e);
  const [[x,a],[z,b]]=draft.points;
  if((draft.type==='long'&&b>=a)||(draft.type==='short'&&b<=a)){
    say('Stop მიუთითე Entry-ის სწორ მხარეს');
    cancelTool();
  }else if(draft.type==='pen'||x!==z||a!==b)saveShape(draft);
  else cancelTool();
  return true;
}
function renderTools(ctx,xAt,y,w,h){
  ctx.save();
  ctx.beginPath();
  ctx.rect(0,0,w-62,h-18);
  ctx.clip();
  ctx.font='13px system-ui';
  ctx.lineWidth=1.7;
  for(const item of draft?[...state.shapes,draft]:state.shapes){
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
    else if(item.type==='horizontal')segment(0,u,w,u);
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
    }else if(['long','short'].includes(item.type)){
      const right=Math.max(x+75,z);
      ctx.fillStyle='#e453603d';
      ctx.fillRect(x,u,right-x,v-u);
      ctx.fillStyle='#17ad8038';
      ctx.fillRect(x,u,right-x,3*(u-v));
      ctx.fillStyle=item.color;
      for(const n of [-1,0,1,2,3]){
        const price=a+n*(a-b);
        segment(x,y(price),right,y(price));
        ctx.fillText((n<0?'SL':n===0?'Entry':n+'R')+' '+price,x+3,y(price)-3);
      }
    }else{
      segment(x,u,z,v);
      if(item.type==='measure')ctx.fillText((b-a).toFixed(2)+' pts · '+Math.round(Math.abs(j-i))+' bars',x,u-6);
      if(item.type==='arrow'){
        const angle=Math.atan2(v-u,z-x);
        for(const delta of [-.45,.45])segment(z,v,z-11*Math.cos(angle+delta),v-11*Math.sin(angle+delta));
      }
    }
  }
  ctx.restore();
}