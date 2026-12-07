/* Opening Swing Setups — student editor. No canvas rasterization:
   original slide PNG stays private; vector annotation objects remain editable. */
(function(){
'use strict';
const S=window.SwingMath,db=window.TA.sb,$=id=>document.getElementById(id);
const SVG="http://www.w3.org/2000/svg",BUCKET="swing-exercises",COURSE="price-action-preview";
const svg=$('sw-svg'),viewport=$('sw-viewport');
let user=null,enrolled=false,exercises=[],current=null,slide=null,objects=[],chosen=null;
let answer=false,tool="select",zoom=1,calibration={},handStart=null;
let action=null,pending=[],history=[],future=[],dirty=false,saveTimer=null,saveJob=Promise.resolve(),version=0;
let imageURL=null,answerURL=null,loadToken=0,loadedEx=null,introSlides=[];
const esc=TA.escapeHtml;
function status(text,state){$('sw-status').textContent=text;$('sw-status').dataset.state=state||''}
function saved(text,state){$('sw-save').textContent=text;$('sw-save').dataset.state=state||'';$('sw-retry').hidden=state!=='error'}
function clone(v){return JSON.parse(JSON.stringify(v))}
function uid(){return crypto.randomUUID()}
function nr(v,def){const n=Number(v);return Number.isFinite(n)?n:def}
function options(){return {
 color:$('sw-color').value,width:S.clamp(nr($('sw-width').value,3),1,15),
 font:S.clamp(nr($('sw-font').value,28),10,100),
 opacity:S.clamp(nr($('sw-opacity').value,.85),.05,1),
 fillOpacity:S.clamp(nr($('sw-fillopacity').value,.15),0,1),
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
function selectObject(id){
 chosen=id;
 const o=selected();if(o){
 $('sw-color').value=o.color||'#e9a91a';$('sw-width').value=o.width||3;
 $('sw-font').value=o.font||28;$('sw-opacity').value=o.opacity??.85;
 $('sw-fillopacity').value=o.fillOpacity??.15;
 if(o.type==='rr'){$('sw-side').value=o.side||'long';for(const n of [1,2,3])$('sw-r'+n).checked=(o.levels||[1,2,3]).includes(n)}
 }
 render();
}
function setTool(name){
 if(answer&&name!=='pan'&&name!=='select')return;
 tool=name;pending=[];action=null;
 svg.classList.toggle('sw-hand',tool==='pan');
 document.querySelectorAll('[data-tool]').forEach(button=>{
 const active=button.dataset.tool===tool;
 button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));
 });
 const hints={select:'დახატულ ობიექტს დააჭირე; მონიშნული ობიექტი ან მისი ყვითელი წერტილები გადაადგილე.',
 pan:'გრაფიკზე თითის ან მაუსის გადაადგილებით გადაახვიე (გადიდების შემდეგ).',
 free:'მაუსის დაჭერით ან თითით დახაზე თავისუფალი ხაზი.',
 line:'გაავლე ხაზი პირველი წერტილიდან მეორემდე.',
 hline:'დააჭირე ფასის დონეს და გაავლე ჰორიზონტალური ხაზი.',
 arrow:'დახატე მიმართულების ისარი.',
 rect:'გაავლე მართკუთხედი; გამჭვირვალობა ზედა პარამეტრით იმართება.',
 text:'დააჭირე მდებარეობას და ჩაწერე ქართული ან ინგლისური შენიშვნა.',
 measure:'ორი წერტილი განსაზღვრავს მოძრაობას. ფასის სხვაობა ჩანს მხოლოდ დაკალიბრების შემდეგ.',
 mm:'სამჯერ დააჭირე A, B და C წერტილებს. პროექცია ავტომატურად დაიხატება.',
 rr:'მონიშნე Entry და Stop. Long-ის Stop Entry-ზე დაბლა უნდა იყოს, Short-ის — მაღლა.'};
 $('sw-tool-hint').textContent=hints[name]||'';
}
function saveLocal(){
 if(!user||!current)return;
 try{localStorage.setItem('sw-draft:'+user.id+':'+current.id,JSON.stringify({objects,updated_at:new Date().toISOString()}))}catch{}
}
function change(){
 if(!current||answer||!enrolled)return;
 version++;dirty=true;saveLocal();saved('ინახება...');
 clearTimeout(saveTimer);saveTimer=setTimeout(saveNow,850);
}
function checkpoint(before){
 if(before)history.push(before);else history.push(clone(objects));
 if(history.length>80)history.shift();future=[];
}
function undo(){
 if(answer||!history.length)return;
 future.push(clone(objects));objects=history.pop();chosen=null;render();change();
}
function redo(){
 if(answer||!future.length)return;
 history.push(clone(objects));objects=future.pop();chosen=null;render();change();
}
function commit(object){
 checkpoint();objects.push(object);chosen=object.id;render();change();
}
function safeObjects(items){
 const valid=['free','line','hline','arrow','rect','text','measure','mm','rr'];
 if(!Array.isArray(items))return [];
 return items.slice(0,800).filter(o=>o&&typeof o==='object'&&valid.includes(o.type)&&
 typeof o.id==='string'&&o.id.length<100).map(o=>clone(o));
}
async function saveNow(){
 if(!current||!user||!enrolled||!dirty||answer)return;
 clearTimeout(saveTimer);
 const exerciseId=current.id,userId=user.id,payload=clone(objects),snapshotVersion=version;
 saved('ინახება...');
 saveJob=saveJob.catch(()=>{}).then(async()=>{
  const {error}=await db.from('swing_attempts').upsert({
   user_id:userId,exercise_id:exerciseId,objects:payload,updated_at:new Date().toISOString()
  },{onConflict:'user_id,exercise_id'});
  if(error)throw error;
 });
 try{
  await saveJob;
  if(current?.id!==exerciseId||user?.id!==userId)return;
  if(snapshotVersion===version){
   dirty=false;saved('შენახულია','ok');
   try{localStorage.removeItem('sw-draft:'+userId+':'+exerciseId)}catch{}
  }else{saved('ინახება...');clearTimeout(saveTimer);saveTimer=setTimeout(saveNow,100)}
 }catch(error){
  if(current?.id===exerciseId){dirty=true;saveLocal();saved('შენახვა ვერ მოხერხდა','error');
   $('sw-tool-hint').textContent='Supabase: '+error.message+' — ცვლილებები შენარჩუნებულია ამ მოწყობილობაზე. გამოიყენე „შენახვის ხელახლა ცდა“.'
  }
 }
}
async function signed(path){
 const {data,error}=await db.storage.from(BUCKET).createSignedUrl(path,7200);
 if(error)throw error;return data.signedUrl;
}
function drawLabel(text,p,css={}){return txt(text,p,css.size||20,css.color||'#F7D77A',css.parent||svg)}
function renderObject(o){
 const g=node('g',{'data-object':o.id,opacity:o.opacity??1});
 const color=o.color||'#f0aa25',width=o.width||3;
 const stroke={stroke:color,'stroke-width':width,fill:'none','stroke-linecap':'round','stroke-linejoin':'round'};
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
   stroke:color,'stroke-width':width,fill:color,'fill-opacity':o.fillOpacity??.15},g);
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
  line(o.c,mm.target,{...stroke,'stroke-dasharray':'9 7'},g);
  line(B,o.c,{...stroke,'stroke-opacity':.5,'stroke-dasharray':'4 8'},g);
  [A,B,o.c].forEach((p,i)=>drawLabel(['A','B','C'][i],{x:p.x+9,y:p.y-9},{color,parent:g,size:o.font||21}));
  const suffix=mm.price===null?'':' · '+mm.price.toFixed(2);
  drawLabel('MM target'+suffix,{x:mm.target.x+8,y:mm.target.y-11},{color,parent:g,size:o.font||22});
  node('circle',{cx:mm.target.x,cy:mm.target.y,r:Math.max(5,width*2),fill:color},g);
 }
 if(o.type==='rr'){
  const result=S.riskReward(A,B,o.side||'long',o.levels||[1,2,3],calibration);
  const edge=S.clamp(A.x+slide.width*.26,slide.width*.02,slide.width);
  const x1=Math.min(A.x,edge),w=Math.max(10,Math.abs(edge-A.x));
  if(result.error){
   drawLabel(result.error,{x:A.x,y:A.y-16},{color:'#FF6969',size:18,parent:g});
  }else{
   node('rect',{x:x1,y:Math.min(A.y,B.y),width:w,height:Math.abs(B.y-A.y),fill:'#E35C63','fill-opacity':.18,
    stroke:'#E35C63','stroke-width':2},g);
   for(const target of result.targets){
    node('rect',{x:x1,y:Math.min(A.y,target.y),width:w,height:Math.abs(target.y-A.y),fill:'#58B890','fill-opacity':.09},g);
    line({x:x1,y:target.y},{x:x1+w,y:target.y},{...stroke,stroke:'#70D7A0','stroke-dasharray':'9 5'},g);
    drawLabel(target.label+(target.price===null?'':' · '+target.price.toFixed(2)),
     {x:x1+w+6,y:target.y-6},{color:'#8DECB9',size:o.font||21,parent:g});
   }
   line({x:x1,y:A.y},{x:x1+w,y:A.y},{...stroke,stroke:'#F5D16B'},g);
   line({x:x1,y:B.y},{x:x1+w,y:B.y},{...stroke,stroke:'#ED7474'},g);
   drawLabel('Entry'+(S.priceAt(A.y,calibration)===null?'':' '+S.priceAt(A.y,calibration).toFixed(2)),
    {x:x1+5,y:A.y-6},{color:'#F5D16B',size:o.font||19,parent:g});
   drawLabel('Stop'+(result.riskPoints===null?'':' · '+result.riskPoints.toFixed(2)+' pt'),
    {x:x1+5,y:B.y-6},{color:'#FF8585',size:o.font||19,parent:g});
  }
 }
 // Give thin trend lines and freehand strokes an invisible, touch-friendly
 // selection corridor. It sits BELOW the visible edit handles.
 const touch={stroke:'transparent','stroke-width':Math.max(18,width*4),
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
  points.forEach(([name,p])=>node('circle',{cx:p.x,cy:p.y,r:Math.max(7,width*2.3),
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
function render(){
 if(!slide)return;
 svg.replaceChildren();
 svg.setAttribute('viewBox','0 0 '+slide.width+' '+slide.height);
 svg.setAttribute('preserveAspectRatio','xMinYMin meet');
 svg.style.width=(zoom*100)+'%';
 svg.style.aspectRatio=slide.width+' / '+slide.height;
 const url=answer?answerURL:imageURL;
 if(url)node('image',{href:url,x:0,y:0,width:slide.width,height:slide.height,preserveAspectRatio:'none',
  'pointer-events':'none'});
 if(!answer){
   objects.forEach(o=>renderObject(o));
   if(action?.draft)renderObject(action.draft);
   if(pending.length){
     pending.forEach((p,i)=>node('circle',{cx:p.x,cy:p.y,r:8,fill:'#F5D16B'}));
     $('sw-tool-hint').textContent=(tool==='mm'?'Measured Move: ':'R/R: ')+
       (tool==='mm'?['A','B','C'][pending.length]:['Entry','Stop'][pending.length])+' წერტილი აირჩიე';
   }
 }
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
function styleChange(){
 const o=selected();if(!o||answer)return;
 const original=clone(objects);const conf=options();
 o.color=conf.color;o.width=conf.width;o.font=conf.font;o.opacity=conf.opacity;o.fillOpacity=conf.fillOpacity;
 if(o.type==='rr'){o.side=conf.side;o.levels=conf.levels}
 checkpoint(original);render();change();
}
function down(e){
 if(!slide||answer||e.button>0)return;
 if(tool==='pan'){
  handStart={clientX:e.clientX,clientY:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
  svg.setPointerCapture(e.pointerId);e.preventDefault();return;
 }
 if(!enrolled)return;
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
   const value=prompt('შენიშვნა ქართულად ან ინგლისურად:');
   if(!value?.trim())return;
   commit({id:uid(),type:'text',a:p,text:value.slice(0,1200),...options()});return;
 }
 if(tool==='mm'||tool==='rr'){
   if(!pending.length)pending=[p];else pending.push(p);
   if(tool==='mm'&&pending.length===3){
     const [a,b,c]=pending;pending=[];
     commit({id:uid(),type:'mm',a,b,c,...options()});
   }else if(tool==='rr'&&pending.length===2){
     const [a,b]=pending,conf=options();
     const check=S.riskReward(a,b,conf.side,conf.levels,calibration);
     if(check.error){pending=[];$('sw-tool-hint').textContent=check.error;render();return}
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
 render();
}
function up(e){
 if(handStart){handStart=null;try{svg.releasePointerCapture(e.pointerId)}catch{}return}
 if(!action)return;
 if(action.mode==='draw'){
  const draft=action.draft;action=null;
  const dist=draft.type==='free'?draft.points.length:Math.hypot(draft.b.x-draft.a.x,draft.b.y-draft.a.y);
  if(dist>1)commit(draft);else render();
 }else{
  const before=action.before;action=null;
  if(JSON.stringify(before)!==JSON.stringify(objects)){checkpoint(before);change()}
  render();
 }
 try{svg.releasePointerCapture(e.pointerId)}catch{}
}
let readingPages=[], opening=false;
async function openPage(exercise){
 if(!exercise||opening)return;
 opening=true;
 const editor=$('sw-editor');
 editor.inert=true;
 try{
  if(dirty){await saveNow();if(dirty)return}
  await loadExercise(exercise);
  const index=readingPages.findIndex(page=>page.id===exercise.id);
  $('sw-pages').hidden=index<0;
  $('sw-prev').disabled=index<=0;
  $('sw-next').disabled=index<0||index===readingPages.length-1;
  $('sw-position').textContent=(index+1)+' / '+readingPages.length;
  $('sw-toggle-answer').hidden=!exercise.answer_slide_id;
 }catch(error){
  current=null;slide=null;editor.hidden=true;$('sw-list').hidden=false;
  status('გახსნა ვერ მოხერხდა: '+error.message,'error');
 }finally{editor.inert=false;opening=false}
}
function turnPage(offset){
 const index=readingPages.findIndex(page=>page.id===current?.id);
 if(index>=0)openPage(readingPages[index+offset]);
}
$('sw-prev').onclick=()=>turnPage(-1);
$('sw-next').onclick=()=>turnPage(1);
async function loadExercise(exercise){
 if(current&&dirty)await saveNow();
 const token=++loadToken;current=exercise;answer=false;objects=[];chosen=null;pending=[];history=[];future=[];version=0;dirty=false;
 calibration=exercise.calibration||{};
 $('sw-editor').hidden=false;$('sw-list').hidden=true;
 $('sw-ex-title').textContent=exercise.title;
 $('sw-ex-meta').textContent=[exercise.week_label,exercise.instrument,exercise.timeframe,exercise.exercise_date].filter(Boolean).join(' · ');
 status('იტვირთება...');saved('ინახება...');
 const ids=[exercise.blank_slide_id,exercise.answer_slide_id].filter(Boolean);
 $('sw-intro-panel').hidden=true;$('sw-intro-toggle').hidden=true;introSlides=[];
 const {data:slides,error}=await db.from('swing_slides').select('id,image_path,width,height').in('id',ids);
 if(error)throw error;
 const blank=slides?.find(x=>x.id===exercise.blank_slide_id),marked=slides?.find(x=>x.id===exercise.answer_slide_id);
 if(!blank||(exercise.answer_slide_id&&!marked))throw Error('სავარჯიშოს სლაიდები ვერ მოიძებნა');
 const [blankURL,markedURL,attempt]=await Promise.all([
   signed(blank.image_path),marked?signed(marked.image_path):null,
   db.from('swing_attempts').select('objects,updated_at').eq('user_id',user.id).eq('exercise_id',exercise.id).maybeSingle()
 ]);
 if(token!==loadToken)return;
 slide=blank;imageURL=blankURL;answerURL=markedURL;
 if(exercise.answer_slide_id&&exercise.presentation_id){
   const introResult=await db.from('swing_slides')
    .select('id,slide_index,purpose,image_path,width,height')
    .eq('presentation_id',exercise.presentation_id)
    .in('purpose',['instruction','week']).order('slide_index');
   if(introResult.error)throw introResult.error;
   const intro=introResult.data||[];
   const introURLs=await Promise.all(intro.map(x=>signed(x.image_path)));
   if(token!==loadToken)return;
   introSlides=intro.map((x,i)=>({...x,url:introURLs[i]}));
   $('sw-intro-toggle').hidden=!introSlides.length;
   $('sw-intro-images').replaceChildren();
   for(const item of introSlides){
     const card=document.createElement('div');card.className='sw-slide-card';
     const title=document.createElement('strong');title.textContent=(item.purpose==='week'?'კვირის სათაური':'ინსტრუქცია')+' · სლაიდი '+item.slide_index;
     const image=document.createElement('img');image.src=item.url;image.alt=title.textContent;
     image.style.aspectRatio=item.width+'/'+item.height;image.style.cursor='zoom-in';
     image.onclick=()=>window.open(item.url,'_blank','noopener,noreferrer');
     card.append(title,image);$('sw-intro-images').append(card);
   }
 }
 if(attempt.error)throw attempt.error;
 objects=safeObjects(attempt.data?.objects||[]);
 try{
  const local=JSON.parse(localStorage.getItem('sw-draft:'+user.id+':'+exercise.id)||'null');
  if(local?.updated_at&&(!attempt.data?.updated_at||local.updated_at>attempt.data.updated_at)){
    objects=safeObjects(local.objects);dirty=true;version++;saved('ლოკალური ცვლილებები — შესანახია');
  }else saved('შენახულია','ok');
 }catch{saved('შენახულია','ok')}
 setTool('select');zoom=1;viewport.scrollTo(0,0);render();
 if(dirty)change();else status('გრაფიკი მზადაა','ok');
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
  button.onclick=()=>{if(opening)return;readingPages=pages;openPage(ex)};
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
 if(admin)$('sw-admin-link').hidden=false;
 if(!enrolled&&!admin){status('ამ სავარჯიშოს წვდომა მხოლოდ ჩარიცხულ მოსწავლეებს აქვთ.','error');return}
 if(admin&&!enrolled)status('ადმინის წინასწარი ხედი — მოსწავლის ნამუშევრის შესანახად კურსზე ჩარიცხვა საჭიროა.');
 await list();
}
document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));
$('sw-undo').onclick=undo;$('sw-redo').onclick=redo;
$('sw-delete').onclick=()=>{if(answer)return;const i=objects.findIndex(o=>o.id===chosen);if(i<0)return;checkpoint();objects.splice(i,1);chosen=null;render();change()};
$('sw-clear').onclick=()=>{if(!answer&&confirm('გსურს ყველა შენი მონიშვნის წაშლა?')){checkpoint();objects=[];chosen=null;render();change()}};
$('sw-toggle-answer').onclick=async()=>{
 if(!answer&&dirty)await saveNow();
 if(!answer&&dirty){saved('შენახვა ვერ მოხერხდა — მონიშვნები აქ შენარჩუნებულია','error')}
 answer=!answer;pending=[];render();
};
$('sw-save-now').onclick=()=>saveNow();
$('sw-intro-toggle').onclick=()=>{$('sw-intro-panel').hidden=!$('sw-intro-panel').hidden};
$('sw-intro-close').onclick=()=>{$('sw-intro-panel').hidden=true};
$('sw-retry').onclick=()=>saveNow();
$('sw-back').onclick=async()=>{if(opening)return;if(dirty){await saveNow();if(dirty)return}current=null;loadedEx=null;await list()};
for(const id of ['sw-color','sw-width','sw-font','sw-opacity','sw-fillopacity','sw-side','sw-r1','sw-r2','sw-r3'])
 $(id).addEventListener('change',styleChange);
const zoomBy=factor=>{zoom=S.clamp(zoom*factor,1,5);render()};
$('sw-zoomout').onclick=()=>zoomBy(1/1.3);
$('sw-zoomin').onclick=()=>zoomBy(1.3);
$('sw-zoomreset').onclick=()=>{zoom=1;viewport.scrollTo(0,0);render()};
$('sw-full-btn').onclick=()=>{
 const host=$('sw-fullscreen');
 if(document.fullscreenElement)document.exitFullscreen?.();
 else host.requestFullscreen?.().catch(()=>{});
};
svg.addEventListener('pointerdown',down);svg.addEventListener('pointermove',move);
svg.addEventListener('pointerup',up);svg.addEventListener('pointercancel',up);
svg.addEventListener('dblclick',e=>{
 const id=e.target.closest('[data-object]')?.getAttribute('data-object');
 const o=objects.find(o=>o.id===id);
 if(!answer&&o?.type==='text'){
  const v=prompt('ტექსტის შეცვლა:',o.text||'');
  if(v===null)return;checkpoint();o.text=v.slice(0,1200);render();change();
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
 if(e.ctrlKey||e.metaKey){e.preventDefault();zoomBy(e.deltaY<0?1.12:1/1.12)}
},{passive:false});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&dirty)saveNow()});
window.addEventListener('pagehide',()=>{if(dirty)saveLocal()});
db.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'){current=null;objects=[];location.reload()}});
init().catch(error=>status('შეცდომა: '+error.message,'error'));
})();