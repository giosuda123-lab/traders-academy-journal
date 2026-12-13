(function(){
'use strict';
const F=TAForum,E=F.esc,$=id=>document.getElementById(id),main=$('fm-main'),nav=$('fm-nav'),dialog=$('fm-dialog');
const state={user:null,role:'student',modules:[],lessons:[],lesson:null,topic:null,page:0,postPage:0,seq:0,ready:false};
const empty=s=>'<div class="fm-empty">'+E(s)+'</div>';
const btn=(s,attrs='',gold=false)=>'<button type="button" class="btn '+(gold?'btn-primary':'btn-sm')+'" '+attrs+'>'+E(s)+'</button>';
function message(s,error=false){$('fm-status').innerHTML=s?'<div class="'+(error?'fm-error':'fm-panel')+'" role="status">'+E(s)+'</div>':''}
function safe(fn){return async e=>{try{await fn(e)}catch(err){message(F.error(err),true)}}}
function bind(host,selector,fn){host.querySelectorAll(selector).forEach(b=>b.onclick=safe(()=>fn(b)))}
function busy(b,fn){return async e=>{if(b.disabled)return;b.disabled=true;try{await fn(e)}catch(err){message(F.error(err),true)}finally{if(b.isConnected)b.disabled=false}}}
const lesson=id=>state.lessons.find(l=>l.id===id);
const mod=id=>state.modules.find(m=>m.id===id);
const isAdmin=()=>state.role==='admin';
function url(){const q=new URLSearchParams();if(state.topic)q.set('topic',state.topic);else if(state.lesson)q.set('lesson',state.lesson);return '/forum/'+(q.size?'?'+q:'')}
function choose(id){if(!lesson(id))return;state.lesson=id;state.topic=null;state.page=state.postPage=0;history.pushState(null,'',url());navRender();render();if(matchMedia('(max-width:800px)').matches)main.scrollIntoView({block:'start'})}
function openTopic(id){state.topic=id;state.postPage=0;history.pushState(null,'',url());render()}
function navRender(){
 nav.innerHTML='<div class="fm-curriculum-heading"><strong>კურსის მოდულები</strong><small>'+state.modules.length+' მოდული · '+state.lessons.length+' ლექცია</small></div><input id="fm-lesson-search" aria-label="ლექციის ძიება" placeholder="მოძებნე ლექცია…"><div id="fm-module-list"></div>';
 const search=$('fm-lesson-search'),list=$('fm-module-list');
 function draw(){
 const q=search.value.trim().toLocaleLowerCase();let count=0;
 list.innerHTML=state.modules.map((m,i)=>{
 const rows=state.lessons.filter(l=>l.module_id===m.id&&(!q||l.title.toLocaleLowerCase().includes(q)||m.title.toLocaleLowerCase().includes(q)));if(!rows.length)return '';count+=rows.length;
 return '<details class="fm-module" '+(q||rows.some(l=>l.id===state.lesson)?'open':'')+'><summary><span class="fm-module-no">'+String(i+1).padStart(2,'0')+'</span><span>'+E(m.title)+'<small>'+rows.length+' ლექცია</small></span><span class="fm-chevron">⌄</span></summary><div class="fm-module-lessons">'+rows.map(l=>'<button type="button" data-lesson="'+E(l.id)+'" aria-current="'+(state.lesson===l.id?'page':'false')+'"><span class="fm-lesson-dot"></span><span>'+E(l.title)+'</span></button>').join('')+'</div></details>';
 }).join('');if(!count)list.innerHTML=empty('ლექცია ვერ მოიძებნა.');
 bind(list,'[data-lesson]',b=>choose(b.dataset.lesson));
 }search.oninput=draw;draw();
}
function titleBlock(l){return '<div class="fm-lesson-heading"><div><div class="fm-kicker">'+E(mod(l.module_id)?.title||'ვიდეოკურსი')+'</div><h2>'+E(l.title)+'</h2><p class="fm-muted">კითხვები და განხილვა</p></div><div class="fm-actions"><a class="btn btn-sm" href="'+F.lessonUrl(l.id,null)+'">ვიდეოლექცია ↗</a>'+btn('+ კითხვის დასმა','data-new',true)+'</div></div>'}
function topicRow(t){return '<article class="fm-topic"><div class="fm-meta">'+F.avatar(t.author_name)+E(t.author_name)+' '+F.roleLabel(t.author_role)+' · '+E(F.date(t.created_at))+'</div><h3><a href="'+F.topicUrl(t.id)+'" data-topic="'+E(t.id)+'">'+E(t.title)+'</a></h3><p class="fm-topic-summary">'+E(t.body.slice(0,180))+'</p><div class="fm-meta"><span>'+t.reply_count+' პასუხი</span>'+(t.official_count?'<span class="fm-role">ლექტორის პასუხი</span>':'')+(t.resolved?'<span class="fm-resolved">✓ გადაწყვეტილი</span>':'')+(t.hidden?'<span>დამალული</span>':'')+'</div></article>'}
function pager(host,n,page,fn){if(!page&&n<20)return;const el=document.createElement('div');el.className='fm-pager';el.innerHTML=btn('← წინა','data-prev '+(!page?'disabled':''))+'<span>'+Number(page+1)+'</span>'+btn('შემდეგი →','data-next '+(n<20?'disabled':''));el.querySelector('[data-prev]').onclick=()=>fn(page-1);el.querySelector('[data-next]').onclick=()=>fn(page+1);host.append(el)}
async function list(seq){
 if(!state.ready){main.innerHTML=empty('ლექციები ხელმისაწვდომია. კითხვები გამოჩნდება ფორუმის მონაცემთა ბაზის გააქტიურების შემდეგ.');return}
 const l=lesson(state.lesson);if(!l){main.innerHTML=empty('აირჩიე სასურველი ლექცია მარცხენა სიიდან.');return}
 let q=TA.sb.from('forum_topics').select('id,lesson_id,author_name,author_role,title,body,reply_count,official_count,resolved,hidden,created_at').eq('lesson_id',l.id);
 if(!isAdmin())q=q.eq('hidden',false);
 const rows=await F.run(q.order('updated_at',{ascending:false}).order('id',{ascending:false}).range(state.page*20,state.page*20+19));if(seq!==state.seq)return;
 main.innerHTML=titleBlock(l)+(rows.length?rows.map(topicRow).join(''):empty('ამ ლექციაზე კითხვა ჯერ არ არის. პირველი კითხვა შენ დასვი.'));
 bind(main,'[data-new]',()=>compose(l));bind(main,'[data-topic]',b=>openTopic(b.dataset.topic));main.querySelectorAll('[data-topic]').forEach(a=>a.addEventListener('click',e=>e.preventDefault()));
 pager(main,rows.length,state.page,p=>{state.page=p;render()});
}
function modal(title,body){dialog.innerHTML='<div class="fm-top"><h2>'+E(title)+'</h2>'+btn('დახურვა','data-close')+'</div>'+body;dialog.querySelector('[data-close]').onclick=()=>dialog.close();if(!dialog.open)dialog.showModal();return dialog}
function pickFiles(form){
 let files=[];const input=form.elements.files,count=form.querySelector('[data-file-count]'),drop=form.querySelector('[data-drop]');
 const add=items=>{files=files.concat(Array.from(items).filter(f=>['image/jpeg','image/png','image/webp'].includes(f.type)&&f.size<=12*1024*1024)).slice(0,12);count.textContent=files.length+' სურათი'};
 input.onchange=()=>add(input.files);drop.ondragover=e=>e.preventDefault();drop.ondrop=e=>{e.preventDefault();add(e.dataTransfer.files)};form.addEventListener('paste',e=>{if(e.clipboardData?.files.length){e.preventDefault();add(e.clipboardData.files)}});return ()=>files;
}
const fileFields='<label class="fm-drop" data-drop>გრაფიკის მიმაგრება (სურვილისამებრ)<input name="files" type="file" multiple accept="image/png,image/jpeg,image/webp"><small data-file-count>0 სურათი</small></label>';
function compose(l){
 const d=modal('კითხვის დასმა','<p class="fm-muted">'+E(l.title)+'</p><form class="fm-form" id="fm-compose"><label>სათაური<input name="title" required minlength="5" maxlength="180"></label><label>კითხვა<textarea name="body" required maxlength="30000" placeholder="რა ვერ გაიგე ამ ლექციაში?"></textarea></label>'+fileFields+'<button class="btn btn-primary" type="submit">გამოქვეყნება</button></form>');
 const f=d.querySelector('form'),files=pickFiles(f),b=f.querySelector('[type=submit]');f.onsubmit=e=>{e.preventDefault();busy(b,async()=>{const id=await F.rpc('forum_create_topic',{p_category:null,p_module:null,p_lesson:l.id,p_title:f.elements.title.value,p_body:f.elements.body.value,p_kind:'question',p_context:{}});let failures=0;for(const file of files())try{await F.upload(id,file)}catch{failures++}d.close();openTopic(id);message(failures?'კითხვა გამოქვეყნდა. '+failures+' სურათი ვერ აიტვირთა.':'კითხვა გამოქვეყნდა.')})()};
}
let imageURL=null;
function revoke(){if(imageURL){URL.revokeObjectURL(imageURL);imageURL=null}}
dialog.addEventListener('close',revoke);
async function showImage(a,seq){
 const blob=await F.run(TA.sb.storage.from('forum-charts').download(a.object_path));if(seq!==state.seq)return;revoke();imageURL=URL.createObjectURL(blob);
 const d=modal('სავაჭრო გრაფიკი','<div class="fm-actions">'+btn('−','data-minus')+btn('+','data-plus')+'</div><div class="fm-image-view"><img alt="სავაჭრო გრაფიკი"></div>');const img=d.querySelector('img');let scale=1;
 function size(){img.style.width=Math.max(100,Math.min(img.naturalWidth,d.querySelector('.fm-image-view').clientWidth)*scale)+'px'}
 img.onload=size;img.src=imageURL;d.querySelector('[data-plus]').onclick=()=>{scale=Math.min(5,scale*1.25);size()};d.querySelector('[data-minus]').onclick=()=>{scale=Math.max(.5,scale/1.25);size()};
}
async function thread(seq){
 const t=await F.run(TA.sb.from('forum_topics').select('*').eq('id',state.topic).maybeSingle());if(seq!==state.seq)return;
 if(!t||!lesson(t.lesson_id)){main.innerHTML=empty('კითხვა არ მოიძებნა ან არ გაქვს წვდომა.')+btn('ლექციებზე დაბრუნება','data-back');bind(main,'[data-back]',()=>choose(state.lessons[0]?.id));return}
 state.lesson=t.lesson_id;navRender();const l=lesson(t.lesson_id);
 let q=TA.sb.from('forum_posts').select('*').eq('topic_id',t.id);if(!isAdmin())q=q.eq('hidden',false);
 const [posts,images]=await Promise.all([F.run(q.order('created_at').order('id').range(state.postPage*20,state.postPage*20+19)),F.run(TA.sb.from('forum_attachments').select('id,object_path').eq('topic_id',t.id).limit(12))]);if(seq!==state.seq)return;
 const meta=p=>'<div class="fm-meta">'+F.avatar(p.author_name)+E(p.author_name)+' '+F.roleLabel(p.author_role)+' · '+E(F.date(p.created_at))+'</div>';
 main.innerHTML='<div class="fm-actions" style="margin-bottom:12px">'+btn('← '+l.title,'data-back')+'<a class="btn btn-sm" href="'+F.lessonUrl(l.id,t.video_seconds)+'">'+(t.video_seconds==null?'ვიდეოლექცია ↗':F.timestamp(t.video_seconds)+' — ვიდეოში გადასვლა')+'</a></div><article class="fm-panel">'+meta(t)+'<h2 class="fm-question-title">'+E(t.title)+'</h2><div class="fm-rich">'+F.rich(t.body)+'</div><div class="fm-actions" style="margin-top:14px">'+images.map((a,i)=>btn('გრაფიკი '+(i+1),'data-image="'+E(a.id)+'"')).join('')+'</div>'+(state.user.id===t.author_id&&!t.locked&&!t.hidden?'<form class="fm-form" id="fm-add-image">'+fileFields+'<button class="btn" type="submit">სურათების დამატება</button></form>':'')+(isAdmin()?'<div class="fm-actions">'+btn(t.locked?'კითხვის გახსნა':'კითხვის დახურვა','data-action="lock" data-value="'+!t.locked+'"')+btn(t.hidden?'აღდგენა':'დამალვა','data-action="hide_topic" data-value="'+!t.hidden+'"')+btn(t.resolved?'მოხსენი გადაწყვეტა':'გადაწყვეტილია','data-action="resolve" data-value="'+!t.resolved+'"')+'</div>':'')+'</article><h3>'+t.reply_count+' პასუხი</h3><div id="fm-posts">'+posts.map(p=>'<article class="fm-post '+(p.official?'fm-official':'')+'">'+meta(p)+(p.official?'<p class="fm-role">ლექტორის ოფიციალური პასუხი</p>':'')+'<div class="fm-rich">'+F.rich(p.body)+'</div>'+(isAdmin()?btn(p.hidden?'აღდგენა':'პასუხის დამალვა','data-post="'+E(p.id)+'" data-value="'+!p.hidden+'"'):'')+'</article>').join('')+(!posts.length?empty('პასუხი ჯერ არ არის.'):'')+'</div><div id="fm-post-pager"></div>'+(!t.locked&&!t.hidden?'<form class="fm-panel fm-form" id="fm-reply-form"><h3>დაწერე პასუხი</h3><textarea name="body" required maxlength="30000" placeholder="შენი პასუხი…"></textarea>'+(isAdmin()?'<label><span><input type="checkbox" name="official" checked> ლექტორის ოფიციალური პასუხი</span></label>':'')+'<button class="btn btn-primary" type="submit">პასუხის გამოქვეყნება</button></form>':empty('კითხვა დახურულია.'));
 bind(main,'[data-back]',()=>choose(l.id));bind(main,'[data-image]',b=>showImage(images.find(a=>a.id===b.dataset.image),seq));
 bind(main,'[data-action]',async b=>{await F.rpc('forum_moderate',{p_action:b.dataset.action,p_topic:t.id,p_value:b.dataset.value==='true'});render()});bind(main,'[data-post]',async b=>{await F.rpc('forum_moderate',{p_action:'hide_post',p_topic:t.id,p_post:b.dataset.post,p_value:b.dataset.value==='true'});render()});
 const f=$('fm-reply-form');if(f)f.onsubmit=e=>{e.preventDefault();busy(f.querySelector('[type=submit]'),async()=>{await F.rpc('forum_reply',{p_topic:t.id,p_body:f.elements.body.value,p_official:!!f.elements.official?.checked});state.postPage=Math.floor(t.reply_count/20);render()})()};
 const up=$('fm-add-image');if(up){const files=pickFiles(up);up.onsubmit=e=>{e.preventDefault();busy(up.querySelector('[type=submit]'),async()=>{if(!files().length)throw Error('აირჩიე სურათი.');let failed=0;for(const file of files())try{await F.upload(t.id,file)}catch{failed++}render();message(failed?failed+' სურათი ვერ აიტვირთა.':'სურათები დაემატა.')})()}}
 pager($('fm-post-pager'),posts.length,state.postPage,p=>{state.postPage=p;render()});
}
async function render(){const seq=++state.seq;main.innerHTML=empty('იტვირთება…');try{if(state.ready&&state.topic)await thread(seq);else await list(seq)}catch(e){if(seq===state.seq)main.innerHTML='<div class="fm-error">'+E(F.error(e))+'</div>'+btn('თავიდან ცდა','data-retry');bind(main,'[data-retry]',()=>render())}}
function readURL(){const p=new URLSearchParams(location.search);state.topic=F.uuid(p.get('topic'))?p.get('topic'):null;state.lesson=lesson(p.get('lesson'))?.id||state.lessons[0]?.id||null;state.page=state.postPage=0}
async function init(){
 TA.mountNav('/forum/');TA.mountFooter();state.user=await TA.getUser();
 if(!state.user){main.innerHTML=empty('ფორუმი ხელმისაწვდომია კურსის სტუდენტებისთვის.')+'<a class="btn btn-primary" href="/account.html">შესვლა</a>';nav.innerHTML='';return}
 state.modules=await F.run(TA.sb.from('course_modules').select('id,title,sort_order').eq('course_id','price-action-preview').order('sort_order').order('created_at'));
 if(!state.modules.length){main.innerHTML=empty('ფორუმზე წვდომისთვის საჭიროა ვიდეოკურსზე ჩარიცხვა.');return}
 state.lessons=await F.run(TA.sb.from('course_lessons').select('id,module_id,title,sort_order').in('module_id',state.modules.map(m=>m.id)).order('sort_order').order('created_at'));
 try{state.role=await F.rpc('forum_me');state.ready=true}catch{message('ფორუმის მონაცემთა ბაზა ჯერ არ არის გააქტიურებული.',true);navRender();main.innerHTML=empty('ლექციები ჩაიტვირთა. კითხვები ხელმისაწვდომი გახდება ფორუმის გააქტიურების შემდეგ.');return}
 readURL();navRender();render();
 window.addEventListener('popstate',()=>{readURL();navRender();render()});window.addEventListener('pagehide',revoke);
 TA.sb.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')location.reload()});
}
init().catch(e=>{main.innerHTML='<div class="fm-error">'+E(F.error(e))+'</div>'});
})();
