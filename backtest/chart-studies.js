'use strict';
const levelDefs=[['pdh','Previous Day High'],['pdl','Previous Day Low'],['pdc','Previous Day Close'],['overnight','Overnight High / Low'],['open','RTH Open'],['or','Opening Range High / Low'],['mid','Opening Range Midpoint'],['mm1','Measured Move 1×'],['mm2','Measured Move 2×'],['adr','Dynamic ADR projections'],['week','Previous Week High / Low']];
let studyMeta=null,studyCache=null,barInfoCache=null,studySettings={levels:{},orBars:18,adrDays:8,strong:50,showBar:false,showSession:false};
function studyPanelPosition(parentWidth,parentHeight,width,height,x,y){const maxX=Math.max(0,parentWidth-width-4),maxY=Math.max(0,parentHeight-height-22);return {x:Math.max(0,Math.min(maxX,x)),y:Math.max(0,Math.min(maxY,y))}}
const floatingStudies=['barInfo','sessionStudy'];
let studyLayout={};
function persistStudyLayout(){try{if(userKey)localStorage.setItem(userKey+':study-layout',JSON.stringify(studyLayout))}catch{}}
function positionStudyPanel(id){
 const p=$(id),layout=studyLayout[id]||{},parent=p.parentElement;
 if(p.hidden||!parent.clientWidth||!p.offsetWidth)return;
 const maxX=Math.max(0,parent.clientWidth-p.offsetWidth-4),maxY=Math.max(0,parent.clientHeight-p.offsetHeight-22);
 const pos=studyPanelPosition(parent.clientWidth,parent.clientHeight,p.offsetWidth,p.offsetHeight,Number.isFinite(layout.x)?layout.x*maxX:(id==='barInfo'?74:maxX-8),Number.isFinite(layout.y)?layout.y*maxY:(id==='barInfo'?maxY:38));
 p.style.left=pos.x+'px';p.style.top=pos.y+'px';p.style.right='auto';p.style.bottom='auto';
}
function syncStudyLayout(){
 for(const id of floatingStudies){
  const p=$(id),collapsed=!!studyLayout[id]?.collapsed;
  p.classList.toggle('study-collapsed',collapsed);
  $(id+'Fold').textContent=collapsed?'+':'−';$(id+'Fold').setAttribute('aria-expanded',String(!collapsed));
  positionStudyPanel(id);
 }
}
function setupFloatingStudyPanels(){
 for(const id of floatingStudies){
  const p=$(id),head=p.querySelector('header');let dragPanel=null;
  $(id+'Fold').onclick=()=>{const layout=studyLayout[id]||={};layout.collapsed=!layout.collapsed;syncStudyLayout();persistStudyLayout()};
  head.onpointerdown=e=>{
   if(e.button!==0||e.target.closest('button'))return;
   e.preventDefault();e.stopPropagation();
   dragPanel={id:e.pointerId,x:e.clientX,y:e.clientY,left:p.offsetLeft,top:p.offsetTop};head.setPointerCapture(e.pointerId);p.classList.add('study-dragging');
  };
  head.onpointermove=e=>{
   if(!dragPanel||e.pointerId!==dragPanel.id)return;
   const parent=p.parentElement,maxX=Math.max(0,parent.clientWidth-p.offsetWidth-4),maxY=Math.max(0,parent.clientHeight-p.offsetHeight-22);
   const pos=studyPanelPosition(parent.clientWidth,parent.clientHeight,p.offsetWidth,p.offsetHeight,dragPanel.left+e.clientX-dragPanel.x,dragPanel.top+e.clientY-dragPanel.y);
   const layout=studyLayout[id]||={};layout.x=maxX?pos.x/maxX:0;layout.y=maxY?pos.y/maxY:0;
   p.style.left=pos.x+'px';p.style.top=pos.y+'px';p.style.right='auto';p.style.bottom='auto';
  };
  const end=e=>{if(!dragPanel||e.pointerId!==dragPanel.id)return;dragPanel=null;p.classList.remove('study-dragging');persistStudyLayout()};
  head.onpointerup=head.onpointercancel=head.onlostpointercapture=end;
 }
 const observer=new ResizeObserver(()=>{for(const id of floatingStudies)positionStudyPanel(id)});
 observer.observe(canvas.parentElement);
}

function loadChartStudies(){
 try{const saved=JSON.parse(localStorage.getItem(userKey+':chart-studies')||'{}');studySettings={...studySettings,...saved,levels:{...saved.levels}}}catch{}
 try{studyLayout=JSON.parse(localStorage.getItem(userKey+':study-layout')||'{}')||{}}catch{}
 syncStudySettings();
}
function syncStudySettings(){
 $('studyBarToggle').checked=!!studySettings.showBar;$('studySessionToggle').checked=!!studySettings.showSession;
 $('studyOr').value=studySettings.orBars;$('studyAdr').value=studySettings.adrDays;$('studyStrong').value=studySettings.strong;
 for(const [id] of levelDefs)$('study-'+id).checked=!!studySettings.levels[id];
 $('barInfo').hidden=!studySettings.showBar;$('sessionStudy').hidden=!studySettings.showSession;
 syncStudyLayout();
}
function saveChartStudies(){
 const integer=(id,min,max,old)=>{const n=$(id).valueAsNumber;return Number.isInteger(n)&&n>=min&&n<=max?n:old};
 studySettings.orBars=integer('studyOr',1,(replayRthEnd()-570)/5,studySettings.orBars);studySettings.adrDays=integer('studyAdr',1,60,studySettings.adrDays);
 studySettings.strong=integer('studyStrong',0,100,studySettings.strong);
 studySettings.showBar=$('studyBarToggle').checked;studySettings.showSession=$('studySessionToggle').checked;
 for(const [id] of levelDefs)studySettings.levels[id]=$('study-'+id).checked;
 studyCache=barInfoCache=null;syncStudySettings();
 try{if(userKey)localStorage.setItem(userKey+':chart-studies',JSON.stringify(studySettings))}catch{}
 draw();
}
function setupChartStudies(){
 $('chartStudies').onclick=()=>$('studyDialog').showModal();$('studyClose').onclick=()=>$('studyDialog').close();
 $('barInfoClose').onclick=()=>{$('studyBarToggle').checked=false;saveChartStudies()};
 $('sessionStudyClose').onclick=()=>{$('studySessionToggle').checked=false;saveChartStudies()};
 for(const id of ['studyBarToggle','studySessionToggle','studyOr','studyAdr','studyStrong',...levelDefs.map(([id])=>'study-'+id)])$(id).onchange=saveChartStudies;
 setupFloatingStudyPanels();syncStudySettings();
}
function currentSessionStudy(){
 const cutoff=bars[state.index]?.rows[state.minute]?.[0];if(!Number.isFinite(cutoff))return null;
 const sig=[version,cutoff,studySettings.orBars,studySettings.adrDays,studySettings.strong].join(':');
 if(studyCache?.sig===sig)return studyCache.value;
 const value=liveSessionStudy(rows,cutoff,studyMeta,dayEmaSeed,studySettings);studyCache={sig,value};return value;
}
function drawStudyLevels(ctx,xAt,y,w,h,s){
 if(!s)return;
 const levels=studyPriceLevels(studyMeta,s,studySettings),left=plotLeft(),right=plotRight(w),frame=+$('frame').value;
 const labels=[];
 ctx.save();ctx.beginPath();ctx.rect(left,0,right-left,h-18);ctx.clip();ctx.font='10px system-ui';ctx.lineWidth=1;
 for(const l of levels){
  const yy=y(l.price);if(yy<12||yy>h-24)continue;
  const cutoff=bars[state.index]?.rows[state.minute]?.[0];
  // OR levels become available exactly at the close, even before the next bar is revealed.
  if(l.minute===570?cutoff<570:l.minute>cutoff+1)continue;
  const idx=bars.findIndex(b=>b.t<=l.minute&&b.t+frame>l.minute);
  let anchor;
  if(idx>=0&&idx<=state.index)anchor=xAt(idx)-scale.dx/2+(l.minute-bars[idx].t)/frame*scale.dx;
  else if(l.minute===bars[state.index]?.t+frame)anchor=xAt(state.index)+scale.dx/2;
  else continue;
  const xx=Math.max(left,anchor);if(xx>=right)continue;
  ctx.strokeStyle=l.color;ctx.globalAlpha=.8;ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(xx,yy);ctx.lineTo(right,yy);ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1;
  labels.push({...l,yy});
 }
 labels.sort((a,b)=>a.yy-b.yy);let last=-100;
 for(const l of labels){const yy=Math.max(l.yy,last+13);if(yy>h-24)continue;last=yy;const txt=l.label+' '+l.price.toFixed(2),width=ctx.measureText(txt).width+8;ctx.fillStyle=referenceChart?'#fff':'#141821';ctx.fillRect(right-width-3,yy-8,width,12);ctx.fillStyle=l.color;ctx.fillText(txt,right-width+1,yy+2);}
 ctx.restore();
}
function setStudyText(id,text){const el=$(id);if(el.textContent!==text)el.textContent=text}
function renderChartStudies(s,hover,known,hoverIndex){
 const fmt=(v,suffix='')=>Number.isFinite(v)?v.toFixed(2)+suffix:'—';
 if(studySettings.showSession&&s){
  setStudyText('sessionStudyTitle','RTH · 5m · '+s.elapsed+'/'+s.expected);
  const pct=s.adr&&s.current?100*s.current.range/s.adr:null;
  setStudyText('sessionStudyMini',fmt(pct,'%'));
  setStudyText('sessionStudyAdr',fmt(s.adr,' pts'));setStudyText('sessionStudyRange',fmt(s.current?.range,' pts'));setStudyText('sessionStudyPct',fmt(pct,'%'));
  $('sessionStudyProgress').style.width=Math.min(100,Math.max(0,pct||0))+'%';
  setStudyText('sessionStudyGap',fmt(s.gap,' pts')+' · '+fmt(s.gapPct,'%'));setStudyText('sessionStudyOR',s.or?fmt(s.or.range,' pts')+' · '+fmt(s.adr?100*s.or.range/s.adr:null,'%'):'—');
  setStudyText('sessionStudyBull',s.bull+' / '+s.strongBull);setStudyText('sessionStudyBear',s.bear+' / '+s.strongBear);
  setStudyText('sessionStudyEMA',s.emaReady?(s.above?s.above+' above':s.below?s.below+' below':'0'):'—');
  setStudyText('sessionStudyClosed',String(s.complete));
 }
 if(studySettings.showBar&&hover&&hoverIndex>=0){
  const signature=[version,past.length,state.index,state.minute,hoverIndex].join(':');
  if(barInfoCache?.sig!==signature){
   const f=+$('frame').value,date=hover.date||$('date').value,prev=known[hoverIndex-1],previous=prev&&(prev.date||$('date').value)===date&&prev.t+f===hover.t?prev:null;
   let ema;
   if(f===5&&$('session').value==='RTH'){
    if(hoverIndex<past.length)ema=hover.ema20;
    else{ema=dayEmaSeed;for(let i=past.length;i<=hoverIndex;i++){const b=known[i],value=ema==null?b.c:ema+(b.c-ema)*2/21;if(i===hoverIndex){ema=value;break}if(b.rows?.length===5&&b.rows.every((r,j)=>r[0]===b.t+j))ema=value}}
   }else ema=indicatorValues(known.slice(0,hoverIndex+1),'EMA',20,date).at(-1);
   const info=studyBarInfo(hover,previous,known.slice(Math.max(0,hoverIndex-20),hoverIndex),ema,date===$('date').value?s?.adr:null);
   barInfoCache={sig:signature,info};
  }
  const x=barInfoCache.info,num=Math.floor((hover.t-($('session').value==='RTH'?570:-360))/+$('frame').value)+1;
  setStudyText('barInfoTitle','Bar '+num+' · '+x.direction+' · '+time(hover.t,hover.date));
  setStudyText('barInfoMini',fmt(x.bodyPct,'%'));
  for(const [id,value,suffix] of [['Range',x.range,' pts'],['Body',x.body,' pts'],['BodyPct',x.bodyPct,'%'],['Upper',x.upper,' pts'],['Lower',x.lower,' pts'],['Overlap',x.overlap,'%'],['EMA',x.emaDistance,' pts'],['ADR',x.adrPct,'%'],['Avg',x.avgPct,'%']])setStudyText('barInfo'+id,fmt(value,suffix));
 }
}
