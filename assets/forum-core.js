/* Forum client helpers: same TA session, text-only rendering, no external embeds. */
(function(){
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const kinds={question:'კითხვა',discussion:'დისკუსია',chart:'გრაფიკის ანალიზი',idea:'სავაჭრო იდეა',research:'კვლევა',journal:'სასწავლო დღიური',resource:'რესურსი',feedback:'გაუმჯობესების იდეა',poll:'გამოკითხვა'};
const roles={admin:'ადმინისტრატორი',instructor:'ლექტორი',moderator:'მოდერატორი',student:'წევრი',guest:'სტუმარი'};
const staff=r=>['admin','instructor','moderator'].includes(r);
const error=e=>String(e?.message||e||'უცნობი შეცდომა').slice(0,500);
const run=async promise=>{const {data,error:e}=await promise;if(e)throw e;return data};
const rpc=(name,args={})=>run(TA.sb.rpc(name,args));
const timestamp=n=>{n=Math.max(0,Math.floor(Number(n)||0));return (n>=3600?Math.floor(n/3600)+':':'')+String(Math.floor(n%3600/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')};
const lessonUrl=(id,seconds)=>'/learn/?lesson='+encodeURIComponent(id)+(seconds==null?'':'&at='+encodeURIComponent(seconds));
const topicUrl=id=>'/forum/?topic='+encodeURIComponent(id);
const date=s=>{const d=new Date(s);return Number.isNaN(+d)?'':d.toLocaleString('ka-GE',{dateStyle:'medium',timeStyle:'short'})};
function formatted(s){
 let v=esc(s);
 return v.replace(/\x60([^\x60\n]+)\x60/g,'<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/(^|\s)\*([^*\n]+)\*/g,'$1<em>$2</em>');
}
function inline(s){
 const source=String(s??'');let out='',cursor=0;
 const re=/\[([^\]\n]{1,180})\]\((https:\/\/[^\s)]+)\)|(https:\/\/[^\s<>"']+)/g;
 for(const m of source.matchAll(re)){
  out+=formatted(source.slice(cursor,m.index));const raw=m[2]||m[3];let url;
  try{url=new URL(raw);if(url.protocol!=='https:'||url.username||url.password)throw Error()}catch{url=null}
  out+=url?'<a href="'+esc(url.href)+'" target="_blank" rel="noopener noreferrer">'+esc(m[1]||raw)+'</a>':formatted(m[0]);cursor=m.index+m[0].length;
 }
 return out+formatted(source.slice(cursor));
}
function rich(s){
 const lines=String(s??'').split(/\r?\n/);const html=[];
 const cells=l=>l.trim().replace(/^\|/,'').replace(/\|$/,'').split('|').map(x=>x.trim());
 for(let i=0;i<lines.length;i++){
  const l=lines[i];
  if(l.includes('|')&&i+1<lines.length&&/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[i+1])){
   const headers=cells(l);if(headers.length>=2&&headers.length<=8){i++;let rows=[];while(i+1<lines.length&&lines[i+1].includes('|')&&rows.length<50){i++;const row=cells(lines[i]);rows.push(headers.map((_,j)=>row[j]||''))}
    html.push('<div class="fm-table-scroll"><table><thead><tr>'+headers.map(x=>'<th>'+inline(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+inline(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>');continue;
   }
  }
  html.push(l.startsWith('> ')?'<blockquote>'+inline(l.slice(2))+'</blockquote>':l.startsWith('### ')?'<h4>'+inline(l.slice(4))+'</h4>':l.startsWith('- ')?'<div class="fm-bullet">• '+inline(l.slice(2))+'</div>':'<div>'+(inline(l)||'&nbsp;')+'</div>');
 }
 return html.join('');
}
function avatar(name){return '<span class="fm-avatar" aria-hidden="true">'+esc(Array.from(String(name||'წ'))[0].toLocaleUpperCase())+'</span>'}
function roleLabel(role){return staff(role)?'<span class="fm-role">'+esc(roles[role])+'</span>':''}
function fileImage(file){
 return new Promise((resolve,reject)=>{
 if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>12*1024*1024){reject(new Error('აირჩიე PNG, JPEG ან WebP (მაქს. 12 MB საწყისი ფაილი).'));return}
 const url=URL.createObjectURL(file),img=new Image();
 img.onload=async()=>{try{
 const scale=Math.min(1,1600/img.naturalWidth,1600/img.naturalHeight),c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.naturalWidth*scale));c.height=Math.max(1,Math.round(img.naturalHeight*scale));c.getContext('2d').drawImage(img,0,0,c.width,c.height);
 let blob;for(const q of [.85,.72,.58,.42]){blob=await new Promise(r=>c.toBlob(r,'image/webp',q));if(blob&&blob.size<=1048576)break}
 if(!blob||blob.size>1048576||!['image/webp','image/png','image/jpeg'].includes(blob.type))throw new Error('სურათი ვერ შემცირდა 1 MB-მდე.');
 resolve({blob,ext:blob.type==='image/webp'?'webp':blob.type==='image/jpeg'?'jpg':'png'});
 }catch(e){reject(e)}finally{URL.revokeObjectURL(url)}};
 img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('სურათი ვერ გაიხსნა.'))};img.src=url;
 });
}
async function upload(topic,file){const {blob,ext}=await fileImage(file),path=await rpc('forum_reserve_image',{p_topic:topic,p_ext:ext});await run(TA.sb.storage.from('forum-charts').upload(path,blob,{contentType:blob.type,upsert:false,cacheControl:'60'}));}
function toolbar(textarea){
 const bar=document.createElement('div');bar.className='fm-editor-tools';
 for(const [label,before,after] of [['B','**','**'],['I','*','*'],['ციტატა','\n> ',''],['სია','\n- ',''],['კოდი','`','`'],['სათაური','\n### ',''],['ბმული','[','](https://example.com)'],['ცხრილი','\n| სათაური | მნიშვნელობა |\n| --- | --- |\n| ',' | მონაცემი |\n']]){
 const b=document.createElement('button');b.type='button';b.className='btn btn-sm';b.textContent=label;b.onclick=()=>{const a=textarea.selectionStart,z=textarea.selectionEnd;textarea.setRangeText(before+textarea.value.slice(a,z)+after,a,z,'select');textarea.dispatchEvent(new Event('input'));textarea.focus()};bar.append(b);}
 textarea.before(bar);
}
window.TAForum={esc,uuid,kinds,roles,staff,error,run,rpc,timestamp,lessonUrl,topicUrl,date,rich,avatar,roleLabel,fileImage,upload,toolbar};
})();
