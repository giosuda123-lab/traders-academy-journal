'use strict';
const SHARED_HISTORY=Object.freeze({"bucket":"replay-history","object":"es-history-v1.csv.gz","name":"ES_1m_1098d.csv","size":54064952,"compressedSize":10502635,"sha256":"8a45b7fc124c1c0a76f10e7ba1e2cfb7d6d17b8291a42c826eaaae0d23034779","version":"es-history-v1"});
let historyBusy=false,historyAttempt=0,historyPayload=null,historyCacheKey=null;
function historyStatus(message,retry=false){
 say(message);$('historyRetry').hidden=!retry;$('historyRetry').disabled=!retry;
}
function historyDB(){
 return new Promise(resolve=>{
  let request;try{request=indexedDB.open('academy-es',1)}catch{return resolve(null)}
  const timer=setTimeout(()=>resolve(null),4000);
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('files'))request.result.createObjectStore('files')};
  request.onsuccess=()=>{clearTimeout(timer);resolve(request.result)};
  request.onerror=request.onblocked=()=>{clearTimeout(timer);resolve(null)};
 });
}
function historyRead(k){
 return new Promise(resolve=>{if(!db)return resolve(null);
  try{const r=db.transaction('files').objectStore('files').get(k);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>resolve(null)}catch{resolve(null)}
 });
}
function historyWrite(k,value){
 if(!db)return;
 try{const tx=db.transaction('files','readwrite');tx.objectStore('files').put(value,k);tx.onerror=()=>{};}catch{}
}
function historyDelete(k){if(!db)return;try{db.transaction('files','readwrite').objectStore('files').delete(k)}catch{}}
function historyFail(message){
 historyBusy=false;historyPayload=null;historyStatus(message,true);
}
async function openSharedHistory(force=false){
 if(historyBusy||!userKey)return;
 historyBusy=true;const attempt=++historyAttempt;
 pause();$('workspace').hidden=true;historyStatus('ES ისტორია იტვირთება…');
 try{
  historyCacheKey=userKey+':shared:'+SHARED_HISTORY.sha256;
  const legacy=await historyRead(userKey);
  // Preserve the old local session identity only when the exact original CSV is verified.
  let identity={name:SHARED_HISTORY.name,size:SHARED_HISTORY.size,lastModified:0};
  if(legacy?.name===SHARED_HISTORY.name&&legacy.size===SHARED_HISTORY.size){
    const bytes=await legacy.arrayBuffer();
    const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
    if(sha===SHARED_HISTORY.sha256){
      identity={name:legacy.name,size:legacy.size,lastModified:legacy.lastModified};
      if(!force){source=identity;historyPayload={attempt,raw:legacy};historyStatus('ისტორია მუშავდება…');worker.postMessage({dataset:true,attempt,raw:legacy,expectedSha:SHARED_HISTORY.sha256});return}
    }
  }
  let compressed=force?null:await historyRead(historyCacheKey);
  let fromCache=!!compressed;
  if(!compressed){
    const {data,error}=await TA.withTimeout(TA.sb.storage.from(SHARED_HISTORY.bucket).download(SHARED_HISTORY.object),120000);
    if(error||!data)throw Error(error?.message||'მონაცემები ჯერ არ არის ატვირთული');
    compressed=data;
  }
  if(attempt!==historyAttempt)return;
  if(compressed.size!==SHARED_HISTORY.compressedSize)throw Error('ისტორიული ფაილის ზომა არ ემთხვევა მოსალოდნელს');
  source=identity;historyPayload={attempt,compressed,fromCache};
  historyStatus('ისტორია მუშავდება…');
  worker.postMessage({dataset:true,attempt,compressed,expectedSha:SHARED_HISTORY.sha256});
 }catch(error){if(attempt===historyAttempt)historyFail('ისტორია ვერ ჩაიტვირთა · '+(error.message||'სცადე ხელახლა'))}
}
function historyParsed(data){
 if(data.attempt!==historyAttempt)return false;
 if(historyPayload?.compressed&&!historyPayload.fromCache)historyWrite(historyCacheKey,historyPayload.compressed);
 historyBusy=false;historyPayload=null;return true;
}
function historyWorkerError(data){
 if(data.attempt!==historyAttempt)return;
 const retryCache=historyPayload?.fromCache===true;
 if(retryCache)historyDelete(historyCacheKey);
 historyFail('ისტორია ვერ დამუშავდა · '+data.error);
 if(retryCache)openSharedHistory(true);
}
