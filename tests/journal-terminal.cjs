/* Offline browser test; no real account or Supabase requests. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const server=spawn('python3',['-m','http.server','8766','--bind','127.0.0.1'],{stdio:'ignore'});
const origin='http://127.0.0.1:8766';
const mock=`
const fixture=Array.from({length:40},(_,i)=>({id:'trade-'+i,data:{date:'2026-11-'+String(i%28+1).padStart(2,'0'),time:'10:00',instrument:'ES',direction:'long',session:'ny',outcome:i%3?'win':'loss',resultR:i%3?2:-1,pnlUsd:i%3?200:-100,entryPrice:100,exitPrice:101,stopPrice:98,targetPrice:104,tradeLow:99,tradeHigh:103,planAdherence:i%3?'yes':'no',setups:['H2'],vetoes:i%3?[]:['Late'],qEntry:8,qRisk:8,qExit:8,qDiscipline:8}}));
const user={id:'fixture-user',email:'fixture@example.invalid'};
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user,access_token:'fixture'}}}),getUser:async()=>({data:{user}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>({error:null})},from(table){const data=table==='trades'?fixture:table==='profiles'?{is_admin:true,id:'target',display_name:'Fixture Target'}:table==='journal_settings'?{data:{setups:['H2'],vetoes:['Late'],marketTags:[],srTags:[],instruments:['ES']}}:[];const q={select(){return q},eq(){return q},order(){return q},limit(){return q},maybeSingle:async()=>({data,error:null}),then(resolve,reject){return Promise.resolve({data,error:null}).then(resolve,reject)}};return q}})};
`;
(async()=>{
 let browser;
 try{
  let available=false;for(let i=0;i<30;i++){try{if((await fetch(origin+'/journal/')).ok){available=true;break}}catch{}await new Promise(r=>setTimeout(r,150))}assert.ok(available,'fixture server unavailable');
  browser=await chromium.launch();
  for(const width of [1920,1440,1024,768,390,360]){
   const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
   const page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',route=>{const u=route.request().url();if(u.startsWith(origin+'/'))return route.continue();if(u.includes('@supabase/supabase-js'))return route.fulfill({contentType:'application/javascript',body:mock});if(u.includes('chart.umd.js'))return route.fulfill({contentType:'application/javascript',body:'window.Chart=class{destroy(){}}'});return route.abort()});
   await page.goto(origin+'/journal/');
   await page.locator('#tj-terminal-summary .jt-open').waitFor();
   await page.locator('#tj-terminal-summary .jt-open').click();
   await page.locator('[data-jt-tab="summary"]').waitFor();
   assert.equal(await page.locator('.jt-stats .jt-stat').count(),6);
   for(const tab of ['scenario','compare','quality','risk','review','prop']){
    await page.locator('[data-jt-tab="'+tab+'"]').click();
    assert.equal(await page.locator('[data-jt-tab="'+tab+'"]').getAttribute('aria-pressed'),'true');
    if(tab==='scenario'){await page.locator('[data-jt-mode]').selectOption('veto');assert.ok((await page.locator('[data-jt-scenario]').innerText()).includes('გაფილტრული'))}
    if(tab==='risk'){await page.locator('[data-jt-sim]').click();assert.ok((await page.locator('[data-jt-sim-result]').innerText()).includes('მედიანა'))}
    if(tab==='prop'){for(const [k,v] of Object.entries({start:50000,bal:51000,target:3000,floor:49000,day:500,risk:250}))await page.locator('[data-jt-'+k+']').fill(String(v));await page.locator('[data-jt-calc]').click();assert.ok((await page.locator('[data-jt-prop]').innerText()).includes('$250'))}
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'overflow at '+width+' '+tab);
   }
   await page.locator('[data-jt-tab="summary"]').click();
   await page.locator('[data-jt-trade]').first().click();
   await page.locator('#tj-drawer .jt-price-ladder').waitFor();
   assert.ok((await page.locator('#tj-drawer .jt-review-link').getAttribute('href')).startsWith('/backtest/?journalDate='));
   await page.locator('#tj-drawer-close-btn').click();
   assert.equal(errors.length,0,errors.join('; '));console.log('PASS '+width+'px performance workspace');
   await context.close();
  }
  const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});const page=await context.newPage();
  await page.route('**/*',route=>{const u=route.request().url();if(u.startsWith(origin+'/'))return route.continue();if(u.includes('@supabase/supabase-js'))return route.fulfill({contentType:'application/javascript',body:mock});if(u.includes('chart.umd.js'))return route.fulfill({contentType:'application/javascript',body:'window.Chart=class{destroy(){}}'});return route.abort()});
  await page.goto(origin+'/journal/?viewUserId=target');await page.locator('#tj-terminal-summary .jt-open').click();
  await page.locator('[data-jt-tab="summary"]').waitFor();assert.equal(await page.locator('[data-jt-export],[data-jt-new]').count(),0);
  await page.locator('[data-jt-trade]').first().click();await page.locator('#tj-drawer .jt-price-ladder').waitFor();assert.equal(await page.locator('#tj-drawer .jt-review-link,#tj-drawer-edit,#tj-drawer-del').count(),0);
  console.log('PASS read-only terminal controls');await context.close();
 }finally{if(browser)await browser.close();server.kill()}
})().catch(e=>{console.error(e);process.exitCode=1});
