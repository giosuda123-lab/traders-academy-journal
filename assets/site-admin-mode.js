/* Trader's Academy inline administrator mode.
 * Public text overrides are stored under admin RLS; no HTML is injected.
 * Course lesson editing is handled by Learning Terminal's own authenticated editor. */
(function(){
'use strict';
if(window.TAInlineAdmin)return;
const DB_URL='https://wodwjidgyztutjmopjga.supabase.co';
const DB_KEY='sb_publishable_rcMEGjuzhrugF4UiMmfr8g_5ciBAbu-';
let db=null,enabled=false,verified=false,working=false;
let publicTextsPromise=null,publicTextsLoaded=false,authCheck=null,checkedToken=null,authEpoch=0,verifiedUserId=null,checkedAt=0;
const isCourse=location.pathname.startsWith('/learn/');
const isJournal=location.pathname.startsWith('/journal/');
const isAdminPage=location.pathname.startsWith('/admin/');
const excluded=/\/(account|login|forum)(\/|\.html|$)/;
const state={edits:new Map(),elements:new Map(),saveQueue:Promise.resolve()};
const getDb=()=>db||(db=(window.TA?.sb||window.TAInlineDb||window.supabase.createClient(DB_URL,DB_KEY)));
const pathKey=()=>location.pathname.replace(/\/$/,'/index.html');
const msg=text=>{const el=document.getElementById('ta-inline-admin-status');if(el)el.textContent=text};
function emit(){window.dispatchEvent(new CustomEvent('ta-admin-mode-change',{detail:{enabled,verified}}))}
function button(text,handler){const b=document.createElement('button');b.type='button';b.textContent=text;b.addEventListener('click',handler);return b}
function getCandidates(){
 if(isCourse||isJournal||isAdminPage||excluded.test(location.pathname))return [];
 const main=document.querySelector('main');if(!main)return [];
 return [...main.querySelectorAll('h1,h2,h3,p,.eyebrow')]
 .filter(el=>!el.closest('a,button,form,.count-up,.ticker-wrap,.ta-inline-admin')&&!el.parentElement?.closest('[contenteditable="true"]')&&el.children.length===0&&el.textContent.trim().length>0&&el.textContent.trim().length<=1800);
}
function labelTargets(){
 state.elements.clear();
 const elements=getCandidates();
 elements.forEach((el,i)=>{
   const key='text-'+i;
   state.elements.set(key,el);
   el.dataset.taInlineKey=key;
   if(state.edits.has(key)&&document.activeElement!==el)el.textContent=state.edits.get(key);
   el.contentEditable=String(enabled);
   el.spellcheck=enabled;
   el.classList.toggle('ta-inline-editable',enabled);
   if(enabled&&!el.dataset.taEditBound){
     el.dataset.taEditBound='yes';
     el.addEventListener('focus',()=>{el.dataset.taOld=el.textContent;msg('ტექსტის შესაცვლელად აკრიფე ცვლილება. შენახვა — ზედა ღილაკით.')});
     el.addEventListener('input',()=>{el.dataset.taDirty='yes';msg('შესანახი ცვლილებებია')});
     el.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();el.textContent=el.dataset.taOld||'';delete el.dataset.taDirty;el.blur()}});
   }
 });
}
function loadPublicTexts(){
 if(isCourse||isJournal||isAdminPage||excluded.test(location.pathname))return Promise.resolve();
 if(publicTextsPromise)return publicTextsPromise;
 publicTextsPromise=(async()=>{try{
   const {data,error}=await getDb().from('site_inline_content').select('element_key,content').eq('page_path',pathKey());
   if(error){console.warn('Inline content unavailable:',error.message);return}
   state.edits=new Map((data||[]).map(x=>[x.element_key,x.content]));
   publicTextsLoaded=true;
   labelTargets();
 }catch(e){console.warn('Inline content read failed',e)}})().finally(()=>{publicTextsPromise=null});
 return publicTextsPromise;
}
async function savePublicTexts(){
 if(!enabled)return;
 const candidates=[...state.elements.entries()].filter(([,el])=>el.dataset.taDirty==='yes');
 if(!candidates.length){msg('შესანახი ცვლილებები არ არის');return}
 working=true;msg('ინახება...');
 try{
   for(const [key,el] of candidates){
     const value=el.textContent.trim();
     if(value.length>1800)throw new Error('ტექსტი მეტისმეტად გრძელია (მაქსიმუმ 1800 სიმბოლო)');
     const {error}=await getDb().from('site_inline_content').upsert({
       page_path:pathKey(),element_key:key,content:value,updated_at:new Date().toISOString()
     },{onConflict:'page_path,element_key'});
     if(error)throw error;
     state.edits.set(key,value);delete el.dataset.taDirty;
   }
   msg('საიტზე შენახულია ✓');
 }catch(e){msg('შენახვა ვერ მოხერხდა: '+e.message)}
 finally{working=false}
}
function toggle(){
 if(!verified||working)return;
 enabled=!enabled;
 try{sessionStorage.setItem('ta-admin-edit-mode',enabled?'1':'0')}catch{}
 document.documentElement.classList.toggle('ta-edit-mode',enabled);
 labelTargets();
 const b=document.getElementById('ta-inline-admin-toggle');
 if(b){b.textContent=enabled?'✓ რედაქტირების დასრულება':'✎ ადმინ რეჟიმი';b.setAttribute('aria-pressed',String(enabled))}
 const save=document.getElementById('ta-inline-admin-save');if(save)save.hidden=!enabled||isJournal||isAdminPage;
 msg(enabled?(isJournal||isAdminPage?'ადმინ რეჟიმი ჩართულია — სრული მართვა ხელმისაწვდომია ადმინისტრირებაში.':'ადმინ რეჟიმი ჩართულია. ცვლილებები უნდა შეინახო.'):'ადმინ რეჟიმი გამორთულია');
 emit();
}
function toolbar(){
 if(document.getElementById('ta-inline-admin'))return;
 const host=document.createElement('aside');host.id='ta-inline-admin';host.className='ta-inline-admin';
 host.setAttribute('aria-label','ადმინისტრატორის სწრაფი კონტროლი');
 const toggleBtn=button('✎ ადმინ რეჟიმი',toggle);toggleBtn.id='ta-inline-admin-toggle';toggleBtn.setAttribute('aria-pressed','false');
 const saveBtn=button('✓ შენახვა',()=>isCourse?window.dispatchEvent(new CustomEvent('ta-inline-admin-save-course')):savePublicTexts());
 saveBtn.id='ta-inline-admin-save';saveBtn.hidden=true;
 const adminLink=document.createElement('a');adminLink.href='/admin/';adminLink.textContent='⚙ ადმინისტრირება';adminLink.title='სრული ადმინისტრირება';
 const status=document.createElement('span');status.id='ta-inline-admin-status';status.setAttribute('role','status');
 host.append(toggleBtn,saveBtn,adminLink,status);document.body.append(host);
}
function mountAdminEntry(){
 if(document.getElementById('ta-admin-entry'))return;
 const entry=button('⚙',openAdminLogin);
 entry.id='ta-admin-entry';entry.className='ta-admin-entry';
 entry.title='ადმინისტრატორის შესვლა პირდაპირ საიტიდან';
 entry.setAttribute('aria-label','ადმინისტრატორის შესვლა');
 document.body.append(entry);
}
function openAdminLogin(){
 if(document.getElementById('ta-admin-login'))return;
 const overlay=document.createElement('div');overlay.id='ta-admin-login';overlay.className='ta-admin-login-overlay';
 const dialog=document.createElement('section');dialog.className='ta-admin-login-card';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label','ადმინისტრატორის შესვლა');
 const h=document.createElement('h2');h.textContent='ადმინისტრატორის შესვლა';
 const intro=document.createElement('p');intro.textContent='შედი შენი ადმინისტრატორის ანგარიშით — ცალკე /admin გვერდზე გადასვლა არ გჭირდება.';
 const form=document.createElement('form');
 const email=document.createElement('input');email.type='email';email.required=true;email.autocomplete='username';email.placeholder='Email';
 const password=document.createElement('input');password.type='password';password.required=true;password.autocomplete='current-password';password.placeholder='პაროლი';
 const notice=document.createElement('p');notice.className='ta-admin-login-feedback';notice.setAttribute('role','status');
 const controls=document.createElement('div');controls.className='ta-admin-login-actions';
 const cancel=button('დახურვა',()=>overlay.remove());
 const submit=document.createElement('button');submit.type='submit';submit.textContent='შესვლა';
 const forgot=button('დაგავიწყდათ პაროლი?',async()=>{
   if(!email.value.trim()||!email.checkValidity()){notice.textContent='პირველ რიგში მიუთითე ელფოსტა';email.focus();return}
   forgot.disabled=true;notice.textContent='აღდგენის ბმული იგზავნება...';
   try{
     const {error}=await getDb().auth.resetPasswordForEmail(email.value.trim(),{redirectTo:location.origin+'/reset-password.html'});
     if(error)throw error;
     notice.textContent='თუ ანგარიში არსებობს, აღდგენის ბმული გამოგზავნილია. შეამოწმე Inbox და Spam.';
   }catch(err){notice.textContent=err.message||'გაგზავნა ვერ მოხერხდა'}
   finally{forgot.disabled=false}
 });
 forgot.className='ta-admin-forgot-password';
 controls.append(cancel,submit);form.append(email,password,forgot,notice,controls);dialog.append(h,intro,form);overlay.append(dialog);document.body.append(overlay);
 overlay.addEventListener('click',e=>{if(e.target===overlay)overlay.remove()});
 form.addEventListener('submit',async e=>{
   e.preventDefault();submit.disabled=true;notice.textContent='მოწმდება...';
   try{
     const {data,error}=await getDb().auth.signInWithPassword({email:email.value.trim(),password:password.value});
     if(error)throw error;
     const {data:profile,error:profileError}=await getDb().from('profiles').select('is_admin').eq('id',data.user.id).maybeSingle();
     if(profileError||!profile?.is_admin){
       await getDb().auth.signOut();
       throw new Error('ამ ანგარიშს ადმინისტრატორის უფლება არ აქვს');
     }
     overlay.remove();
     location.reload(); // Refresh any page-specific auth state after switching accounts.
   }catch(error){notice.textContent=error.message||'შესვლა ვერ მოხერხდა';submit.disabled=false}
 });
 email.focus();
}

function resetAdmin(){
 authEpoch++; checkedToken=null; authCheck=null; verifiedUserId=null; checkedAt=0;
 verified=false;enabled=false;
 try{sessionStorage.removeItem('ta-admin-edit-mode')}catch{}
 document.getElementById('ta-inline-admin')?.remove();mountAdminEntry();
 document.documentElement.classList.remove('ta-edit-mode');labelTargets();
}
async function init(){
 if(!window.supabase?.createClient)return;
 mountAdminEntry();
 // Public overrides remain visible to guests; do not refetch on auth events.
 if(!publicTextsLoaded)await loadPublicTexts();
 try{
   const {data:sessionData,error:sessionError}=await getDb().auth.getSession();
   const session=sessionData?.session;
   // Guests do not need an Auth server call or profile query.
   if(sessionError||!session?.user){if(verified)resetAdmin();return;}
   if(verifiedUserId&&verifiedUserId!==session.user.id)resetAdmin();
   const token=session.access_token;
   if(authCheck?.token===token)return authCheck.promise;
   const epoch=authEpoch;
   const request=(async()=>{
     const {data,error}=await (window.TA?.getVerifiedUser ? window.TA.getVerifiedUser() : getDb().auth.getUser());
     if(error||data?.user?.id!==session.user.id)return;
     let allowed;
     if(window.TA?.isAdmin)allowed=await window.TA.isAdmin(data.user.id);
     else {
       const {data:profile,error:profileError}=await getDb().from('profiles').select('is_admin').eq('id',data.user.id).maybeSingle();
       if(profileError)return;
       allowed=!!profile?.is_admin;
     }
     if(epoch!==authEpoch||authCheck?.token!==token)return;
     checkedToken=token;checkedAt=Date.now();
     if(!allowed){if(verified)resetAdmin();return;}
     verified=true;verifiedUserId=data.user.id;toolbar();document.getElementById('ta-admin-entry')?.remove();
     try{if(!enabled&&sessionStorage.getItem('ta-admin-edit-mode')==='1')toggle()}catch{}
   })().finally(()=>{if(authCheck?.token===token)authCheck=null});
   authCheck={token,promise:request};
   await request;
 }catch(e){console.warn('Admin toolbar unavailable:',e)}
}
window.TAInlineAdmin={init,loadPublicTexts,active:()=>enabled};
function start(){
 init();
 // SDK may emit SIGNED_IN repeatedly for the same token, e.g. on tab focus.
 // Never invoke another Auth API from inside the synchronous event callback.
 try{getDb().auth.onAuthStateChange((event,session)=>{
   if(event==='SIGNED_OUT'){resetAdmin();return;}
   if(event==='SIGNED_IN')setTimeout(()=>{
     if(verifiedUserId&&verifiedUserId!==session?.user?.id)resetAdmin();
     if(session?.access_token&&(session.access_token!==checkedToken||Date.now()-checkedAt>60000))init();
   },0);
 })}catch{}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
