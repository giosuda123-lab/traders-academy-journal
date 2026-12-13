/* Browser fixture only. Real authorization is exercised separately by PostgreSQL. */
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const server=spawn('python3',['-m','http.server','8767','--bind','127.0.0.1'],{stdio:'ignore'});
const origin='http://127.0.0.1:8767';
const mock=String.raw`
const user={id:'00000000-0000-0000-0000-000000000002',email:'fixture@example.invalid'};
const cat='10000000-0000-0000-0000-000000000001', lesson='20000000-0000-0000-0000-000000000001', mod='30000000-0000-0000-0000-000000000001', initial='40000000-0000-0000-0000-000000000001';
const data={course_modules:[{id:mod,title:'Reversals',course_id:'price-action-preview'}],course_lessons:[{id:lesson,module_id:mod,title:'MTR'},{id:'20000000-0000-0000-0000-000000000002',module_id:mod,title:'Final Flags'}],forum_categories:[{id:cat,parent_id:null,slug:'price-action',title:'Price Action',description:'Study',status:'active'}],forum_topics:[{id:initial,lesson_id:lesson,category_id:cat,author_id:user.id,author_name:'Student',author_role:'student',title:'Initial question',body:'<img src=x onerror=alert(1)>',kind:'question',reply_count:0,official_count:0,pinned:false,locked:false,hidden:false,resolved:false,created_at:'2026-12-12T10:00:00Z',updated_at:'2026-12-12T10:00:00Z'}],forum_posts:[],forum_attachments:[],forum_bookmarks:[],forum_subscriptions:[],forum_reactions:[],forum_notifications:[]};
let next=10;const uid=()=> '40000000-0000-0000-0000-'+String(next++).padStart(12,'0');
function result(v){return Promise.resolve({data:v,error:null})}
function from(table){let rows=(data[table]||[]).slice(),head=false,counts=false;
 const q={select(fields,opts){head=Boolean(opts?.head);counts=Boolean(opts?.count);return q},eq(k,v){rows=rows.filter(x=>x[k]===v);return q},is(k,v){rows=rows.filter(x=>(x[k]??null)===v);return q},gt(k,v){rows=rows.filter(x=>x[k]>v);return q},in(k,v){rows=rows.filter(x=>v.includes(x[k]));return q},order(){return q},limit(n){rows=rows.slice(0,n);return q},range(a,b){rows=rows.slice(a,b+1);return q},maybeSingle(){return result(rows[0]||null)},single(){return result(rows[0]||null)},then(ok,err){return Promise.resolve({data:head?null:rows,count:counts?rows.length:null,error:null}).then(ok,err)}};return q}
async function rpc(name,p={}){
 if(name==='forum_me')return result('student');
 if(name==='forum_curriculum')return result({modules:[{id:mod,title:'Reversals'}],lessons:[{id:lesson,module_id:mod,title:'MTR',duration_seconds:1200}]});
 if(name==='forum_list'||name==='forum_public_list')return result(data.forum_topics.filter(x=>(!p.p_category||x.category_id===p.p_category)&&(!p.p_lesson||x.lesson_id===p.p_lesson)));
 if(name==='forum_create_topic'){const id=uid();data.forum_topics.unshift({id,category_id:p.p_category,lesson_id:p.p_lesson,module_id:p.p_module,author_id:user.id,author_name:'Student',author_role:'student',title:p.p_title,body:p.p_body,kind:p.p_kind,chart_context:p.p_context,video_seconds:p.p_seconds,pinned:false,locked:false,hidden:false,resolved:false,reply_count:0,official_count:0,created_at:new Date().toISOString(),updated_at:new Date().toISOString()});return result(id)}
 if(name==='forum_reply'){const id=uid();data.forum_posts.push({id,topic_id:p.p_topic,author_id:user.id,author_name:'Student',author_role:'student',body:p.p_body,official:false,helpful:false,hidden:false,reaction_count:0,created_at:new Date().toISOString()});data.forum_topics.find(x=>x.id===p.p_topic).reply_count++;return result(id)}
 if(name==='forum_toggle'){if(p.p_action==='bookmark'){data.forum_bookmarks=p.p_enabled?[{topic_id:p.p_topic,folder:p.p_folder}]:[]}return result(null)}
 if(name==='forum_read_notifications')return result(null);
 return {data:null,error:{message:'Unhandled fixture RPC: '+name}};
}
window.TA={getUser:async()=>user,mountNav(){document.getElementById('ta-nav').innerHTML='<a href="/">Traders Academy</a>'},mountFooter(){},sb:{from,rpc,auth:{onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}}}};
window.fixture={data,lesson};
`;
(async()=>{let browser;try{
 let available=false;for(let i=0;i<40;i++){try{if((await fetch(origin+'/forum/')).ok){available=true;break}}catch{}await new Promise(r=>setTimeout(r,150))}assert.ok(available);
 browser=await chromium.launch();
 for(const width of [1920,1440,1024,768,390,360]){
  const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept('Study'));
  await page.route('**/*',route=>{const u=route.request().url();if(u.startsWith(origin+'/assets/site.js'))return route.fulfill({contentType:'application/javascript',body:mock});if(u.startsWith(origin+'/'))return route.continue();return route.abort()});
  await page.goto(origin+'/forum/');await page.locator('[data-topic]').first().waitFor();await page.locator('[data-new]').click();
  const form=page.locator('#fm-compose');await form.locator('[name=title]').fill('ახალი სავაჭრო კითხვა');await form.locator('[name=body]').fill('**ტესტი** <img src=x onerror=alert(1)>');await form.locator('button[type=submit]').click();
  await page.locator('#fm-main h2').first().filter({hasText:'ახალი სავაჭრო კითხვა'}).waitFor();assert.equal(await page.locator('#fm-main .fm-rich img').count(),0);assert.equal(await page.locator('#fm-main .fm-rich strong').first().innerText(),'ტესტი');
  await page.locator('#fm-reply-form textarea').fill('ჩემი პასუხი');await page.locator('#fm-reply-form button[type=submit]').click();await page.locator('.fm-post').filter({hasText:'ჩემი პასუხი'}).waitFor();
  await page.locator('[data-back]').click();await page.locator('[data-lesson="20000000-0000-0000-0000-000000000002"]').click();await page.locator('#fm-main h2').filter({hasText:'Final Flags'}).waitFor();assert.equal(await page.locator('[data-topic]').count(),0);await page.locator('[data-lesson="20000000-0000-0000-0000-000000000001"]').click();await page.locator('[data-topic]').first().waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'overflow '+width);assert.deepEqual(errors,[]);console.log('PASS forum UI '+width+'px');await ctx.close();
 }
 // Standalone lesson component: lazy requests and the same RPC data.
 const ctx=await browser.newContext();const page=await ctx.newPage();
 await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
 await page.goto(origin+'/forum/');await page.addScriptTag({content:mock});
 await page.addScriptTag({url:origin+'/assets/forum-core.js'});await page.addScriptTag({url:origin+'/assets/forum-lesson.js'});
 await page.evaluate(()=>{document.body.innerHTML='<section id="lesson-test"></section>';TAForumLesson.mount(document.querySelector('#lesson-test'),{getLesson:()=>({id:fixture.lesson,durationSeconds:1200}),getTime:async()=>1122,canPost:()=>true})});
 await page.locator('#lesson-test summary').click();await page.locator('#lesson-test [data-question]').click();await page.locator('#lesson-test [name=title]').fill('Timestamp question');await page.locator('#lesson-test [name=body]').fill('At this time');await page.locator('#lesson-test form details summary').click();await page.locator('#lesson-test [data-time]').click();assert.equal(await page.locator('#lesson-test [name=seconds]').inputValue(),'1122');await page.locator('#lesson-test [type=submit]').click();await page.locator('#lesson-test').getByText('კითხვა გამოქვეყნდა', {exact:false}).waitFor();assert.equal(await page.evaluate(()=>fixture.data.forum_topics[0].video_seconds),1122);console.log('PASS lesson timestamp and shared topic');await ctx.close();
}finally{if(browser)await browser.close();server.kill()}})().catch(e=>{console.error(e);process.exitCode=1});
