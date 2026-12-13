(function(){
'use strict';
const F=TAForum,$=id=>document.getElementById(id),E=F.esc,main=$('fm-main'),dialog=$('fm-dialog');
const state={user:null,role:'guest',cats:[],modules:[],lessons:[],view:'latest',category:null,lesson:null,module:null,query:'',page:0,kind:'',instrument:'',frame:'',from:'',author:null,topic:null,postPage:0,sort:'old',seq:0,mode:'list'};
const params=new URLSearchParams(location.search);
let draftShare=null;
try{state.mode=localStorage.getItem('ta-forum-view')==='feed'?'feed':'list'}catch{}
const button=(label,attrs='',primary=false)=>'<button type="button" class="btn '+(primary?'btn-primary':'btn-sm')+'" '+attrs+'>'+E(label)+'</button>';
const empty=t=>'<div class="fm-empty">'+E(t)+'</div>';
const status=(t,bad=false)=>{$('fm-status').innerHTML=t?'<div class="'+(bad?'fm-error':'fm-panel')+'">'+E(t)+'</div>':''};
const staff=()=>F.staff(state.role),admin=()=>state.role==='admin';
const select=(items,value)=>items.map(([v,l])=>'<option value="'+E(v)+'" '+(String(value??'')===String(v)?'selected':'')+'>'+E(l)+'</option>').join('');
const cat=id=>state.cats.find(c=>c.id===id);
const contextName=t=>cat(t.category_id)?.title||state.lessons.find(l=>l.id===t.lesson_id)?.title||state.modules.find(m=>m.id===t.module_id)?.title||(t.lesson_id?'ლექცია':t.module_id?'მოდული':'განყოფილება');
const pill=t=>'<span class="fm-pill">'+E(t)+'</span>';
const panel=(title,html)=>'<section class="fm-panel"><h3>'+E(title)+'</h3>'+html+'</section>';
function safe(fn){return async e=>{try{await fn(e)}catch(err){status(F.error(err),true)}}}
function busy(btn,fn){return async e=>{if(btn.disabled)return;btn.disabled=true;try{await fn(e)}catch(err){status(F.error(err),true)}finally{if(btn.isConnected)btn.disabled=false}}}
function bind(host,selector,fn){host.querySelectorAll(selector).forEach(b=>b.addEventListener('click',safe(()=>fn(b))))}
function openDialog(title,html){dialog.innerHTML='<div class="fm-top"><h2>'+E(title)+'</h2>'+button('დახურვა','data-close')+'</div>'+html;dialog.querySelector('[data-close]').onclick=()=>dialog.close();if(!dialog.open)dialog.showModal();return dialog}
function clearLocation(){state.category=state.lesson=state.module=state.topic=null;state.page=0;state.postPage=0}
function changeView(view){clearLocation();state.view=view;state.author=null;state.query='';state.kind=state.instrument=state.frame=state.from='';history.replaceState(null,'','/forum/?view='+encodeURIComponent(view));nav();render()}
function locationView(kind,id){clearLocation();state.view='latest';state[kind]=id;state.query='';state.page=0;const q=new URLSearchParams({[kind]:id});history.replaceState(null,'','/forum/?'+q);nav();render()}
function goTopic(id){if(!F.uuid(id))return;state.topic=id;state.postPage=0;history.pushState(null,'','/forum/?topic='+encodeURIComponent(id));render()}
const icon=key=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+({latest:'<path d="M4 6h16M4 12h16M4 18h10"/>',categories:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',lessons:'<path d="M4 4h7v16H4zm9 0h7v16h-7z"/>',popular:'<path d="M3 18l6-7 4 3 8-10m-6 0h6v6"/>',unanswered:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 3c-1 1-1 2-1 3m0 2h.01"/>',saved:'<path d="M6 3h12v18l-6-5-6 5z"/>',notifications:'<path d="M5 17h14l-2-3V8a5 5 0 0 0-10 0v6zm5 3h4"/>'}[key]||'<circle cx="12" cy="12" r="8"/><path d="M8 12h8"/>')+'</svg>';
function nav(){
 const links=[['latest','უახლესი დისკუსიები'],['categories','ყველა განყოფილება'],['lessons','ვიდეოლექციები'],['popular','პოპულარული თემები'],['unanswered','პასუხგაუცემელი'],['awaiting','ლექტორის პასუხის მოლოდინში'],['resolved','გადაწყვეტილი']];
 const mine=[['mine','ჩემი თემები'],['replied','ჩემი პასუხები'],['following','გამოწერილი თემები'],['saved','შენახული პოსტები'],['notifications','შეტყობინებები']];
 const markup=items=>items.map(([k,l])=>'<button type="button" data-nav="'+k+'" aria-current="'+(state.view===k&&!state.topic?'page':'false')+'">'+icon(k)+'<span>'+E(l)+(k==='notifications'?' <span id="fm-unread"></span>':'')+'</span></button>').join('');
 $('fm-nav').innerHTML='<div class="fm-nav-title">COMMUNITY</div>'+markup(links)+(state.user?'<div class="fm-nav-title">ჩემი სივრცე</div>'+markup(mine)+button('＋ ახალი განყოფილება','data-request'):'<a class="btn" href="/account.html">ანგარიშში შესვლა</a>')+(staff()?'<div class="fm-nav-title">MANAGEMENT</div>'+markup([['manage','მოდერაცია']]):'');
 bind($('fm-nav'),'[data-nav]',b=>changeView(b.dataset.nav));bind($('fm-nav'),'[data-request]',()=>requestCategory());
 refreshUnread().catch(()=>{});
}
async function refreshUnread(){
 if(!state.user)return;
 const {count,error}=await TA.sb.from('forum_notifications').select('id',{count:'exact',head:true}).is('read_at',null);
 if(!error){if($('fm-unread'))$('fm-unread').textContent=count?'('+count+')':'';if($('ta-forum-bell-count'))$('ta-forum-bell-count').textContent=count?String(count):'';}
}
async function loadCategories(){state.cats=await F.run(TA.sb.from('forum_categories').select('*').order('sort_order').order('title'))||[]}
async function curriculum(){
 if(state.modules.length||!state.user)return;
 const data=await F.rpc('forum_curriculum');state.modules=data?.modules||[];state.lessons=data?.lessons||[];
}
async function list(view=state.view,page=state.page){
 if(!state.user){
 let q=TA.sb.from('forum_topics').select('id,category_id,lesson_id,module_id,author_id,author_name,author_role,title,body,kind,pinned,locked,resolved,reply_count,official_count,created_at,updated_at').eq('hidden',false);
 if(state.category)q=q.in('category_id',[state.category,...state.cats.filter(c=>c.parent_id===state.category).map(c=>c.id)]);
 if(state.query)return F.rpc('forum_public_list',{p_query:state.query,p_page:page,p_category:state.category});
 if(view==='unanswered')q=q.eq('kind','question').eq('reply_count',0);if(view==='awaiting')q=q.eq('kind','question').eq('official_count',0).eq('resolved',false);if(view==='resolved')q=q.eq('resolved',true);
 q=q.order('pinned',{ascending:false});if(view==='popular')q=q.order('reply_count',{ascending:false});return F.run(q.order('updated_at',{ascending:false}).order('id',{ascending:false}).range(page*20,page*20+19));
 }
 return F.rpc('forum_list',{p_view:view,p_page:page,p_category:state.category,p_lesson:state.lesson,p_module:state.module,p_query:state.query,p_kind:state.kind,p_instrument:state.instrument,p_frame:state.frame,p_from:state.from||null,p_author:state.author});
}
function topicRow(t){return '<article class="fm-topic"><div class="fm-meta">'+pill(F.kinds[t.kind]||t.kind)+pill(contextName(t))+(t.pinned?pill('დამაგრებული'):'')+(t.resolved?'<span class="fm-resolved">✓ გადაწყვეტილი</span>':t.kind==='question'&&t.official_count?pill('ოფიციალური პასუხი'):'')+(t.locked?pill('დახურული'):'')+'</div><h3><a href="'+F.topicUrl(t.id)+'" data-topic="'+E(t.id)+'">'+E(t.title)+'</a></h3><div class="fm-topic-summary">'+E(String(t.body||'').slice(0,180))+'</div><div class="fm-meta">'+F.avatar(t.author_name)+E(t.author_name)+' '+F.roleLabel(t.author_role)+' · '+E(F.date(t.updated_at))+' · '+t.reply_count+' პასუხი</div></article>'}
function wireTopics(host){host.querySelectorAll('[data-topic]').forEach(a=>a.onclick=e=>{e.preventDefault();goTopic(a.dataset.topic)})}
function pager(n,page,prev,next){const el=document.createElement('div');el.className='fm-pager';el.innerHTML=button('← წინა','data-prev '+(page===0?'disabled':''))+ '<span class="fm-muted">'+(page+1)+'</span>'+button('შემდეგი →','data-next '+(n<20?'disabled':''));el.querySelector('[data-prev]').onclick=prev;el.querySelector('[data-next]').onclick=next;return el}
async function sidebar(){
 const host=$('fm-right');
 try{
 const rows=await F.run(TA.sb.from('forum_topics').select('id,title,reply_count,updated_at').eq('hidden',false).order('reply_count',{ascending:false}).order('updated_at',{ascending:false}).limit(5));
 const {count:topics,error}=await TA.sb.from('forum_topics').select('id',{count:'exact',head:true}).eq('hidden',false);if(error)throw error;
 const {count:replies,error:err}=await TA.sb.from('forum_posts').select('id',{count:'exact',head:true}).eq('hidden',false);if(err)throw err;
 host.innerHTML=panel('პოპულარული დისკუსიები',rows.length?rows.map(t=>'<a data-topic="'+E(t.id)+'" href="'+F.topicUrl(t.id)+'">'+E(t.title)+' <small>· '+t.reply_count+'</small></a>').join(''):empty('ჯერ არ არის დისკუსია.'))+panel('საზოგადოება','<div class="fm-stats"><div><strong>'+topics+'</strong><small>ხილული თემები</small></div><div><strong>'+replies+'</strong><small>ხილული პასუხები</small></div></div><p class="fm-muted">სტატისტიკა ასახავს მხოლოდ შენთვის ხელმისაწვდომ დისკუსიებს.</p>');
 wireTopics(host);
 }catch(e){host.innerHTML=panel('საზოგადოება',empty('სტატისტიკა დროებით მიუწვდომელია.'))}
}
function categories(){
 const roots=state.cats.filter(c=>!c.parent_id&&c.status==='active');
 main.innerHTML='<h2>განყოფილებები</h2><div class="fm-category-grid">'+roots.map(c=>'<article class="fm-category"><button data-cat="'+E(c.id)+'"><strong>'+E(c.title)+'</strong></button><p class="fm-muted">'+E(c.description||'სავაჭრო დისკუსიები და კითხვები')+'</p><details><summary>ქვეკატეგორიები</summary>'+state.cats.filter(x=>x.parent_id===c.id&&x.status==='active').map(x=>'<button type="button" data-cat="'+E(x.id)+'">↳ '+E(x.title)+'</button>').join('')+'</details></article>').join('')+'</div>'+(!roots.length?empty('ამ ანგარიშისთვის განყოფილებები ჯერ ხელმისაწვდომი არ არის.'): '')+panel('სტუდენტების განყოფილებები',state.cats.filter(c=>c.student_created).map(c=>'<div class="fm-topic"><button class="btn" data-cat="'+E(c.id)+'" '+(c.status!=='active'?'disabled':'')+'>'+E(c.title)+'</button> '+pill(c.status==='pending'?'დადასტურების მოლოდინში':c.status)+'</div>').join('')||empty('ახალი სასწავლო ჯგუფები აქ გამოჩნდება.'));
 bind(main,'[data-cat]',b=>locationView('category',b.dataset.cat));
}
async function lessonsPage(seq){
 await curriculum();if(seq!==state.seq)return;
 main.innerHTML='<h2>ვიდეოლექციების განხილვა</h2>'+state.modules.map(m=>panel(m.title,button('მოდულის დისკუსიები','data-module="'+E(m.id)+'"')+'<div class="fm-category">'+state.lessons.filter(l=>l.module_id===m.id).map(l=>'<div class="fm-meta" style="justify-content:space-between;padding:9px 0"><button data-lesson="'+E(l.id)+'">'+E(l.title)+'</button><a href="'+F.lessonUrl(l.id,null)+'">ვიდეო ↗</a></div>').join('')+'</div>')).join('')+(!state.modules.length?empty('ლექციების განხილვა კურსზე ჩარიცხულ სტუდენტებს შეუძლიათ.'):'');
 bind(main,'[data-module]',b=>locationView('module',b.dataset.module));bind(main,'[data-lesson]',b=>locationView('lesson',b.dataset.lesson));
}
async function renderList(seq){
 const title=state.category?cat(state.category)?.title:state.lesson?state.lessons.find(l=>l.id===state.lesson)?.title:state.module?state.modules.find(m=>m.id===state.module)?.title:null;
 const titleByView={latest:'უახლესი დისკუსიები',popular:'პოპულარული თემები',unanswered:'პასუხგაუცემელი კითხვები',awaiting:'ლექტორის პასუხის მოლოდინში',resolved:'გადაწყვეტილი კითხვები',mine:'ჩემი თემები',replied:'ჩემი პასუხები',saved:'შენახული თემები',following:'გამოწერილი თემები',moderation:'მოდერაციის თემები'};
 main.innerHTML='<div class="fm-top"><h2>'+E(title||titleByView[state.view]||'დისკუსიები')+'</h2><div class="fm-actions">'+button('☷ სია','data-mode="list" aria-pressed="'+(state.mode==='list')+'"')+button('▦ ბარათები','data-mode="feed" aria-pressed="'+(state.mode==='feed')+'"')+'</div></div><form class="fm-search" id="fm-search"><input name="q" aria-label="ძიება" maxlength="200" placeholder="მოძებნე კითხვა, პასუხი ან ავტორი…" value="'+E(state.query)+'"><button class="btn btn-primary" type="submit">ძიება</button></form>'+(state.user?'<form class="fm-filters" id="fm-filters"><label>ტიპი<select name="kind">'+select([['','ყველა'],...Object.entries(F.kinds)],state.kind)+'</select></label><label>ინსტრუმენტი<input name="instrument" value="'+E(state.instrument)+'" maxlength="30" placeholder="ES"></label><label>Timeframe<input name="frame" value="'+E(state.frame)+'" maxlength="20" placeholder="5m"></label><label>თარიღიდან<input name="from" type="date" value="'+E(state.from)+'"></label><button class="btn" type="submit">ფილტრი</button></form>':'')+'<div class="fm-topic-list" data-mode="'+state.mode+'" id="fm-list">'+empty('იტვირთება…')+'</div>';
 const listEl=$('fm-list');main.querySelector('#fm-search').onsubmit=e=>{e.preventDefault();state.query=new FormData(e.target).get('q').trim();state.page=0;render()};
 const filter=main.querySelector('#fm-filters');if(filter)filter.onsubmit=e=>{e.preventDefault();const fd=new FormData(filter);for(const k of ['kind','instrument','frame','from'])state[k]=String(fd.get(k)||'').trim();state.page=0;render()};
 bind(main,'[data-mode]',b=>{state.mode=b.dataset.mode;listEl.dataset.mode=state.mode;try{localStorage.setItem('ta-forum-view',state.mode)}catch{};main.querySelectorAll('button[data-mode]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))});
 const rows=await list();if(seq!==state.seq)return;
 listEl.innerHTML=rows.length?rows.map(topicRow).join(''):empty('აქ ჯერ არ არის შესაბამისი დისკუსიები. '+(state.user?'შექმენი ახალი თემა.':'დახურული განყოფილებებისთვის გაიარე ავტორიზაცია.'));
 wireTopics(listEl);if(state.page||rows.length===20)main.append(pager(rows.length,state.page,()=>{state.page--;render()},()=>{state.page++;render()}));
}
async function notifications(seq){
 if(!state.user){main.innerHTML=empty('გაიარე ავტორიზაცია.');return}
 const rows=await F.run(TA.sb.from('forum_notifications').select('id,kind,topic_id,category_id,read_at,created_at').order('created_at',{ascending:false}).limit(50));if(seq!==state.seq)return;
 const labels={reply:'ახალი პასუხი',official:'ლექტორის პასუხი',approved:'განყოფილება დამტკიცდა',helpful:'შენი პასუხი სასარგებლოდ მოინიშნა',mention:'მოგნიშნეს დისკუსიაში'};
 main.innerHTML='<div class="fm-top"><h2>შეტყობინებები</h2>'+button('ყველას წაკითხულად მონიშვნა','data-read')+'</div>'+rows.map(n=>'<div class="fm-topic"><div class="fm-meta">'+E(F.date(n.created_at))+' · '+(n.read_at?'წაკითხული':'ახალი')+'</div><strong>'+E(labels[n.kind]||n.kind)+'</strong><div class="fm-actions">'+(n.topic_id?button('დისკუსიის გახსნა','data-notopic="'+E(n.topic_id)+'"'):button('განყოფილების გახსნა','data-nocat="'+E(n.category_id)+'"'))+'</div></div>').join('')+(rows.length?'':empty('ახალი შეტყობინებები არ არის.'));
 bind(main,'[data-read]',async()=>{await F.rpc('forum_read_notifications');await refreshUnread();render()});
 bind(main,'[data-notopic]',b=>goTopic(b.dataset.notopic));bind(main,'[data-nocat]',b=>locationView('category',b.dataset.nocat));
}
function replayLink(t){
 const c=t.chart_context||{},frame=String(c.timeframe||'').replace(/m$/,''),bar=String(c.bar||''),minute=String(c.minute??'');
 if(c.replay!=='1'||!/^\d{4}-\d{2}-\d{2}$/.test(c.date||'')||!['ES','MES'].includes(c.instrument)||!['1','5','10','15','30'].includes(frame)||!['RTH','ETH'].includes(c.session)||!/^\d+$/.test(bar)||Number(bar)<1||Number(bar)>1440||!/^\d+$/.test(minute)||Number(minute)>1439)return '';
 const q=new URLSearchParams({forumDate:c.date,forumFrame:frame,forumSession:c.session,forumSymbol:c.instrument,forumBar:bar,forumMinute:minute});
 return '<a class="btn" href="/backtest/?'+E(q.toString())+'" target="_blank" rel="noopener">გაზიარებული Replay · ბარი '+E(bar)+' ↗</a>';
}
function tradeContext(t){const v=t.chart_context||{};const fields=[['instrument','ინსტრუმენტი'],['date','თარიღი'],['timeframe','Timeframe'],['session','სესია'],['direction','მიმართულება'],['setup','Setup'],['entry','Entry'],['stop','Stop Loss'],['target','Take Profit'],['resultR','შედეგი R'],['bar','ბარი'],['minute','NY წუთი']];const chips=fields.filter(([k])=>v[k]!=null&&String(v[k])!=='').map(([k,l])=>pill(l+': '+String(v[k]).slice(0,100)));return chips.length?'<div class="fm-meta" style="margin:12px 0">'+chips.join('')+'</div>':''}
const currentImageUrls=new Set();
function cleanupImages(){for(const u of currentImageUrls)URL.revokeObjectURL(u);currentImageUrls.clear()}
function imageDialog(url){
 const d=openDialog('გრაფიკის დათვალიერება','<div class="fm-actions">'+button('−','data-zout')+button('+','data-zin')+button('100%','data-zreset')+'</div><div class="fm-image-view"><img alt="სავაჭრო გრაფიკი"></div>');const img=d.querySelector('img');img.src=url;let zoom=1;
 const fit=()=>{img.style.width=Math.round(Math.max(100,Math.min(img.naturalWidth,d.querySelector('.fm-image-view').clientWidth))*zoom)+'px'};
 img.onload=fit;d.querySelector('[data-zin]').onclick=()=>{zoom=Math.min(5,zoom*1.25);fit()};d.querySelector('[data-zout]').onclick=()=>{zoom=Math.max(.5,zoom/1.25);fit()};d.querySelector('[data-zreset]').onclick=()=>{zoom=1;fit()};
}
async function thread(seq){
 const tid=state.topic,t=await F.run(TA.sb.from('forum_topics').select('*').eq('id',tid).maybeSingle());if(seq!==state.seq)return;
 if(!t){main.innerHTML=empty('თემა არ მოიძებნა ან მასზე წვდომა არ გაქვს.');return}
 let q=TA.sb.from('forum_posts').select('*').eq('topic_id',tid);if(!staff())q=q.eq('hidden',false);
 if(state.sort==='top')q=q.order('reaction_count',{ascending:false});q=q.order('created_at',{ascending:true}).order('id',{ascending:true}).range(state.postPage*20,state.postPage*20+19);
 const [posts,attachments,saved,following,likes]=await Promise.all([F.run(q),state.user?F.run(TA.sb.from('forum_attachments').select('id,object_path').eq('topic_id',tid).limit(12)):[],state.user?F.run(TA.sb.from('forum_bookmarks').select('folder').eq('topic_id',tid).maybeSingle()):null,state.user?F.run(TA.sb.from('forum_subscriptions').select('topic_id').eq('topic_id',tid).maybeSingle()):null,state.user?F.run(TA.sb.from('forum_reactions').select('post_id').limit(1000)):[]]);
 if(seq!==state.seq)return;const own=state.user?.id===t.author_id,canReply=state.user&&!t.locked&&!t.hidden,liked=new Set(likes.map(x=>x.post_id));
 const meta=x=>'<div class="fm-meta">'+F.avatar(x.author_name)+E(x.author_name)+' '+F.roleLabel(x.author_role)+' · '+E(F.date(x.created_at))+'</div>';
 const video=t.lesson_id?'<a class="btn" href="'+F.lessonUrl(t.lesson_id,t.video_seconds)+'">'+(t.video_seconds==null?'ლექციის გახსნა':F.timestamp(t.video_seconds)+' — ვიდეოში გადასვლა')+'</a>':'';
 main.innerHTML='<div class="fm-actions" style="margin-bottom:12px">'+button('← დისკუსიები','data-back')+button('ბმულის კოპირება','data-copy')+'</div><article class="fm-panel">'+meta(t)+'<div class="fm-meta">'+pill(contextName(t))+pill(F.kinds[t.kind]||t.kind)+(t.resolved?pill('✓ გადაწყვეტილი'):'')+(t.locked?pill('დახურული'):'')+(t.hidden?pill('დამალული'):'')+'</div><h2 style="margin-top:12px;overflow-wrap:anywhere">'+E(t.title)+'</h2><div class="fm-rich">'+F.rich(t.body)+'</div>'+tradeContext(t)+'<div class="fm-actions" style="margin-top:12px">'+video+replayLink(t)+(state.user?button(saved?'✓ შენახულია':'შენახვა','data-bookmark')+button(following?'✓ გამოწერილია':'გამოწერა','data-subscribe')+button('შეტყობინება დარღვევაზე','data-report-topic'):'')+(own&&!t.locked&&!t.hidden?button('რედაქტირება','data-edit-topic'):'')+((own||staff())?button(t.resolved?'გახსენი კითხვა':'გადაწყვეტილად მონიშვნა','data-moderate="resolve" data-value="'+!t.resolved+'"'):'')+(staff()?button(t.pinned?'მოხსენი დამაგრება':'დამაგრება','data-moderate="pin" data-value="'+!t.pinned+'"')+button(t.locked?'გახსნა':'დახურვა','data-moderate="lock" data-value="'+!t.locked+'"')+button(t.hidden?'აღდგენა':'დამალვა','data-moderate="hide_topic" data-value="'+!t.hidden+'"'):'')+'</div><div id="fm-attachments"></div>'+(own&&!t.locked&&!t.hidden?'<label class="fm-drop" style="margin-top:12px">გრაფიკის დამატება (მაქს. 12)<input type="file" id="fm-add-files" multiple accept="image/jpeg,image/png,image/webp"></label>':'')+'</article><div class="fm-top"><h2>'+t.reply_count+' პასუხი</h2><label>დალაგება<select id="fm-sort">'+select([['old','ქრონოლოგიურად'],['top','რეიტინგით']],state.sort)+'</select></label></div><div id="fm-posts">'+posts.map(p=>'<article class="fm-post '+(p.official?'fm-official':'')+'" id="post-'+E(p.id)+'">'+meta(p)+(p.parent_id?'<div class="fm-reply-ref">↳ პასუხი კომენტარზე '+E(p.parent_id.slice(0,8))+'</div>':'')+'<div class="fm-meta">'+(p.official?pill('ლექტორის ოფიციალური პასუხი'):'')+(p.helpful?pill('✓ სასარგებლო პასუხი'):'')+(p.hidden?pill('დამალული'):'')+'</div><div class="fm-rich">'+F.rich(p.body)+'</div><div class="fm-actions">'+(state.user&&!p.hidden?button((liked.has(p.id)?'✓ ':'')+'სასარგებლოა · '+p.reaction_count,'data-like="'+E(p.id)+'"')+button('დარღვევა','data-report="'+E(p.id)+'"'):'')+(canReply&&!p.hidden?button('პასუხი','data-reply="'+E(p.id)+'"')+button('ციტირება','data-quote="'+E(p.id)+'"'):'')+(state.user?.id===p.author_id&&!t.locked&&!p.hidden&&!t.hidden?button('რედაქტირება','data-edit-post="'+E(p.id)+'"'):'')+((own||staff())&&!p.hidden?button(p.helpful?'მოხსენი საუკეთესო':'საუკეთესო პასუხი','data-helpful="'+E(p.id)+'" data-value="'+!p.helpful+'"'):'')+(staff()?button(p.hidden?'აღდგენა':'დამალვა','data-hide="'+E(p.id)+'" data-value="'+!p.hidden+'"'):'')+'</div></article>').join('')+(posts.length?'':empty('ჯერ არ არის პასუხი.'))+'</div><div id="fm-reply-pager"></div>'+(canReply?'<form id="fm-reply-form" class="fm-panel fm-form" style="margin-top:16px"><h3>დაწერე პასუხი</h3><span id="fm-parent-label" class="fm-muted"></span><textarea required maxlength="30000" name="body" placeholder="შენი პასუხი…"></textarea>'+(['admin','instructor'].includes(state.role)?'<label><span><input type="checkbox" name="official"> ლექტორის ოფიციალური პასუხი</span></label>':'')+'<button class="btn btn-primary" type="submit">გამოქვეყნება</button></form>':empty(state.user?'დისკუსია დახურულია.':'პასუხისთვის გაიარე ავტორიზაცია.'));
 const act=(p)=>F.rpc('forum_toggle',{p_topic:tid,...p});const moderate=(action,value,post=null)=>F.rpc('forum_moderate',{p_topic:tid,p_action:action,p_value:value,p_post:post});
 bind(main,'[data-back]',()=>{state.topic=null;history.replaceState(null,'','/forum/');render()});
 bind(main,'[data-copy]',async()=>{await navigator.clipboard.writeText(location.origin+F.topicUrl(tid));status('ბმული დაკოპირდა.')});
 bind(main,'[data-bookmark]',async()=>{const folder=saved?'':prompt('საქაღალდის სახელი (არასავალდებულო)','');if(folder===null)return;await act({p_action:'bookmark',p_enabled:!saved,p_folder:folder});render()});
 bind(main,'[data-subscribe]',async()=>{await act({p_action:'subscribe',p_enabled:!following});render()});
 bind(main,'[data-moderate]',async b=>{await moderate(b.dataset.moderate,b.dataset.value==='true');render();sidebar()});
 bind(main,'[data-helpful]',async b=>{await moderate('helpful',b.dataset.value==='true',b.dataset.helpful);render()});
 bind(main,'[data-hide]',async b=>{await moderate('hide_post',b.dataset.value==='true',b.dataset.hide);render();sidebar()});
 bind(main,'[data-like]',async b=>{await act({p_action:'like',p_post:b.dataset.like,p_enabled:!liked.has(b.dataset.like)});render()});
 const report=async id=>{const reason=prompt('რატომ არის ეს შინაარსი პრობლემური?');if(reason===null)return;await F.rpc('forum_report',{p_topic:tid,p_post:id,p_reason:reason});status('შეტყობინება გაიგზავნა.')};
 bind(main,'[data-report-topic]',()=>report(null));bind(main,'[data-report]',b=>report(b.dataset.report));
 function edit(p){const d=openDialog('რედაქტირება','<form class="fm-form">'+(!p?'<label>სათაური<input name="title" required maxlength="180" value="'+E(t.title)+'"></label>':'')+'<textarea name="body" required maxlength="30000">'+E(p?.body||t.body)+'</textarea><button class="btn btn-primary" type="submit">შენახვა</button></form>');const form=d.querySelector('form');F.toolbar(form.querySelector('textarea'));form.onsubmit=e=>{e.preventDefault();busy(form.querySelector('button[type=submit]')||form.querySelector('button[type=submit]'),async()=>{const fd=new FormData(form);await F.rpc('forum_edit',{p_topic:tid,p_post:p?.id||null,p_body:fd.get('body'),p_title:fd.get('title')});d.close();render()})()}}
 bind(main,'[data-edit-topic]',()=>edit(null));bind(main,'[data-edit-post]',b=>edit(posts.find(p=>p.id===b.dataset.editPost)));
 let parent=null;const form=$('fm-reply-form');if(form){
 const input=form.elements.body;F.toolbar(input);
 bind(main,'[data-reply]',b=>{parent=b.dataset.reply;$('fm-parent-label').textContent='პასუხი კომენტარზე '+parent.slice(0,8);input.focus()});
 bind(main,'[data-quote]',b=>{const p=posts.find(x=>x.id===b.dataset.quote);parent=p.id;$('fm-parent-label').textContent='ციტირებული პასუხი';input.value+='\n'+p.body.split(/\r?\n/).slice(0,12).map(x=>'> '+x).join('\n')+'\n\n';input.focus()});
 form.onsubmit=e=>{e.preventDefault();const b=form.querySelector('button[type=submit]');busy(b,async()=>{await F.rpc('forum_reply',{p_topic:tid,p_body:input.value,p_parent:parent,p_official:Boolean(form.elements.official?.checked)});state.postPage=Math.floor(t.reply_count/20);state.sort='old';render();sidebar()})()};
 }
 $('fm-sort').onchange=e=>{state.sort=e.target.value;state.postPage=0;render()};
 if(state.postPage||posts.length===20)$('fm-reply-pager').append(pager(posts.length,state.postPage,()=>{state.postPage--;render()},()=>{state.postPage++;render()}));
 const at=$('fm-attachments');if(attachments.length){at.innerHTML='<div class="fm-meta" style="margin-top:14px">გრაფიკები · '+attachments.length+'</div>'+attachments.map((a,i)=>'<div class="fm-attachment">'+button('გრაფიკის გახსნა '+(i+1),'data-image="'+E(a.id)+'"')+'</div>').join('');bind(at,'[data-image]',async b=>{const a=attachments.find(x=>x.id===b.dataset.image);const blob=await F.run(TA.sb.storage.from('forum-charts').download(a.object_path));if(seq!==state.seq)return;const url=URL.createObjectURL(blob);currentImageUrls.add(url);imageDialog(url)})}
 const file=$('fm-add-files');if(file)file.onchange=safe(async()=>{file.disabled=true;try{for(const f of Array.from(file.files).slice(0,12))await F.upload(tid,f);status('გრაფიკები დაემატა.');render()}finally{file.disabled=false}});
}
function compose(){
 if(!state.user){location.href='/account.html';return}
 const available=state.cats.filter(c=>c.status==='active'&&(staff()||!c.slug.startsWith('official')));
 const selected=state.lesson?'l:'+state.lesson:state.module?'m:'+state.module:state.category?'c:'+state.category:'';
 const locations=[...available.map(c=>['c:'+c.id,(c.parent_id?'↳ ':'')+c.title]),...state.modules.map(m=>['m:'+m.id,'მოდული · '+m.title]),...state.lessons.map(l=>['l:'+l.id,'ლექცია · '+l.title])];
 if(!locations.length){status('თემის შესაქმნელად საჭიროა შესაბამის განყოფილებაზე წვდომა.',true);return}
 const key='ta-forum-draft-'+state.user.id;let draft={};try{draft=JSON.parse(sessionStorage.getItem(key)||'{}')}catch{}
 if(draftShare){draft={...draftShare,location:selected||draftShare.location};draftShare=null}
 const d=openDialog('ახალი თემა','<form class="fm-form" id="fm-compose"><label>განყოფილება<select name="location" required>'+select([['','აირჩიე'],...locations],selected||draft.location)+'</select></label><label>ტიპი<select name="kind">'+select(Object.entries(F.kinds),draft.kind||'question')+'</select></label><label>სათაური<input name="title" minlength="5" maxlength="180" required value="'+E(draft.title)+'"></label><div id="fm-similar" class="fm-muted"></div><label>შინაარსი<textarea name="body" required maxlength="30000">'+E(draft.body)+'</textarea></label><label data-seconds hidden>ვიდეოს დრო (წამებში, არასავალდებულო)<input name="seconds" type="number" min="0" max="86400" step="1"></label><details><summary>გრაფიკის კონტექსტი (არასავალდებულო)</summary><div class="fm-form-grid">'+[['instrument','ინსტრუმენტი'],['date','თარიღი'],['timeframe','Timeframe'],['session','RTH / ETH'],['direction','Long / Short'],['setup','Setup'],['entry','Entry'],['stop','Stop Loss'],['target','Take Profit'],['resultR','შედეგი R'],['bar','ბარი'],['minute','NY წუთი (0–1439)']].map(([k,l])=>'<label>'+E(l)+'<input maxlength="100" name="'+k+'" value="'+E(draft[k])+'"></label>').join('')+'</div><label><span><input type="checkbox" name="replay" value="1" '+(draft.replay==='1'?'checked':'')+'> Replay-ის ბმულის დამატება (ES/MES, ბარი და NY წუთი)</span></label></details><label class="fm-drop" id="fm-drop">გრაფიკები (Drag & Drop ან ჩასვი Clipboard-იდან)<input type="file" name="files" multiple accept="image/png,image/jpeg,image/webp"><span id="fm-file-count">0 ფაილი</span></label><details><summary>Preview</summary><div class="fm-rich" id="fm-preview"></div></details><p class="fm-muted">დრაფტი ინახება ამ ბრაუზერის მიმდინარე სესიაში. პირადი მონაცემები არ გააზიარო.</p><button class="btn btn-primary" type="submit">გამოქვეყნება</button></form>');
 const form=d.querySelector('form'),input=form.elements.body;F.toolbar(input);let files=[],debounce=0,checkId=0;
 const save=()=>{const fd=new FormData(form),value={};for(const [k,v] of fd)if(k!=='files')value[k]=v;try{sessionStorage.setItem(key,JSON.stringify(value))}catch{};$('fm-preview').innerHTML=F.rich(input.value)};
 const locationChange=()=>{form.querySelector('[data-seconds]').hidden=!form.elements.location.value.startsWith('l:');save()};
 const addFiles=arr=>{files=files.concat(Array.from(arr).filter(f=>['image/png','image/jpeg','image/webp'].includes(f.type))).slice(0,12);$('fm-file-count').textContent=files.length+' ფაილი'};
 form.elements.files.onchange=e=>addFiles(e.target.files);form.addEventListener('paste',e=>{const f=e.clipboardData?.files;if(f?.length){e.preventDefault();addFiles(f)}});
 const drop=$('fm-drop');drop.ondragover=e=>e.preventDefault();drop.ondrop=e=>{e.preventDefault();addFiles(e.dataTransfer.files)};
 form.addEventListener('input',save);form.elements.location.onchange=locationChange;form.elements.seconds.value=draft.seconds||'';locationChange();
 form.elements.title.addEventListener('input',()=>{clearTimeout(debounce);const title=form.elements.title.value.trim();if(title.length<8){$('fm-similar').textContent='';return}const id=++checkId;debounce=setTimeout(async()=>{try{const rows=await F.rpc('forum_list',{p_query:title,p_page:0});if(id!==checkId||!dialog.open||!$('fm-similar'))return;$('fm-similar').innerHTML=rows.length?'მსგავსი თემები: '+rows.slice(0,3).map(t=>'<a target="_blank" rel="noopener" href="'+F.topicUrl(t.id)+'">'+E(t.title)+'</a>').join(' · '):''}catch{}},500)});
 form.onsubmit=e=>{e.preventDefault();const b=form.querySelector('button[type=submit]');busy(b,async()=>{
 const fd=new FormData(form),[type,id]=String(fd.get('location')).split(':'),context={};for(const k of ['instrument','date','timeframe','session','direction','setup','entry','stop','target','resultR','bar','minute','replay'])if(String(fd.get(k)||'').trim())context[k]=String(fd.get(k)).trim().slice(0,100);
 const tid=await F.rpc('forum_create_topic',{p_category:type==='c'?id:null,p_lesson:type==='l'?id:null,p_module:type==='m'?id:null,p_title:fd.get('title'),p_body:fd.get('body'),p_kind:fd.get('kind'),p_seconds:type==='l'&&fd.get('seconds')!==''?Number(fd.get('seconds')):null,p_context:context});
 let failed=0;for(const file of files)try{await F.upload(tid,file)}catch{failed++}
 try{sessionStorage.removeItem(key)}catch{};d.close();goTopic(tid);sidebar();status(failed?'თემა გამოქვეყნდა, '+failed+' სურათი ვერ აიტვირთა.':'თემა გამოქვეყნდა.');
 })()};
}
async function requestCategory(){
 if(!state.user)return;const parents=state.cats.filter(c=>c.status==='active'&&!c.slug.startsWith('official'));
 if(!parents.length){status('განყოფილების მოთხოვნისთვის კურსზე წვდომაა საჭირო.',true);return}
 const d=openDialog('ახალი განყოფილება','<form class="fm-form"><label>მშობელი კატეგორია<select name="parent">'+select(parents.map(c=>[c.id,c.title]),parents.find(c=>c.slug==='students')?.id)+'</select></label><label>სახელი<input required name="title" maxlength="120"></label><label>აღწერა<textarea name="description" maxlength="2000"></textarea></label><label>აიკონი<select name="icon">'+select([['discussion','დისკუსია'],['chart','გრაფიკი'],['research','კვლევა'],['group','სასწავლო ჯგუფი'],['book','სწავლა'],['mind','ფსიქოლოგია']],'group')+'</select></label><button class="btn btn-primary" type="submit">მოთხოვნის გაგზავნა</button></form>');
 const form=d.querySelector('form');form.onsubmit=e=>{e.preventDefault();busy(form.querySelector('button'),async()=>{const fd=new FormData(form);await F.rpc('forum_category_request',{p_parent:fd.get('parent'),p_title:fd.get('title'),p_description:fd.get('description'),p_icon:fd.get('icon')});d.close();await loadCategories();changeView('categories');status('განყოფილების მოთხოვნა მიღებულია.')})()};
}
function categoryEditor(c){
 const d=openDialog(c?'განყოფილების მართვა':'ახალი კატეგორია','<form class="fm-form"><label>სათაური<input name="title" required maxlength="120" value="'+E(c?.title)+'"></label><label>აღწერა<textarea name="description" maxlength="2000">'+E(c?.description)+'</textarea></label><label>მშობელი<select name="parent">'+select([['','ძირითადი'],...state.cats.filter(x=>x.id!==c?.id).map(x=>[x.id,x.title])],c?.parent_id)+'</select></label><div class="fm-form-grid"><label>სტატუსი<select name="status">'+select([['active','აქტიური'],['pending','მოლოდინში'],['archived','არქივი']],c?.status||'active')+'</select></label><label>წვდომა<select name="access">'+select([['course','კონკრეტული კურსი'],['students','ყველა სტუდენტი'],['authenticated','ავტორიზებული'],['public','საჯარო'],['staff','ადმინისტრაცია/ლექტორები']],c?.access_mode||'course')+'</select></label><label>კურსის ID<input name="course" value="'+E(c?.course_id||'price-action-preview')+'"></label><label>თანმიმდევრობა<input type="number" name="order" value="'+E(c?.sort_order||0)+'"></label><label>აიკონი<select name="icon">'+select(['discussion','book','chart','research','mind','news','group'].map(x=>[x,x]),c?.icon||'discussion')+'</select></label></div><p class="fm-muted">წვდომის შეცვლამ შეიძლება შეცვალოს არსებული თემების ხილვადობა. მშობლის შეზღუდვებიც ძალაში რჩება.</p><button class="btn btn-primary" type="submit">შენახვა</button></form>');
 const f=d.querySelector('form');f.onsubmit=e=>{e.preventDefault();busy(f.querySelector('button'),async()=>{const fd=new FormData(f);if(c&&(c.access_mode!==fd.get('access')||c.parent_id!==(fd.get('parent')||null)||c.course_id!==(fd.get('course')||null))&&!confirm('დარწმუნებული ხარ, რომ გსურს წვდომის ან მდებარეობის შეცვლა?'))return;await F.rpc('forum_admin_category',{p_id:c?.id||null,p_title:fd.get('title'),p_description:fd.get('description'),p_status:fd.get('status'),p_access:fd.get('access'),p_course:fd.get('course')||null,p_parent:fd.get('parent')||null,p_order:Number(fd.get('order')),p_icon:fd.get('icon')});d.close();await loadCategories();render()})()};
}
async function manage(seq){
 if(!staff()){main.innerHTML=empty('წვდომა შეზღუდულია.');return}
 const [reports,awaiting,cfg]=await Promise.all([F.run(TA.sb.from('forum_reports').select('*').eq('status','open').order('created_at').limit(50)),F.rpc('forum_list',{p_view:'awaiting',p_page:0}),admin()?F.run(TA.sb.from('forum_settings').select('*').single()):null]);if(seq!==state.seq)return;
 main.innerHTML='<h2>Forum Management</h2>'+panel('ლექტორის პასუხის მოლოდინში',awaiting.map(topicRow).join('')||empty('ამ დროისთვის არ არის.'))+panel('საჩივრები',reports.map(r=>'<div class="fm-topic"><p>'+E(r.reason)+'</p><div class="fm-meta">'+E(F.date(r.created_at))+'</div><div class="fm-actions">'+button('თემის გახსნა','data-report-open="'+E(r.topic_id)+'"')+button('განხილულია','data-report-close="'+E(r.id)+'"')+'</div></div>').join('')||empty('ღია საჩივრები არ არის.'))+panel('დამალული თემები / მოდერაცია',button('თემების ნახვა','data-mod-list'))+(admin()?panel('კატეგორიები',button('＋ ახალი კატეგორია','data-cat-new',true)+state.cats.map(c=>'<div class="fm-topic"><div class="fm-meta">'+E(c.status)+' · '+E(c.access_mode)+'</div><strong>'+E(c.title)+'</strong> '+button('მართვა','data-cat-edit="'+E(c.id)+'"')+'</div>').join(''))+panel('სტუდენტების განყოფილებების წესები','<form class="fm-form" id="fm-cfg"><label><span><input name="approval" type="checkbox" '+(cfg.approval_required?'checked':'')+'> აუცილებელია ადმინისტრატორის დადასტურება</span></label><label>დღიური ლიმიტი<input type="number" name="limit" min="1" max="10" value="'+cfg.category_daily_limit+'"></label><button class="btn btn-primary" type="submit">შენახვა</button></form>')+panel('უფლებები და დროებითი შეზღუდვა','<form class="fm-form" id="fm-role-form"><label>არსებული მომხმარებლის UUID<input name="uid" required></label><label>ფორუმის როლი<select name="role">'+select([['student','წევრი'],['instructor','ლექტორი'],['moderator','მოდერატორი']],'student')+'</select></label><label>შეზღუდვა (დღეები, 0 = მოხსნა)<input name="days" type="number" min="0" max="365" value="0"></label><label>მიზეზი<input name="reason" maxlength="1000"></label><button class="btn btn-primary" type="submit">შენახვა</button></form>'):'');
 wireTopics(main);bind(main,'[data-report-open]',b=>goTopic(b.dataset.reportOpen));bind(main,'[data-report-close]',async b=>{await F.rpc('forum_admin_report',{p_id:b.dataset.reportClose});render()});bind(main,'[data-mod-list]',()=>changeView('moderation'));
 bind(main,'[data-cat-new]',()=>categoryEditor(null));bind(main,'[data-cat-edit]',b=>categoryEditor(cat(b.dataset.catEdit)));
 const cf=$('fm-cfg');if(cf)cf.onsubmit=e=>{e.preventDefault();busy(cf.querySelector('button'),async()=>{await F.rpc('forum_admin_settings',{p_approval:cf.elements.approval.checked,p_limit:Number(cf.elements.limit.value)});status('შენახულია.')})()};
 const rf=$('fm-role-form');if(rf)rf.onsubmit=e=>{e.preventDefault();busy(rf.querySelector('button'),async()=>{const uid=rf.elements.uid.value.trim();if(!F.uuid(uid))throw Error('არასწორი UUID');const days=Number(rf.elements.days.value);await F.rpc('forum_admin_user',{p_user:uid,p_role:rf.elements.role.value,p_until:days?new Date(Date.now()+days*86400000).toISOString():null,p_reason:rf.elements.reason.value});status('უფლებები განახლდა.')})()};
}
async function render(){
 const seq=++state.seq;cleanupImages();status('');main.innerHTML=empty('იტვირთება…');
 try{if(state.topic)await thread(seq);else if(state.view==='categories')categories();else if(state.view==='lessons')await lessonsPage(seq);else if(state.view==='notifications')await notifications(seq);else if(state.view==='manage')await manage(seq);else await renderList(seq)}
 catch(e){if(seq===state.seq)main.innerHTML='<div class="fm-error">'+E(F.error(e))+'</div>'+button('თავიდან ცდა','data-retry');bind(main,'[data-retry]',()=>render())}
}
function readURL(){const q=new URLSearchParams(location.search);clearLocation();state.view=['notifications','manage','lessons','categories'].includes(q.get('view'))?q.get('view'):'latest';for(const k of ['topic','category','lesson','module'])if(F.uuid(q.get(k))){state[k]=q.get(k);break}}
async function init(){
 TA.mountNav('/forum/');TA.mountFooter();state.user=await TA.getUser();state.role=state.user?await F.rpc('forum_me'):'guest';
 await loadCategories();if(state.user)await curriculum();readURL();nav();$('fm-create').hidden=!state.user;$('fm-create').onclick=()=>compose();
 for(const side of ['left','right']){const b=$('fm-'+side+'-toggle');if(matchMedia('(max-width:980px)').matches){$('fm-shell').classList.add('fm-'+side+'-hidden');b.setAttribute('aria-pressed','true')}b.onclick=()=>{const h=$('fm-shell').classList.toggle('fm-'+side+'-hidden');b.setAttribute('aria-pressed',String(h))}}
 render();sidebar();
 if(state.user&&params.get('compose')==='1'){try{const raw=sessionStorage.getItem('ta-forum-share');sessionStorage.removeItem('ta-forum-share');if(raw){const share=JSON.parse(raw);if(share.owner===state.user.id)draftShare=share.draft}}catch{};compose()}
 const timer=setInterval(()=>{if(!document.hidden)refreshUnread().catch(()=>{})},60000);window.addEventListener('pagehide',()=>{clearInterval(timer);cleanupImages()},{once:true});
 TA.sb.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')location.reload()});
}
window.addEventListener('popstate',()=>{readURL();nav();render()});dialog.addEventListener('close',()=>cleanupImages());
 init().catch(e=>{main.innerHTML='<div class="fm-error">'+E(F.error(e))+'</div><p class="fm-muted">თუ ფორუმის მონაცემთა ბაზა ჯერ არ არის გააქტიურებული, მიმართე ადმინისტრატორს.</p>'});
})();
