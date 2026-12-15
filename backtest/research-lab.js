/* UI for the same history worker; never downloads its own dataset. */
(function(root){
'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,n=2)=>Number.isFinite(v)?v.toFixed(n):'—',p=v=>fmt(v,1)+(Number.isFinite(v)?'%':'');
const num=v=>v===''?null:Number(v),opt=(v,l,sel)=>'<option value="'+esc(v)+'" '+(String(v)===String(sel)?'selected':'')+'>'+esc(l)+'</option>';
const btn=(label,attr='',gold=false)=>'<button type="button" '+attr+(gold?' class="gold"':'')+'>'+esc(label)+'</button>';
const field=(label,html)=>'<label class="rl-field"><span>'+esc(label)+'</span>'+html+'</label>';
const choices=(label,values,value,attr)=>field(label,'<select '+attr+'>'+values.map(x=>Array.isArray(x)?opt(x[0],x[1],value):opt(x,x,value)).join('')+'</select>');
const input=(label,value,attr,type='number')=>field(label,'<input type="'+type+'" value="'+esc(value)+'" '+attr+'>');
const table=(headers,rows)=>'<div class="rl-table"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const stat=(l,v,sub='')=>'<div class="rl-stat"><small>'+esc(l)+'</small><strong>'+esc(v)+'</strong><small>'+esc(sub)+'</small></div>';
const time=b=>{const t=570+b*5;return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')};
function setup({worker,canOpen,getKey,openDay,openReplay}){
 const dlg=document.getElementById('researchLabDialog'),host=document.getElementById('researchLabContent'),trigger=document.getElementById('advancedResearch');
 let registry={},outcomes={},priceRefs=[],metadata=null,cfg=null,result=null,comparison=null,tab='builder',page=0,group='year',activeDay=0,seq=0,pending=null,expanded=new Set(),search='',selectedFilter='',savedLoaded=false,saved=[],error='';
 const fresh=()=>({name:'ახალი კვლევა',mode:'predictive',cutoff:18,from:'',to:'',rawGap:false,excludedDates:[],conditions:[],outcomes:[{id:'upFirst',reference:'cutoff',up:4,down:4,n:12,period:20,horizon:0,until:975,window:5,bar:1,price:1,tie:'first'}]});
 const storageKey=()=>getKey()+':advanced-research-v1';
 function save(){if(!cfg||!metadata)return;try{localStorage.setItem(storageKey(),JSON.stringify({active:cfg,saved}))}catch{}}
 function load(){if(savedLoaded)return;savedLoaded=true;cfg=fresh();try{const x=JSON.parse(localStorage.getItem(storageKey())||'null');if(x?.active&&Array.isArray(x.active.conditions)&&Array.isArray(x.active.outcomes))cfg=x.active;if(Array.isArray(x?.saved))saved=x.saved.slice(0,30)}catch{}}
 function invalidate(){result=null;comparison=null;error='';save()}
 function message(text,bad=false){error=bad?text:'';const node=host.querySelector('[data-message]');if(node){node.textContent=text;node.classList.toggle('rl-error',bad)}}
 function change(f,redraw=false){f();invalidate();if(redraw)render();else{const note=host.querySelector('[data-stale]');if(note)note.textContent='პარამეტრები განახლდა — გაუშვი კვლევა.';}}
 function defaults(id){const d=registry[id];return Object.fromEntries(d.params.map(x=>[x.key,x.value]))}
 function addCondition(id,offset=activeDay){if(!registry[id])return;if(cfg.conditions.length>=40){message('მაქსიმუმ 40 პირობა',true);return}change(()=>{cfg.conditions.push({id,offset,join:'AND',enabled:true,not:false,params:defaults(id)});expanded.add(cfg.conditions.length-1)},true)}
 function availability(c){const d=registry[c.id];if(!d)return '?';const kind=d.availability;let n=kind.fixed??c.params?.[kind.param];if(kind.level){n=Math.max(Number(c.params.n)||0,['irHigh','irLow'].includes(c.params.level)?c.params.irBars:['timeHigh','timeLow'].includes(c.params.level)?Math.max(0,Math.ceil((c.params.end-570)/5)):0)}if(kind.time)n=Math.max(0,Math.ceil((c.params.end-570)/5));if(kind.openingBreakout)n=Math.max(c.params.n,c.params.irBars);return 'D'+c.offset+' · '+(n===0?'Open':n===81?'16:15 close':'bar '+(n??'?'))}
 function request(action,extra={}){
 if(pending)return;error='';const id=++seq;pending={id,action};render();
 worker.postMessage({advancedResearch:true,id,action,config:structuredClone(cfg),...extra});
 }
 function receive(data){if(!data.advancedResearch)return false;if(!pending||data.id!==pending.id)return true;const action=pending.action;pending=null;
 if(data.error){error=data.error;render();return true}
 if(action==='meta'){metadata=data.meta;registry=Object.fromEntries(metadata.filters.map(d=>[d.id,d]));outcomes=metadata.outcomes;priceRefs=metadata.priceRefs;load();tab='builder'}
 else if(action==='run'){result=data.result;comparison=null;tab='statistics';page=0;save()}
 else{comparison={action,rows:data.result};tab='comparison'}
 render();return true
 }
 function show(){if(!canOpen())return;dlg.showModal();if(!metadata){request('meta')}else render()}
 trigger.onclick=show;document.getElementById('researchLabClose').onclick=()=>dlg.close();
 function tabs(){return '<div class="rl-tabs">'+[['builder','Research Builder'],['statistics','Statistics'],['matches','Matched Sessions'],['comparison','Parameter Comparison'],['saved','Saved Research']].map(([id,l])=>btn(l,'data-tab="'+id+'" aria-pressed="'+(tab===id)+'"')).join('')+'</div>'}
 function top(){return '<div class="rl-top"><div><div class="rl-kicker">MARKET RESEARCH LAB · ES</div><h2>'+esc(cfg?.name||'Research')+'</h2><small>RTH 09:30–16:15 NY · 81 × 5m · 1m outcome resolution</small></div><div class="rl-actions">'+btn(pending?'მუშავდება…':'კვლევის გაშვება','data-run '+(pending?'disabled':''),true)+btn('შენახვა','data-save')+'</div></div>'+tabs()+'<div data-message role="status" class="'+(error?'rl-error':'rl-notice')+'">'+esc(error||(pending?'მონაცემები მუშავდება არსებულ History Worker-ში…':''))+'</div>'}
 function condition(c,i){const d=registry[c.id];if(!d)return '<p>უცნობი ფილტრი '+esc(c.id)+'</p>';
 const values=d.params.map(x=>x.type==='select'?choices(x.label,x.options,c.params?.[x.key]??x.value,'data-param="'+esc(x.key)+'"'):input(x.label,c.params?.[x.key]??x.value,'data-param="'+esc(x.key)+'" min="'+x.min+'" max="'+x.max+'" step="'+x.step+'"')).join('');
 return '<div class="rl-condition" data-condition="'+i+'"><div class="rl-condition-head"><label class="rl-check"><input type="checkbox" data-c="enabled" '+(c.enabled!==false?'checked':'')+'> აქტიური</label>'+ (i?'<select data-c="join" aria-label="ოპერატორი">'+opt('AND','AND',c.join)+opt('OR','OR',c.join)+'</select>':'')+'<label class="rl-check"><input type="checkbox" data-c="not" '+(c.not?'checked':'')+'> NOT</label><strong>'+esc(d.label)+'</strong><small>'+esc(availability(c))+'</small><div class="rl-actions">'+btn('↑','data-up '+(!i?'disabled':''))+btn('↓','data-down '+(i===cfg.conditions.length-1?'disabled':''))+btn('⧉','data-duplicate')+btn('×','data-remove')+'</div></div><details '+(expanded.has(i)?'open':'')+'><summary>პარამეტრები · '+esc(d.category)+'</summary><p class="rl-muted">'+esc(d.description)+'</p><div class="rl-grid">'+input('სავაჭრო დღის offset',c.offset,'data-c="offset" min="-30" max="0" step="1"')+values+'</div></details></div>'
 }
 function outcome(o,i){const modes=Object.entries(outcomes),target=['upFirst','downFirst','targetUp','targetDown','closeUp','closeDown'].includes(o.id);
 return '<div class="rl-condition" data-outcome="'+i+'"><div class="rl-condition-head"><strong>Outcome '+(i+1)+'</strong>'+btn('×','data-remove '+(cfg.outcomes.length===1?'disabled':''))+'</div><div class="rl-grid">'+choices('მოვლენა',modes,o.id,'data-o="id"')+
 choices('დაკვირვების პერიოდი',[['0','სესიის ბოლომდე'],['-1','შემდეგი სესიის ბოლომდე'],['-2','კონკრეტულ NY საათამდე'],...Array.from({length:81},(_,j)=>[String(j+1),'შემდეგი '+(j+1)+' ბარი'])],o.horizon,'data-o="horizon"')+
 (o.horizon===-2?input('NY წუთი (15:00 = 900)',o.until,'data-o="until" min="570" max="975" step="1"'):'')+
 (target?choices('Reference price',priceRefs,o.reference,'data-o="reference"'):'')+
 (['upFirst','downFirst','targetUp'].includes(o.id)?input('Up points',o.up,'data-o="up" min=".01" step=".25"'):'')+
 (['upFirst','downFirst','targetDown'].includes(o.id)?input('Down points',o.down,'data-o="down" min=".01" step=".25"'):'')+
 (['irUp','irDown','irFailedUp','irFailedDown'].includes(o.id)||target&&['irHigh','irLow'].includes(o.reference)?input('IR bars',o.n,'data-o="n" min="1" max="81" step="1"'):'')+
 (target&&o.reference.startsWith('bar')?input('Reference bar',o.bar,'data-o="bar" min="1" max="81" step="1"'):'')+
 (target&&o.reference==='custom'?input('Custom price',o.price,'data-o="price" min=".01" step=".25"'):'')+
 (o.id==='emaTouch'?input('EMA period',o.period,'data-o="period" min="1" max="200" step="1"'):'')+
 (['irFailedUp','irFailedDown'].includes(o.id)?input('Failure window',o.window,'data-o="window" min="1" max="81" step="1"'):'')+
 (['highForms','lowForms'].includes(o.id)?choices('Ties',['first','last'],o.tie,'data-o="tie"'):'')+'</div></div>'
 }
 function builder(){
 const offsets=[...new Set([0,activeDay,...cfg.conditions.map(x=>x.offset).filter(Number.isInteger)])].sort((a,b)=>a-b);
 const available=Object.values(registry).filter(d=>(d.label+' '+d.category+' '+d.id).toLowerCase().includes(search.toLowerCase()));
 if(!available.some(d=>d.id===selectedFilter))selectedFilter=available[0]?.id||'';
 return '<div class="rl-section"><h3>კვლევის პარამეტრები</h3><div class="rl-grid">'+input('სახელი',cfg.name,'data-root="name" maxlength="120"','text')+choices('რეჟიმი',[['predictive','Predictive · მომავალზე'],['descriptive','Descriptive · დასრულებული დღე']],cfg.mode,'data-root="mode"')+input('დახურული ბარები (0 = Open)',cfg.cutoff,'data-root="cutoff" min="0" max="80" step="1"')+input('საწყისი თარიღი',cfg.from,'data-root="from"','date')+input('ბოლო თარიღი',cfg.to,'data-root="to"','date')+'</div><p class="rl-muted">Outcome იწყება '+esc(time(cfg.cutoff))+' NY-ზე. Predictive-ში D0 პირობა ამ მომენტისთვის ცნობილი უნდა იყოს; Descriptive-ში საბოლოო დღის ნიშნები შეიძლება შემდგომ შედეგს ემთხვეოდეს და არ არის პროგნოზი.</p><details><summary>Data quality / Gap rollover</summary><p class="rl-muted">CSV-ში კონტრაქტის ID და rollover metadata არ არის. Gap ნაგულისხმევად დაბლოკილია. მონიშნე მხოლოდ დაუდასტურებელი continuous ES ფასების კვლევისთვის და გამორიცხე ცნობილი გადასვლის დღეები.</p><label class="rl-check"><input type="checkbox" data-root="rawGap" '+(cfg.rawGap?'checked':'')+'> Allow unverified raw gap research</label>'+input('გამოსარიცხი თარიღები (მძიმით)',cfg.excludedDates.join(', '),'data-root="excludedDates"','text')+'</details></div>'+
 '<div class="rl-section"><div class="rl-top"><h3>Multi-Day Conditions</h3>'+btn('+ დღე','data-add-day')+'</div><div class="rl-days">'+offsets.map(o=>'<button type="button" data-day="'+o+'" aria-pressed="'+(activeDay===o)+'"><strong>D'+o+'</strong><small>'+cfg.conditions.filter(c=>c.offset===o&&c.enabled!==false).length+' პირობა</small></button>').join('')+'</div><div class="rl-grid">'+input('ფილტრის ძიება',search,'data-search','search')+choices('ფილტრი',available.map(d=>[d.id,d.category+' · '+d.label]),selectedFilter,'data-filter')+'</div><div class="rl-actions">'+btn('+ პირობა D'+activeDay,'data-add '+(!selectedFilter?'disabled':''),true)+choices('Trading Range preset',[['','აირჩიე'],['strict','Strict (90 / 10%)'],['standard','Standard (80 / 25%)'],['broad','Broad (65 / 50%)']],'','data-preset')+btn('ამ დღის პირობების წაშლა','data-remove-day')+'</div><p class="rl-muted">პირობები გამოთვლილია ზემოდან ქვემოთ (მარცხნიდან მარჯვნივ AND/OR). არასაკმარისი მონაცემი არც NOT-ით გარდაიქმნება წარმატებად. დღეები არის ისტორიის რეალური სავაჭრო სესიები.</p>'+
 (cfg.conditions.length?cfg.conditions.map(condition).join(''):'<p class="rl-empty">პირობები არ გაქვს — კვლევა აჩვენებს მთელ ხელმისაწვდომ ისტორიას (baseline).</p>')+'</div><div class="rl-section"><div class="rl-top"><h3>Outcomes</h3>'+btn('+ Outcome','data-add-outcome '+(cfg.outcomes.length>=5?'disabled':''))+'</div>'+cfg.outcomes.map(outcome).join('')+'</div><div class="rl-actions">'+btn('კვლევის გაშვება','data-run '+(pending?'disabled':''),true)+btn('ყველა პარამეტრის განულება','data-reset')+'<small data-stale></small></div>'
 }
 function statistics(){
 if(!result)return '<p class="rl-empty">კვლევის გაშვების შემდეგ გამოჩნდება სტატისტიკა.</p>';
 const r=result;
 return '<div class="rl-stats">'+stat('Matched sessions',r.matched,r.eligible+' eligible')+stat('Match frequency',p(r.frequency))+stat('Observed sessions',r.total)+stat('Incomplete / unknown',r.incomplete+' / '+r.unknown,r.excluded+' excluded')+'</div>'+
 '<p class="rl-notice">'+esc(r.config.mode==='descriptive'?'DESCRIPTIVE ONLY · შედეგი არ არის პროგნოზი.':'PREDICTIVE · fixed cutoff '+time(r.config.cutoff)+' NY')+' · Probability = success / (success + failure). Ambiguous, unresolved, missing არ შედის მნიშვნელში.</p>'+
 r.summaries.map((s,i)=>'<div class="rl-section"><h3>'+esc(outcomes[s.id])+'</h3><div class="rl-stats">'+stat('Outcome probability',p(s.prob),'n = '+s.n)+stat('Baseline',p(s.baseline),'n = '+s.baselineN)+stat('Difference',fmt(s.difference,1)+' pp')+stat('Relative lift',fmt(s.lift)+'×')+stat('95% Wilson CI',s.ci?p(s.ci[0])+' – '+p(s.ci[1]):'—')+stat('Success / failure',s.success+' / '+s.failure)+stat('Ambiguous / unresolved',s.ambiguous+' / '+s.unresolved)+stat('Missing outcome',s.missing)+stat('Mean / median move',fmt(s.avg)+' / '+fmt(s.median)+' pts')+stat('Std deviation',fmt(s.sd)+' pts')+stat('Avg MFE / MAE',fmt(s.mfe)+' / '+fmt(s.mae)+' pts')+stat('Time to success',fmt(s.time,1)+' RTH min')+'</div><div class="rl-prob"><span style="width:'+Math.max(0,Math.min(100,s.prob||0))+'%"></span></div><div class="rl-grid">'+s.percentiles.map((v,j)=>stat(['P10','P25','P50','P75','P90'][j],fmt(v)+' pts')).join('')+'</div>'+(s.n<30?'<p class="rl-notice">n &lt; 30 — მცირე ნიმუში, სუსტი დასკვნა.</p>':'')+'</div>').join('')+
 '<p class="rl-muted">Move / MFE / MAE ითვლება cutoff ფასიდან მთელ ჰორიზონტზე, არა სავაჭრო პოზიციის გამოსვლამდე. Gap-ის მიხედვით კვლევა მხოლოდ დაუდასტურებელი continuous ფასებია. Wilson ინტერვალი არ ითვალისწინებს სესიებს შორის დამოკიდებულებას.</p>'+
 '<div class="rl-section"><div class="rl-top"><h3>Breakdown</h3>'+choices('დაჯგუფება',[['year','წელი'],['month','თვე'],['weekday','კვირის დღე'],['gap','Gap pts (2/10)'],['volatility','Range/ADR (75/125%)'],['opening','OR/ADR (35/65%)']],group,'data-group')+'</div>'+table(['ჯგუფი','Matches',...r.summaries.map(s=>outcomes[s.id])],(r.groups[group]||[]).map(g=>[esc(g.label),g.n,...g.stats.map(s=>p(s.prob)+' · n='+s.n)]))+'</div><div class="rl-actions">'+btn('შესაბამისი დღეები','data-tab="matches"',true)+btn('CSV ექსპორტი','data-export="csv"')+btn('JSON ექსპორტი','data-export="json"')+'</div>'
 }
 function matches(){if(!result)return '<p class="rl-empty">ჯერ გაუშვი კვლევა.</p>';const a=result.rows,rows=a.slice(page*25,page*25+25);return '<div class="rl-top"><h3>'+a.length+' შესაბამისი სესია</h3>'+btn('ყველა შედეგის ექსპორტი','data-export="csv"')+'</div>'+table(['NY Date',...result.summaries.map(s=>outcomes[s.id]),'გრაფიკი'],rows.map(r=>[esc(r.date),...r.outcomes.map(o=>esc(o.status)+(o.time?'<small>'+esc(o.time)+'</small>':'')+(o.reason?'<small>'+esc(o.reason)+'</small>':'')),btn('Full day','data-chart="'+r.date+'"')+' '+btn('Replay','data-replay="'+r.date+'"')]))+'<div class="rl-actions">'+btn('← წინა','data-page="-1" '+(page===0?'disabled':''))+'<span>'+(page+1)+' / '+Math.max(1,Math.ceil(a.length/25))+'</span>'+btn('შემდეგი →','data-page="1" '+((page+1)*25>=a.length?'disabled':''))+'</div><p class="rl-muted">Full day აჩვენებს დასრულებულ დღეს. Replay იხსნება იზოლირებულ რეჟიმში cutoff-ზე (Open-ის შემთხვევაში პირველი 1m ბარის დახურვაზე).</p>'}
 let sweepIndex=0,sweepKey='value',sweepValues='25, 50, 75',holdout='',minSample=30,useAxis2=false,sweepIndex2=0,sweepKey2='n',sweepValues2='6, 12, 18',trainSessions=100,testSessions=20;
 function comparisons(){
 const list=cfg.conditions.map((x,i)=>[String(i),'D'+x.offset+' · '+(registry[x.id]?.label||x.id)]).filter((_,i)=>cfg.conditions[i].enabled!==false);
 if(!list.some(x=>Number(x[0])===sweepIndex))sweepIndex=Number(list[0]?.[0]||0);
 if(!list.some(x=>Number(x[0])===sweepIndex2))sweepIndex2=Number(list[0]?.[0]||0);
 const keyList=i=>registry[cfg.conditions[i]?.id]?.params.filter(x=>x.type==='number').map(x=>[x.key,x.label])||[];
 const keys=keyList(sweepIndex),keys2=keyList(sweepIndex2);
 if(!keys.some(x=>x[0]===sweepKey))sweepKey=keys[0]?.[0]||'';
 if(!keys2.some(x=>x[0]===sweepKey2))sweepKey2=keys2[0]?.[0]||'';
 let resultHTML='';
 if(comparison?.action==='walk'){
 const a=comparison.rows,st=a.summary;
 resultHTML='<div class="rl-section"><h3>Walk-forward · out-of-sample</h3><div class="rl-stats">'+stat('Resolved OOS',st.n)+stat('OOS probability',p(st.prob))+stat('95% CI',st.ci?p(st.ci[0])+' – '+p(st.ci[1]):'—')+stat('Success / failure',st.success+' / '+st.failure)+stat('Unresolved / ambiguous',st.unresolved+' / '+st.ambiguous)+'</div>'+table(['Training dates','Test dates','Selected value(s)','Train probability','OOS probability'],a.folds.map(x=>[esc(x.trainFrom+' – '+x.trainTo),esc(x.testFrom+' – '+x.testTo),x.selected?esc(x.value+(x.value2!==null?' / '+x.value2:'')):esc(x.reason),x.train?p(x.train.prob)+' · n='+x.train.n:'—',x.test?p(x.test.prob)+' · n='+x.test.n:'—']))+'<p class="rl-muted">'+esc(a.selection)+'. თითოეული fold მხოლოდ training მონაცემზე ირჩევს პარამეტრს; ეს არ არის გარანტირებული მომავალი შედეგი.</p></div>';
 }else if(comparison){
 const a=comparison.rows,sw=comparison.action==='sweep',two=sw&&a.some(x=>x.value2!==null);
 const headers=sw?['Value'+(two?' / Y':''),'Eligible','Matched','Resolved n','Probability','95% CI','Lift','Mean pts','Train','Holdout']:['Condition set','Eligible','Matched','Resolved n','Probability','95% CI','Lift','Mean pts'];
 resultHTML=table(headers,a.map(x=>{const s=x.summaries[0],ok=s.n>=minSample,cell=ok?p(s.prob):'n='+s.n+' (small)';return [esc(sw?x.value+(two?' / '+x.value2:''):x.label),x.eligible,x.matched,s.n,cell,s.ci?p(s.ci[0])+' – '+p(s.ci[1]):'—',fmt(s.lift),fmt(s.avg),...(sw?[x.train?p(x.train.summaries[0].prob)+' · n='+x.train.summaries[0].n:'—',x.test?p(x.test.summaries[0].prob)+' · n='+x.test.summaries[0].n:'—']:[])]}));
 if(two){const xs=[...new Set(a.map(x=>x.value))],ys=[...new Set(a.map(x=>x.value2))],grid=new Map(a.map(x=>[x.value+'|'+x.value2,x.summaries[0]]));
 resultHTML='<h3>Heatmap · X / Y</h3>'+table(['X \\ Y',...ys],xs.map(x=>[esc(x),...ys.map(y=>{const s=grid.get(x+'|'+y),valid=s&&s.n>=minSample&&Number.isFinite(s.prob);return '<div class="rl-heat" style="background:rgba(198,155,67,'+(valid?.08+.5*s.prob/100:0)+')">'+(valid?p(s.prob):'—')+'<small>n = '+(s?.n??0)+'</small></div>'})]))+resultHTML;}
 resultHTML+='<p class="rl-muted">პირველი Outcome. Impact იყენებს საერთო eligible cohort-ს. Sweep-ის ნიმუშები შეიძლება შეიცვალოს მონაცემთა ხელმისაწვდომობით. არ არის დადასტურებული Edge.</p>';
 }
 return '<div class="rl-section"><h3>Filter impact</h3><p class="rl-muted">შედარება ყველა ფილტრსა და თითოეულის დროებით გამორთვას შორის.</p>'+btn('Impact analysis','data-impact '+(pending?'disabled':''),true)+'</div><div class="rl-section"><h3>Parameter sweep</h3><p class="rl-notice">Multiple testing / overfitting: პარამეტრების ფართო ძიება შეიძლება შემთხვევით საუკეთესო შედეგს აჩვენებდეს. Holdout არ გამოიყენო პარამეტრის შესარჩევად.</p><div class="rl-grid">'+choices('პირობა X',list,sweepIndex,'data-sweep-index')+choices('პარამეტრი X',keys,sweepKey,'data-sweep-key')+input('X მნიშვნელობები (მძიმით)',sweepValues,'data-sweep-values','text')+input('Holdout იწყება',holdout,'data-holdout','date')+input('Minimum resolved sample',minSample,'data-min-sample min="1" max="1000" step="1"')+'</div><label class="rl-check"><input type="checkbox" data-axis2 '+(useAxis2?'checked':'')+'> მეორე პარამეტრი / Heatmap</label>'+
 (useAxis2?'<div class="rl-grid">'+choices('პირობა Y',list,sweepIndex2,'data-sweep-index2')+choices('პარამეტრი Y',keys2,sweepKey2,'data-sweep-key2')+input('Y მნიშვნელობები (მძიმით)',sweepValues2,'data-sweep-values2','text')+'</div>':'')+
 '<p class="rl-muted">მაქს. 30 მნიშვნელობა თითო ღერძზე, 100 კომბინაცია მთლიანად.</p>'+btn('Sweep','data-sweep '+(!keys.length||pending?'disabled':''),true)+'</div><div class="rl-section"><h3>Walk-forward validation</h3><div class="rl-grid">'+input('Training sessions',trainSessions,'data-train min="30" max="1000" step="1"')+input('Test sessions',testSessions,'data-test min="5" max="250" step="1"')+'</div><p class="rl-muted">პირველი Outcome-ის probability-ის მიხედვით ირჩევს პარამეტრს მხოლოდ წინა training ფანჯარაში. შემდეგ დამოუკიდებელი, გადაუფარავი test სესიები მოწმდება.</p>'+btn('Walk-forward','data-walk '+(!keys.length||pending?'disabled':''),true)+'</div>'+resultHTML
 }
 function savedPage(){return '<div class="rl-top"><h3>შენახული კვლევები</h3>'+btn('მიმდინარეს შენახვა','data-save',true)+'</div>'+ (saved.length?saved.map((x,i)=>'<div class="rl-condition"><strong>'+esc(x.name)+'</strong><small>'+esc(x.conditions.length+' პირობა · '+x.outcomes.length+' outcome')+'</small><div class="rl-actions">'+btn('გახსნა','data-load="'+i+'"')+btn('დუბლირება','data-copy="'+i+'"')+btn('წაშლა','data-delete="'+i+'"')+'</div></div>').join(''):'<p class="rl-empty">შენახული კვლევა ჯერ არ არის.</p>')+'<p class="rl-muted">კვლევები ინახება მხოლოდ მიმდინარე ბრაუზერში, მომხმარებლის ანგარიშის მიხედვით.</p>'}
 function render(){
 if(!metadata){host.innerHTML='<p class="rl-empty">'+esc(error||'იტვირთება ფილტრების კატალოგი…')+'</p>';return}
 host.innerHTML=top()+({builder,statistics,matches,comparison:comparisons,saved:savedPage}[tab]||builder)();
 host.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;render()});
 host.querySelectorAll('[data-run]').forEach(b=>b.onclick=()=>request('run'));
 host.querySelectorAll('[data-save]').forEach(b=>b.onclick=()=>{const name=cfg.name.trim();if(!name){message('მიუთითე კვლევის სახელი',true);return}const i=saved.findIndex(x=>x.name===name);if(i>=0)saved[i]=structuredClone(cfg);else if(saved.length<30)saved.push(structuredClone(cfg));else{message('მაქსიმუმ 30 შენახული კვლევა',true);return}save();message('კვლევა შენახულია.')});
 host.querySelectorAll('[data-root]').forEach(el=>{const update=()=>change(()=>{const k=el.dataset.root;cfg[k]=k==='cutoff'?num(el.value):k==='rawGap'?el.checked:k==='excludedDates'?el.value.split(',').map(x=>x.trim()).filter(Boolean):el.value},el.tagName==='SELECT'||el.type==='checkbox');if(el.tagName==='SELECT'||el.type==='checkbox')el.onchange=update;else el.oninput=update});
 host.querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>{activeDay=Number(b.dataset.day);render()});
 const day=host.querySelector('[data-add-day]');if(day)day.onclick=()=>{activeDay=Math.max(-30,Math.min(0,activeDay,...cfg.conditions.map(c=>c.offset))-1);render()};
 const rm=host.querySelector('[data-remove-day]');if(rm)rm.onclick=()=>change(()=>{cfg.conditions=cfg.conditions.filter(c=>c.offset!==activeDay);activeDay=0;expanded.clear()},true);
 const q=host.querySelector('[data-search]');if(q)q.oninput=()=>{search=q.value;const pos=q.selectionStart;render();const el=host.querySelector('[data-search]');el.focus();el.setSelectionRange(pos,pos)};
 const sel=host.querySelector('[data-filter]');if(sel)sel.onchange=()=>{selectedFilter=sel.value};
 const add=host.querySelector('[data-add]');if(add)add.onclick=()=>addCondition(selectedFilter);
 const preset=host.querySelector('[data-preset]');if(preset)preset.onchange=()=>{if(!preset.value)return;if(cfg.conditions.length+4>40){message('მაქსიმუმ 40 პირობა',true);return}const p={strict:[90,10,true],standard:[80,25,false],broad:[65,50,false]}[preset.value];change(()=>{for(const [id,op,value] of [['ir_close','gte',p[0]],['ir_upper','lte',p[1]],['ir_lower','lte',p[1]],...(p[2]?[['ir_endInside','eq',1]]:[])])cfg.conditions.push({id,offset:activeDay,join:'AND',not:false,enabled:true,params:{n:12,episodes:'episode',op,value}})},true)};
 host.querySelectorAll('[data-condition]').forEach(box=>{const i=Number(box.dataset.condition),c=cfg.conditions[i],details=box.querySelector('details');
 details.ontoggle=()=>details.open?expanded.add(i):expanded.delete(i);
 box.querySelectorAll('[data-c]').forEach(el=>el.onchange=()=>change(()=>{const k=el.dataset.c;c[k]=el.type==='checkbox'?el.checked:k==='offset'?num(el.value):el.value},true));
 box.querySelectorAll('[data-param]').forEach(el=>{const update=()=>change(()=>{c.params[el.dataset.param]=el.type==='number'?num(el.value):el.value},el.tagName==='SELECT');if(el.tagName==='SELECT')el.onchange=update;else el.oninput=update});
 box.querySelector('[data-remove]').onclick=()=>change(()=>{cfg.conditions.splice(i,1);expanded.clear()},true);
 box.querySelector('[data-duplicate]').onclick=()=>{if(cfg.conditions.length<40)change(()=>cfg.conditions.splice(i+1,0,structuredClone(c)),true)};
 for(const [k,delta] of [['up',-1],['down',1]])box.querySelector('[data-'+k+']').onclick=()=>change(()=>{const j=i+delta;if(j>=0&&j<cfg.conditions.length){[cfg.conditions[i],cfg.conditions[j]]=[cfg.conditions[j],cfg.conditions[i]];expanded.clear()}},true)
 });
 const ao=host.querySelector('[data-add-outcome]');if(ao)ao.onclick=()=>change(()=>cfg.outcomes.push(structuredClone(fresh().outcomes[0])),true);
 host.querySelectorAll('[data-outcome]').forEach(box=>{const i=Number(box.dataset.outcome),o=cfg.outcomes[i];box.querySelectorAll('[data-o]').forEach(el=>{const update=()=>change(()=>{const k=el.dataset.o;o[k]=['id','reference','tie'].includes(k)?el.value:num(el.value);if(['bullClose','bearClose'].includes(o.id))o.horizon=0},el.tagName==='SELECT');if(el.tagName==='SELECT')el.onchange=update;else el.oninput=update});box.querySelector('[data-remove]').onclick=()=>change(()=>{if(cfg.outcomes.length>1)cfg.outcomes.splice(i,1)},true)});
 const reset=host.querySelector('[data-reset]');if(reset)reset.onclick=()=>change(()=>{cfg=fresh();activeDay=0;expanded.clear()},true);
 const g=host.querySelector('[data-group]');if(g)g.onchange=()=>{group=g.value;render()};
 host.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{page+=Number(b.dataset.page);render()});
 host.querySelectorAll('[data-chart]').forEach(b=>b.onclick=()=>{dlg.close();openDay(b.dataset.chart,result.rows)});
 host.querySelectorAll('[data-replay]').forEach(b=>b.onclick=()=>openReplay(b.dataset.replay,result.config.cutoff));
 const impact=host.querySelector('[data-impact]');if(impact)impact.onclick=()=>request('impact');
 for(const [attr,set] of [['sweep-index',v=>{sweepIndex=Number(v);render()}],['sweep-key',v=>sweepKey=v],['sweep-values',v=>sweepValues=v],['sweep-index2',v=>{sweepIndex2=Number(v);render()}],['sweep-key2',v=>sweepKey2=v],['sweep-values2',v=>sweepValues2=v],['holdout',v=>holdout=v],['train',v=>trainSessions=Number(v)],['test',v=>testSessions=Number(v)],['min-sample',v=>{minSample=Math.max(1,Number(v)||30);render()}]]){const el=host.querySelector('[data-'+attr+']');if(el)el.onchange=()=>set(el.value)}
 const axis=host.querySelector('[data-axis2]');if(axis)axis.onchange=()=>{useAxis2=axis.checked;render()};
 const vals=v=>v.split(',').map(x=>x.trim()===''?null:Number(x.trim()));
 const spec=()=>({index:sweepIndex,key:sweepKey,values:vals(sweepValues),holdout,axis2:useAxis2?{index:sweepIndex2,key:sweepKey2,values:vals(sweepValues2)}:null,trainSessions,testSessions,minSample});
 const sweep=host.querySelector('[data-sweep]');if(sweep)sweep.onclick=()=>request('sweep',{spec:spec()});
 const walk=host.querySelector('[data-walk]');if(walk)walk.onclick=()=>request('walk',{spec:spec()});
 for(const [attr,fn] of [['load',i=>{cfg=structuredClone(saved[i]);tab='builder'}],['copy',i=>{cfg=structuredClone(saved[i]);cfg.name+=' · copy';tab='builder'}],['delete',i=>saved.splice(i,1)]])host.querySelectorAll('[data-'+attr+']').forEach(b=>b.onclick=()=>change(()=>fn(Number(b.dataset[attr])),true));
 host.querySelectorAll('[data-export]').forEach(b=>b.onclick=()=>download(b.dataset.export));
 if(pending)host.querySelectorAll('input,select,button').forEach(el=>el.disabled=true);
 }
 function download(kind){if(!result)return;let content,mime;
 if(kind==='json'){content=JSON.stringify(result,null,2);mime='application/json'}else{const quote=x=>{let s=String(x??'');if(/^[=+\-@\t\r]/.test(s)&&!Number.isFinite(x))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};const rows=[['research','version','date','config','conditionChecks','availability','outcome','status','reference','anchor','time','RTH minutes','MFE','MAE','move','reason','source SHA']];for(const r of result.rows)r.outcomes.forEach((o,i)=>rows.push([result.config.name,result.version,r.date,JSON.stringify(result.config),JSON.stringify(r.checks),JSON.stringify(r.availability),result.summaries[i].id,o.status,o.reference,o.anchor,o.time,o.minutes,o.mfe,o.mae,o.move,o.reason,result.data?.sha]));content=rows.map(r=>r.map(quote).join(',')).join('\r\n');mime='text/csv;charset=utf-8'}
 const url=URL.createObjectURL(new Blob([content],{type:mime})),a=document.createElement('a');a.href=url;a.download='market-research.'+kind;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
 }
 return {receive,show,reset(){metadata=null;cfg=null;result=null;comparison=null;pending=null;seq++;savedLoaded=false;saved=[];if(dlg.open)dlg.close()}};
}
root.ResearchLabUI={setup};
})(window);
