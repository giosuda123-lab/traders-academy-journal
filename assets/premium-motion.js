/* Independent marketing-only motion controller; no network, auth or storage calls. */
(function(){
'use strict';
const body=document.body;if(!body.classList.contains('ta-premium'))return;
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const fine=matchMedia('(hover:hover) and (pointer:fine)');
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>Array.from(r.querySelectorAll(s));
const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n};
const on=(target,type,fn,opts)=>target.addEventListener(type,fn,opts);
const grid=()=>[25,55,85,115,145].map(y=>'<path class="pm-svg-grid" d="M0 '+y+'H360"/>').join('')+[60,120,180,240,300].map(x=>'<path class="pm-svg-grid" d="M'+x+' 0V170"/>').join('');
// Fixed illustrative OHLC sequence: pullback followed by a second leg; never random or live.
const bars=[[119,108,124,100],[108,113,120,103],[113,91,118,86],[91,79,97,74],[79,85,94,73],[85,96,100,81],[96,88,103,84],[88,72,91,67],[72,58,78,53],[58,64,70,52],[64,43,69,38],[43,32,50,27],[32,39,47,25],[39,22,44,18]];
function candles(){return bars.map(([o,c,h,l],i)=>{const x=16+i*20,up=c<o,color=up?'var(--green)':'var(--red)';return '<g class="pm-candle" style="--i:'+i+'"><path d="M'+x+' '+l+'V'+h+'" stroke="'+color+'" stroke-width="1.5"/><rect x="'+(x-4)+'" y="'+Math.min(o,c)+'" width="8" height="'+Math.max(2,Math.abs(o-c))+'" rx="1" fill="'+color+'"/></g>'}).join('')}
function chart(mode){const replay=mode==='replay',swing=mode==='swing';return '<svg viewBox="0 0 360 170" aria-hidden="true">'+grid()+candles()+(replay?'<g class="pm-annotation"><rect x="152" y="32" width="180" height="40" fill="var(--green)" opacity=".13"/><rect x="152" y="72" width="180" height="20" fill="var(--red)" opacity=".16"/><path d="M152 32H332M152 72H332M152 92H332" stroke="var(--accent)" stroke-dasharray="3 3" stroke-width=".8"/><g fill="var(--text)" font-size="8"><text x="335" y="35">TP</text><text x="335" y="75">BUY</text><text x="335" y="95">SL</text><text x="190" y="27">2R</text></g></g>':swing?'<g class="pm-annotation" fill="none" stroke="var(--accent)" stroke-width="1.5"><path d="M20 121L95 74L135 98L230 32"/><path d="M95 73H190" stroke-dasharray="3 4"/><path d="M145 108L155 90l-13 5m13-5 2 14"/><text x="163" y="111" fill="var(--accent)" stroke="none" font-size="10">H2</text></g>':'')+'</svg>'}
const metrics=arr=>'<div class="pm-metrics">'+arr.map(([a,b])=>'<div class="pm-metric"><span>'+a+'</span><strong class="mono">'+b+'</strong></div>').join('')+'</div>';
const products=[
{key:'journal',label:'Trade Journal',title:'ვაჭრობის აღრიცხვა და ანალიზი',desc:'დააკვირდი კაპიტალის დინამიკას, მოგებასა და წაგებას, სავაჭრო ისტორიასა და საკუთარ შედეგებს ერთ სამუშაო სივრცეში.',href:'/journal/',action:'ჟურნალის გახსნა',demo:()=>metrics([['Win rate','60%'],['Trades','10'],['Net R','+5R']])+'<svg viewBox="0 0 360 128" aria-hidden="true"><path class="pm-svg-grid" d="M0 30H360M0 60H360M0 90H360"/><path d="M0 110L35 100 70 108 105 84 140 67 175 78 210 56 245 61 280 36 315 42 360 15V128H0Z" fill="var(--green)" opacity=".12"/><path class="pm-draw" pathLength="1" d="M0 110L35 100 70 108 105 84 140 67 175 78 210 56 245 61 280 36 315 42 360 15" fill="none" stroke="var(--green)" stroke-width="2"/></svg><div class="pm-trade-row pm-step" style="--i:1"><span>ES · Long</span><span style="color:var(--green)">+2R</span></div><div class="pm-trade-row pm-step" style="--i:2"><span>ES · Short</span><span style="color:var(--red)">−1R</span></div>'},
{key:'replay',label:'Bar Replay',title:'ივარჯიშე ისტორიულ ბაზარზე',desc:'დააკვირდი ბარების ფორმირებას, შეამოწმე შესვლა, Stop Loss და Take Profit ისე, რომ მომავალი მოძრაობა წინასწარ არ იცოდე.',href:'/backtest/',action:'Bar Replay-ის გახსნა',demo:()=>metrics([['Instrument','ES'],['Interval','5m'],['Risk/reward','1:2']])+chart('replay')+'<div class="pm-trade-row pm-step" style="--i:15"><span>სავარჯიშო პოზიცია · Long</span><span style="color:var(--green)">TP · +2R</span></div>'},
{key:'research',label:'Research',title:'იდეიდან სტატისტიკურ კვლევამდე',desc:'შეადარე სტრატეგიების სავარჯიშო შედეგები და შეაფასე ალბათობები ისტორიულ მონაცემებზე დაყრდნობით.',href:'/strategy-lab/',action:'Research-ის გახსნა',demo:()=>metrics([['Sample','100'],['Setups','3'],['Mode','Demo']])+'<div class="pm-bars">'+[['Setup A',58],['Setup B',46],['Setup C',64]].map(([a,v],i)=>'<div class="pm-bar-row"><span>'+a+'</span><div class="pm-bar-track"><i style="--value:'+v+'%;--i:'+i+'"></i></div><span>'+v+'%</span></div>').join('')+'</div><svg viewBox="0 0 360 55" aria-hidden="true"><path class="pm-draw" pathLength="1" d="M0 48L25 38 55 44 85 25 110 34 150 12 185 24 220 10 255 23 290 15 330 19 360 4" fill="none" stroke="var(--accent-soft)" stroke-width="1.5"/></svg>'},
{key:'course',label:'ვიდეოკურსი',title:'Price Action — ეტაპობრივი სწავლა',desc:'სასწავლო მოდულები, ვიდეოლექციები, პროგრესის აღრიცხვა და საკუთარი ჩანაწერები ერთ ინტერფეისში.',href:'/learn/',action:'ვიდეოკურსის გახსნა',demo:()=>'<div class="pm-course-layout"><div><div class="pm-course-row pm-step"><span>01 · საფუძვლები</span><span>✓</span></div><div class="pm-course-row pm-step" style="--i:1"><button type="button" data-pm-module aria-expanded="false" aria-controls="pm-course-lessons"><span>02 · ტრენდი</span><span>›</span></button></div><div class="pm-course-lessons" id="pm-course-lessons" hidden>01 · Trend bars<br>02 · Pullbacks<br>03 · Second leg</div><div class="pm-course-row pm-step" style="--i:2"><span>03 · Trading Range</span><span>›</span></div></div><div class="pm-course-preview"><span aria-hidden="true">▶</span><small>ინტერფეისის დემო · ვიდეო არ იტვირთება</small></div></div><div class="pm-trade-row"><span>სასწავლო პროგრესი · მაგალითი</span><span>40%</span></div><div class="pm-progress"><i style="--value:40%"></i></div><div class="pm-trade-row"><span>ჩემი ჩანაწერი ამ გაკვეთილზე</span><span class="mono">05:20</span></div>'},
{key:'swing',label:'სვინგ სეტაპები',title:'გახსნის სვინგ სეტაპები',desc:'სუფთა გრაფიკზე დამოუკიდებლად მოძებნე სავაჭრო სეტაპი, შემდეგ შეადარე მონიშნულ ანალიზს.',href:'/swing/',action:'სავარჯიშოების გახსნა',demo:()=>chart('swing')+'<button type="button" class="pm-demo-action" data-pm-toggle aria-pressed="true">მონიშვნების დამალვა</button>'}
];
let stage=$('[data-pm-stage]'),selected=0,started=false,stageVisible=false,stageObserver=null;
function setupStage(){
 if(!stage)return;
 stage.hidden=false;
 const tabs=$('.pm-tabs',stage),panel=$('.pm-panel',stage);
 const tabButtons=products.map((p,i)=>{const b=make('button','pm-tab',p.label);b.type='button';b.id='pm-tab-'+p.key;b.setAttribute('role','tab');b.setAttribute('aria-controls','pm-product-panel');b.setAttribute('aria-selected',String(i===0));b.tabIndex=i===0?0:-1;on(b,'click',()=>select(i,false));tabs.append(b);return b});
 function select(i,focus){
  selected=i;const p=products[i];
  tabButtons.forEach((b,j)=>{b.setAttribute('aria-selected',String(i===j));b.tabIndex=i===j?0:-1});
  if(focus)tabButtons[i].focus();
  panel.setAttribute('aria-labelledby',tabButtons[i].id);
  panel.innerHTML='<div class="pm-copy"><div class="pm-kicker mono">0'+(i+1)+' / 05</div><div class="pm-copy-title serif" role="heading" aria-level="3">'+p.title+'</div><div class="pm-copy-desc">'+p.desc+'</div><a class="btn btn-primary" href="'+p.href+'">'+p.action+' →</a></div><div class="pm-demo"><div class="pm-demo-top"><span class="pm-demo-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="mono">'+p.label+'</span><span>DEMO</span></div><div class="pm-demo-body">'+p.demo()+'<div class="pm-demo-note">საილუსტრაციო მონაცემები და ინტერფეისი — არა რეალური სავაჭრო შედეგები.</div><button type="button" class="pm-demo-action" data-pm-replay>↻ ანიმაციის გამეორება</button></div></div>';
  const demo=$('.pm-demo',panel);
  function play(){if(reduce.matches||document.hidden||!stageVisible)return;demo.classList.remove('pm-playing');void demo.offsetWidth;demo.classList.add('pm-playing')}
  on($('[data-pm-replay]',demo),'click',play);
  const module=$('[data-pm-module]',demo);if(module)on(module,'click',()=>{const lessons=$('#pm-course-lessons',demo);lessons.hidden=!lessons.hidden;module.setAttribute('aria-expanded',String(!lessons.hidden))});
  const toggle=$('[data-pm-toggle]',demo);if(toggle)on(toggle,'click',()=>{const hidden=demo.classList.toggle('pm-no-annotations');toggle.setAttribute('aria-pressed',String(!hidden));toggle.textContent=hidden?'მონიშვნების ჩვენება':'მონიშვნების დამალვა'});
  if(i===4 && !reduce.matches){demo.classList.add('pm-no-annotations');toggle.setAttribute('aria-pressed','false');toggle.textContent='მონიშვნების ჩვენება'}
  if(stageVisible&&!document.hidden)play();
 }
 on(tabs,'keydown',e=>{let i=selected;if(e.key==='ArrowRight')i=(i+1)%products.length;else if(e.key==='ArrowLeft')i=(i+products.length-1)%products.length;else if(e.key==='Home')i=0;else if(e.key==='End')i=products.length-1;else return;e.preventDefault();select(i,true)});
 select(0,false);
 if('IntersectionObserver'in window){stageObserver=new IntersectionObserver(entries=>{stageVisible=entries[0].isIntersecting;if(stageVisible&&!started){started=true;if(!document.hidden&&!reduce.matches)$('.pm-demo',stage)?.classList.add('pm-playing')}else if(!stageVisible){$('.pm-demo',stage)?.classList.remove('pm-playing')}},{threshold:.15});stageObserver.observe(stage)}else{stageVisible=true;started=true}
}
let pointerFrame=0,pending=null;
function pointer(e){if(!fine.matches||reduce.matches)return;const host=e.target.closest?.('.hero-photo,main .card');if(!host)return;pending={host,x:e.clientX,y:e.clientY};if(!pointerFrame)pointerFrame=requestAnimationFrame(()=>{pointerFrame=0;if(!pending)return;const {host,x,y}=pending;pending=null;const b=host.getBoundingClientRect();if(host.classList.contains('hero-photo')){host.style.setProperty('--pm-hx',((x-b.left-b.width/2)*.035).toFixed(1)+'px');host.style.setProperty('--pm-hy',((y-b.top-b.height/2)*.035).toFixed(1)+'px')}else{host.style.setProperty('--pm-x',(x-b.left)+'px');host.style.setProperty('--pm-y',(y-b.top)+'px')}})}
on(document,'pointermove',pointer,{passive:true});
on(document,'visibilitychange',()=>{body.classList.toggle('pm-paused',document.hidden);if(document.hidden){$('.pm-demo',stage||document)?.classList.remove('pm-playing');if(pointerFrame)cancelAnimationFrame(pointerFrame);pointerFrame=0;pending=null}});
let revealObserver=null,viewObserver=null;
function setupMotion(){
 const hero=$('.hero-photo');
 if(hero){
  const light=make('div','pm-hero-light'),lines=make('div','pm-hero-grid'),graphic=make('div','pm-hero-chart');
  [light,lines,graphic].forEach(e=>e.setAttribute('aria-hidden','true'));
  graphic.innerHTML=chart('hero');hero.append(light,lines,graphic);
  if(!reduce.matches&&!document.hidden)$$('.hero-title h1,.hero-sub,.hero-body p,.hero-body>div',hero).forEach((n,i)=>{n.style.setProperty('--pm-order',i);n.classList.add('pm-hero-enter')});
 }
 const ticker=$('.ticker-wrap');if(ticker){const pause=make('button','pm-ticker-pause','Ⅱ');pause.type='button';pause.setAttribute('aria-label','მოძრავი ტექსტის შეჩერება');pause.setAttribute('aria-pressed','false');on(pause,'click',()=>{const stop=ticker.classList.toggle('pm-user-paused');pause.textContent=stop?'▶':'Ⅱ';pause.setAttribute('aria-pressed',String(stop));pause.setAttribute('aria-label',stop?'მოძრავი ტექსტის გაგრძელება':'მოძრავი ტექსტის შეჩერება')});ticker.append(pause)}
 if(!('IntersectionObserver'in window))return;
 viewObserver=new IntersectionObserver(entries=>entries.forEach(e=>e.target.classList.toggle('pm-in-view',e.isIntersecting)));
 [hero,ticker].filter(Boolean).forEach(n=>viewObserver.observe(n));
 if(reduce.matches)return;
 revealObserver=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add('pm-reveal-running');on(e.target,'animationend',event=>{if(event.target===e.target)e.target.classList.remove('pm-reveal-running')},{once:true});revealObserver.unobserve(e.target)}}),{threshold:.08,rootMargin:'0px 0px -15px 0px'});
 $$('main > section').forEach((sec,i)=>{
  if((hero&&sec.contains(hero))||(stage&&sec.contains(stage)))return;
  const candidates=$$('.grid-2 > *, .grid-3 > *, .wrap-narrow > details, .wrap > h2, .wrap > .eyebrow',sec).filter(n=>!n.closest('#testimonials-root')&&!n.closest('#latest-posts'));
  const targets=candidates.length?candidates:[$('.wrap,.wrap-narrow,.wrap-article',sec)||sec];
  targets.forEach((n,j)=>{n.dataset.pmKind=['up','slide','scale','mask'][i%4];n.style.setProperty('--pm-order',Math.min(j,3));if(n.getBoundingClientRect().top>innerHeight)revealObserver.observe(n)});
 });
}
function setupReviews(){
 const root=$('#testimonials-root');if(!root)return;
 let controls=null,raf=0;
 function init(){
  const cards=Array.from(root.children).filter(n=>n.classList.contains('card'));
  if(cards.length<2||controls)return;
  controls=make('div','pm-reviews-tools');const prev=make('button','btn btn-sm','←'),next=make('button','btn btn-sm','→'),counter=make('span','pm-reviews-count');
  prev.type=next.type='button';prev.setAttribute('aria-label','წინა შეფასება');next.setAttribute('aria-label','შემდეგი შეფასება');counter.setAttribute('aria-live','polite');controls.append(prev,counter,next);root.before(controls);
  root.classList.add('pm-carousel');root.tabIndex=0;root.setAttribute('aria-label','სტუდენტების ვიდეორევიუები');
  const current=()=>{const left=root.getBoundingClientRect().left;let best=0,dist=Infinity;cards.forEach((c,i)=>{const d=Math.abs(c.getBoundingClientRect().left-left);if(d<dist){best=i;dist=d}});return best};
  function update(){raf=0;const max=root.scrollWidth-root.clientWidth;prev.disabled=root.scrollLeft<=2;next.disabled=root.scrollLeft>=max-2;counter.textContent=(current()+1)+' / '+cards.length;controls.hidden=max<=2;controls.style.display=max<=2?'none':''}
  function move(delta){window.TATestimonials?.close(false);const card=cards[Math.max(0,Math.min(cards.length-1,current()+delta))];root.scrollTo({left:root.scrollLeft+card.getBoundingClientRect().left-root.getBoundingClientRect().left,behavior:reduce.matches?'auto':'smooth'})}
  on(prev,'click',()=>move(-1));on(next,'click',()=>move(1));on(root,'scroll',()=>{if(!raf)raf=requestAnimationFrame(update)},{passive:true});on(window,'resize',update,{passive:true});update();
 }
 const observer=new MutationObserver(init);observer.observe(root,{childList:true});init();
}
setupStage();setupMotion();setupReviews();
on(window,'pagehide',e=>{if(e.persisted)return;revealObserver?.disconnect();viewObserver?.disconnect();stageObserver?.disconnect();if(pointerFrame)cancelAnimationFrame(pointerFrame)});
})();
