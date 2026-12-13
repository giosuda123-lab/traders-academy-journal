/* Pure, local analytics. No network, credentials or storage. */
(function(root){
'use strict';
const numeric=v=>v===null||v===undefined||String(v).trim()===''?null:Number.isFinite(Number(v))?Number(v):null;
const closed=t=>['win','loss','be'].includes(t.outcome);
const tags=(t,key)=>Array.isArray(t[key])?t[key].filter(x=>typeof x==='string'):[];
const ordered=rows=>rows.slice().sort((a,b)=>(String(a.date||'')+' '+String(a.time||'')).localeCompare(String(b.date||'')+' '+String(b.time||'')));
function metrics(rows,field='resultR'){
 const all=ordered(rows.filter(closed)), vals=all.map(t=>numeric(t[field])).filter(v=>v!==null);
 let total=0,peak=0,drawdown=0,gain=0,loss=0,win=0,lose=0,be=0,streak=0,maxLosing=0,maxWinning=0,winning=0;
 const equity=[0];
 for(const v of vals){total+=v;peak=Math.max(peak,total);drawdown=Math.max(drawdown,peak-total);equity.push(total);
  if(v>0){gain+=v;win++;winning++;streak=0;maxWinning=Math.max(maxWinning,winning)}
  else if(v<0){loss-=v;lose++;streak++;winning=0;maxLosing=Math.max(maxLosing,streak)}
  else{be++;streak=0;winning=0}}
 return {closed:all.length,n:vals.length,missing:all.length-vals.length,total:vals.length?total:null,avg:vals.length?total/vals.length:null,winRate:vals.length?100*win/vals.length:null,pf:loss?gain/loss:gain?Infinity:null,drawdown:vals.length?drawdown:null,win,lose,be,maxLosing,maxWinning,equity,avgWin:win?gain/win:null,avgLoss:lose?loss/lose:null};
}
function scenario(rows,mode,value){
 const all=rows.filter(closed);
 const kept=all.filter(t=>{
 if(mode==='plan')return t.planAdherence==='yes';
 if(mode==='veto')return !tags(t,'vetoes').includes(value);
 if(mode==='setup')return tags(t,'setups').includes(value);
 if(mode==='quality'){const q=['qEntry','qRisk','qExit','qDiscipline'].map(k=>numeric(t[k]));return q.every(v=>v!==null&&v>=1&&v<=10)&&q.reduce((a,b)=>a+b,0)/4>=8;}
 return true;
 });
 return {base:metrics(all),kept:metrics(kept),removed:all.length-kept.length};
}
function groups(rows,key){
 const map=new Map();
 rows.filter(closed).forEach(t=>{const values=Array.isArray(t[key])?tags(t,key):t[key]?[String(t[key])]:[];new Set(values).forEach(v=>{if(!map.has(v))map.set(v,[]);map.get(v).push(t)})});
 return [...map].map(([label,r])=>({label,...metrics(r)})).sort((a,b)=>b.n-a.n||a.label.localeCompare(b.label));
}
function quality(rows){
 const all=rows.filter(closed);const axes=[['qEntry','შესვლის ხარისხი'],['qRisk','რისკის მენეჯმენტი'],['qExit','გამოსვლის ხარისხი'],['qDiscipline','დისციპლინა']].map(([key,label])=>{const vs=all.map(t=>numeric(t[key])).filter(v=>v!==null&&v>=1&&v<=10);return {key,label,n:vs.length,value:vs.length?10*vs.reduce((a,b)=>a+b,0)/vs.length:null}});
 const complete=all.filter(t=>axes.every(a=>{const v=numeric(t[a.key]);return v!==null&&v>=1&&v<=10}));
 return {axes,n:complete.length,total:all.length,score:complete.length?complete.reduce((sum,t)=>sum+axes.reduce((s,a)=>s+numeric(t[a.key]),0)*2.5,0)/complete.length:null};
}
function periods(rows){
 const map=new Map();rows.filter(closed).forEach(t=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(t.date||''))return;const k=t.date.slice(0,7);if(!map.has(k))map.set(k,[]);map.get(k).push(t)});
 return [...map].sort((a,b)=>b[0].localeCompare(a[0])).map(([label,r])=>({label,...metrics(r)}));
}
function excursions(t){
 const entry=numeric(t.entryPrice),stop=numeric(t.stopPrice),low=numeric(t.tradeLow),high=numeric(t.tradeHigh),exit=numeric(t.exitPrice);
 if([entry,stop,low,high].some(x=>x===null)||!['long','short'].includes(t.direction)||low>entry||high<entry||low>high||(exit!==null&&(exit<low||exit>high)))return null;
 const risk=t.direction==='long'?entry-stop:stop-entry;if(risk<=0)return null;
 return {mae:(t.direction==='long'?entry-low:high-entry)/risk,mfe:(t.direction==='long'?high-entry:entry-low)/risk,risk};
}
function excursionSummary(rows){
 const xs=rows.filter(closed).map(excursions).filter(Boolean);return {n:xs.length,mae:xs.length?xs.reduce((s,x)=>s+x.mae,0)/xs.length:null,mfe:xs.length?xs.reduce((s,x)=>s+x.mfe,0)/xs.length:null};
}
function simulate(rows,{paths=500,horizon=50,seed=123456,limit=null}={}){
 const vals=rows.filter(closed).map(t=>numeric(t.resultR)).filter(v=>v!==null);
 if(vals.length<30)return null;
 paths=Math.max(1,Math.min(2000,Math.floor(paths)));horizon=Math.max(1,Math.min(250,Math.floor(horizon)));
 let state=seed>>>0;const rand=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296};
 const ends=[],dds=[];let hits=0;
 for(let i=0;i<paths;i++){let sum=0,peak=0,dd=0;for(let j=0;j<horizon;j++){sum+=vals[Math.floor(rand()*vals.length)];peak=Math.max(peak,sum);dd=Math.max(dd,peak-sum)}ends.push(sum);dds.push(dd);if(limit!==null&&dd>=limit)hits++}
 ends.sort((a,b)=>a-b);dds.sort((a,b)=>a-b);const q=(a,p)=>a[Math.floor((a.length-1)*p)];
 return {n:vals.length,paths,horizon,p05:q(ends,.05),median:q(ends,.5),p95:q(ends,.95),dd95:q(dds,.95),hitRate:limit===null?null:100*hits/paths};
}
const columns=['date','time','instrument','direction','session','accountId','entryPrice','exitPrice','stopPrice','targetPrice','riskUsd','riskPct','resultR','resultPoints','pnlUsd','outcome','planAdherence','setups','vetoes','marketTags','tradeLow','tradeHigh','notes'];
function csv(rows){
 const cell=v=>{let s=Array.isArray(v)?v.join(' | '):String(v??'');if(/^[\s\uFEFF]*[=+@-]/.test(s)&&numeric(s)===null)s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
 return '\uFEFF'+columns.join(',')+'\r\n'+rows.map(t=>columns.map(k=>cell(t[k])).join(',')).join('\r\n');
}
const api={numeric,closed,ordered,metrics,scenario,groups,quality,periods,excursions,excursionSummary,simulate,csv};
if(typeof module==='object'&&module.exports)module.exports=api;else root.TJPerformance=api;
})(typeof globalThis!=='undefined'?globalThis:this);
