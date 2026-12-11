/* Run from repo root: npm install --no-save --no-package-lock playwright
 * npx playwright install chromium && node tests/premium-motion.cjs
 * Offline fixture test, not production Lighthouse or actual Supabase traffic. */
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1'],{stdio:'ignore'});
const origin='http://127.0.0.1:8765';
const mock=`
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session:null}}),getUser:async()=>({data:{user:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 from(table){const rows=table==='testimonials'?Array.from({length:5},(_,i)=>({student_name:'Student '+i,quote:'Fixture quote',video_url:'https://fixture.invalid/testimonials/review-'+i+'.mp4'})):[];const q={select(){return q},eq(){return q},order(){return q},limit(){return q},then(ok,err){return Promise.resolve({data:rows,error:null}).then(ok,err)}};return q}
})};`;
(async()=>{
 let browser;
 try{
  for(let i=0;i<30;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,150))}
  browser=await chromium.launch({headless:true});
  for(const width of [1920,1440,1024,768,390,360]){
   const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce',isMobile:false});
   const page=await context.newPage(),errors=[],media=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.on('request',r=>{if(/fixture\.invalid\/testimonials|mediadelivery\.net/.test(r.url()))media.push(r.url())});
   await page.route('**/*',route=>{
    const u=route.request().url();
    if(u.startsWith(origin+'/'))return route.continue();
    if(u.includes('@supabase/supabase-js'))return route.fulfill({contentType:'application/javascript',body:mock});
    return route.abort();
   });
   await page.goto(origin,{waitUntil:'load'});
   await page.locator('#testimonials-root .card').last().waitFor();
   assert.equal(await page.locator('[data-pm-stage]').isVisible(),true);
   assert.equal(await page.locator('#testimonials-root video,#testimonials-root iframe').count(),0);
   assert.equal(media.length,0);
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
   assert.equal(overflow,false,'horizontal overflow '+width);
   const tabs=page.locator('.pm-tab');assert.equal(await tabs.count(),5);
   for(let i=0;i<5;i++){await tabs.nth(i).click();assert.equal(await tabs.nth(i).getAttribute('aria-selected'),'true');assert.equal(await page.locator('.pm-demo').count(),1);assert.equal(await page.locator('.pm-demo video,.pm-demo iframe').count(),0)}
   const toggle=page.locator('[data-pm-toggle]');await toggle.click();assert.equal(await toggle.getAttribute('aria-pressed'),'false');await toggle.click();assert.equal(await toggle.getAttribute('aria-pressed'),'true');
   await tabs.nth(3).click();await page.locator('[data-pm-module]').click();assert.equal(await page.locator('#pm-course-lessons').isVisible(),true);
   const cards=page.locator('#testimonials-root .card');assert.equal(await cards.count(),5);
   await cards.first().locator('[data-testimonial-media] > button').first().click();
   assert.equal(await page.locator('#testimonials-root video').count(),1);
   assert.equal(await page.locator('#testimonials-root video').getAttribute('preload'),'none');
   await cards.nth(1).locator('[data-testimonial-media] > button').first().click();
   assert.equal(await page.locator('#testimonials-root video').count(),1);
   await page.keyboard.press('Escape');assert.equal(await page.locator('#testimonials-root video').count(),0);
   assert.equal(errors.length,0,errors.join('; '));
   console.log('PASS '+width+'px: responsive, tabs, module, annotations, no eager video, one player and close');
   await context.close();
  }
  const ctx=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'no-preference'});
  const page=await ctx.newPage(), motionErrors=[];
  page.on('pageerror',e=>motionErrors.push(e.message));
  await page.route('**/*',route=>{const u=route.request().url();return u.startsWith(origin+'/')?route.continue():u.includes('@supabase/supabase-js')?route.fulfill({contentType:'application/javascript',body:mock}):route.abort()});
  await page.goto(origin);await page.locator('.pm-stage').waitFor();
  assert.equal(await page.locator('.hero-photo .pm-hero-enter').count(),4);
  await page.locator('.pm-ticker-pause').waitFor();
  await page.locator('.pm-stage').scrollIntoViewIfNeeded();await page.waitForTimeout(300);assert.equal(await page.locator('.pm-demo.pm-playing').count(),1);
  await page.locator('.pm-ticker-pause').click();assert.equal(await page.locator('.pm-ticker-pause').getAttribute('aria-pressed'),'true');
  assert.equal(motionErrors.length,0,motionErrors.join('; '));
  await ctx.close();
  console.log('PASS motion opt-in and pause controls');
 }finally{if(browser)await browser.close();server.kill()}
})().catch(e=>{console.error(e);process.exitCode=1});
