/* Lesson discussions are opened on demand; no query until expanded. */
(function(){
'use strict';
const F=TAForum;
function mount(host,{getLesson,getTime,canPost}){
 let generation=0,loadedId=null;
 host.innerHTML='<details><summary class="fm-meta" style="cursor:pointer;font-size:14px;color:var(--text)"><strong>ლექციის განხილვა</strong> · კითხვები და პასუხები</summary><div class="fm-lesson-content"></div></details>';
 const details=host.querySelector('details'),out=host.querySelector('.fm-lesson-content');
 async function load(){
 const lesson=getLesson(),seq=++generation;if(!lesson?.id){out.textContent='აირჩიე ლექცია.';return}loadedId=lesson.id;
 out.textContent='იტვირთება…';
 try{
 const base=()=>TA.sb.from('forum_topics').select('id,title,kind,reply_count,official_count,video_seconds,resolved,updated_at').eq('lesson_id',lesson.id).eq('hidden',false);
 const [rows,all,unanswered,official]=await Promise.all([F.run(base().order('updated_at',{ascending:false}).limit(4)),TA.sb.from('forum_topics').select('id',{count:'exact',head:true}).eq('lesson_id',lesson.id).eq('hidden',false),TA.sb.from('forum_topics').select('id',{count:'exact',head:true}).eq('lesson_id',lesson.id).eq('hidden',false).eq('kind','question').eq('reply_count',0),TA.sb.from('forum_topics').select('id',{count:'exact',head:true}).eq('lesson_id',lesson.id).eq('hidden',false).gt('official_count',0)]);
 if(seq!==generation||getLesson()?.id!==lesson.id)return;
 if(all.error||unanswered.error||official.error)throw all.error||unanswered.error||official.error;
 out.innerHTML='<p class="fm-muted">'+all.count+' თემა · '+unanswered.count+' პასუხგაუცემელი · '+official.count+' ოფიციალური პასუხით</p>'+rows.map(t=>'<article class="fm-topic"><h3><a href="'+F.topicUrl(t.id)+'" target="_blank" rel="noopener">'+F.esc(t.title)+'</a></h3><div class="fm-meta">'+t.reply_count+' პასუხი'+(t.official_count?' · ლექტორის პასუხი':'')+(t.video_seconds!=null?' · '+F.timestamp(t.video_seconds):'')+'</div></article>').join('')+'<div class="fm-actions"><a class="btn btn-sm" href="/forum/?lesson='+encodeURIComponent(lesson.id)+'" target="_blank" rel="noopener">ყველა დისკუსია ↗</a>'+(canPost()?'<button class="btn btn-primary btn-sm" type="button" data-question>+ კითხვის დასმა</button>':'')+'</div><div data-composer></div>';
 const b=out.querySelector('[data-question]');if(b)b.onclick=()=>{
 const place=out.querySelector('[data-composer]');if(place.children.length){place.replaceChildren();return}
 place.innerHTML='<form class="fm-form"><label>სათაური<input name="title" required minlength="5" maxlength="180"></label><label>კითხვა<textarea name="body" required maxlength="30000"></textarea></label><label>ვიდეოს დრო (წამებში, არჩევითი)<input name="seconds" type="number" min="0" max="'+(lesson.durationSeconds||86400)+'" step="1"></label><button type="button" class="btn btn-sm" data-time>მიმდინარე დროის დამატება</button><button class="btn btn-primary" type="submit">გამოქვეყნება</button><p class="fm-muted" data-message role="status"></p></form>';
 const form=place.querySelector('form'),message=form.querySelector('[data-message]');F.toolbar(form.elements.body);
 form.querySelector('[data-time]').onclick=async()=>{const id=lesson.id;try{const seconds=await getTime();if(getLesson()?.id!==id||!form.isConnected)return;if(seconds==null){message.textContent='მიმდინარე დრო ვერ მოიძებნა. შეიყვანე ხელით.';return}form.elements.seconds.value=Math.floor(seconds);message.textContent=F.timestamp(seconds)}catch{message.textContent='შეიყვანე დრო ხელით.'}};
 form.onsubmit=async e=>{e.preventDefault();const submit=form.querySelector('[type=submit]');if(submit.disabled||getLesson()?.id!==lesson.id)return;submit.disabled=true;
 try{const fd=new FormData(form);const tid=await F.rpc('forum_create_topic',{p_category:null,p_module:null,p_lesson:lesson.id,p_title:fd.get('title'),p_body:fd.get('body'),p_kind:'question',p_seconds:fd.get('seconds')===''?null:Number(fd.get('seconds')),p_context:{}});if(getLesson()?.id===lesson.id&&form.isConnected){await load();const a=document.createElement('a');a.href=F.topicUrl(tid);a.target='_blank';a.rel='noopener';a.textContent='✓ კითხვა გამოქვეყნდა — გახსნა';out.prepend(a)}}catch(err){message.textContent=F.error(err)}finally{submit.disabled=false}
 };
 };
 }catch(e){if(seq===generation){out.textContent='განხილვა დროებით მიუწვდომელია: '+F.error(e);const b=document.createElement('button');b.type='button';b.className='btn btn-sm';b.textContent='თავიდან ცდა';b.onclick=load;out.append(b)}}
 }
 details.addEventListener('toggle',()=>{if(details.open)load();else{generation++;loadedId=null;out.replaceChildren()}});
 return {reset(){if(loadedId!==getLesson()?.id){generation++;loadedId=null;out.replaceChildren();details.open=false}}};
}
window.TAForumLesson={mount};
})();
