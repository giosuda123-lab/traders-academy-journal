/* Real history Worker + UI module in a browser fixture; synthetic OHLC only. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright');
for(const f of ['engine.js','app.js','research-engine.js','research-rules.js','research-outcomes.js','research-lab-ka.js','research-lab.js'])new vm.Script(fs.readFileSync('backtest/'+f,'utf8'));
const html=fs.readFileSync('backtest/index.html','utf8');
for(const id of ['advancedResearch','researchLabDialog','researchPrevMatch','researchNextMatch','researchOverlay'])assert.ok(html.includes('id="'+id+'"'));
assert.ok(html.includes('src="research-lab.js?v=2"'));
const server=spawn('python3',['-m','http.server','8768','--bind','127.0.0.1'],{stdio:'ignore'});
const origin='http://127.0.0.1:8768';
const fixture='<!doctype html><html lang="ka"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>:root{--bg:#101318;--panel:#171c24;--control:#202631;--edge:#303640;--ink:#eef0f4;--muted:#adb7c4;--accent:#efd08b;color-scheme:dark}body{font:14px system-ui;color:var(--ink);background:var(--bg)}button,input,select{padding:8px;min-height:36px;background:var(--control);color:var(--ink);border:1px solid var(--edge);border-radius:6px}*{box-sizing:border-box}</style><link rel="stylesheet" href="/backtest/research-lab.css?v=2"></head><body><button id="advancedResearch" disabled>Research Lab</button><dialog id="researchLabDialog"><div class="rl-header"><strong>Research Lab</strong><button id="researchLabClose">Close</button></div><div id="researchLabContent"></div></dialog><script src="/backtest/research-lab-ka.js?v=1"></script><script src="/backtest/research-lab.js?v=2"></script></body></html>';
(async()=>{let browser;try{
 let ready=false;for(let i=0;i<40;i++){try{if((await fetch(origin+'/backtest/')).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,150))}assert.ok(ready);
 browser=await chromium.launch();
 for(const width of [1920,1440,1024,768,390,360]){
 const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'}),page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>r.request().url()===origin+'/research-fixture'?r.fulfill({contentType:'text/html; charset=utf-8',body:fixture}):r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 await page.goto(origin+'/research-fixture');
 assert.equal(await page.evaluate(()=>document.characterSet),'UTF-8','Georgian UI fixture must decode scripts as UTF-8');
 await page.evaluate(async()=>{
 const worker=new Worker('/backtest/engine.js?v=research-1');
 const lab=ResearchLabUI.setup({worker,canOpen:()=>true,getKey:()=>'fixture-user',openDay:(date,records)=>window.fixtureChart={date,records},openReplay:(date,cutoff)=>window.fixtureReplay={date,cutoff}});
 worker.onmessage=({data})=>{if(lab.receive(data))return;if(data.error){window.fixtureError=data.error;return}if(data.dates)document.getElementById('advancedResearch').disabled=false};
 worker.onerror=e=>window.fixtureError=e.message;
 const lines=['datetime_et,open,high,low,close,volume'];
 for(const date of ['2026-12-04','2026-12-07','2026-12-08'])for(let i=0;i<405;i++){const m=570+i,t=String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');lines.push(date+' '+t+',100,'+(i===90?105:101)+',99,100,1')}
 const bytes=new TextEncoder().encode(lines.join('\n'));const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 worker.postMessage({dataset:true,raw:new Blob([bytes]),expectedSha:sha,attempt:1});
 });
 await page.waitForFunction(()=>!document.getElementById('advancedResearch').disabled||window.fixtureError);
 assert.equal(await page.evaluate(()=>window.fixtureError||null),null);
 await page.locator('#advancedResearch').click();await page.locator('[data-filter]').waitFor();
 await page.locator('[data-filter]').selectOption('openingRange');await page.locator('[data-add]').click();
 await page.locator('[data-condition="0"] [data-param="unit"]').selectOption('points');
 assert.equal(await page.locator('[data-condition="0"] .rl-condition-head strong').innerText(),'გახსნის რეინჯის ზომა');
 await page.locator('[data-step="2"]').last().click();await page.locator('[data-run]').first().click();await page.locator('.rl-stat').first().waitFor();
 assert.ok((await page.locator('#researchLabContent').innerText()).includes('100.0%'));
 assert.ok((await page.locator('.rl-stat').first().innerText()).includes('3'));
 await page.locator('[data-tab="matches"]').first().click();await page.locator('[data-replay]').first().click();
 assert.deepEqual(await page.evaluate(()=>window.fixtureReplay),{date:'2026-12-04',cutoff:18});
 await page.locator('[data-chart]').first().click();assert.equal(await page.evaluate(()=>window.fixtureChart.records.length),3);
 await page.locator('#advancedResearch').click();
 await page.locator('[data-tab="builder"]').click();await page.locator('[data-step="1"]').first().click();
 await page.locator('[data-preset]').selectOption('strict');await page.locator('[data-step="2"]').last().click();await page.locator('[data-run]').first().click();
 await page.waitForFunction(()=>document.querySelector('[data-message]')?.textContent.includes('81 ბარის შემდეგ'));
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'page overflow at '+width);
 assert.equal(await page.evaluate(()=>{const d=document.getElementById('researchLabDialog');return d.getBoundingClientRect().width>innerWidth}),false,'dialog overflow at '+width);
 assert.deepEqual(errors,[]);console.log('PASS actual Worker and research UI '+width+'px');await ctx.close();
 }
}finally{if(browser)await browser.close();server.kill()}})().catch(e=>{console.error(e);process.exitCode=1});
