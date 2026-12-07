/* Private page images and PDF detail share page coordinates with editable SVG annotations. */
(function(){
'use strict';
const S=window.SwingMath,db=window.TA.sb,$=id=>document.getElementById(id);
const SVG="http://www.w3.org/2000/svg",BUCKET="swing-exercises",COURSE="price-action-preview";
const svg=$('sw-svg'),viewport=$('sw-viewport');
let user=null,enrolled=false,exercises=[],current=null,slide=null,objects=[],chosen=null;
let answer=false,tool="select",zoom=1,calibration={},handStart=null;
let action=null,pending=[],history=[],future=[],saveTimer=null;
let imageURL=null,answerURL=null;
function status(text,state){if(current&&state==='error')$('sw-tool-hint').textContent=text;$('sw-status').textContent=text;$('sw-status').dataset.state=state||''}
function saved(text,state){$('sw-save').textContent=text;$('sw-save').dataset.state=state||'';$('sw-retry').hidden=state!=='error'}
function clone(v){return JSON.parse(JSON.stringify(v))}
function uid(){return crypto.randomUUID()}
function nr(v,def){const n=Number(v);return Number.isFinite(n)?n:def}
function options(){return {
 color:$('sw-color').value,width:S.clamp(nr($('sw-width').value,3),1,15),
 font:S.clamp(nr($('sw-font').value,28),10,100),
 opacity:S.clamp(nr($('sw-opacity').value,.85),.05,1),
 fillOpacity:S.clamp(nr($('sw-fillopacity').value,.15),0,1),
 dash:$('sw-dash').value,fill:$('sw-fill').value,labelColor:$('sw-label-color').value,labelStyle:$('sw-label-style').value,
 riskColor:$('sw-risk').value,gainColor:$('sw-gain').value,zoneOpacity:Number($('sw-zone').value),
 side:$('sw-side').value,levels:[1,2,3].filter(n=>$('sw-r'+n).checked)
}}
function point(e){const p=S.normalizedPointFromSvg(svg,e.clientX,e.clientY);return p?{
 x:S.clamp(p.x,0,slide.width),y:S.clamp(p.y,0,slide.height)
}:null}
function node(tag,attrs={},parent=svg){
 const n=document.createElementNS(SVG,tag);
 for(const [key,value]of Object.entries(attrs))if(value!==undefined&&value!==null)n.setAttribute(key,String(value));
 parent.append(n);return n;
}
function line(a,b,attrs,parent){return node('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,...attrs},parent)}
function txt(value,p,size,color,parent){
 const el=node('text',{x:p.x,y:p.y,'font-size':size,fill:color,
 'paint-order':'stroke','stroke-width':Math.max(2,size*.15),stroke:'#0E0C0A','stroke-linejoin':'round'},parent);
 el.textContent=value;return el;
}
function selected(){return objects.find(o=>o.id===chosen)}
const fields={
 color:'color',width:'width',font:'font',opacity:'opacity',fillopacity:'fillOpacity',
 dash:'dash',fill:'fill','label-color':'labelColor','label-style':'labelStyle',risk:'riskColor',gain:'gainColor',zone:'zoneOpacity',side:'side'
};
const applicable={
 free:'color width dash',line:'color width dash',hline:'color width dash',arrow:'color width dash',
 rect:'color width fill fillopacity',text:'color font',measure:'color width dash font',
 mm:'color width dash font label-color label-style',rr:'side r1 r2 r3 risk gain zone'
};
const defaults=options(),presets=new Map();
function showProperties(kind,values){
 $('sw-palette').hidden=true;
 const keys=(applicable[kind]||'').split(' ');
 for(const key of [...Object.keys(fields),'r1','r2','r3']){
  const input=$('sw-'+key);input.closest('label').hidden=!keys.includes(key);
  if(key.startsWith('r')&&/^r[123]$/.test(key))input.checked=(values.levels||defaults.levels).includes(Number(key[1]));
  else input.value=values[fields[key]]??defaults[fields[key]];
 }
 $('sw-edit-text').hidden=kind!=='text'||!selected();
 $('sw-property-title').textContent=document.querySelector('[data-tool="'+kind+'"]')?.title||'პარამეტრები';
 $('sw-style').disabled=!applicable[kind];
 $('sw-style').setAttribute('aria-label',applicable[kind]?$('sw-property-title').textContent+' · პარამეტრები':'პარამეტრები');
 if(!applicable[kind])$('sw-properties').hidden=true;
}
function selectObject(id){
 chosen=id;
 const o=selected();showProperties(o?.type||tool,o||presets.get(tool)||defaults);
 render();
}
function setTool(name){
 if(answer&&name!=='pan'&&name!=='select')return;
 tool=name;hover=null;pending=[];action=null;
 svg.classList.toggle('sw-hand',tool==='pan');
 document.querySelectorAll('[data-tool]').forEach(button=>{
 const active=button.dataset.tool===tool;
 button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));
 });
 if(name!=='select')chosen=null;svg.dataset.mode=name;
 const active=selected();showProperties(active?.type||name,active||presets.get(name)||defaults);
 $('sw-tool-hint').textContent=name==='rr'?'მონიშნე Entry':name==='mm'?'მონიშნე A წერტილი':'';

}
const recent=new Map();
const drafts=new Map(), writing=new Set(), failed=new Set(),recovered=new Set();
const draftKey=id=>'sw-draft:'+user.id+':'+id;
function saveStatus(){
 const issue=failed.size>0;
 saved(issue?'ვერ შეინახა · ხელახლა ცდა':drafts.size?'ინახება':'შენახულია',issue?'error':drafts.size?'':'ok');
}
function change(){
 if(!current||answer||!enrolled)return;
 const id=current.id;
 const time=Math.max(Date.now(),(Date.parse(recent.get(id)?.updated_at)||0)+1);
 const row={user_id:user.id,exercise_id:id,objects:clone(objects),updated_at:new Date(time).toISOString()};
 recent.set(id,row);drafts.set(id,row);failed.delete(id);recovered.delete(id);
 try{localStorage.setItem(draftKey(id),JSON.stringify(row))}catch{}
 clearTimeout(saveTimer);saveTimer=setTimeout(saveNow,350);saveStatus();
}
async function flush(id){
 if(writing.has(id))return;
 writing.add(id);
 try{
  while(drafts.has(id)){
   const row=drafts.get(id);
   if(recovered.has(id)){
    const remote=await db.from('swing_attempts').select('updated_at,objects').eq('user_id',user.id).eq('exercise_id',id).maybeSingle();
    if(remote.error)throw remote.error;
    if(drafts.get(id)!==row)continue;
    recovered.delete(id);
    if(remote.data&&Date.parse(remote.data.updated_at)>=Date.parse(row.updated_at)){
     drafts.delete(id);recent.set(id,remote.data);
     try{localStorage.removeItem(draftKey(id))}catch{}
     if(current?.id===id){objects=safeObjects(remote.data.objects);history=[];future=[];chosen=null;render()}
     continue;
    }
   }
   const table=()=>db.from('swing_attempts');
   const inserted=await table().upsert(row,{onConflict:'user_id,exercise_id',ignoreDuplicates:true}).select('updated_at');
   if(inserted.error)throw inserted.error;
   if(!inserted.data?.length){
    const updated=await table().update({objects:row.objects,updated_at:row.updated_at})
     .eq('user_id',row.user_id).eq('exercise_id',id).lt('updated_at',row.updated_at).select('updated_at');
    if(updated.error)throw updated.error;
    if(!updated.data?.length&&drafts.get(id)===row){
     const latest=await table().select('objects,updated_at').eq('user_id',row.user_id).eq('exercise_id',id).single();
     if(latest.error)throw latest.error;
     if(drafts.get(id)===row){
      recent.set(id,latest.data);
      if(current?.id===id&&Date.parse(latest.data.updated_at)>Date.parse(row.updated_at)){
       objects=safeObjects(latest.data.objects);history=[];future=[];chosen=null;render();
      }
     }
    }
   }
   if(drafts.get(id)===row){
    drafts.delete(id);
    try{localStorage.removeItem(draftKey(id))}catch{}
   }
  }
  failed.delete(id);
 }catch{failed.add(id)}finally{writing.delete(id);saveStatus()}
}
function saveNow(){clearTimeout(saveTimer);return Promise.all([...drafts.keys()].map(flush))}

function checkpoint(before){
 if(before)history.push(before);else history.push(clone(objects));
 if(history.length>80)history.shift();future=[];
}
function undo(){
 if(answer||!history.length)return;
 future.push(clone(objects));objects=history.pop();chosen=null;showProperties(tool,presets.get(tool)||defaults);render();change();
}
function redo(){
 if(answer||!future.length)return;
 history.push(clone(objects));objects=future.pop();chosen=null;showProperties(tool,presets.get(tool)||defaults);render();change();
}
function commit(object){
 if(objects.length>=800){$('sw-tool-hint').textContent='ამ გვერდზე 800 ობიექტია. დამატებისთვის წაშალე ერთ-ერთი.';return}
 checkpoint();objects.push(object);chosen=object.id;showProperties(object.type,object);$('sw-tool-hint').textContent='';render();change();
}
function safeObjects(items){
 const valid=['free','line','hline','arrow','rect','text','measure','mm','rr'];
 if(!Array.isArray(items))return [];
 return items.slice(0,800).filter(o=>o&&typeof o==='object'&&valid.includes(o.type)&&
 typeof o.id==='string'&&o.id.length<100).map(o=>clone(o));
}

async function signed(path){
 const {data,error}=await db.storage.from(BUCKET).createSignedUrl(path,7200);
 if(error)throw error;return data.signedUrl;
}
function drawLabel(text,p,css={}){return txt(text,p,css.size||20,css.color||'#F7D77A',css.parent||svg)}
function renderObject(o){
 const g=node('g',{'data-object':o.id,opacity:o.opacity??1});
 const color=o.color||'#f0aa25',width=o.width||3;
 const dash={solid:'none',dash:'10 6',dot:'2 6'}[o.dash]||'none';
 const stroke={'stroke-dasharray':dash,stroke:color,'stroke-width':width,fill:'none','stroke-linecap':'round','stroke-linejoin':'round'};
 const A=o.a||{x:0,y:0},B=o.b||A;
 function path(points,props={}){
  const d=points.map((p,i)=>(i?'L':'M')+p.x+' '+p.y).join(' ');
  node('path',{d,...stroke,...props},g);
 }
 if(o.type==='free'&&Array.isArray(o.points)&&o.points.length)path(o.points);
 if(['line','arrow','measure','hline'].includes(o.type)){
  const x=o.type==='hline'?{x:0,y:A.y}:A;
  const y=o.type==='hline'?{x:slide.width,y:A.y}:B;
  line(x,y,stroke,g);
  if(o.type==='arrow'){
   const angle=Math.atan2(y.y-x.y,y.x-x.x),len=Math.max(10,width*5);
   const t=0.62;
   line(y,{x:y.x-len*Math.cos(angle-t),y:y.y-len*Math.sin(angle-t)},stroke,g);
   line(y,{x:y.x-len*Math.cos(angle+t),y:y.y-len*Math.sin(angle+t)},stroke,g);
  }
  if(o.type==='measure'){
   const delta=S.differenceInPoints(A.y,B.y,calibration);
   drawLabel(delta===null?'Δ · კალიბრაცია საჭიროა':'Δ '+delta.toFixed(2)+' პუნქტი',
    {x:(A.x+B.x)/2+8,y:(A.y+B.y)/2-12},{size:o.font||22,color,parent:g});
  }
 }
 if(o.type==='rect'){
  node('rect',{x:Math.min(A.x,B.x),y:Math.min(A.y,B.y),width:Math.abs(A.x-B.x),height:Math.abs(A.y-B.y),
   stroke:color,'stroke-width':width,fill:o.fill||color,'fill-opacity':o.fillOpacity??.15},g);
 }
 if(o.type==='text'){
  const text=node('text',{x:A.x,y:A.y,'font-size':o.font||28,fill:color,
   'paint-order':'stroke','stroke-width':3,stroke:'#181611','stroke-linejoin':'round'},g);
  String(o.text||'').split('\n').forEach((row,i)=>{
   const t=document.createElementNS(SVG,'tspan');
   t.setAttribute('x',String(A.x));t.setAttribute('dy',i?'1.25em':'0');t.textContent=row;text.append(t);
  });
 }
 if(o.type==='mm'&&o.c){
  const mm=S.measuredMove(A,B,o.c,calibration);
  line(A,B,stroke,g);
  line(o.c,mm.target,{...stroke,'stroke-dasharray':o.dash?dash:'9 7'},g);
  line(B,o.c,{...stroke,'stroke-opacity':.5,'stroke-dasharray':'4 8'},g);
  [A,B,o.c].forEach((p,i)=>drawLabel(['A','B','C'][i],{x:p.x+9,y:p.y-9},{color,parent:g,size:o.font||21}));
  const suffix=mm.price===null?'':' · '+mm.price.toFixed(2);
  drawLabel('MM target'+suffix,{x:mm.target.x+8,y:mm.target.y-11},{color,parent:g,size:o.font||22});
  for(const label of g.querySelectorAll('text')){label.setAttribute('fill',o.labelColor||color);label.setAttribute('font-weight',o.labelStyle==='bold'?'700':'400')}
  node('circle',{cx:mm.target.x,cy:mm.target.y,r:Math.max(5,width*2),fill:color},g);
 }
 if(o.type==='rr'){
  const result=S.riskReward(A,B,o.side||'long',o.levels||[1,2,3],calibration);
  const edge=S.clamp(A.x+slide.width*.26,slide.width*.02,slide.width);
  const x1=Math.min(A.x,edge),w=Math.max(10,Math.abs(edge-A.x));
  if(result.error){
   drawLabel(result.error,{x:A.x,y:A.y-16},{color:'#FF6969',size:18,parent:g});
  }else{
   node('rect',{x:x1,y:Math.min(A.y,B.y),width:w,height:Math.abs(B.y-A.y),fill:o.riskColor||'#E35C63','fill-opacity':o.zoneOpacity??.18,
    stroke:'#E35C63','stroke-width':2},g);
   for(const target of result.targets){
    node('rect',{x:x1,y:Math.min(A.y,target.y),width:w,height:Math.abs(target.y-A.y),fill:o.gainColor||'#58B890','fill-opacity':(o.zoneOpacity??.18)/2},g);
    line({x:x1,y:target.y},{x:x1+w,y:target.y},{...stroke,stroke:o.gainColor||'#70D7A0','stroke-dasharray':'9 5'},g);
    drawLabel(target.label+(target.price===null?'':' · '+target.price.toFixed(2)),
     {x:x1+w+6,y:target.y-6},{color:'#8DECB9',size:o.font||21,parent:g});
   }
   line({x:x1,y:A.y},{x:x1+w,y:A.y},{...stroke,stroke:'#F5D16B'},g);
   line({x:x1,y:B.y},{x:x1+w,y:B.y},{...stroke,stroke:o.riskColor||'#ED7474'},g);
   drawLabel('Entry'+(S.priceAt(A.y,calibration)===null?'':' '+S.priceAt(A.y,calibration).toFixed(2)),
    {x:x1+5,y:A.y-6},{color:'#F5D16B',size:o.font||19,parent:g});
   drawLabel('Stop'+(result.riskPoints===null?'':' · '+result.riskPoints.toFixed(2)+' pt'),
    {x:x1+5,y:B.y-6},{color:'#FF8585',size:o.font||19,parent:g});
  }
 }
 // Give thin trend lines and freehand strokes an invisible, touch-friendly
 // selection corridor. It sits BELOW the visible edit handles.
 const touch={stroke:'transparent','vector-effect':'non-scaling-stroke','stroke-width':16,
   fill:'none','pointer-events':'stroke','stroke-linecap':'round'};
 if(o.type==='free'&&o.points?.length>1){
   const d=o.points.map((p,i)=>(i?'L':'M')+p.x+' '+p.y).join(' ');
   node('path',{d,...touch,class:'sw-hit'},g);
 }else if(['line','arrow','measure','hline'].includes(o.type)){
   const from=o.type==='hline'?{x:0,y:A.y}:A;
   const to=o.type==='hline'?{x:slide.width,y:A.y}:B;
   line(from,to,{...touch,class:'sw-hit'},g);
 }else if(o.type==='mm'&&o.c){
   line(A,B,{...touch,class:'sw-hit'},g);
   const target=S.measuredMove(A,B,o.c,calibration).target;
   line(o.c,target,{...touch,class:'sw-hit'},g);
 }
 if(chosen===o.id&&!answer){
  const points=handlePoints(o);
  points.forEach(([name,p])=>node('circle',{cx:p.x,cy:p.y,r:Math.max(5,8*slide.width/svg.clientWidth),stroke:'transparent','stroke-width':14,'pointer-events':'all',
   class:'sw-handle','data-handle':name,'data-object':o.id},g));
 }
}
function handlePoints(o){
 const points=[];
 if(o.a)points.push(['a',o.a]);
 if(o.b&&o.type!=='hline')points.push(['b',o.b]);
 if(o.c)points.push(['c',o.c]);
 if(o.type==='free'&&o.points?.length){
   // Whole freehand line can be dragged; endpoints stay attached to its path.
   points.push(['points:0',o.points[0]]);
   points.push(['points:'+(o.points.length-1),o.points.at(-1)]);
 }
 return points;
}
const drawn=new Map();let sizedPage=null;
function render(){
 if(!slide)return;
 for(const child of [...svg.children])if(!child.hasAttribute('data-stable'))child.remove();
 svg.setAttribute('viewBox','0 0 '+slide.width+' '+slide.height);
 svg.setAttribute('preserveAspectRatio','xMinYMin meet');
 if(sizedPage!==current){sizeStage();sizedPage=current}
 svg.style.aspectRatio=slide.width+' / '+slide.height;
 const url=answer?answerURL:imageURL;
 const raster=$('sw-raster');
 if(raster.getAttribute('src')!==url){raster.src=url;$('sw-detail').hidden=true}

 if(!answer){
   const keep=new Set(objects.map(o=>o.id));
   for(const [id,entry] of drawn)if(!keep.has(id)){entry.node.remove();drawn.delete(id)}
   for(const obj of objects){
    const entry=drawn.get(obj.id),active=chosen===obj.id;
    if(entry?.obj===obj&&entry.active===active)continue;
    renderObject(obj);
    const node=svg.lastElementChild;node.dataset.stable='';
    if(entry)entry.node.replaceWith(node);
    drawn.set(obj.id,{node,obj,active});
   }
   if(action?.draft)renderObject(action.draft);
   if(pending.length){
     if(hover)renderObject({id:'preview',type:tool==='mm'&&pending.length===1?'line':tool,a:pending[0],b:pending[1]||hover,c:hover,...options()});
     pending.forEach((p,i)=>node('circle',{cx:p.x,cy:p.y,r:8,fill:'#F5D16B'}));
     $('sw-tool-hint').textContent=(tool==='mm'?'Measured Move: ':'R/R: ')+
       (tool==='mm'?['A','B','C'][pending.length]:['Entry','Stop'][pending.length])+' წერტილი აირჩიე';
   }
 }
 if(answer){svg.replaceChildren();drawn.clear()}
 $('sw-view-label').textContent=answer?'მენტორის მონიშნული გრაფიკი':'ჩემი ანალიზი';
 $('sw-view-label').classList.toggle('answer',answer);
 $('sw-draw-controls').hidden=answer;
 $('sw-toggle-answer').textContent=answer?'ჩემს ანალიზზე დაბრუნება':'მონიშნული გრაფიკის ნახვა';
 $('sw-coordinate-info').textContent=S.validCalibration(calibration)?
   'ფასის სკალა დაკალიბრებულია — პუნქტებისა და სამიზნეების გამოთვლა ჩართულია.':
   'ფასის კალიბრაციის გარეშე მუშაობს ვიზუალური ხაზვა, Measured Move და R/R.';
 $('sw-zoom-label').textContent=Math.round(zoom*100)+'%';
}
function translate(o,dx,dy){
 const copy=clone(o);
 for(const key of ['a','b','c'])if(copy[key])copy[key]=S.movePoint(copy[key],dx,dy);
 if(Array.isArray(copy.points))copy.points=copy.points.map(p=>S.movePoint(p,dx,dy));
 return copy;
}
function updateHandle(o,name,p){
 const copy=clone(o);
 if(name.startsWith('points:'))copy.points[Number(name.slice(7))]=p;
 else copy[name]=p;
 return copy;
}
let editingStyle=null;
function styleChange(event){
 const o=selected(),conf=options();
 if(!o){presets.set(tool,conf);return}
 if(answer||!enrolled)return;
 if(o.type==='rr'&&o.side!==conf.side)conf.b={...o.b,y:2*o.a.y-o.b.y};
 const live=event?.type==='input';
 if(!editingStyle||editingStyle.id!==o.id)editingStyle={id:o.id,before:clone(objects)};
 objects[objects.indexOf(o)]={...o,...conf};render();
 if(!live){checkpoint(editingStyle.before);editingStyle=null;change()}
}
function down(e){
 if(!slide||e.button>0)return;
 if(space||tool==='pan'){
  handStart={clientX:e.clientX,clientY:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
  svg.setPointerCapture(e.pointerId);e.preventDefault();return;
 }
 if(!enrolled||answer)return;
 const p=point(e);if(!p)return;
 if(tool==='select'){
   const handle=e.target.closest('[data-handle]');
   const group=e.target.closest('[data-object]');
   const obj=group?objects.find(o=>o.id===group.getAttribute('data-object')):null;
   if(!obj){selectObject(null);return}
   if(chosen!==obj.id)selectObject(obj.id);
   action={mode:handle?'handle':'move',objectId:obj.id,handle:handle?.dataset.handle,
     start:p,before:clone(objects)};
   svg.setPointerCapture(e.pointerId);e.preventDefault();return;
 }
 if(tool==='text'){
   e.preventDefault();
   editText(p);return;
 }

 if(tool==='mm'||tool==='rr'){
   if(!pending.length)pending=[p];else pending.push(p);
   if(tool==='mm'&&pending.length===3){
     const [a,b,c]=pending;pending=[];
     commit({id:uid(),type:'mm',a,b,c,...options()});
   }else if(tool==='rr'&&pending.length===2){
     const [a,b]=pending,conf=options();
     const check=S.riskReward(a,b,conf.side,conf.levels,calibration);
     if(check.error){pending=[a];render();$('sw-tool-hint').textContent=check.error;return}
     pending=[];commit({id:uid(),type:'rr',a,b,...conf});
   }else render();
   return;
 }
 const kind=tool;
 const draft=kind==='free'?{id:uid(),type:'free',points:[p],...options()}:
   {id:uid(),type:kind,a:p,b:p,...options()};
 action={mode:'draw',draft,start:p};
 svg.setPointerCapture(e.pointerId);render();e.preventDefault();
}
function move(e){
 if(handStart){viewport.scrollLeft=handStart.left-(e.clientX-handStart.clientX);
  viewport.scrollTop=handStart.top-(e.clientY-handStart.clientY);return}
 if(pending.length&&!action&&!answer){hover=point(e);paint();return}
 if(!action||!slide||answer)return;
 const p=point(e);if(!p)return;
 if(action.mode==='draw'){
  if(action.draft.type==='free')action.draft.points.push(p);
  else action.draft.b=p;
 }else if(action.mode==='move'||action.mode==='handle'){
  const i=objects.findIndex(o=>o.id===action.objectId);
  if(i<0)return;
  const initial=action.before[i];
  const delta={x:p.x-action.start.x,y:p.y-action.start.y};
  objects[i]=action.mode==='move'?translate(initial,delta.x,delta.y):
    updateHandle(initial,action.handle,p);
 }
 paint();
}
function up(e){
 if(handStart){handStart=null;try{svg.releasePointerCapture(e.pointerId)}catch{}return}
 if(!action)return;
 if(action.mode==='draw'){
  const draft=action.draft;action=null;
  const dist=draft.type==='hline'?2:draft.type==='free'?draft.points.length:Math.hypot(draft.b.x-draft.a.x,draft.b.y-draft.a.y);
  if(dist>1)commit(draft);else render();
 }else{
  const before=action.before;action=null;
  const edited=selected();
  if(edited?.type==='rr'&&S.riskReward(edited.a,edited.b,edited.side,edited.levels,calibration).error){
   objects=before;$('sw-tool-hint').textContent='Stop მიუთითე Entry-ის სწორ მხარეს';
  }else if(JSON.stringify(before)!==JSON.stringify(objects)){checkpoint(before);change()}
  render();
 }
 try{svg.releasePointerCapture(e.pointerId)}catch{}
}
let readingPages=[], targetIndex=-1, sequence=0;
const pageCache=new Map(),attemptCache=new Map();
function getAttempt(ex){
 const cached=attemptCache.get(ex.id);
 if(cached&&Date.now()-cached.time<15000)return cached.promise;
 const promise=Promise.resolve(db.from('swing_attempts').select('objects,updated_at').eq('user_id',user.id).eq('exercise_id',ex.id).maybeSingle()).then(result=>{
  if(result.error)throw result.error;
  return result;
 }).catch(error=>{attemptCache.delete(ex.id);throw error});
 attemptCache.set(ex.id,{time:Date.now(),promise});
 if(attemptCache.size>6)attemptCache.delete(attemptCache.keys().next().value);
 return promise;
}
async function fetchPage(ex){
 const ids=[ex.blank_slide_id,ex.answer_slide_id].filter(Boolean);
 const {data,error}=await db.from('swing_slides').select('id,image_path,width,height').in('id',ids);
 if(error)throw error;
 async function frame(id){
  const page=data.find(item=>item.id===id);
  if(!page)throw Error('გვერდი ვერ მოიძებნა');
  const url=await signed(page.image_path),img=new Image();img.src=url;await img.decode();
  return {page,url,img};
 }
 const [blank,marked]=await Promise.all([frame(ids[0]),ids[1]?frame(ids[1]):null]);
 return {blank,marked};
}
function prepare(ex){
 if(!ex)return;
 const hit=pageCache.get(ex.id);
 if(hit&&Date.now()-hit.time<3600000)return hit.promise;
 const promise=fetchPage(ex).catch(e=>{pageCache.delete(ex.id);throw e});
 pageCache.set(ex.id,{time:Date.now(),promise});
 if(pageCache.size>6)pageCache.delete(pageCache.keys().next().value);
 return promise;
}
async function openPage(ex){
 if(!ex)return;
 const token=++sequence;
 targetIndex=readingPages.findIndex(p=>p.id===ex.id);
 $('sw-prev').disabled=targetIndex<=0;$('sw-next').disabled=targetIndex>=readingPages.length-1;
 saveNow();
 try{
  const [frames,attempt]=await Promise.all([prepare(ex),getAttempt(ex)]);
  if(token!==sequence)return;
  if(attempt.error)throw attempt.error;
  document.querySelector('.sw-note')?.blur();
  const prior=captureView();
  if(current&&prior)storeView(current.id,prior);
  current=ex;slide=frames.blank.page;imageURL=frames.blank.url;answerURL=frames.marked?.url;
  answer=false;action=null;pending=[];hover=null;chosen=null;history=[];future=[];handStart=null;
  const latest=recent.get(ex.id);
  const remote=attempt.data;
  const row=drafts.get(ex.id)||(latest&&(!remote||Date.parse(latest.updated_at)>=Date.parse(remote.updated_at))?latest:remote);
  objects=safeObjects(row?.objects||[]);if(row)recent.set(ex.id,row);
  calibration=ex.calibration||{};
  $('sw-menu').open=false;$('sw-lines').open=false;
  const view=readView(ex.id)||(prior?.width===slide.width&&prior.height===slide.height?prior:null);
  zoom=view?.zoom||1;
  $('sw-editor').hidden=false;$('sw-list').hidden=true;
  $('sw-ex-title').textContent=ex.title;$('sw-ex-meta').textContent=[ex.week_label,ex.instrument,ex.timeframe].filter(Boolean).join(' · ');
  $('sw-pages').hidden=targetIndex<0;$('sw-prev').disabled=targetIndex<=0;$('sw-next').disabled=targetIndex===readingPages.length-1;
  $('sw-position').textContent='/ '+readingPages.length;$('sw-jump').max=readingPages.length;$('sw-jump').value=targetIndex+1;
  $('sw-toggle-answer').hidden=!ex.answer_slide_id;
  $('sw-intro-toggle').hidden=true;$('sw-intro-panel').hidden=true;
  if(ex.answer_slide_id)loadIntro(ex,token).catch(e=>status(e.message,'error'));
  try{localStorage.setItem('sw-position:'+user.id+':'+ex.presentation_id,ex.id)}catch{}
  historyURL(ex.id);setTool(tool);render();restoreView(view);saveStatus();
  status('','ok');scheduleDetail();
  for(const i of [targetIndex-1,targetIndex+1]){
   const page=readingPages[i];if(page)Promise.all([prepare(page),getAttempt(page)]).catch(()=>{});
  }
 }catch(e){if(token===sequence){targetIndex=readingPages.indexOf(current);$('sw-prev').disabled=targetIndex<=0;$('sw-next').disabled=targetIndex>=readingPages.length-1;$('sw-jump').value=targetIndex+1;status(e.message,'error')}}
}
function historyURL(id){const url=new URL(location.href);if(id)url.searchParams.set('page',id);else url.searchParams.delete('page');window.history.replaceState(null,'',url)}
$('sw-prev').onclick=()=>openPage(readingPages[targetIndex-1]);
$('sw-next').onclick=()=>openPage(readingPages[targetIndex+1]);
$('sw-jump').onchange=e=>openPage(readingPages[S.clamp(Number(e.target.value)||1,1,readingPages.length)-1]);
async function loadIntro(ex,token){
 const {data,error}=await db.from('swing_slides').select('slide_index,image_path').eq('presentation_id',ex.presentation_id).in('purpose',['instruction','week']).order('slide_index');
 if(error)throw error;
 const cards=await Promise.all((data||[]).map(async page=>{const img=new Image();img.src=await signed(page.image_path);img.alt='სლაიდი '+page.slide_index;return img}));
 if(token===sequence){$('sw-intro-images').replaceChildren(...cards);$('sw-intro-toggle').hidden=!cards.length}
}

async function list(){
 const rows=[];
 for(let offset=0;;offset+=500){
 const {data,error}=await db.from('swing_exercises')
.select('id,presentation_id,title,week_label,instrument,timeframe,exercise_date,calibration,blank_slide_id,answer_slide_id,published,sort_order')
 .eq('published',true).order('sort_order').order('created_at',{ascending:false}).order('id').range(offset,offset+499);
 if(error)throw error;
 rows.push(...data);
 if(data.length<500)break;
 }
 exercises=rows;$('sw-list').hidden=false;$('sw-editor').hidden=true;
 $('sw-list').replaceChildren();
 if(!exercises.length){status('გამოქვეყნებული სავარჯიშო ჯერ არ არის.','');return}
 status('აირჩიე PDF ან სავარჯიშო','ok');
 const books=new Map();
 for(const ex of exercises){
  if(ex.answer_slide_id)continue;
  if(!books.has(ex.presentation_id))books.set(ex.presentation_id,[]);
  books.get(ex.presentation_id).push(ex);
 }
 exercises.forEach(ex=>{
  const pages=ex.answer_slide_id?[]:books.get(ex.presentation_id);
  if(pages.length&&pages[0]!==ex)return;
  const button=document.createElement('button');button.className='sw-lesson';button.type='button';
  const heading=document.createElement('strong');heading.textContent=ex.title;
  const line=document.createElement('span');line.textContent=[ex.week_label,ex.exercise_date,ex.instrument,ex.timeframe].filter(Boolean).join(' · ');
  button.append(heading,line);if(pages.length)line.textContent=pages.length+' გვერდი';
  button.onclick=()=>{
   readingPages=pages;
   let last;try{last=localStorage.getItem('sw-position:'+user.id+':'+ex.presentation_id)}catch{}
   openPage(pages.find(p=>p.id===last)||ex);
  };
  $('sw-list').append(button);
 });
}
async function init(){
 TA.mountNav('/swing/');TA.mountFooter();
 user=await TA.getUser();
 if(!user){
  $('sw-auth').hidden=false;
  $('sw-auth').textContent='სავარჯიშოებისთვის ავტორიზაციაა საჭირო.';
  const slot=document.createElement('div');$('sw-auth').append(slot);
  TA.renderAuthWidget(slot,()=>location.reload());
  status('გთხოვთ, შეხვიდეთ ანგარიშში');return;
 }
 const [{data:access,error},admin]=await Promise.all([
  db.from('course_enrollments').select('course_id').eq('course_id',COURSE).eq('user_id',user.id).maybeSingle(),
  TA.isAdmin(user.id)
 ]);
 if(error)throw error;
 enrolled=Boolean(access);
 if(admin){$('sw-admin-link').hidden=false;$('sw-manage').hidden=false}
 if(!enrolled&&!admin){status('ამ სავარჯიშოს წვდომა მხოლოდ ჩარიცხულ მოსწავლეებს აქვთ.','error');return}
 if(admin&&!enrolled)status('ადმინის წინასწარი ხედი — მოსწავლის ნამუშევრის შესანახად კურსზე ჩარიცხვა საჭიროა.');
 if(enrolled){
  for(const key of Object.keys(localStorage)){
   if(!key.startsWith('sw-draft:'+user.id+':'))continue;
   try{const id=key.split(':').at(-1),row=JSON.parse(localStorage[key]);
    if(Array.isArray(row.objects)){recovered.add(id);drafts.set(id,{user_id:user.id,exercise_id:id,objects:row.objects,updated_at:row.updated_at})}
   }catch{}
  }
 }
 await list();
 const ex=exercises.find(p=>p.id===new URLSearchParams(location.search).get('page'));
 if(ex){readingPages=ex.answer_slide_id?[]:exercises.filter(p=>!p.answer_slide_id&&p.presentation_id===ex.presentation_id);await openPage(ex)}
 saveNow();
}
document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>{setTool(b.dataset.tool);$('sw-lines').open=false;render()});
$('sw-undo').onclick=undo;$('sw-redo').onclick=redo;
$('sw-delete').onclick=()=>{if(answer)return;const i=objects.findIndex(o=>o.id===chosen);if(i<0)return;checkpoint();objects.splice(i,1);chosen=null;render();change()};
$('sw-clear').onclick=()=>{if(!answer&&confirm('გსურს ყველა შენი მონიშვნის წაშლა?')){checkpoint();objects=[];chosen=null;render();change()}};
$('sw-toggle-answer').onclick=async()=>{
 saveNow();

 answer=!answer;pending=[];render();
};
$('sw-save-now').onclick=()=>saveNow();
$('sw-intro-toggle').onclick=()=>{$('sw-intro-panel').hidden=!$('sw-intro-panel').hidden};
$('sw-intro-close').onclick=()=>{$('sw-intro-panel').hidden=true};
$('sw-retry').onclick=()=>saveNow();
$('sw-back').onclick=async()=>{++sequence;saveNow();if(current)storeView(current.id,captureView());if(document.fullscreenElement)await document.exitFullscreen().catch(()=>{});current=null;slide=null;historyURL(null);await list()};
for(const id of [...Object.keys(fields).map(key=>'sw-'+key),'sw-r1','sw-r2','sw-r3'])
 {const input=$(id);input.addEventListener('change',styleChange);
  if(input.type==='range'||input.type==='color')input.addEventListener('input',styleChange)}
let space=false,hover=null,frame=0,detailTimer,detailGeneration=0,detailTask=null,pdfBook=null;
function paint(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;render()})}
function sizeStage(){
 if(!slide)return;
 const stage=$('sw-stage');
 const width=Math.min(viewport.clientWidth,viewport.clientHeight*slide.width/slide.height)*zoom;
 const height=width*slide.height/slide.width;
 stage.style.width=width+'px';stage.style.height=height+'px';
 const plane=$('sw-plane');
 plane.style.width=(width+2*viewport.clientWidth)+'px';plane.style.height=(height+2*viewport.clientHeight)+'px';
 stage.style.left=viewport.clientWidth+'px';stage.style.top=viewport.clientHeight+'px';
 $('sw-zoom-label').textContent=Math.round(zoom*100)+'%';
}
const views=new Map();
function storeView(id,view){
 if(!view)return;
 views.set(id,view);
 try{sessionStorage.setItem('sw-view:'+user.id+':'+id,JSON.stringify(view))}catch{}
}
function readView(id){
 if(views.has(id))return views.get(id);
 try{const value=JSON.parse(sessionStorage.getItem('sw-view:'+user.id+':'+id));
  if(value&&value.zoom>=1&&value.zoom<=8&&Number.isFinite(value.x)&&Number.isFinite(value.y))return value;
 }catch{}
}
window.addEventListener('pagehide',()=>{if(current)storeView(current.id,captureView())});
function captureView(){
 if(!slide)return null;
 const box=$('sw-stage').getBoundingClientRect(),vp=viewport.getBoundingClientRect();
 if(!box.width||!box.height)return null;
 return {zoom,width:slide.width,height:slide.height,x:(vp.left+vp.width/2-box.left)/box.width,y:(vp.top+vp.height/2-box.top)/box.height};
}
function restoreView(view){
 if(!view){centerPage();return}
 const stage=$('sw-stage');
 viewport.scrollTo(viewport.clientWidth/2+view.x*stage.offsetWidth,viewport.clientHeight/2+view.y*stage.offsetHeight);
}
function centerPage(){
 const stage=$('sw-stage');
 viewport.scrollTo((viewport.clientWidth+stage.offsetWidth)/2,(viewport.clientHeight+stage.offsetHeight)/2);
}
function zoomBy(factor,x,y,shiftX=0,shiftY=0){
 if(!slide)return;
 const box=$('sw-stage').getBoundingClientRect();
 x??=viewport.getBoundingClientRect().left+viewport.clientWidth/2;
 y??=viewport.getBoundingClientRect().top+viewport.clientHeight/2;
 const u=(x-box.left)/box.width,v=(y-box.top)/box.height;
 zoom=S.clamp(zoom*factor,1,8);sizeStage();
 const next=$('sw-stage').getBoundingClientRect();
 viewport.scrollBy(next.left+u*next.width-x-shiftX,next.top+v*next.height-y-shiftY);
 scheduleDetail();
}
let lastSize=null;
new ResizeObserver(()=>{
 if(!slide)return;
 const stage=$('sw-stage');
 const prior=lastSize&&{x:(viewport.scrollLeft-lastSize.w/2)/stage.offsetWidth,y:(viewport.scrollTop-lastSize.h/2)/stage.offsetHeight};
 sizeStage();
 if(zoom===1||!prior)centerPage();else restoreView(prior);
 lastSize={w:viewport.clientWidth,h:viewport.clientHeight};
 scheduleDetail();
}).observe(viewport);
async function originalPDF(id){
 if(pdfBook?.id===id)return pdfBook.promise;
 const old=pdfBook;
 const promise=(async()=>{
  const {data,error}=await db.from('swing_presentations').select('pdf_path').eq('id',id).single();
  if(error||!data?.pdf_path)throw Error('PDF unavailable');
  const pdfjs=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
  return pdfjs.getDocument(await signed(data.pdf_path)).promise;
 })();
 pdfBook={id,promise};old?.promise.then(doc=>doc.destroy()).catch(()=>{});
 try{return await promise}catch(e){if(pdfBook?.promise===promise)pdfBook=null;throw e}
}
function scheduleDetail(){
 clearTimeout(detailTimer);const generation=++detailGeneration;
 detailTask?.cancel();detailTask=null;
 if(!current||answer||current.answer_slide_id||zoom<=1)return;
 detailTimer=setTimeout(async()=>{
  try{
   const doc=await originalPDF(current.presentation_id);
   if(generation!==detailGeneration)return;
   const page=await doc.getPage(current.sort_order);
   if(generation!==detailGeneration)return;
   const base=page.getViewport({scale:1});
   const width=Math.min(5600,$('sw-stage').clientWidth*devicePixelRatio);
   const scale=Math.min(width/base.width,5600/base.height);
   const view=page.getViewport({scale}),canvas=document.createElement('canvas');
   canvas.width=Math.ceil(view.width);canvas.height=Math.ceil(view.height);
   detailTask=page.render({canvasContext:canvas.getContext('2d'),viewport:view});
   await detailTask.promise;
   if(generation===detailGeneration){canvas.id='sw-detail';$('sw-detail').replaceWith(canvas);detailTask=null}
  }catch{/* The decoded page image remains available during zoom and offline. */}
 },200);
}
function editText(p,existing){
 document.querySelector('.sw-note')?.blur();
 const note=document.createElement('textarea');note.className='sw-note';note.maxLength=1200;
 note.setAttribute('aria-label','ტექსტი გრაფიკზე');note.value=existing?.text||'';
 note.style.left=(100*p.x/slide.width)+'%';note.style.top=(100*p.y/slide.height)+'%';
 if(p.x>slide.width*.75)note.style.transform='translateX(-100%)';
 $('sw-stage').append(note);note.focus({preventScroll:true});let cancelled=false;
 note.onkeydown=e=>{if(e.isComposing)return;if(e.key==='Escape'){cancelled=true;note.blur()}else if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();note.blur()}};
 note.onblur=()=>{const value=note.value.trim();note.remove();if(cancelled||!value)return;
  if(existing){checkpoint();objects[objects.indexOf(existing)]={...existing,text:value};render();change()}
  else commit({id:uid(),type:'text',a:p,text:value,...options()});
 };
}

$('sw-zoomout').onclick=()=>zoomBy(1/1.3);
$('sw-zoomin').onclick=()=>zoomBy(1.3);
$('sw-zoomreset').onclick=()=>{zoom=1;sizeStage();centerPage();scheduleDetail()};
$('sw-full-btn').onclick=()=>{
 const host=$('sw-editor');
 if(document.fullscreenElement)document.exitFullscreen?.();
 else host.requestFullscreen?.().catch(()=>{host.focus()});
};
$('sw-style').onclick=()=>{$('sw-properties').hidden=!$('sw-properties').hidden};
$('sw-close-style').onclick=()=>{$('sw-properties').hidden=true;$('sw-palette').hidden=true};
$('sw-edit-text').onclick=()=>{const o=selected();if(o?.type==='text'){editText(o.a,o);$('sw-properties').hidden=true}};
const compact=matchMedia('(max-width:700px),(max-height:520px)');
function placeActions(){ $(compact.matches?'sw-mobile-actions':'sw-desktop-actions').append($('sw-actions')) }
compact.addEventListener('change',placeActions);placeActions();
let colorField=null;
function applyColor(value){
 if(!colorField||!/^#[0-9a-f]{6}$/i.test(value))return;
 colorField.value=value;colorField.dispatchEvent(new Event('change'));$('sw-palette').hidden=true;
}
for(const color of ['#e9a91a','#fff2cf','#ffffff','#8ed7ff','#758afb','#bb93ff','#f18caf','#ed7474','#58b890','#314457']){
 const swatch=document.createElement('button');swatch.type='button';swatch.style.background=color;
 swatch.title=color;swatch.setAttribute('aria-label',color);swatch.onclick=()=>applyColor(color);$('sw-swatches').append(swatch);
}
for(const field of document.querySelectorAll('#sw-properties input[type=color]')){
 field.onclick=e=>{e.preventDefault();colorField=field;$('sw-hex').value=field.value;$('sw-palette').hidden=false;$('sw-hex').focus()};
}
$('sw-palette-close').onclick=()=>{$('sw-palette').hidden=true;colorField?.focus()};
$('sw-hex').onchange=e=>applyColor(e.target.value);
$('sw-hex').onkeydown=e=>{if(e.key==='Enter')applyColor(e.target.value);if(e.key==='Escape')$('sw-palette').hidden=true};
const pointers=new Map();let pinch=null,touchTap=null;
function geometry(){
 const [a,b]=pointers.values();
 return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
}
svg.addEventListener('pointerdown',e=>{
 if(e.pointerType==='touch'){
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});svg.setPointerCapture(e.pointerId);
  if(pointers.size>=2){
   if(action?.before)objects=action.before;
   action=null;handStart=null;touchTap=null;pinch=geometry();paint();return;
  }
  if(['text','mm','rr'].includes(tool)){if(tool==='text')e.preventDefault();touchTap=e;return}
 }
 down(e);
});
svg.addEventListener('pointermove',e=>{
 if(pointers.has(e.pointerId))pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(pinch&&pointers.size>=2){const next=geometry();zoomBy(next.d/pinch.d,pinch.x,pinch.y,next.x-pinch.x,next.y-pinch.y);pinch=next;return}
 if(!pinch)move(e);
});
function finishPointer(e){
 pointers.delete(e.pointerId);
 if(pinch){if(!pointers.size)pinch=null;return}
 if(touchTap&&e.type==='pointerup')down(touchTap);
 touchTap=null;
 if(e.type==='pointercancel'){if(action?.before)objects=action.before;action=null;handStart=null;paint();return}
 up(e);
}
svg.addEventListener('pointerup',finishPointer);svg.addEventListener('pointercancel',finishPointer);
window.addEventListener('keydown',e=>{
 if(!current||e.target.closest?.('input,textarea,select,[contenteditable=true]')||e.isComposing)return;
 if(e.code==='Space'){space=true;svg.classList.add('space-pan');e.preventDefault()}
 if(['ArrowLeft','ArrowRight'].includes(e.key)){openPage(readingPages[targetIndex+(e.key==='ArrowLeft'?-1:1)]);e.preventDefault()}
 if(e.key==='Escape'){
  if(action?.before)objects=action.before;
  action=null;pending=[];hover=null;handStart=null;$('sw-tool-hint').textContent='';
  $('sw-properties').hidden=true;$('sw-palette').hidden=true;$('sw-menu').open=false;$('sw-lines').open=false;render();
 }
});
window.addEventListener('keyup',e=>{if(e.code==='Space'){space=false;svg.classList.remove('space-pan')}});
window.addEventListener('blur',()=>{space=false;handStart=null});
window.addEventListener('online',saveNow);

svg.addEventListener('dblclick',e=>{
 const id=e.target.closest('[data-object]')?.getAttribute('data-object');
 const o=objects.find(o=>o.id===id);
 if(enrolled&&!answer&&o?.type==='text'){
  editText(o.a,o);

 }
});
svg.addEventListener('keydown',e=>{
 if(e.key==='Delete'||e.key==='Backspace'){
  if(chosen&&!answer){$('sw-delete').click();e.preventDefault()}
 }else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){
  if(e.shiftKey)redo();else undo();e.preventDefault()
 }
});
viewport.addEventListener('wheel',e=>{
 e.preventDefault();zoomBy(Math.exp(-S.clamp(e.deltaY,-200,200)*.002),e.clientX,e.clientY)
},{passive:false});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')saveNow()});
window.addEventListener('pagehide',saveNow);
db.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'){current=null;objects=[];location.reload()}});
init().catch(error=>status('შეცდომა: '+error.message,'error'));
})();
