/* Testimonials media facade: no video elements, sources or iframe before activation. */
(function () {
  'use strict';
  let active = null;
  function httpsUrl(value) {
    try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url : null; }
    catch (_) { return null; }
  }
  function bunnyUrl(value) {
    const url = httpsUrl(value);
    if (!url || !['iframe.mediadelivery.net','player.mediadelivery.net'].includes(url.hostname) ||
        url.port || !/^\/embed\/\d+\/[0-9a-f-]{36}\/?$/i.test(url.pathname)) return null;
    // Public testimonials only: never persist expiring access tokens or reuse course credentials.
    url.search = '';
    url.hash = '';
    url.searchParams.set('autoplay','false');
    url.searchParams.set('preload','false');
    url.searchParams.set('loop','false');
    return url.href;
  }
  function thumbnailUrl(value) {
    const url = httpsUrl(value);
    return url && /\.webp$/i.test(url.pathname) ? url.href : null;
  }
  function source(t) {
    const bunny = bunnyUrl(t.bunny_embed_url) || bunnyUrl(t.video_url);
    if (bunny) return { type:'bunny', url:bunny };
    const url = httpsUrl(t.video_url);
    return url ? {type:'video',url:url.href} : null;
  }
  function node(tag, text) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    return el;
  }
  function button(text, label) {
    const el = node('button',text);
    el.type = 'button'; el.className = 'btn btn-sm';
    el.setAttribute('aria-label',label);
    return el;
  }
  function close(restoreFocus) {
    if (!active) return;
    const previous = active; active = null;
    if (previous.media.tagName === 'VIDEO') {
      previous.media.pause();
      previous.media.removeAttribute('src');
      previous.media.querySelectorAll('source').forEach(s => s.remove());
      previous.media.load();
    } else {
      previous.media.src = 'about:blank';
    }
    previous.media.remove();
    previous.closeButton.remove();
    previous.facade.hidden = false;
    previous.facade.style.display = '';
    if (restoreFocus && previous.facade.isConnected) previous.facade.focus();
  }
  function render(host, t, options = {}) {
    if (active && host.contains(active.media)) close(false);
    host.replaceChildren();
    const name = t.student_name || 'სტუდენტი';
    const mediaSource = source(t);
    host.style.position = 'relative';
    host.style.width = options.compact ? '80px' : '100%';
    if (options.compact) host.style.flexShrink = '0';
    if (options.editor) host.style.maxWidth = '320px';
    const facade = options.compact ? node('div') : button('',name+' — ვიდეოს გაშვება');
    Object.assign(facade.style, {
      width:'100%', aspectRatio:options.compact?'4/3':'16/9',
      padding:'0', position:'relative', overflow:'hidden', borderRadius:'8px',
      background:'var(--panel2, #171717)', border:'1px solid var(--border, #333)',
      color:'var(--accent, #d4a74f)'
    });
    const thumb = thumbnailUrl(t.thumbnail_url);
    if (thumb) {
      const img = node('img'); img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      Object.assign(img.style,{width:'100%',height:'100%',objectFit:'cover',position:'absolute',inset:'0'});
      img.addEventListener('error',()=>img.remove(),{once:true});
      img.src = thumb; facade.append(img);
    }
    const play = node('span',mediaSource?'▶':'—');
    play.setAttribute('aria-hidden','true');
    Object.assign(play.style,{position:'absolute',top:'50%',left:'50%',transform:'translate(-50%, -50%)',
      display:'grid',placeItems:'center',width:options.compact?'30px':'52px',height:options.compact?'30px':'52px',
      borderRadius:'50%',background:'rgba(0,0,0,.82)',color:'var(--accent, #d4a74f)',fontSize:options.compact?'15px':'24px'});
    facade.append(play); host.append(facade);
    if (options.compact) return; // Admin list is image-only; editor provides playback.
    facade.disabled = !mediaSource;
    facade.addEventListener('click', () => {
      if (!mediaSource) return;
      close(false);
      const media = node(mediaSource.type==='bunny'?'iframe':'video');
      Object.assign(media.style,{width:'100%',aspectRatio:'16/9',display:'block',border:'0',borderRadius:'8px',background:'#000'});
      const closeButton = button('✕','ვიდეოს დახურვა');
      Object.assign(closeButton.style,{display:'block',margin:'6px 0 0 auto'});
      closeButton.addEventListener('click',()=>close(true));
      if (mediaSource.type==='bunny') {
        media.title = name+' — ვიდეო'; media.allow = 'encrypted-media; picture-in-picture; fullscreen';
        media.allowFullscreen = true; media.src = mediaSource.url;
      } else {
        media.controls = true; media.preload = 'none'; media.autoplay = false; media.playsInline = true;
        if (thumb) media.poster = thumb;
        media.src = mediaSource.url;
        media.addEventListener('ended',()=>{if(active?.media===media)close(false);});
      }
      facade.hidden = true;
      facade.style.display = 'none';
      host.append(media,closeButton);
      active = {media,facade,closeButton};
      // Explicit user gesture, never an autoplay attribute. Native controls remain available.
      if (mediaSource.type==='video') { const p = media.play(); if (p) p.catch(()=>{}); }
      closeButton.focus({preventScroll:true});
    });
  }
  function uploadThumbnail(file) {
    return new Promise((resolve,reject)=>{
      const img = new Image();
      const local = URL.createObjectURL(file);
      img.onload = async () => {
        try {
          const scale = Math.min(1,640/img.naturalWidth,640/img.naturalHeight);
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1,Math.round(img.naturalWidth*scale)); canvas.height = Math.max(1,Math.round(img.naturalHeight*scale));
          canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
          let blob;
          for(const quality of [.78,.62,.45]) {
            blob = await new Promise(r=>canvas.toBlob(r,'image/webp',quality));
            if (blob?.type==='image/webp' && blob.size<=100*1024) break;
          }
          if (!blob || blob.type!=='image/webp' || blob.size>100*1024) throw new Error('WebP (100 KB) ვერ შეიქმნა.');
          const path = 'thumb-'+Date.now()+'-'+Math.random().toString(36).slice(2)+'.webp';
          const bucket = TA.sb.storage.from('testimonials');
          const {error} = await bucket.upload(path,blob,{contentType:'image/webp',cacheControl:'31536000',upsert:false});
          if(error)throw error;
          resolve(bucket.getPublicUrl(path).data.publicUrl);
        } catch(e) { reject(e); } finally { URL.revokeObjectURL(local); }
      };
      img.onerror = ()=>{URL.revokeObjectURL(local);reject(new Error('სურათი ვერ გაიხსნა.'));};
      img.src = local;
    });
  }
  // Admin switches tabs by replacing DOM; release detached media as well.
  new MutationObserver(()=>{if(active && !active.media.isConnected)close(false);}).observe(document.body,{childList:true,subtree:true});
  window.addEventListener('pagehide',()=>close(false));
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&active)close(true);});
  window.TATestimonials = {render,close,bunnyUrl,uploadThumbnail};
})();
