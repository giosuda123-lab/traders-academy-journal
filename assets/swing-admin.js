/* Admin import and exercise pairing. Source and PNG slides stay private. */
import {getDocument,GlobalWorkerOptions} from "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.mjs";
import {Upload} from "https://esm.sh/tus-js-client@4.3.1";
GlobalWorkerOptions.workerSrc="https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";
const db=window.TA.sb,B="swing-exercises",$=id=>document.getElementById(id),esc=TA.escapeHtml;
let user=null,presentations=[],presentation=null,slides=[],exercises=[],busy=false;
const roles={instruction:'ინსტრუქცია',week:'კვირის სათაური',blank:'მოუნიშნავი გრაფიკი',answer:'მონიშნული გრაფიკი',skip:'გამოტოვება'};
function msg(id,text,state){$(id).textContent=text;$(id).dataset.state=state||''}
function option(value,label,active){return '<option value="'+esc(value)+'"'+(value===active?' selected':'')+'>'+esc(label)+'</option>'}
function fileKind(file){
 if(!file)throw Error('აირჩიე ფაილი');
 const extension=file.name.toLowerCase().split('.').at(-1);
 if(!['pptx','pdf'].includes(extension))throw Error('მხოლოდ PPTX ან PDF მიიღება');
 if(file.size>50*1024*1024||file.size<100)throw Error('ფაილი ცარიელია ან აღემატება 50 MB-ს');
 return extension;
}
async function putFile(file,path){
 const {data:{session}}=await db.auth.getSession();
 if(!session)throw Error('ავტორიზაცია ამოიწურა');
 const type=path.endsWith('.pdf')?'application/pdf':'application/vnd.openxmlformats-officedocument.presentationml.presentation';
 if(file.size<=6*1024*1024){
  const {error}=await db.storage.from(B).upload(path,file,{contentType:type,upsert:false});
  if(error)throw error;return;
 }
 return new Promise((resolve,reject)=>{
  const ref=new URL(db.supabaseUrl).hostname.split('.')[0];
  const uploader=new Upload(file,{
    endpoint:'https://'+ref+'.storage.supabase.co/storage/v1/upload/resumable',
    headers:{authorization:'Bearer '+session.access_token,'x-upsert':'false'},
    metadata:{bucketName:B,objectName:path,contentType:type,cacheControl:'3600'},
    chunkSize:6*1024*1024,retryDelays:[0,3000,5000,10000,20000],
    removeFingerprintOnSuccess:true,onError:reject,
    onProgress:(sent,total)=>msg('swa-import-progress','იტვირთება: '+Math.round(100*sent/total)+'%'),
    onSuccess:resolve
  });
  uploader.findPreviousUploads().then(previous=>{
   if(previous.length)uploader.resumeFromPreviousUpload(previous[0]);
   uploader.start();
  }).catch(reject);
 });
}
async function convert(path){
 let {data,error}=await db.functions.invoke('swing-convert',{body:{action:'start',path}});
 if(error||data?.error)throw Error(data?.error||error.message);
 const id=data?.jobId;if(!id)throw Error('CloudConvert სამუშაო არ შეიქმნა');
 for(let i=0;i<120;i++){
  await new Promise(resolve=>setTimeout(resolve,2500));
  msg('swa-import-progress','PPTX → PDF · მიმდინარეობს...');
  ({data,error}=await db.functions.invoke('swing-convert',{body:{action:'status',jobId:id}}));
  if(error||data?.error)throw Error(data?.error||error.message);
  if(data?.status==='finished')return data.pdfPath;
 }
 throw Error('კონვერტაციას დრო გაუვიდა. გადაამოწმე CloudConvert-ის სამუშაო.');
}
async function toSlides(pdf,presentationId){
 const bytes=new Uint8Array(await pdf.arrayBuffer());
 const task=getDocument({data:bytes,useSystemFonts:true}),doc=await task.promise;
 if(doc.numPages>250)throw Error('მაქსიმუმ 250 სლაიდია დაშვებული');
 const records=[];
 for(let index=1;index<=doc.numPages;index++){
  msg('swa-import-progress','იმპორტი · სლაიდი '+index+' / '+doc.numPages);
  const page=await doc.getPage(index);
  const base=page.getViewport({scale:1});
  const scale=Math.min(3,2700/base.width,2700/base.height);
  const vp=page.getViewport({scale});
  const canvas=document.createElement('canvas');canvas.width=Math.round(vp.width);canvas.height=Math.round(vp.height);
  const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw Error('Canvas ვერ გაიხსნა');
  await page.render({canvasContext:ctx,viewport:vp}).promise;
  const png=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PNG შეცდომა')),'image/png'));
  canvas.width=1;canvas.height=1;page.cleanup();
  const path='slides/'+presentationId+'/'+String(index).padStart(3,'0')+'.png';
  const {error}=await db.storage.from(B).upload(path,png,{contentType:'image/png',upsert:false});
  if(error)throw Error('სლაიდი '+index+': '+error.message);
  records.push({presentation_id:presentationId,slide_index:index,purpose:'skip',image_path:path,
    width:Math.round(vp.width),height:Math.round(vp.height)});
 }
 await task.destroy();
 const {data:pages,error}=await db.from('swing_slides').insert(records).select('id,slide_index');if(error)throw error;
 const {error:metaError}=await db.from('swing_presentations').update({slide_count:records.length}).eq('id',presentationId);
 if(metaError)throw metaError;
 return pages;
}
async function publishPages(book,slides){
   const pages=slides.map(page=>({
    id:page.id,presentation_id:book.id,blank_slide_id:page.id,answer_slide_id:null,
    title:book.title,sort_order:page.slide_index,published:true
   }));
   const {error}=await db.from('swing_exercises').upsert(pages,{onConflict:'id',ignoreDuplicates:true});
   if(error)throw error;
}
async function importFile(e){
 e.preventDefault();if(busy)return;
 const file=$('swa-file').files?.[0],title=$('swa-title').value.trim();
 if(!title)throw Error('მიუთითე სათაური');
 const type=fileKind(file),id=crypto.randomUUID(),path='source/'+user.id+'/'+id+'.'+type;
 busy=true;$('swa-upload-btn').disabled=true;
 try{
  msg('swa-import-progress','პრეზენტაცია რეგისტრირდება...');
  const {error}=await db.from('swing_presentations').insert({id,title,source_path:path,owner_id:user.id});
  if(error)throw error;
  await putFile(file,path);
  const pdfPath=type==='pptx'?await convert(path):path;
  const {error:updateError}=await db.from('swing_presentations').update({pdf_path:pdfPath}).eq('id',id);
  if(updateError)throw updateError;
  let pdf=file;
  if(type==='pptx'){
   const download=await db.storage.from(B).download(pdfPath);
   if(download.error)throw download.error;
   pdf=download.data;
  }
  const pages=await toSlides(pdf,id);
  await publishPages({id,title},pages);
  msg('swa-import-progress','✓ პრეზენტაცია გამოქვეყნებულია','ok');
  $('swa-file').value='';await listPresentations(id);
 }catch(error){msg('swa-import-progress','შეცდომა: '+error.message,'error')}
 finally{busy=false;$('swa-upload-btn').disabled=false}
}
async function signed(path){
 const {data,error}=await db.storage.from(B).createSignedUrl(path,7200);
 if(error)throw error;return data.signedUrl;
}
async function listPresentations(selected){
 const {data,error}=await db.from('swing_presentations').select('id,title,slide_count,created_at')
   .order('created_at',{ascending:false}).limit(150);
 if(error)throw error;
 presentations=data||[];
 $('swa-presentations').innerHTML='<option value="">აირჩიე პრეზენტაცია</option>'+
  presentations.map(p=>option(p.id,p.title+' ('+p.slide_count+' სლაიდი)',selected||presentation?.id)).join('');
 if(selected){$('swa-presentations').value=selected;await choosePresentation(selected)}
}
async function choosePresentation(id){
 presentation=presentations.find(p=>p.id===id)||null;
 $('swa-slides-section').hidden=!presentation;
 slides=[];exercises=[];
 if(!presentation)return;
 msg('swa-action-status','სლაიდები იტვირთება...');
 const [slideRes,exRes]=await Promise.all([
   db.from('swing_slides').select('*').eq('presentation_id',id).order('slide_index'),
   db.from('swing_exercises').select('*').eq('presentation_id',id).order('sort_order')
 ]);
 if(slideRes.error)throw slideRes.error;if(exRes.error)throw exRes.error;
 if(presentation?.id!==id)return;
 slides=slideRes.data||[];exercises=(exRes.data||[]).filter(ex=>ex.answer_slide_id);
 const {data:links,error:urlError}=slides.length?await db.storage.from(B).createSignedUrls(slides.map(page=>page.image_path),7200):{data:[]};
 if(urlError)throw urlError;
 if(presentation?.id!==id)return;
 const urls=links.map(link=>link.signedUrl);
 const host=$('swa-slides');host.replaceChildren();
 slides.forEach((slide,i)=>{
  const card=document.createElement('article');card.className='sw-slide-card';
  const title=document.createElement('strong');title.textContent='სლაიდი '+slide.slide_index;
  const img=document.createElement('img');img.src=urls[i];img.loading='lazy';img.alt='სლაიდი '+slide.slide_index;
  img.style.aspectRatio=slide.width+'/'+slide.height;
  img.onclick=()=>window.open(urls[i],'_blank','noopener,noreferrer');
  const label=document.createElement('label');label.textContent='დანიშნულება';
  const select=document.createElement('select');select.className='sw-select';
  select.innerHTML=Object.entries(roles).map(([v,name])=>option(v,name,slide.purpose)).join('');
  select.onchange=async()=>{
   select.disabled=true;
   const {error}=await db.from('swing_slides').update({purpose:select.value}).eq('id',slide.id);
   select.disabled=false;
   if(error){select.value=slide.purpose;msg('swa-action-status',error.message,'error')}
   else{slide.purpose=select.value;msg('swa-action-status','სლაიდის როლი შენახულია','ok');refreshPairOptions()}
  };
  label.append(select);card.append(title,img,label);
  const pageExercise=(exRes.data||[]).find(ex=>ex.id===slide.id&&!ex.answer_slide_id);
  if(pageExercise){
   const settings=document.createElement('details'),summary=document.createElement('summary');
   summary.textContent='გვერდის ფასის კალიბრაცია';settings.append(summary);card.append(settings);
   settings.ontoggle=()=>{
    if(!settings.open||settings.children.length>1)return;
    const row=makeRow(pageExercise,i,true);settings.append(row);
   };
  }
  host.append(card);
 });
 drawExercises();msg('swa-action-status','გვერდები მზადაა','ok');
}
function slideOptions(role,selected){
 return '<option value="">აირჩიე სლაიდი</option>'+slides.filter(s=>s.purpose===role)
   .map(s=>option(s.id,'სლაიდი '+s.slide_index,selected)).join('');
}
function refreshPairOptions(){
 // Preserve the administrator's as-yet-unsaved titles and calibration.
 document.querySelectorAll('#swa-exercises .sw-exercise-row').forEach(row=>{
  for(const [name,role] of [['blank_slide_id','blank'],['answer_slide_id','answer']]){
   const select=row.querySelector('[name="'+name+'"]');
   if(!select)continue;
   const chosen=select.value;
   select.innerHTML=slideOptions(role,chosen);
   if([...select.options].some(option=>option.value===chosen))select.value=chosen;
   else select.value='';
  }
 });
}
function field(label,name,value='',type='text',extra=''){
 return '<label>'+esc(label)+'<input class="sw-input" name="'+name+'" type="'+type+
 '" value="'+esc(value||'')+'" '+extra+'></label>';
}
function makeRow(ex={},i,pageOnly=false){
 const row=document.createElement('section');row.className='sw-exercise-row';row.dataset.id=ex.id||'';
 row.innerHTML=
 '<div class="sw-inline"><strong>სავარჯიშო '+(i+1)+'</strong><span data-row-status class="sw-status">'+(ex.id?'შენახულია':'ახალი მონახაზი')+'</span></div>'+
 '<div class="sw-form">'+
 field('სათაური','title',ex.title,'text','maxlength="180" required')+
 field('კვირა','week_label',ex.week_label,'text','maxlength="120"')+
 field('თარიღი','exercise_date',ex.exercise_date,'date')+
 field('ინსტრუმენტი','instrument',ex.instrument,'text','maxlength="70"')+
 field('ტაიმფრეიმი','timeframe',ex.timeframe,'text','maxlength="40"')+
 '<label>მოუნიშნავი სლაიდი<select class="sw-select" name="blank_slide_id">'+slideOptions('blank',ex.blank_slide_id)+'</select></label>'+
 '<label>მონიშნული სლაიდი<select class="sw-select" name="answer_slide_id">'+slideOptions('answer',ex.answer_slide_id)+'</select></label>'+
 '<label>სტატუსი<select class="sw-select" name="published">'+option('false','მონახაზი',String(Boolean(ex.published)))+
 option('true','გამოქვეყნებული',String(Boolean(ex.published)))+'</select></label></div>'+
 '<div class="sw-calibrate" style="margin-top:15px"><strong>ფასის კალიბრაცია</strong>'+
 '<p class="sw-help">აირჩიე ორი ჰორიზონტალური დონე და ჩაწერე შესაბამისი ფასი.</p>'+
 '<div data-cal-image style="max-width:740px;margin-top:10px"></div>'+
 '<div class="sw-inline" style="margin-top:10px"><button type="button" class="sw-btn" data-cal-clear>გასუფთავება</button>'+
 '<span data-cal-status class="sw-status"></span></div></div>'+
 '<div class="sw-inline" style="margin-top:15px"><button class="sw-btn primary" data-save type="button">✓ სავარჯიშოს შენახვა</button></div>';
 if(ex.id&&!pageOnly){
  const remove=document.createElement('button');
  remove.type='button';remove.className='sw-btn';remove.textContent='სავარჯიშოს წაშლა';
  row.querySelector('[data-save]').after(remove);
  remove.onclick=async()=>{
   if(!confirm('წაიშალოს „'+ex.title+'“ და ამ სავარჯიშოზე მოსწავლეების შენახული მონიშვნები?'))return;
   remove.disabled=true;
   try{
    const {error}=await db.from('swing_exercises').delete().eq('id',ex.id).select('id').single();
    if(error)throw error;
    exercises=exercises.filter(item=>item.id!==ex.id);row.remove();
    msg('swa-action-status','სავარჯიშო წაიშალა','ok');
   }catch(error){row.querySelector('[data-row-status]').textContent=error.message;remove.disabled=false}
  };
 }
 let calibration=ex.calibration&&Object.keys(ex.calibration).length?{...ex.calibration}:{};
 const select=row.querySelector('[name=blank_slide_id]'),display=row.querySelector('[data-cal-image]');
 if(pageOnly){
  row.querySelector('.sw-form').hidden=true;
  select.replaceChildren(new Option('გვერდი',ex.blank_slide_id,true,true));
 }
 const hint=row.querySelector('[data-cal-status]');
 async function showCalibration(){
  display.replaceChildren();
  const s=slides.find(x=>x.id===select.value);
  if(!s){hint.textContent='აირჩიე მოუნიშნავი სლაიდი';return}
  const frame=document.createElement('div');frame.style.position='relative';
  const img=document.createElement('img');img.src=await signed(s.image_path);
  img.style.cssText='display:block;width:100%;height:auto;cursor:crosshair;border-radius:7px';
  img.alt='ფასის დონეების მონიშვნა';frame.append(img);display.append(frame);
  let levels=SwingMath.validCalibration(calibration)?
   [[calibration.y1,calibration.price1],[calibration.y2,calibration.price2]]:[];
  function paint(){
   frame.querySelectorAll('[data-cal-line]').forEach(x=>x.remove());
   levels.forEach(([y,price])=>{
    const bar=document.createElement('div');bar.dataset.calLine='1';
    bar.style.cssText='position:absolute;left:0;right:0;top:'+(y/s.height*100)+'%;height:2px;background:#E6B94D;pointer-events:none';
    const tag=document.createElement('span');tag.textContent=String(price);
    tag.style.cssText='position:absolute;right:0;bottom:4px;background:#17130F;color:#FFE6A6;padding:2px 6px;font-size:11px';
    bar.append(tag);frame.append(bar);
   });
   hint.textContent=levels.length===2?'✓ დაკალიბრებულია':'დარჩა '+(2-levels.length)+' დონე';
  }
  img.onclick=e=>{
   const box=img.getBoundingClientRect(),y=(e.clientY-box.top)/box.height*s.height;
   const value=prompt('ამ ჰორიზონტალური დონის ფასი:');
   if(value===null||!value.trim()||!Number.isFinite(Number(value.replace(',','.')))){hint.textContent='საჭიროა რიცხვითი ფასი';return}
   if(levels.length>=2)levels=[];
   levels.push([y,Number(value.replace(',','.'))]);
   if(levels.length===2){
     calibration={y1:levels[0][0],price1:levels[0][1],y2:levels[1][0],price2:levels[1][1]};
     if(!SwingMath.validCalibration(calibration)){levels=[];calibration={};hint.textContent='დონეები და ფასები უნდა განსხვავდებოდეს'}
   }else calibration={};
   paint();
  };
  paint();
 }
 select.onchange=()=>{calibration={};showCalibration().catch(e=>hint.textContent=e.message)};
 row.querySelector('[data-cal-clear]').onclick=()=>{calibration={};showCalibration().catch(e=>hint.textContent=e.message)};
 showCalibration().catch(e=>hint.textContent=e.message);
 row.querySelector('[data-save]').onclick=async()=>{
  const get=name=>row.querySelector('[name="'+name+'"]').value;
  const title=get('title').trim(),blank=get('blank_slide_id'),answer=get('answer_slide_id');
  const message=row.querySelector('[data-row-status]');
  if(pageOnly){
   const button=row.querySelector('[data-save]');button.disabled=true;
   try{
    const {error}=await db.from('swing_exercises').update({calibration}).eq('id',ex.id);
    if(error)throw error;
    ex.calibration={...calibration};message.textContent='✓ კალიბრაცია შენახულია';
   }catch(e){message.textContent=e.message}finally{button.disabled=false}
   return;
  }
  if(!title||!blank||!answer||blank===answer){message.textContent='საჭიროა სათაური და ორი განსხვავებული სლაიდი';return}
  if(!slides.some(s=>s.id===blank&&s.purpose==='blank')||
     !slides.some(s=>s.id===answer&&s.purpose==='answer')){message.textContent='სლაიდების როლები შეასწორე';return}
  const b=slides.find(s=>s.id===blank),a=slides.find(s=>s.id===answer);
  if(Math.abs(b.width/b.height-a.width/a.height)>.01){
    message.textContent='სლაიდების პროპორციები განსხვავდება — აირჩიე ერთი ზომის გრაფიკები';return;
  }
  const payload={presentation_id:presentation.id,blank_slide_id:blank,answer_slide_id:answer,title,
   week_label:get('week_label').trim(),exercise_date:get('exercise_date')||null,
   instrument:get('instrument').trim(),timeframe:get('timeframe').trim(),
   published:get('published')==='true',sort_order:i,calibration};
  const button=row.querySelector('[data-save]');button.disabled=true;message.textContent='ინახება...';
  try{
    const request=ex.id?db.from('swing_exercises').update(payload).eq('id',ex.id):
      db.from('swing_exercises').insert(payload);
    const {data,error}=await request.select('*').single();
    if(error)throw error;
    ex.id=data.id;Object.assign(ex,data);row.dataset.id=data.id;
    if(!exercises.some(x=>x.id===data.id))exercises.push(ex);
    message.textContent=data.published?'✓ გამოქვეყნებულია':'✓ მონახაზი შენახულია';
    msg('swa-action-status','სავარჯიშო შენახულია','ok');
  }catch(error){message.textContent='შეცდომა: '+error.message}
  finally{button.disabled=false}
 };
 return row;
}
function drawExercises(){
 const host=$('swa-exercises');host.replaceChildren();
 if(!exercises.length){const p=document.createElement('p');p.className='sw-help';
  p.textContent='ჯერ სავარჯიშო არ არის. დააჭირე „+ ახალი სავარჯიშო“.';
  host.append(p);return}
 exercises.forEach((ex,i)=>host.append(makeRow(ex,i)));
}
async function init(){
 TA.mountNav('/swing/');TA.mountFooter();
 user=await TA.getUser();
 if(!user){msg('swa-status','შესვლა აუცილებელია');const auth=$('swa-auth');auth.hidden=false;
   TA.renderAuthWidget(auth,()=>location.reload());return}
 if(!await TA.isAdmin(user.id)){msg('swa-status','ადმინისტრატორის წვდომაა საჭირო','error');return}
 $('swa-console').hidden=false;
 $('swa-import').onsubmit=e=>importFile(e).catch(err=>msg('swa-import-progress',err.message,'error'));
 $('swa-presentations').onchange=e=>choosePresentation(e.target.value).catch(err=>msg('swa-action-status',err.message,'error'));
 $('swa-publish-book').onclick=async event=>{
  const button=event.currentTarget;
  const book=presentation;
  if(!book||!book.slide_count||slides.length!==book.slide_count||slides.some(page=>page.presentation_id!==book.id)){
   msg('swa-action-status','გამოსაქვეყნებლად აირჩიე სრულად ჩატვირთული PDF','error');return;
  }
  button.disabled=true;
  try{
   await publishPages(book,slides);
   msg('swa-action-status','✓ PDF გამოქვეყნებულია','ok');
  }catch(error){msg('swa-action-status',error.message,'error')}
  finally{button.disabled=false}
 };
 $('swa-add-exercise').onclick=()=>{
  if(!presentation)return;
  exercises.push({title:'',published:false,calibration:{}});
  drawExercises();$('swa-exercises').lastElementChild?.scrollIntoView({behavior:'smooth'});
 };
 await listPresentations();msg('swa-status','ადმინისტრატორის გვერდი მზადაა','ok');
}
init().catch(err=>msg('swa-status','შეცდომა: '+err.message,'error'));
