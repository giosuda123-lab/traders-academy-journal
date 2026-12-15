/* UI for the same history worker; never downloads its own dataset. */
(function(root){
'use strict';
const KA=root.ResearchLabKA;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,n=2)=>Number.isFinite(v)?v.toFixed(n):'—',p=v=>fmt(v,1)+(Number.isFinite(v)?'%':'');
const num=v=>v===''?null:Number(v),opt=(v,l,sel)=>'<option value="'+esc(v)+'" '+(String(v)===String(sel)?'selected':'')+'>'+esc(l)+'</option>';
const btn=(label,attr='',gold=false)=>'<button type="button" '+attr+(gold?' class="gold"':'')+'>'+esc(label)+'</button>';
const dayName=n=>n===0?'დღეს (D0)':n===-1?'წინა დღე (D-1)':Math.abs(n)+' სავაჭრო დღით ადრე (D'+n+')';
const field=(label,html)=>'<label class="rl-field"><span>'+esc(label)+'</span>'+html+'</label>';
const choices=(label,values,value,attr)=>field(label,'<select '+attr+'>'+values.map(x=>Array.isArray(x)?opt(x[0],x[1],value):opt(x,x,value)).join('')+'</select>');
const input=(label,value,attr,type='number')=>field(label,'<input type="'+type+'" value="'+esc(value)+'" '+attr+'>');
const table=(headers,rows)=>'<div class="rl-table"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const stat=(l,v,sub='')=>'<div class="rl-stat"><small>'+esc(l)+'</small><strong>'+esc(v)+'</strong><small>'+esc(sub)+'</small></div>';
const time=b=>{const t=570+b*5;return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')};
function setup({worker,canOpen,getKey,openDay,openReplay}){
 const dlg=document.getElementById('researchLabDialog'),host=document.getElementById('researchLabContent'),trigger=document.getElementById('advancedResearch');
 let registry={},outcomes={},priceRefs=[],metadata=null,cfg=null,result=null,comparison=null,tab='builder',page=0,group='year',activeDay=0,seq=0,pending=null,expanded=new Set(),search='',selectedFilter='',savedLoaded=false,saved=[],error='',step=1,advanced=false,category='all';
 const fresh=()=>({name:'ახალი კვლევა',mode:'predictive',cutoff:18,from:'',to:'',rawGap:false,excludedDates:[],conditions:[],outcomes:[{id:'upFirst',reference:'cutoff',up:4,down:4,n:12,period:20,horizon:0,until:975,window:5,bar:1,price:1,tie:'first'}]});
 const storageKey=()=>getKey()+':advanced-research-v1';
 function save(){if(!cfg||!metadata)return;try{localStorage.setItem(storageKey(),JSON.stringify({active:cfg,saved}))}catch{}}
 function load(){if(savedLoaded)return;savedLoaded=true;cfg=fresh();try{const x=JSON.parse(localStorage.getItem(storageKey())||'null');if(x?.active&&Array.isArray(x.active.conditions)&&Array.isArray(x.active.outcomes))cfg=x.active;if(Array.isArray(x?.saved))saved=x.saved.slice(0,30)}catch{}}
 function invalidate(){result=null;comparison=null;error='';save()}
 function message(text,bad=false){error=bad?text:'';const node=host.querySelector('[data-message]');if(node){node.textContent=text;node.classList.toggle('rl-error',bad)}}
 function change(f,redraw=false){f();invalidate();if(redraw)render();else{const note=host.querySelector('[data-stale]');if(note)note.textContent='პარამეტრები განახლდა — გაუშვი კვლევა.';}}
 function defaults(id){const d=registry[id];return Object.fromEntries(d.params.map(x=>[x.key,x.value]))}
 function addCondition(id,offset=activeDay){if(!registry[id])return;if(cfg.conditions.length>=40){message('მაქსიმუმ 40 პირობა',true);return}change(()=>{cfg.conditions.push({id,offset,join:'AND',enabled:true,not:false,params:defaults(id)});expanded.add(cfg.conditions.length-1)},true)}
 function availability(c){const d=registry[c.id];if(!d)return '?';const kind=d.availability;let n=kind.fixed??c.params?.[kind.param]??d.params.find(x=>x.key===kind.param)?.value;if(kind.level){n=Math.max(Number(c.params.n)||0,['irHigh','irLow'].includes(c.params.level)?c.params.irBars:['timeHigh','timeLow'].includes(c.params.level)?Math.max(0,Math.ceil((c.params.end-570)/5)):0)}if(kind.time)n=Math.max(0,Math.ceil((c.params.end-570)/5));if(kind.openingBreakout)n=Math.max(c.params.n,c.params.irBars);return dayName(c.offset)+' · '+(n===0?'გახსნისას':n===81?'დღის დახურვისას':'ბარი '+(n??'?'))}
 function request(action,extra={}){
 if(pending)return;if(action!=='meta'&&gapNeeded()&&!cfg.rawGap){tab='builder';step=2;error='გეპის კვლევისთვის გაეცანი მონაცემების შეზღუდვას და ჩართე შესაბამისი პარამეტრი.';render();return}error='';const id=++seq;pending={id,action};render();
 worker.postMessage({advancedResearch:true,id,action,config:structuredClone(cfg),...extra});
 }
 function receive(data){if(!data.advancedResearch)return false;if(!pending||data.id!==pending.id)return true;const action=pending.action;pending=null;
 if(data.error){error=KA.error(data.error);render();return true}
 if(action==='meta'){metadata=data.meta;root.ResearchLabEnglish=Object.fromEntries(metadata.filters.map(d=>[d.id,d.label]));registry=Object.fromEntries(metadata.filters.map(d=>[d.id,KA.localize(d)]));outcomes=Object.fromEntries(Object.entries(metadata.outcomes).map(([id,l])=>[id,KA.outcomes[id]||l]));priceRefs=metadata.priceRefs.map(id=>[id,KA.refs[id]||id]);load();tab='builder'}
 else if(action==='run'){result=data.result;comparison=null;tab='statistics';page=0;save()}
 else{comparison={action,rows:data.result};tab='comparison'}
 render();if(action!=='meta')host.scrollTop=0;return true
 }
 function show(){if(!canOpen())return;dlg.showModal();if(!metadata){request('meta')}else render()}
 trigger.onclick=show;document.getElementById('researchLabClose').onclick=()=>dlg.close();
 function tabs(){
 const items=[['builder','კვლევის შექმნა'],['statistics','შედეგები'],['matches','შესაბამისი დღეები'],...(advanced?[['comparison','პარამეტრების შედარება']]:[]),['saved','შენახული კვლევები']];
 return '<div class="rl-tabs">'+items.map(([id,l])=>btn(l,'data-tab="'+id+'" aria-pressed="'+(tab===id)+'"')).join('')+'</div>'
 }
 function top(){return '<div class="rl-top"><div><div class="rl-kicker">MARKET RESEARCH LAB · ES</div><h2>ბაზრის კვლევა</h2><small>ნიუ-იორკი · 09:30–16:15 · 5-წუთიანი ბარები</small></div><div class="rl-actions">'+btn(advanced?'მარტივი რეჟიმი':'გაფართოებული რეჟიმი','data-advanced aria-pressed="'+advanced+'"')+'</div></div>'+tabs()+'<div data-message role="status" class="'+(error?'rl-error':'rl-notice')+'">'+esc(error||(pending?'ისტორიული მონაცემები მუშავდება…':''))+'</div>'}
 function important(d,x,c){
 const m=c.params?.mode,k=x.key;
 if(k==='episodes')return ['ir_touchHigh','ir_touchLow'].includes(d.id);
 if(d.id==='gap'){return k==='mode'||k==='n'&&['aboveN','belowN','same','opposite'].includes(m)||k==='tol'&&m==='none'}
 if(d.id==='openingCount')return ['n','mode','op','value'].includes(k);
 if(d.id==='dayType')return k==='mode'||['bullTrend','bearTrend'].includes(m)&&['body','location','eff'].includes(k)||['narrow','wide'].includes(m)&&['period','rangePct'].includes(k);
 if(d.id==='gapSize')return ['unit','sign','op','value'].includes(k)||k==='period'&&['ADR%','ATR×'].includes(c.params.unit);
 if(d.id==='openingRange')return ['n','unit','op','value'].includes(k)||k==='period'&&c.params.unit==='ADR%';
 if(d.id==='breakout')return ['level','n','direction','confirm','metric','op','value'].includes(k)||k==='irBars'&&['irHigh','irLow'].includes(c.params.level)||k==='days'&&['priorNHigh','priorNLow'].includes(c.params.level)||['start','end'].includes(k)&&['timeHigh','timeLow'].includes(c.params.level);
 return true
 }
 function condition(c,i){const d=registry[c.id];if(!d)return '<p>უცნობი ფილტრი '+esc(c.id)+'</p>';
 const param=x=>{const v=Object.hasOwn(c.params||{},x.key)?c.params[x.key]:x.value;
 if(['start','end'].includes(x.key)&&x.type==='number'&&Number(v)>=0){const hh=String(Math.floor(v/60)).padStart(2,'0'),mm=String(v%60).padStart(2,'0');return input(x.label,hh+':'+mm,'data-param="'+esc(x.key)+'" data-clock','time')}
 return x.type==='select'?choices(x.label,x.options,v,'data-param="'+esc(x.key)+'"'):input(x.label,v,'data-param="'+esc(x.key)+'" min="'+x.min+'" max="'+x.max+'" step="'+x.step+'"')};
 const main=d.params.filter(x=>important(d,x,c)),extra=d.params.filter(x=>!important(d,x,c));
 const values=main.map(param).join(''),additional=extra.length?'<details class="rl-extra"><summary>დამატებითი პარამეტრები</summary><div class="rl-grid">'+extra.map(param).join('')+'</div></details>':'';
 return '<div class="rl-condition" data-condition="'+i+'"><div class="rl-condition-head"><strong>'+esc(d.label)+'</strong><small>'+esc(availability(c))+'</small><div class="rl-actions">'+btn('წაშლა','data-remove')+'</div></div><p class="rl-muted">'+esc(d.description)+'</p><div class="rl-grid">'+values+'</div>'+additional+'<details class="rl-logic" '+(advanced?'open':'')+'><summary>დღის შეცვლა / პირობის ლოგიკა</summary><div class="rl-grid">'+choices('რომელ დღეზე?',Array.from({length:31},(_,j)=>[String(-j),dayName(-j)]),c.offset,'data-c="offset"')+
 (i?choices('კავშირი წინა პირობებთან',[['AND','და (ორივე)'],['OR','ან (ერთ-ერთი)']],c.join,'data-c="join"'):'')+'</div><div class="rl-actions"><label class="rl-check"><input type="checkbox" data-c="enabled" '+(c.enabled!==false?'checked':'')+'> აქტიური</label><label class="rl-check"><input type="checkbox" data-c="not" '+(c.not?'checked':'')+'> საპირისპირო (NOT)</label>'+btn('↑','data-up '+(!i?'disabled':''))+btn('↓','data-down '+(i===cfg.conditions.length-1?'disabled':''))+btn('დუბლირება','data-duplicate')+'</div></details></div>'
 }
  function outcome(o,i){const modes=Object.entries(outcomes),target=['upFirst','downFirst','targetUp','targetDown','closeUp','closeDown'].includes(o.id);
 return '<div class="rl-condition" data-outcome="'+i+'"><div class="rl-condition-head"><strong>საკვლევი შედეგი '+(i+1)+'</strong>'+btn('×','data-remove '+(cfg.outcomes.length===1?'disabled':''))+'</div><div class="rl-grid">'+choices('მოვლენა',modes,o.id,'data-o="id"')+
 choices('დაკვირვების პერიოდი',[['0','სესიის ბოლომდე'],['-1','შემდეგი სესიის ბოლომდე'],['-2','კონკრეტულ NY საათამდე'],...Array.from({length:81},(_,j)=>[String(j+1),'შემდეგი '+(j+1)+' ბარი'])],o.horizon,'data-o="horizon"')+
 (o.horizon===-2?input('დასრულების დრო (NY)',String(Math.floor(o.until/60)).padStart(2,'0')+':'+String(o.until%60).padStart(2,'0'),'data-o="until" data-clock','time'):'')+
 (target?choices('რომელი ფასიდან?',priceRefs,o.reference,'data-o="reference"'):'')+
 (['upFirst','downFirst','targetUp'].includes(o.id)?input('ზემოთ რამდენი პუნქტი?',o.up,'data-o="up" min=".01" step=".25"'):'')+
 (['upFirst','downFirst','targetDown'].includes(o.id)?input('ქვემოთ რამდენი პუნქტი?',o.down,'data-o="down" min=".01" step=".25"'):'')+
 (['irUp','irDown','irFailedUp','irFailedDown'].includes(o.id)||target&&['irHigh','irLow'].includes(o.reference)?input('საწყისი რეინჯის ბარები',o.n,'data-o="n" min="1" max="81" step="1"'):'')+
 (target&&o.reference.startsWith('bar')?input('არჩეული ბარის ნომერი',o.bar,'data-o="bar" min="1" max="81" step="1"'):'')+
 (target&&o.reference==='custom'?input('ფასი',o.price,'data-o="price" min=".01" step=".25"'):'')+
 (o.id==='emaTouch'?input('EMA პერიოდი',o.period,'data-o="period" min="1" max="200" step="1"'):'')+
 (['irFailedUp','irFailedDown'].includes(o.id)?input('დაბრუნების ვადა (ბარები)',o.window,'data-o="window" min="1" max="81" step="1"'):'')+
 (['highForms','lowForms'].includes(o.id)?choices('თანაბარი ექსტრემუმის შემთხვევაში',[['first','პირველი'],['last','ბოლო']],o.tie,'data-o="tie"'):'')+'</div></div>'
 }
 function cutoffNeeded(){
 let n=0;
 for(const c of cfg.conditions){if(c.enabled===false||c.offset!==0)continue;const d=registry[c.id];if(!d)continue;const k=d.availability,p=c.params;
 let v=k.fixed??p[k.param];if(k.level)v=Math.max(p.n,['irHigh','irLow'].includes(p.level)?p.irBars:['timeHigh','timeLow'].includes(p.level)?Math.max(0,Math.ceil((p.end-570)/5)):0);if(k.time)v=Math.max(0,Math.ceil((p.end-570)/5));if(k.openingBreakout)v=Math.max(p.n,p.irBars);if(Number.isFinite(v))n=Math.max(n,v)}
 for(const o of cfg.outcomes){if(['irUp','irDown','irFailedUp','irFailedDown'].includes(o.id)||['upFirst','downFirst','targetUp','targetDown','closeUp','closeDown'].includes(o.id)&&['irHigh','irLow'].includes(o.reference))n=Math.max(n,o.n);if(['upFirst','downFirst','targetUp','targetDown','closeUp','closeDown'].includes(o.id)&&o.reference.startsWith('bar'))n=Math.max(n,o.bar)}
 return n
 }
 function gapNeeded(){return cfg.conditions.some(c=>c.enabled!==false&&(c.id.startsWith('gap')||c.id==='adr'&&c.params.metric==='ATR'))||cfg.outcomes.some(o=>o.id==='gapFill')}
 function builder(){
 const offsets=[...new Set([-2,-1,0,activeDay,...cfg.conditions.map(x=>x.offset).filter(Number.isInteger)])].sort((a,b)=>a-b);
 const cats=[...new Set(Object.values(registry).map(d=>d.category))];
 const available=Object.values(registry).filter(d=>(category==='all'||d.category===category)&& (d.label+' '+d.category+' '+d.id+' '+d.englishLabel).toLowerCase().includes(search.toLowerCase()));
 if(!available.some(d=>d.id===selectedFilter))selectedFilter=available[0]?.id||'';
 const selected=registry[selectedFilter],need=cutoffNeeded();
 const conditions='<div class="rl-section"><h3>1. რა პირობები უნდა შესრულდეს?</h3><p class="rl-muted">მაგალითად: წინა დღე იყო Gap Up, დღეს კი Gap Down. ჯერ აირჩიე დღე, შემდეგ პირობა.</p><div class="rl-days">'+offsets.map(o=>'<button type="button" data-day="'+o+'" aria-pressed="'+(activeDay===o)+'"><strong>'+esc(dayName(o))+'</strong><small>'+cfg.conditions.filter(c=>c.offset===o&&c.enabled!==false).length+' პირობა</small></button>').join('')+btn('+ უფრო ძველი დღე','data-add-day')+'</div><div class="rl-grid">'+choices('კატეგორია',[['all','ყველა კატეგორია'],...cats],category,'data-category')+input('ფილტრის ძიება',search,'data-search','search')+choices('აირჩიე პირობა',available.map(d=>[d.id,d.label]),selectedFilter,'data-filter')+'</div><p class="rl-muted" data-filter-info>'+esc(selected?.description||'ამ ძიებით ფილტრი ვერ მოიძებნა.')+'</p><div class="rl-actions">'+btn('+ პირობის დამატება','data-add '+(!selectedFilter?'disabled':''),true)+choices('მზა სავაჭრო რეინჯი',[['','აირჩიე'],['strict','მკაცრი (90 / 10%)'],['standard','სტანდარტული (80 / 25%)'],['broad','ფართო (65 / 50%)']],'','data-preset')+'</div>'+
 (cfg.conditions.length?cfg.conditions.map(condition).join(''):'<p class="rl-empty">ჯერ პირობა არ დაგიმატებია. პირობების გარეშე კვლევა ყველა ხელმისაწვდომ დღეს მოიცავს.</p>')+
 (advanced?'<p class="rl-muted">AND/OR მუშავდება ზემოდან ქვემოთ, მარცხნიდან მარჯვნივ; უცნობი მონაცემი არ არის არც ჭეშმარიტი, არც მცდარი.</p>':'')+'<div class="rl-actions">'+btn('ამ დღის პირობების წაშლა','data-remove-day')+'</div></div>';
 const outcomesHTML='<div class="rl-section"><h3>2. რა გინდა გაიგო?</h3><p class="rl-muted">მაგალითად: პირველ 18 ბარს შემდეგ ფასი უფრო ადრე აიწევს 4 პუნქტით თუ დაეცემა 4 პუნქტით?</p>'+cfg.outcomes.map(outcome).join('')+btn('+ კიდევ ერთი შედეგი','data-add-outcome '+(cfg.outcomes.length>=5?'disabled':''))+'</div>';
 const setup='<div class="rl-section"><h3>როდის დაიწყოს შედეგის დათვლა?</h3><div class="rl-grid">'+choices('როდის დავიწყოთ?',Array.from({length:81},(_,i)=>[String(i),time(i)+' · '+(i===0?'ბაზრის გახსნა':i+' ბარის შემდეგ')]),cfg.cutoff,'data-root="cutoff"')+choices('კვლევის ტიპი',[['predictive','მომავლის კვლევა (Predictive)'],['descriptive','დღის აღწერა (Descriptive)']],cfg.mode,'data-root="mode"')+'</div><p class="rl-muted">შედეგის დაკვირვება იწყება '+esc(time(cfg.cutoff))+' NY-ზე. Predictive მხოლოდ ამ დროისთვის ცნობილ პირობებს იყენებს. Descriptive დასრულებული დღის მონაცემებსაც იყენებს და პროგნოზი არ არის.</p>'+
 (need>80&&cfg.mode==='predictive'?'<p class="rl-notice">დღევანდელი პირობა დღის დასრულებამდე არ არის ცნობილი. გადაიტანე წინა დღეზე ან აირჩიე აღწერითი რეჟიმი.</p>':need>cfg.cutoff&&cfg.mode==='predictive'?'<p class="rl-notice">შერჩეულ პირობებს მინიმუმ '+need+' დახურული ბარი სჭირდება. '+btn('დაწყება '+time(need),'data-fit-cutoff')+'</p>':'')+
 '<details '+(advanced?'open':'')+'><summary>კვლევის სახელი და ისტორიული პერიოდი</summary><div class="rl-grid">'+input('სახელი',cfg.name,'data-root="name" maxlength="120"','text')+input('საწყისი თარიღი (ცარიელი = ყველა)',cfg.from,'data-root="from"','date')+input('ბოლო თარიღი (ცარიელი = ყველა)',cfg.to,'data-root="to"','date')+'</div></details>'+
 (gapNeeded()||advanced?'<div class="rl-gap-note"><strong>გეპის მონაცემების შეზღუდვა</strong><p class="rl-muted">ისტორია არ შეიცავს კონტრაქტის ცვლილების (Rollover) თარიღებს. გეპი შეიძლება ხელოვნურ ფასის ნახტომსაც შეიცავდეს. კვლევა მხოლოდ დაუდასტურებელ continuous ES ფასებზეა.</p><label class="rl-check"><input type="checkbox" data-root="rawGap" '+(cfg.rawGap?'checked':'')+'> მესმის შეზღუდვა — გეპის კვლევის ჩართვა</label><details><summary>გამოსარიცხი თარიღები</summary>'+input('თარიღები YYYY-MM-DD, მძიმით',cfg.excludedDates.join(', '),'data-root="excludedDates"','text')+'</details></div>':'')+'</div>';
 const summary='<div class="rl-summary"><strong>კვლევის მოკლე აღწერა</strong><p>'+esc(cfg.conditions.filter(c=>c.enabled!==false).length+' აქტიური პირობა · '+cfg.outcomes.length+' შედეგი · '+time(cfg.cutoff)+' NY-დან')+'</p></div>';
 const examples='<details class="rl-section rl-examples"><summary>მზა კვლევები — დაიწყე მაგალითით</summary><p class="rl-muted">აირჩიე მაგალითი და შეცვალე მისი პარამეტრები.</p><div class="rl-actions">'+btn('გახსნის მცირე რეინჯი','data-example="range"')+btn('წინა დღე Bull იყო','data-example="bull"')+btn('Gap Up → Gap Down','data-example="gap"')+'</div></details>';
 const steps='<div class="rl-steps">'+[[1,'პირობები'],[2,'შედეგი და დრო']].map(([n,l])=>btn(n+'. '+l,'data-step="'+n+'" aria-pressed="'+(step===n)+'"')).join('')+'<span>3. სტატისტიკა</span></div>';
 return (advanced?'':steps)+(advanced||step===1?examples+conditions:'')+(advanced||step===2?outcomesHTML+setup+summary:'')+
 '<div class="rl-actions">'+(!advanced&&step===2?btn('← პირობები','data-step="1"'):'')+(!advanced&&step===1?btn('შემდეგი — რა გავიგო? →','data-step="2"',true):btn('კვლევის გაშვება','data-run '+(pending?'disabled':''),true))+btn('განულება','data-reset')+'<small data-stale></small></div>'
 }
  function statistics(){
 if(!result)return '<p class="rl-empty">ჯერ გაუშვი კვლევა. აქ გამოჩნდება რამდენი დღე დაემთხვა პირობებს და რამდენჯერ შესრულდა სასურველი შედეგი.</p>';
 const r=result;
 return '<div class="rl-section"><div class="rl-top"><h3>რა აჩვენა კვლევამ?</h3>'+btn('პირობების შეცვლა','data-tab="builder"')+'</div><div class="rl-stats">'+stat('გამოსაკვლევი დღეები',r.eligible,'ყველა საჭირო მონაცემი ხელმისაწვდომია')+stat('პირობების შესაბამისი დღეები',r.matched)+stat('დამთხვევის სიხშირე',p(r.frequency))+'</div><p class="rl-muted">შემოწმდა '+r.total+' სესია. არასრული: '+r.incomplete+'; უცნობი პირობა: '+r.unknown+'; გამორიცხული: '+r.excluded+'.</p></div>'+
 '<p class="rl-notice">'+esc(r.config.mode==='descriptive'?'აღწერითი კვლევა — პროგნოზი არ არის.':'მომავლის კვლევა · დაწყება '+time(r.config.cutoff)+' NY')+'</p>'+
 r.summaries.map(s=>'<div class="rl-section"><h3>'+esc(outcomes[s.id])+'</h3><div class="rl-result-main"><div><small>ისტორიული შესრულების სიხშირე</small><strong>'+p(s.prob)+'</strong><small>'+s.success+' წარმატებული / '+s.n+' განსაზღვრული შედეგი</small></div><div><small>პირობების გარეშე (Baseline)</small><strong>'+p(s.baseline)+'</strong><small>'+s.baselineN+' განსაზღვრული შედეგი</small></div></div><div class="rl-prob"><span style="width:'+Math.max(0,Math.min(100,s.prob||0))+'%"></span></div><div class="rl-stats">'+stat('შესრულდა',s.success)+stat('არ შესრულდა',s.failure)+stat('გაურკვეველი თანმიმდევრობა',s.ambiguous)+stat('არც ერთი სამიზნე',s.unresolved)+stat('არასაკმარისი მონაცემი',s.missing)+'</div><p class="rl-muted">სიხშირე = შესრულებული ÷ (შესრულებული + არ შესრულებული). გაურკვეველი, მოუგვარებელი და არასაკმარისი შემთხვევები ამ პროცენტში არ შედის.</p>'+
 (s.n<30?'<p class="rl-notice">30-ზე ნაკლები განსაზღვრული შედეგი — მცირე ნიმუშია.</p>':'')+
 '<details '+(advanced?'open':'')+'><summary>დეტალური სტატისტიკა და განმარტებები</summary><div class="rl-stats">'+stat('სხვაობა საბაზისოსთან',fmt(s.difference,1)+' პპ','პროცენტული პუნქტები')+stat('შედარებითი ზრდა (Lift)',fmt(s.lift)+'×','კვლევის სიხშირე / საბაზისო სიხშირე')+stat('95% ნდობის ინტერვალი',s.ci?p(s.ci[0])+' – '+p(s.ci[1]):'—','Wilson-ის შეფასება')+stat('საშუალო / მედიანური მოძრაობა',fmt(s.avg)+' / '+fmt(s.median)+' პუნქტი')+stat('სტანდარტული გადახრა',fmt(s.sd)+' პუნქტი','მოძრაობის გაფანტვა')+stat('საშუალო MFE / MAE',fmt(s.mfe)+' / '+fmt(s.mae)+' პუნქტი','სასარგებლო / საწინააღმდეგო გადაცდენა')+stat('შესრულებამდე საშუალო დრო',fmt(s.time,1)+' RTH წუთი')+'</div><div class="rl-grid">'+s.percentiles.map((v,j)=>stat(['10%','25%','50% (მედიანა)','75%','90%'][j],fmt(v)+' პუნქტი')).join('')+'</div><p class="rl-muted">MFE და MAE ზომავს მთელ არჩეულ პერიოდს კვლევის დაწყების ფასიდან, არა გარიგების დახურვამდე. ნდობის ინტერვალი არ ითვალისწინებს სესიების დამოკიდებულებასა და მრავალჯერად ტესტირებას.</p></details></div>').join('')+
 '<details class="rl-section" '+(advanced?'open':'')+'><summary>შედეგების დაყოფა პერიოდებად</summary><div class="rl-top">'+choices('დაჯგუფება',[['year','წელი'],['month','თვე'],['weekday','კვირის დღე'],['gap','გეპის ზომა (2/10 პუნქტი)'],['volatility','რეინჯი / ADR (75/125%)'],['opening','გახსნის რეინჯი / ADR (35/65%)']],group,'data-group')+'</div>'+table(['ჯგუფი','დღეები',...r.summaries.map(s=>outcomes[s.id])],(r.groups[group]||[]).map(g=>[esc(({Sun:'კვირა',Mon:'ორშაბათი',Tue:'სამშაბათი',Wed:'ოთხშაბათი',Thu:'ხუთშაბათი',Fri:'პარასკევი',Sat:'შაბათი',Low:'დაბალი',Normal:'საშუალო',High:'მაღალი',Unavailable:'უცნობი'})[g.label]||g.label),g.n,...g.stats.map(s=>p(s.prob)+' · n='+s.n)]))+'</details><div class="rl-actions">'+btn('შესაბამისი დღეების ნახვა','data-tab="matches"',true)+btn('კვლევის შენახვა','data-save')+btn('CSV ექსპორტი','data-export="csv"')+btn('JSON ექსპორტი','data-export="json"')+'</div>'
 }
  function matches(){if(!result)return '<p class="rl-empty">ჯერ გაუშვი კვლევა.</p>';const a=result.rows,rows=a.slice(page*25,page*25+25);return '<div class="rl-top"><h3>'+a.length+' შესაბამისი სესია</h3>'+btn('ყველა შედეგის ექსპორტი','data-export="csv"')+'</div>'+table(['თარიღი (NY)',...result.summaries.map(s=>outcomes[s.id]),'გრაფიკი'],rows.map(r=>[esc(r.date),...r.outcomes.map(o=>esc(KA.status(o.status))+(o.time?'<small>'+esc(o.time)+'</small>':'')+(o.reason?'<small>'+esc(o.reason)+'</small>':'')),btn('სრული გრაფიკი','data-chart="'+r.date+'"')+' '+btn('Replay დაწყება','data-replay="'+r.date+'"')]))+'<div class="rl-actions">'+btn('← წინა','data-page="-1" '+(page===0?'disabled':''))+'<span>'+(page+1)+' / '+Math.max(1,Math.ceil(a.length/25))+'</span>'+btn('შემდეგი →','data-page="1" '+((page+1)*25>=a.length?'disabled':''))+'</div><p class="rl-muted">სრული გრაფიკი აჩვენებს დასრულებულ დღეს. Replay იწყება კვლევის დაწყების მომენტში (გახსნის შემთხვევაში პირველი 1-წუთიანი ბარის დახურვაზე).</p>'}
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
 resultHTML='<div class="rl-section"><h3>Walk-forward — დამოუკიდებელი შემოწმება</h3><div class="rl-stats">'+stat('განსაზღვრული შედეგები',st.n)+stat('დამოუკიდებელი პერიოდის სიხშირე',p(st.prob))+stat('95% ნდობის ინტერვალი',st.ci?p(st.ci[0])+' – '+p(st.ci[1]):'—')+stat('შესრულდა / არ შესრულდა',st.success+' / '+st.failure)+stat('მოუგვარებელი / გაურკვეველი',st.unresolved+' / '+st.ambiguous)+'</div>'+table(['სასწავლო პერიოდი','შემოწმების პერიოდი','არჩეული მნიშვნელობები','სიხშირე სასწავლო პერიოდში','სიხშირე შემოწმებისას'],a.folds.map(x=>[esc(x.trainFrom+' – '+x.trainTo),esc(x.testFrom+' – '+x.testTo),x.selected?esc(x.value+(x.value2!==null?' / '+x.value2:'')):esc(x.reason),x.train?p(x.train.prob)+' · n='+x.train.n:'—',x.test?p(x.test.prob)+' · n='+x.test.n:'—']))+'<p class="rl-muted">'+esc(a.selection)+'. თითოეული fold მხოლოდ training მონაცემზე ირჩევს პარამეტრს; ეს არ არის გარანტირებული მომავალი შედეგი.</p></div>';
 }else if(comparison){
 const a=comparison.rows,sw=comparison.action==='sweep',two=sw&&a.some(x=>x.value2!==null);
 const headers=sw?['მნიშვნელობა'+(two?' / Y':''),'გამოსაკვლევი','შესაბამისი','განსაზღვრული n','სიხშირე','95% ინტერვალი','Lift','საშ. პუნქტი','სასწავლო','შემოწმება']:['პირობები','გამოსაკვლევი','შესაბამისი','განსაზღვრული n','სიხშირე','95% ინტერვალი','Lift','საშ. პუნქტი'];
 resultHTML=table(headers,a.map(x=>{const s=x.summaries[0],ok=s.n>=minSample,cell=ok?p(s.prob):'n='+s.n+' (მცირე ნიმუში)';return [esc(sw?x.value+(two?' / '+x.value2:''):x.label==='All enabled'?'ყველა აქტიური პირობა':x.label.replace('Without ','გამორთულია: ')),x.eligible,x.matched,s.n,cell,s.ci?p(s.ci[0])+' – '+p(s.ci[1]):'—',fmt(s.lift),fmt(s.avg),...(sw?[x.train?p(x.train.summaries[0].prob)+' · n='+x.train.summaries[0].n:'—',x.test?p(x.test.summaries[0].prob)+' · n='+x.test.summaries[0].n:'—']:[])]}));
 if(two){const xs=[...new Set(a.map(x=>x.value))],ys=[...new Set(a.map(x=>x.value2))],grid=new Map(a.map(x=>[x.value+'|'+x.value2,x.summaries[0]]));
 resultHTML='<h3>Heatmap · X / Y</h3>'+table(['X \\ Y',...ys],xs.map(x=>[esc(x),...ys.map(y=>{const s=grid.get(x+'|'+y),valid=s&&s.n>=minSample&&Number.isFinite(s.prob);return '<div class="rl-heat" style="background:rgba(198,155,67,'+(valid?.08+.5*s.prob/100:0)+')">'+(valid?p(s.prob):'—')+'<small>n = '+(s?.n??0)+'</small></div>'})]))+resultHTML;}
 resultHTML+='<p class="rl-muted">პირველი Outcome. Impact იყენებს საერთო eligible cohort-ს. Sweep-ის ნიმუშები შეიძლება შეიცვალოს მონაცემთა ხელმისაწვდომობით. არ არის დადასტურებული Edge.</p>';
 }
 return '<div class="rl-section"><h3>ფილტრების გავლენა</h3><p class="rl-muted">შედარება ყველა ფილტრსა და თითოეულის დროებით გამორთვას შორის.</p>'+btn('გავლენის გამოთვლა','data-impact '+(pending?'disabled':''),true)+'</div><div class="rl-section"><h3>პარამეტრების ავტომატური შედარება</h3><p class="rl-notice">ბევრი პარამეტრის ტესტირებისას საუკეთესო შედეგი შესაძლოა შემთხვევითი იყოს. დამოუკიდებელი შემოწმების პერიოდი არ გამოიყენო საუკეთესო პარამეტრის არჩევისთვის.</p><div class="rl-grid">'+choices('პირობა X',list,sweepIndex,'data-sweep-index')+choices('პარამეტრი X',keys,sweepKey,'data-sweep-key')+input('X მნიშვნელობები (მძიმით)',sweepValues,'data-sweep-values','text')+input('დამოუკიდებელი პერიოდის დასაწყისი',holdout,'data-holdout','date')+input('განსაზღვრული შედეგების მინიმუმი',minSample,'data-min-sample min="1" max="1000" step="1"')+'</div><label class="rl-check"><input type="checkbox" data-axis2 '+(useAxis2?'checked':'')+'> მეორე პარამეტრი / Heatmap</label>'+
 (useAxis2?'<div class="rl-grid">'+choices('პირობა Y',list,sweepIndex2,'data-sweep-index2')+choices('პარამეტრი Y',keys2,sweepKey2,'data-sweep-key2')+input('Y მნიშვნელობები (მძიმით)',sweepValues2,'data-sweep-values2','text')+'</div>':'')+
 '<p class="rl-muted">მაქს. 30 მნიშვნელობა თითო ღერძზე, 100 კომბინაცია მთლიანად.</p>'+btn('პარამეტრების შედარება','data-sweep '+(!keys.length||pending?'disabled':''),true)+'</div><div class="rl-section"><h3>თანმიმდევრული შემოწმება (Walk-forward)</h3><div class="rl-grid">'+input('სასწავლო დღეების რაოდენობა',trainSessions,'data-train min="30" max="1000" step="1"')+input('შემოწმების დღეების რაოდენობა',testSessions,'data-test min="5" max="250" step="1"')+'</div><p class="rl-muted">პირველი საკვლევი შედეგის სიხშირის მიხედვით ირჩევს პარამეტრს მხოლოდ წინა სასწავლო პერიოდში. შემდეგ დამოუკიდებელი სესიები მოწმდება.</p>'+btn('თანმიმდევრული შემოწმება','data-walk '+(!keys.length||pending?'disabled':''),true)+'</div>'+resultHTML
 }
 function savedPage(){return '<div class="rl-top"><h3>შენახული კვლევები</h3>'+btn('მიმდინარეს შენახვა','data-save',true)+'</div>'+ (saved.length?saved.map((x,i)=>'<div class="rl-condition"><strong>'+esc(x.name)+'</strong><small>'+esc(x.conditions.length+' პირობა · '+x.outcomes.length+' შედეგი')+'</small><div class="rl-actions">'+btn('გახსნა','data-load="'+i+'"')+btn('დუბლირება','data-copy="'+i+'"')+btn('წაშლა','data-delete="'+i+'"')+'</div></div>').join(''):'<p class="rl-empty">შენახული კვლევა ჯერ არ არის.</p>')+'<p class="rl-muted">კვლევები ინახება მხოლოდ მიმდინარე ბრაუზერში, მომხმარებლის ანგარიშის მიხედვით.</p>'}
 function render(){
 if(!metadata){host.innerHTML='<p class="rl-empty">'+esc(error||'იტვირთება ფილტრების კატალოგი…')+'</p>';return}
 host.innerHTML=top()+({builder,statistics,matches,comparison:comparisons,saved:savedPage}[tab]||builder)();
 host.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;render();host.scrollTop=0});
 const adv=host.querySelector('[data-advanced]');if(adv)adv.onclick=()=>{advanced=!advanced;if(!advanced&&tab==='comparison')tab='builder';render()};
 host.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>{step=Number(b.dataset.step);render();host.scrollTop=0});
 host.querySelectorAll('[data-example]').forEach(b=>b.onclick=()=>{if(cfg.conditions.length&&!confirm('მიმდინარე პირობები ჩანაცვლდეს მაგალითით?'))return;change(()=>{const old=cfg;cfg=fresh();cfg.from=old.from;cfg.to=old.to;cfg.rawGap=old.rawGap;cfg.excludedDates=old.excludedDates;const make=(id,offset,params)=>({id,offset,join:'AND',enabled:true,not:false,params:{...defaults(id),...params}});if(b.dataset.example==='range'){cfg.name='გახსნის მცირე რეინჯი';cfg.cutoff=18;cfg.conditions=[make('openingRange',0,{n:18,period:8,unit:'ADR%',op:'lte',value:51})]}else if(b.dataset.example==='bull'){cfg.name='წინა დღე Bull იყო';cfg.cutoff=0;cfg.conditions=[make('dayType',-1,{mode:'bull'})];cfg.outcomes[0].id='bullClose'}else{cfg.name='Gap Up → Gap Down';cfg.cutoff=0;cfg.conditions=[make('gap',-1,{mode:'up'}),make('gap',0,{mode:'down'})];cfg.outcomes[0].id='gapFill'}activeDay=0;step=1},true)});
 const cat=host.querySelector('[data-category]');if(cat)cat.onchange=()=>{category=cat.value;render()};
 const fit=host.querySelector('[data-fit-cutoff]');if(fit)fit.onclick=()=>change(()=>{cfg.cutoff=cutoffNeeded()},true);
 host.querySelectorAll('[data-run]').forEach(b=>b.onclick=()=>request('run'));
 host.querySelectorAll('[data-save]').forEach(b=>b.onclick=()=>{const name=cfg.name.trim();if(!name){message('მიუთითე კვლევის სახელი',true);return}const i=saved.findIndex(x=>x.name===name);if(i>=0)saved[i]=structuredClone(cfg);else if(saved.length<30)saved.push(structuredClone(cfg));else{message('მაქსიმუმ 30 შენახული კვლევა',true);return}save();message('კვლევა შენახულია.')});
 host.querySelectorAll('[data-root]').forEach(el=>{const update=()=>change(()=>{const k=el.dataset.root;cfg[k]=k==='cutoff'?num(el.value):k==='rawGap'?el.checked:k==='excludedDates'?el.value.split(',').map(x=>x.trim()).filter(Boolean):el.value},el.tagName==='SELECT'||el.type==='checkbox');if(el.tagName==='SELECT'||el.type==='checkbox')el.onchange=update;else el.oninput=update});
 host.querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>{activeDay=Number(b.dataset.day);render()});
 const day=host.querySelector('[data-add-day]');if(day)day.onclick=()=>{activeDay=Math.max(-30,Math.min(0,activeDay,...cfg.conditions.map(c=>c.offset))-1);render()};
 const rm=host.querySelector('[data-remove-day]');if(rm)rm.onclick=()=>change(()=>{cfg.conditions=cfg.conditions.filter(c=>c.offset!==activeDay);activeDay=0;expanded.clear()},true);
 const q=host.querySelector('[data-search]');if(q)q.oninput=()=>{search=q.value;const pos=q.selectionStart;render();const el=host.querySelector('[data-search]');el.focus();el.setSelectionRange(pos,pos)};
 const sel=host.querySelector('[data-filter]');if(sel)sel.onchange=()=>{selectedFilter=sel.value;const info=host.querySelector('[data-filter-info]');if(info)info.textContent=registry[selectedFilter]?.description||''};
 const add=host.querySelector('[data-add]');if(add)add.onclick=()=>addCondition(selectedFilter);
 const preset=host.querySelector('[data-preset]');if(preset)preset.onchange=()=>{if(!preset.value)return;if(cfg.conditions.length+4>40){message('მაქსიმუმ 40 პირობა',true);return}const p={strict:[90,10,true],standard:[80,25,false],broad:[65,50,false]}[preset.value];change(()=>{for(const [id,op,value] of [['ir_close','gte',p[0]],['ir_upper','lte',p[1]],['ir_lower','lte',p[1]],...(p[2]?[['ir_endInside','eq',1]]:[])])cfg.conditions.push({id,offset:activeDay,join:'AND',not:false,enabled:true,params:{n:12,episodes:'episode',op,value}})},true)};
 host.querySelectorAll('[data-condition]').forEach(box=>{const i=Number(box.dataset.condition),c=cfg.conditions[i];
 box.querySelectorAll('[data-c]').forEach(el=>el.onchange=()=>change(()=>{const k=el.dataset.c;c[k]=el.type==='checkbox'?el.checked:k==='offset'?num(el.value):el.value},true));
 box.querySelectorAll('[data-param]').forEach(el=>{const update=()=>change(()=>{c.params[el.dataset.param]=el.hasAttribute('data-clock')?(el.value?Number(el.value.slice(0,2))*60+Number(el.value.slice(3,5)):null):el.type==='number'?num(el.value):el.value},el.tagName==='SELECT');if(el.tagName==='SELECT')el.onchange=update;else el.oninput=update});
 box.querySelector('[data-remove]').onclick=()=>change(()=>{cfg.conditions.splice(i,1);expanded.clear()},true);
 box.querySelector('[data-duplicate]').onclick=()=>{if(cfg.conditions.length<40)change(()=>cfg.conditions.splice(i+1,0,structuredClone(c)),true)};
 for(const [k,delta] of [['up',-1],['down',1]])box.querySelector('[data-'+k+']').onclick=()=>change(()=>{const j=i+delta;if(j>=0&&j<cfg.conditions.length){[cfg.conditions[i],cfg.conditions[j]]=[cfg.conditions[j],cfg.conditions[i]];expanded.clear()}},true)
 });
 const ao=host.querySelector('[data-add-outcome]');if(ao)ao.onclick=()=>change(()=>cfg.outcomes.push(structuredClone(fresh().outcomes[0])),true);
 host.querySelectorAll('[data-outcome]').forEach(box=>{const i=Number(box.dataset.outcome),o=cfg.outcomes[i];box.querySelectorAll('[data-o]').forEach(el=>{const update=()=>change(()=>{const k=el.dataset.o;o[k]=el.hasAttribute('data-clock')?(el.value?Number(el.value.slice(0,2))*60+Number(el.value.slice(3,5)):null):['id','reference','tie'].includes(k)?el.value:num(el.value);if(['bullClose','bearClose'].includes(o.id))o.horizon=0},el.tagName==='SELECT');if(el.tagName==='SELECT')el.onchange=update;else el.oninput=update});box.querySelector('[data-remove]').onclick=()=>change(()=>{if(cfg.outcomes.length>1)cfg.outcomes.splice(i,1)},true)});
 const reset=host.querySelector('[data-reset]');if(reset)reset.onclick=()=>change(()=>{cfg=fresh();activeDay=0;step=1;expanded.clear()},true);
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
 for(const [attr,fn] of [['load',i=>{cfg=structuredClone(saved[i]);tab='builder'}],['copy',i=>{cfg=structuredClone(saved[i]);cfg.name+=' · ასლი';tab='builder'}],['delete',i=>saved.splice(i,1)]])host.querySelectorAll('[data-'+attr+']').forEach(b=>b.onclick=()=>change(()=>fn(Number(b.dataset[attr])),true));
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
