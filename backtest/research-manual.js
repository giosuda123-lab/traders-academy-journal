/* Manual research: only filter dates and open charts. No automatic outcomes. */
(function(root){
'use strict';
const KA=root.ResearchLabKA;
const E=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const day=n=>n===0?'საკვლევი დღე':n===-1?'წინა სავაჭრო დღე':Math.abs(n)+' სავაჭრო დღით ადრე';
const option=(v,l,s)=>'<option value="'+E(v)+'" '+(String(v)===String(s)?'selected':'')+'>'+E(l)+'</option>';
const select=(items,v,attr)=>'<select '+attr+'>'+items.map(([k,l])=>option(k,l,v)).join('')+'</select>';
const field=(l,h)=>'<label class="rl-field"><span>'+E(l)+'</span>'+h+'</label>';
const btn=(l,a='',gold=false)=>'<button type="button" '+a+(gold?' class="gold"':'')+'>'+E(l)+'</button>';
const fresh=()=>({from:'',to:'',rawGap:false,excludedDates:[],conditions:[]});
function setup({worker,canOpen,getKey,openDay,clearDays}){
 const dlg=document.getElementById('researchLabDialog'),host=document.getElementById('researchLabContent');
 let registry=null,cfg=fresh(),seq=0,pending=null,error='',last=null,loaded=false;
 const key=()=>getKey()+':manual-research-v1';
 function defaults(id){return Object.fromEntries(registry[id].params.map(x=>[x.key,x.value]))}
 function save(){try{localStorage.setItem(key(),JSON.stringify(cfg))}catch{}}
 function load(){if(loaded)return;loaded=true;try{const x=JSON.parse(localStorage.getItem(key())||'null');if(x&&Array.isArray(x.conditions))cfg={...fresh(),...x,conditions:x.conditions.filter(c=>Object.hasOwn(registry,c.id)).slice(0,40)}}catch{}}
 function gapNeeded(){return cfg.conditions.some(c=>c.id.startsWith('gap')||c.id==='adr'&&c.params.metric==='ATR')}
 function change(fn,redraw=true){fn();last=null;error='';save();if(redraw)render();else{const s=host.querySelector('[data-message]');if(s)s.textContent='';host.querySelector('[data-last]')?.remove()}}
 function request(action){if(pending)return;if(action==='find'&&gapNeeded()&&!cfg.rawGap){error='გეპის კვლევისთვის მონიშნე მონაცემთა შეზღუდვის დადასტურება.';render();return}pending={id:++seq,action};error='';render();worker.postMessage({advancedResearch:true,id:pending.id,action,config:structuredClone(cfg)})}
 function receive(data){if(!data.advancedResearch)return false;if(!pending||data.id!==pending.id)return true;const action=pending.action;pending=null;if(data.error){error=KA.error(data.error);render();return true}
 if(action==='meta'){registry=Object.fromEntries(data.meta.filters.map(d=>[d.id,KA.localize(d)]));load();render()}
 else{last=data.result;render();if(last.rows.length&&dlg.open){const date=last.rows[0].date;dlg.close();openDay(date,last.rows)}}return true}
 function show(){if(!canOpen())return;if(!dlg.open)dlg.showModal();if(!registry)request('meta');else render()}
 document.getElementById('advancedResearch').onclick=show;document.getElementById('researchLabClose').onclick=()=>dlg.close();
 function catalog(v){const categories=[...new Set(Object.values(registry).map(d=>d.category))];return '<select data-filter>'+categories.map(cat=>'<optgroup label="'+E(cat)+'">'+Object.values(registry).filter(d=>d.category===cat).map(d=>option(d.id,d.label,v)).join('')+'</optgroup>').join('')+'</select>'}
 function important(d,x,c){
 const p=c.params,k=x.key;
 if(d.id==='gap')return k==='mode'||k==='n'&&['aboveN','belowN','same','opposite'].includes(p.mode)||k==='tol'&&p.mode==='none';
 if(d.id==='dayType')return k==='mode'||['bullTrend','bearTrend'].includes(p.mode)&&['body','location','eff'].includes(k)||['narrow','wide'].includes(p.mode)&&['period','rangePct'].includes(k);
 if(d.id==='openingCount')return ['n','mode','op','value'].includes(k)||['strongBull','strongBear'].includes(p.mode)&&['body','location','upper','lower','minSize'].includes(k)||p.mode==='doji'&&k==='doji'||['closeNearHigh','closeNearLow'].includes(p.mode)&&k==='location';
 if(d.id==='gapSize')return k!=='period'||['ADR%','ATR×'].includes(p.unit);
 if(d.id==='openingRange')return k!=='period'||p.unit==='ADR%';
 if(k==='episodes')return ['ir_touchHigh','ir_touchLow'].includes(d.id);
 if(d.id==='breakout')return !['irBars','days','start','end'].includes(k)||k==='irBars'&&['irHigh','irLow'].includes(p.level)||k==='days'&&['priorNHigh','priorNLow'].includes(p.level)||['start','end'].includes(k)&&['timeHigh','timeLow'].includes(p.level);
 return true;
 }
 function param(d,x,c){const v=Object.hasOwn(c.params,x.key)?c.params[x.key]:x.value,attr='data-param="'+E(x.key)+'"';
 if(x.type==='select')return field(x.label,select(x.options,v,attr));
 if(['start','end'].includes(x.key)&&v>=0)return field(x.label,'<input type="time" '+attr+' data-clock value="'+String(Math.floor(v/60)).padStart(2,'0')+':'+String(v%60).padStart(2,'0')+'">');
 return field(x.label,'<input type="number" '+attr+' value="'+E(v)+'" min="'+x.min+'" max="'+x.max+'" step="'+x.step+'">')}
 function card(c,i){const d=registry[c.id],main=d.params.filter(x=>important(d,x,c)),extra=d.params.filter(x=>!important(d,x,c));
 return (i?'<div class="mr-join">'+select([['AND','და'],['OR','ან']],c.join,'data-join="'+i+'" aria-label="პირობების კავშირი"')+'</div>':'')+
 '<div class="rl-condition" data-condition="'+i+'"><div class="rl-condition-head"><strong>პირობა '+(i+1)+'</strong>'+btn('წაშლა','data-remove')+'</div><div class="rl-grid">'+field('რომელ დღეზე?',select(Array.from({length:31},(_,j)=>[String(-j),day(-j)]),c.offset,'data-day'))+field('რას ვეძებთ?',catalog(c.id))+'</div><p class="rl-muted">'+E(d.description)+'</p><div class="rl-grid">'+main.map(x=>param(d,x,c)).join('')+'</div>'+
 (extra.length?'<details><summary>სხვა პარამეტრები</summary><div class="rl-grid">'+extra.map(x=>param(d,x,c)).join('')+'</div></details>':'')+
 '<details><summary>პირობის საპირისპირო / დუბლირება</summary><div class="rl-actions"><label class="rl-check"><input type="checkbox" data-not '+(c.not?'checked':'')+'> საპირისპირო პირობა (NOT)</label>'+btn('დუბლირება','data-copy')+'</div></details></div>';
 }
 function render(){if(!registry){host.innerHTML='<p class="rl-empty">'+E(error||'იტვირთება…')+'</p>';return}
 host.innerHTML='<div class="rl-top"><div><div class="rl-kicker">ES · RTH 09:30–16:15 NY · 5 წუთი</div><h2>რომელი დღეების მოძებნა გინდა?</h2><p class="rl-muted">აირჩიე პირობები. შესაბამის დღეებს გრაფიკზე გახსნი და კვლევას თავად ჩაატარებ.</p></div></div>'+
 '<div data-message role="status" class="'+(error?'rl-error':'rl-notice')+'">'+E(error||(pending?'დღეები იძებნება…':''))+'</div>'+
 (cfg.conditions.length?cfg.conditions.map(card).join(''):'<p class="rl-empty">პირობები ჯერ არ არის. დაამატე ფილტრი ან ნახე ყველა სრული დღე.</p>')+
 '<div class="rl-actions">'+btn('+ პირობის დამატება','data-add')+btn('+ სავაჭრო რეინჯის დღე','data-range')+'</div>'+
 '<details class="rl-section"><summary>თარიღის დიაპაზონი</summary><div class="rl-grid">'+field('საწყისი თარიღი','<input type="date" data-date="from" value="'+E(cfg.from)+'">')+field('ბოლო თარიღი','<input type="date" data-date="to" value="'+E(cfg.to)+'">')+'</div></details>'+
 (gapNeeded()?'<div class="rl-gap-note"><strong>გეპის მონაცემების შეზღუდვა</strong><p class="rl-muted">ES-ის ისტორია არ შეიცავს კონტრაქტის გადაბმის თარიღებს. გეპში შესაძლოა ხელოვნური ფასის ნახტომიც შედიოდეს.</p><label class="rl-check"><input type="checkbox" data-gap '+(cfg.rawGap?'checked':'')+'> მესმის და მსურს ამ მონაცემებით კვლევა</label><details><summary>გამოსარიცხი თარიღები</summary>'+field('YYYY-MM-DD, მძიმით','<input data-excluded value="'+E(cfg.excludedDates.join(', '))+'">')+'</details></div>':'')+
 '<p class="rl-muted">ფილტრები დასრულებულ დღეებს ამოწმებს. „და“ / „ან“ მუშავდება ზემოდან ქვემოთ. არასრული დღეები გამოირიცხება.</p>'+
 '<div class="mr-footer">'+btn('შესაბამისი დღეების მოძებნა','data-run',true)+btn('ყველა დღე / ფილტრების მოხსნა','data-clear')+'</div>'+
 (last?'<div class="rl-section" data-last><strong>ნაპოვნია '+last.matched+' დღე / '+last.total+' შემოწმებული</strong><p class="rl-muted">არასრული: '+last.incomplete+' · არასაკმარისი მონაცემი: '+last.unknown+' · გამორიცხული: '+last.excluded+'</p>'+(last.matched?btn('გრაფიკზე დაბრუნება','data-open',true):'<p>პირობებს არცერთი დღე არ დაემთხვა. შეცვალე ფილტრები.</p>')+'</div>':'');
 const q=s=>host.querySelector(s);
 const add=id=>{if(cfg.conditions.length>=40)return;change(()=>cfg.conditions.push({id,offset:0,join:'AND',not:false,enabled:true,params:defaults(id)}))};
 q('[data-add]').onclick=()=>add('dayType');q('[data-range]').onclick=()=>add('manualTradingRange');
 q('[data-run]').onclick=()=>request('find');
 q('[data-clear]').onclick=()=>{cfg=fresh();save();last=null;dlg.close();clearDays?.()};
 q('[data-open]')?.addEventListener('click',()=>{if(!last?.rows.length)return;dlg.close();openDay(last.rows[0].date,last.rows)});
 host.querySelectorAll('[data-date]').forEach(el=>el.oninput=()=>change(()=>cfg[el.dataset.date]=el.value,false));
 const g=q('[data-gap]');if(g)g.onchange=()=>change(()=>cfg.rawGap=g.checked);
 const ex=q('[data-excluded]');if(ex)ex.oninput=()=>change(()=>cfg.excludedDates=ex.value.split(',').map(x=>x.trim()).filter(Boolean),false);
 host.querySelectorAll('[data-join]').forEach(el=>el.onchange=()=>change(()=>cfg.conditions[+el.dataset.join].join=el.value,false));
 host.querySelectorAll('[data-condition]').forEach(box=>{const i=+box.dataset.condition,c=cfg.conditions[i];
 box.querySelector('[data-day]').onchange=e=>change(()=>c.offset=Number(e.target.value),false);
 box.querySelector('[data-filter]').onchange=e=>change(()=>{c.id=e.target.value;c.params=defaults(c.id)});
 box.querySelector('[data-remove]').onclick=()=>change(()=>cfg.conditions.splice(i,1));
 box.querySelector('[data-copy]').onclick=()=>{if(cfg.conditions.length<40)change(()=>cfg.conditions.splice(i+1,0,structuredClone(c)))};
 box.querySelector('[data-not]').onchange=e=>change(()=>c.not=e.target.checked,false);
 box.querySelectorAll('[data-param]').forEach(el=>{const update=()=>change(()=>{c.params[el.dataset.param]=el.hasAttribute('data-clock')?(el.value?Number(el.value.slice(0,2))*60+Number(el.value.slice(3)):null):el.type==='number'?(el.value===''?null:Number(el.value)):el.value},el.tagName==='SELECT');if(el.tagName==='SELECT')el.onchange=update;else el.oninput=update})
 });
 if(pending)host.querySelectorAll('button,input,select').forEach(el=>el.disabled=true);
 }
 return {receive,show,reset(){registry=null;cfg=fresh();last=null;loaded=false;pending=null;seq++;error='';if(dlg.open)dlg.close()}};
}
root.ResearchLabUI={setup};
})(window);
