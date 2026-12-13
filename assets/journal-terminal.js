/* Scoped application UI. Existing journal is the source of all records. */
(function(root){
'use strict';
const P=root.TJPerformance;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const r=v=>v===null||v===undefined?'—':(v>0?'+':'')+v.toFixed(2)+'R';
const percent=v=>v===null?'—':v.toFixed(1)+'%';
const pf=v=>v===null?'—':v===Infinity?'∞':v.toFixed(2);
const tone=v=>v===null?'':v>0?'jt-pos':v<0?'jt-neg':'';
const money=v=>v===null?'—':(v<0?'−':'')+'$'+Math.abs(v).toLocaleString(undefined,{maximumFractionDigits:2});
const card=(label,value,sub='',cls='')=>'<div class="jt-stat"><div class="jt-label">'+esc(label)+'</div><strong class="'+cls+'">'+esc(value)+'</strong><small>'+esc(sub)+'</small></div>';
const box=(title,body,sub='')=>'<section class="jt-box"><div class="jt-box-head"><h3>'+esc(title)+'</h3>'+(sub?'<small>'+esc(sub)+'</small>':'')+'</div>'+body+'</section>';
const notice=t=>'<p class="jt-note">'+esc(t)+'</p>';
function line(values,color='var(--tj-accent)',w=420,h=130){
 if(values.length<2)return notice('გრაფიკისთვის მონაცემი არასაკმარისია.');
 const lo=values.reduce((a,b)=>Math.min(a,b),0),hi=values.reduce((a,b)=>Math.max(a,b),0),span=hi-lo||1;
 const points=values.map((v,i)=>[8+i*(w-16)/(values.length-1),8+(hi-v)*(h-16)/span]);
 const d=points.map((p,i)=>(i?'L':'M')+p.map(v=>v.toFixed(2)).join(' ')).join('');
 return '<svg class="jt-line" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="კუმულაციური შედეგის გრაფიკი"><path d="M8 '+(8+hi*(h-16)/span)+'H'+(w-8)+'" stroke="var(--tj-border)" stroke-dasharray="4 4"/><path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>';
}
function table(rows){
 return '<div class="jt-table-scroll"><table class="tj-table jt-results"><thead><tr><th>ჯგუფი</th><th>n (R)</th><th>Win %</th><th>Net R</th><th>Avg R</th><th>PF</th><th>Max DD</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+esc(x.label)+'</td><td>'+x.n+' / '+x.closed+'</td><td>'+percent(x.winRate)+'</td><td class="'+tone(x.total)+'">'+r(x.total)+'</td><td>'+r(x.avg)+'</td><td>'+pf(x.pf)+'</td><td>'+r(x.drawdown===null?null:-x.drawdown)+'</td></tr>').join('')+'</tbody></table></div>';
}
function score(rows){
 const q=P.quality(rows);
 return '<div class="jt-score"><div class="jt-score-number"><span>QUALITY SCORE</span><strong>'+ (q.score===null?'—':q.score.toFixed(0))+'<small>/100</small></strong><small>'+q.n+' სრულად შეფასებული / '+q.total+'</small></div><div class="jt-score-axes">'+q.axes.map(a=>'<div><div class="jt-between"><span>'+esc(a.label)+'</span><span>'+ (a.value===null?'—':a.value.toFixed(0))+' · n='+a.n+'</span></div><div class="jt-meter"><i style="width:'+ (a.value??0)+'%"></i></div></div>').join('')+'</div></div>'+notice('თანაბარი წონის ოთხი თვითშეფასება (1–10). საერთო ქულა მხოლოდ სრულად შევსებული ჩანაწერებით; არ არის მოგებიანობის პროგნოზი.');
}
function download(rows){
 const url=URL.createObjectURL(new Blob([P.csv(rows)],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='traders-academy-trades.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function dashboard(host,rows,onOpen){
 if(!host)return;const m=P.metrics(rows),q=P.quality(rows),s=P.excursionSummary(rows);
 host.innerHTML='<div class="jt-overview">'+card('წაგებების მაქს. სერია',m.n?String(m.maxLosing):'—','შევსებული R ჩანაწერები')+card('სავაჭრო ხარისხი',q.score===null?'—':q.score.toFixed(0)+'/100',q.n+' სრულად შეფასებული')+card('საშუალო MAE',s.mae===null?'—':s.mae.toFixed(2)+'R',s.n+' გაზომილი პოზიცია')+'</div><button class="tj-btn primary jt-open" type="button">Performance Terminal →</button>';
 host.querySelector('button').onclick=onOpen;
}
function render(host,{rows,accounts=[],readOnly=false,onTrade,openNew}){
 const all=rows.filter(P.closed);
 host.innerHTML='<div class="jt-heading"><div><div class="jt-kicker">TRADERS ACADEMY / PERFORMANCE</div><h1>Performance Terminal</h1><p>შენი სავაჭრო მონაცემები, ხარისხი და კვლევა ერთ სივრცეში.</p></div>'+(readOnly?'':'<button type="button" class="tj-btn primary" data-jt-new>+ ახალი ტრეიდი</button>')+'</div><div class="jt-toolbar"><label>ანგარიში<select data-jt-account><option value="">ყველა</option>'+accounts.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.label)+'</option>').join('')+'</select></label><label>პერიოდი<select data-jt-period><option value="all">ყველა</option><option value="30">30 დღე</option><option value="90">90 დღე</option></select></label><label>ინსტრუმენტი<select data-jt-instrument><option value="">ყველა</option>'+[...new Set(all.map(t=>t.instrument).filter(Boolean))].sort().map(v=>'<option>'+esc(v)+'</option>').join('')+'</select></label>'+(!readOnly?'<button type="button" class="tj-btn" data-jt-export>CSV ექსპორტი</button>':'')+'</div><nav class="jt-tabs" aria-label="ანალიზის მიმართულება">'+[['summary','მიმოხილვა'],['scenario','What-If'],['compare','Setup შედარება'],['quality','ხარისხი'],['risk','რისკი და სიმულაცია'],['review','თვიური რეპორტი'],['prop','Prop Firm']].map(([v,l],i)=>'<button type="button" class="tj-btn" data-jt-tab="'+v+'" aria-pressed="'+(i===0)+'">'+l+'</button>').join('')+'</nav><div data-jt-content></div>';
 const $=s=>host.querySelector(s),out=$('[data-jt-content]');let tab='summary';
 const filtered=()=>{const a=$('[data-jt-account]').value,p=$('[data-jt-period]').value,i=$('[data-jt-instrument]').value;const cutoff=new Date();cutoff.setUTCDate(cutoff.getUTCDate()-Number(p));return all.filter(t=>(!a||t.accountId===a)&&(!i||t.instrument===i)&&(p==='all'||t.date>=cutoff.toISOString().slice(0,10)))};
 function update(){
 const list=filtered(),m=P.metrics(list),usd=P.metrics(list,'pnlUsd'),exc=P.excursionSummary(list);
 const coverage=notice('R-ის მონაცემი: '+m.n+' / '+m.closed+' დახურული ტრეიდი. P&L $: '+usd.n+' / '+m.closed+'. გამოტოვებული მნიშვნელობები ნულად არ ითვლება.');
 if(tab==='summary'){
  out.innerHTML='<div class="jt-stats">'+card('NET P&L',money(usd.total),usd.n+' ტრეიდი',tone(usd.total))+card('WIN RATE (R)',percent(m.winRate),m.win+'W / '+m.lose+'L / '+m.be+'BE')+card('EXPECTANCY',r(m.avg),'საშუალო R',tone(m.avg))+card('PROFIT FACTOR (R)',pf(m.pf),'Gross wins / losses')+card('MAX DRAWDOWN',r(m.drawdown===null?null:-m.drawdown),'ისტორიული R','jt-neg')+card('CLOSED TRADES',String(m.closed),m.missing+' R-ის გარეშე')+'</div>'+coverage+'<div class="jt-two">'+box('Equity Curve',line(m.equity),'R · ქრონოლოგიური რიგი')+box('სავაჭრო ხარისხი',score(list))+'</div>'+box('ბოლო ტრეიდები',P.ordered(list).reverse().slice(0,8).map(t=>'<button class="jt-trade" type="button" data-jt-trade="'+esc(t.id)+'"><span><strong>'+esc(t.instrument||'—')+'</strong><small>'+esc(t.date||'')+' · '+esc(t.direction||'')+'</small></span><span class="'+tone(P.numeric(t.resultR))+'">'+r(P.numeric(t.resultR))+' →</span></button>').join('')||notice('ჯერ არ არის ჩანაწერი.'));
  out.querySelectorAll('[data-jt-trade]').forEach(b=>b.onclick=()=>onTrade(b.dataset.jtTrade));return;
 }
 if(tab==='scenario'){
  const opts=(key)=>[...new Set(list.flatMap(t=>Array.isArray(t[key])?t[key]:[]))].sort().map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('');
  out.innerHTML=box('რა მოხდებოდა, თუ…','<div class="jt-toolbar"><label>სცენარი<select data-jt-mode><option value="plan">მხოლოდ გეგმის დაცვით</option><option value="veto">Veto-ის გამორიცხვა</option><option value="setup">მხოლოდ კონკრეტული Setup</option><option value="quality">სრული ხარისხი ≥ 8/10</option></select></label><label data-jt-tag-wrap hidden>ტეგი<select data-jt-tag></select></label></div><div data-jt-scenario></div>', 'ისტორიული ფილტრაცია')+notice('ეს არის ფაქტობრივი ჩანაწერების ქვეჯგუფი, არა ალტერნატიული ბაზრის სიმულაცია. არ ვარაუდობს, რომ გამორიცხული ტრეიდების ნაცვლად სხვა ტრეიდები შესრულდებოდა. მცირე n-ზე დასკვნა სუსტია.');
  const mode=$('[data-jt-mode]'),tag=$('[data-jt-tag]'),wrap=$('[data-jt-tag-wrap]');
  function calc(){if((mode.value==='veto'||mode.value==='setup')&&!tag.value){$('[data-jt-scenario]').innerHTML=notice('არჩეული პერიოდის შესაბამისი ტეგები არ არის.');return}const x=P.scenario(list,mode.value,tag.value),delta=x.base.total===null||x.kept.total===null?null:x.kept.total-x.base.total;$('[data-jt-scenario]').innerHTML='<div class="jt-stats">'+card('ფაქტობრივი',r(x.base.total),x.base.n+' R ჩანაწერი',tone(x.base.total))+card('გაფილტრული',r(x.kept.total),x.kept.n+' R ჩანაწერი',tone(x.kept.total))+card('სხვაობა',r(delta),x.removed+' გამორიცხული',tone(delta))+'</div><div class="jt-two">'+box('ფაქტობრივი',line(x.base.equity,'var(--tj-text2)'))+box('გაფილტრული',line(x.kept.equity))+'</div>'+table([{label:'ყველა',...x.base},{label:'დარჩენილი',...x.kept}])}
  function switchMode(){wrap.hidden=!['veto','setup'].includes(mode.value);tag.innerHTML=opts(mode.value==='veto'?'vetoes':'setups');calc()}
  mode.onchange=switchMode;tag.onchange=calc;switchMode();return;
 }
 if(tab==='compare'){
  out.innerHTML=box('სტრატეგიების შედარება','<div class="jt-toolbar"><label>დაჯგუფება<select data-jt-group><option value="setups">Setup</option><option value="vetoes">Veto</option><option value="marketTags">ბაზრის ტიპი</option><option value="session">სესია</option><option value="instrument">ინსტრუმენტი</option></select></label></div><div data-jt-groups></div>')+notice('ერთი ტრეიდი შეიძლება რამდენიმე ტეგში მოხვდეს. ჯგუფების შედეგების შეკრება მთლიანი შედეგი არ არის. n < 30 მხოლოდ საწყისი დაკვირვებაა.');
  const sel=$('[data-jt-group]');const draw=()=>{const g=P.groups(list,sel.value);$('[data-jt-groups]').innerHTML=g.length?table(g):notice('დაჯგუფებისთვის მონაცემი არ არის.')};sel.onchange=draw;draw();return;
 }
 if(tab==='quality'){out.innerHTML=box('Performance Scorecard',score(list))+box('გეგმის დაცვა',table(P.groups(list,'planAdherence').map(x=>({...x,label:x.label==='yes'?'დაცულია':x.label==='no'?'დარღვეულია':x.label}))))+coverage;return}
 if(tab==='risk'){
  out.innerHTML='<div class="jt-stats">'+card('მაქს. წაგებების სერია',m.n?String(m.maxLosing):'—','R-ის მიხედვით')+card('მაქს. მოგებების სერია',m.n?String(m.maxWinning):'—','R-ის მიხედვით')+card('საშ. მოგება',r(m.avgWin))+card('საშ. წაგება',r(m.avgLoss===null?null:-m.avgLoss))+card('საშ. MAE',r(exc.mae),exc.n+' გაზომილი')+card('საშ. MFE',r(exc.mfe),exc.n+' გაზომილი')+'</div>'+box('Monte Carlo · Bootstrap','<div class="jt-toolbar"><label>მომავალი ტრეიდების რაოდენობა<select data-jt-horizon><option>50</option><option>100</option><option>200</option></select></label><label>Drawdown ლიმიტი (R)<input data-jt-limit type="number" min="0.1" max="10000" step="0.1" value="10"></label><button type="button" class="tj-btn primary" data-jt-sim>500 სიმულაცია</button></div><div data-jt-sim-result></div>')+notice('სიმულაცია დამოუკიდებლად ირჩევს ისტორიულ R შედეგებს დაბრუნებით. არ ითვალისწინებს რეჟიმის ცვლილებას, თანმიმდევრულ დამოკიდებულებას ან ცვალებად ზომას; ეს არ არის რეალური Risk of Ruin ან პროგნოზი.');
  $('[data-jt-sim]').onclick=()=>{const limit=P.numeric($('[data-jt-limit]').value);if(limit===null||limit<=0||limit>10000){$('[data-jt-sim-result]').innerHTML=notice('შეიყვანე დადებითი ლიმიტი.');return}const s=P.simulate(list,{horizon:Number($('[data-jt-horizon]').value),limit});$('[data-jt-sim-result]').innerHTML=s?'<div class="jt-stats">'+card('5-ე პროცენტილი',r(s.p05))+card('მედიანა',r(s.median))+card('95-ე პროცენტილი',r(s.p95))+card('Drawdown 95-ე პროცენტილი',r(-s.dd95))+card('ლიმიტის მიღწევა',percent(s.hitRate),'500 მოდელირებული გზა')+'</div>':notice('საჭიროა მინიმუმ 30 დახურული ტრეიდი შევსებული R-ით.')};return;
 }
 if(tab==='review'){out.innerHTML=box('თვიური შედეგები',P.periods(list).length?table(P.periods(list)):notice('თვიური ჩანაწერები ჯერ არ არის.'))+coverage;return}
 if(tab==='prop'){
  out.innerHTML=box('Prop Firm · პირადი რისკის კალკულატორი','<div class="jt-toolbar"><label>საწყისი ბალანსი ($)<input data-jt-start type="number" min="0" step="0.01" placeholder="50000"></label><label>მიმდინარე ბალანსი ($)<input data-jt-bal type="number" min="0" step="0.01"></label><label>Profit Target ($)<input data-jt-target type="number" min="0" step="0.01"></label><label>მიმდინარე ლიკვიდაციის ზღვარი ($)<input data-jt-floor type="number" min="0" step="0.01"></label><label>დღის დარჩენილი დასაშვები დანაკარგი ($)<input data-jt-day type="number" min="0" step="0.01"></label><label>დაგეგმილი რისკი ($)<input data-jt-risk type="number" min="0" step="0.01"></label><button class="tj-btn primary" data-jt-calc>გამოთვლა</button></div><div data-jt-prop></div>')+notice('შეიყვანე უშუალოდ Prop Firm-ის პლატფორმაზე ნაჩვენები ლიმიტები. არ არის ავტომატური Trailing Drawdown, Consistency Rule ან ანგარიშის წესების შემოწმება. საკომისიო, სლიპიჯი და ღია პოზიციები შეიძლება დამატებით მოქმედებდეს.');
  $('[data-jt-calc]').onclick=()=>{const get=k=>P.numeric($('[data-jt-'+k+']').value),start=get('start'),bal=get('bal'),target=get('target'),floor=get('floor'),day=get('day'),risk=get('risk');if([start,bal,target,floor,day,risk].some(v=>v===null||v<0)||start<=0||target<=0){$('[data-jt-prop]').innerHTML=notice('შეავსე ექვსივე ველი სწორად.');return}const room=Math.min(bal-floor,day);$('[data-jt-prop]').innerHTML='<div class="jt-stats">'+card('Target-მდე',money(Math.max(0,target-(bal-start))))+card('დარჩენილი სივრცე',money(room),'ორ ლიმიტს შორის მინიმუმი',tone(room))+card('რისკის შემდეგ',money(room-risk),'მხოლოდ შეყვანილი მონაცემებით',tone(room-risk))+'</div>'+notice(room-risk<=0?'შეყვანილი რისკი აღწევს ან აღემატება მითითებულ ზღვარს.':'გამოთვლილი სივრცე დადებითია; წესებთან შესაბამისობა არ არის დადასტურებული.')};return;
 }
 }
 host.querySelectorAll('[data-jt-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.jtTab;host.querySelectorAll('[data-jt-tab]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));update()});
 host.querySelectorAll('.jt-toolbar select').forEach(s=>s.onchange=update);
 const ex=$('[data-jt-export]');if(ex)ex.onclick=()=>download(filtered());
 const add=$('[data-jt-new]');if(add)add.onclick=openNew;
 update();
}
function tradeReview(t){
 const x=P.excursions(t),entry=P.numeric(t.entryPrice),stop=P.numeric(t.stopPrice),target=P.numeric(t.targetPrice),exit=P.numeric(t.exitPrice);
 const risk=entry===null||stop===null?null:t.direction==='long'?entry-stop:t.direction==='short'?stop-entry:null;
 const validRisk=risk!==null&&risk>0;
 const planned=validRisk&&target!==null?(t.direction==='long'?target-entry:entry-target)/risk:null;
 const prices=[['Entry',entry],['SL',stop],['TP',target],['Exit',exit]].filter(x=>x[1]!==null);
 const rows=prices.map(([l,v])=>'<div class="jt-between"><span>'+l+'</span><strong class="tj-mono">'+esc(v)+'</strong></div>').join('');
 const ladder=prices.length>=2?(()=>{const sorted=prices.slice().sort((a,b)=>b[1]-a[1]),min=sorted[sorted.length-1][1],max=sorted[0][1],span=max-min||1;return '<svg class="jt-price-ladder" viewBox="0 0 300 132" role="img" aria-label="ჩაწერილი ფასების დონეები">'+sorted.map(([label,v],i)=>{const y=15+(max-v)*100/span,ty=16+i*32,c=label==='SL'?'var(--tj-red)':label==='TP'?'var(--tj-green)':'var(--tj-accent)';return '<path d="M8 '+y+'H158L174 '+ty+'H188" fill="none" stroke="'+c+'" stroke-width="1"/><text x="194" y="'+(ty+4)+'" font-size="10" fill="var(--tj-text)">'+label+' '+esc(v)+'</text>'}).join('')+'</svg>'})():'';
 return box('Trade Review · ფასების გეგმა',ladder+rows+'<div class="jt-stats">'+card('Planned R:R',planned!==null&&planned>0?planned.toFixed(2):'—')+card('MAE',x?x.mae.toFixed(2)+'R':'—')+card('MFE',x?x.mfe.toFixed(2)+'R':'—')+'</div>'+notice('MAE/MFE ითვლება მხოლოდ პოზიციის გახსნიდან დახურვამდე ხელით შეყვანილი High/Low-ით. ეს არ არის ისტორიული ჩარტი.'));
}
root.TJTerminal={render,dashboard,download,tradeReview};
})(window);
