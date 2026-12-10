/* Same-origin, per-user browser transfer; no trade calculations. */
(function(root){
 'use strict';
 let promise;
 function db(){return promise??=new Promise((resolve,reject)=>{const r=indexedDB.open('ta-visual-runs-v1',1);r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('runs',{keyPath:'id'});const m=d.createObjectStore('meta',{keyPath:'id'});m.createIndex('owner','owner');};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Visual storage blocked; close other Academy tabs'));});}
 async function req(store,mode,fn){const d=await db();return new Promise((resolve,reject)=>{const tx=d.transaction(store,mode),r=fn(tx);tx.oncomplete=()=>resolve(r?.result);tx.onerror=tx.onabort=()=>reject(tx.error||r?.error||Error('Visual storage failed'));});}
 async function save(owner,run,permanent=false){if(!owner||!run?.trades)throw Error('Invalid run');const id=run.visualId||crypto.randomUUID();const old=await req('meta','readonly',tx=>tx.objectStore('meta').get(id));if(old&&old.owner!==owner)throw Error('Run owner mismatch');const savedAt=new Date().toISOString();const summary={id,owner,savedAt,permanent:!!(permanent||old?.permanent),datasetId:run.datasetId,shared:run.shared,params:run.params,metrics:{trades:run.metrics.trades,net_profit:run.metrics.net_profit,profit_factor:run.metrics.profit_factor,net_initial_r:run.metrics.net_initial_r,max_drawdown:run.metrics.max_drawdown},hasVisual:!!run.visual};await req(['runs','meta'],'readwrite',tx=>{tx.objectStore('runs').put({id,owner,run:{...run,visualId:id}});tx.objectStore('meta').put(summary)});run.visualId=id;return id;}
 async function get(owner,id){const r=await req('runs','readonly',tx=>tx.objectStore('runs').get(id));return r?.owner===owner?r.run:null;}
 async function list(owner){const rows=await req('meta','readonly',tx=>tx.objectStore('meta').index('owner').getAll(owner));return rows.sort((a,b)=>b.savedAt.localeCompare(a.savedAt));}
 root.VisualStore={save,get,list};
})(globalThis);
