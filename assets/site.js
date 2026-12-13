// ===== Traders Academy - საერთო JS (ყველა გვერდზე იტვირთება) =====
// იგივე Supabase პროექტი, რასაც Trade Journal იყენებს - ერთი ანგარიში
// მუშაობს ორივეგან (კომენტარებზეც და ჟურნალზეც).

const SUPABASE_URL = 'https://wodwjidgyztutjmopjga.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_rcMEGjuzhrugF4UiMmfr8g_5ciBAbu-';

window.TA = (function(){
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  function escapeHtml(str){
    const d = document.createElement('div');
    d.textContent = str == null ? '' : String(str);
    return d.innerHTML;
  }

  function fmtDate(iso){
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleDateString('ka-GE', { year:'numeric', month:'long', day:'numeric' });
  }

  // Supabase (ან ნებისმიერი) მოთხოვნას აჭერს ზედა ზღვარს - თუ ქსელი/სერვერი
  // არ პასუხობს, error-ს isვამბობს timeout-ის მიზეზით, "იტვირთება..."
  // მდგომარეობაში სამუდამოდ არ დარჩენა გარანტირებულია.
  function withTimeout(promise, ms){
    ms = ms || 8000;
    return Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error('მოთხოვნამ დრო ამოწურა (' + Math.round(ms/1000) + 'წმ) - შეამოწმეთ ინტერნეტ-კავშირი.')), ms))
    ]);
  }

  const CATEGORY_LABELS = {
    market_analysis: 'ბაზრის ანალიზი',
    price_action_tips: 'Price Action Tips',
    psychology: 'ფსიქოლოგია',
    trade_review: 'თრეიდის გარჩევა'
  };

  const NAV_LINKS = [
    ['/', 'მთავარი'],
    ['/about.html', 'აკადემია'],
    ['/course.html', 'კურსი'],
    ['/swing/', 'გახსნის სვინგ სეტაპები'],
    ['/forum/', 'ფორუმი'],
    ['/blog/', 'სტატიები'],
    ['/referrals.html', 'რესურსები']
  ];

  function mountNav(activePath){
    const el = document.getElementById('ta-nav');
    if (!el) return;
    el.innerHTML = `
      <nav class="nav-inner" aria-label="მთავარი ნავიგაცია">
        <a href="/" class="nav-logo">Traders Academy</a>
        <button type="button" class="nav-burger" id="ta-burger" aria-label="მენიუს გახსნა" aria-expanded="false" aria-controls="ta-nav-links">☰</button>
        <div class="nav-links" id="ta-nav-links">
          ${NAV_LINKS.map(([href, label]) => `<a href="${href}" ${activePath===href?'class="active" aria-current="page"':''}>${label}</a>`).join('')}
          <a href="/account.html" id="ta-login-link">შესვლა</a>
          <a href="/forum/?view=notifications" id="ta-forum-bell" hidden aria-label="ფორუმის შეტყობინებები" title="ფორუმის შეტყობინებები"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M5 17h14l-2-3V8a5 5 0 0 0-10 0v6zm5 3h4"/></svg><span id="ta-forum-bell-count"></span></a>
          <details class="nav-account" id="ta-account-menu" hidden>
            <summary>ჩემი ანგარიში</summary>
            <div class="nav-account-items">
              <a href="/account.html">ანგარიშის გვერდი</a>
              <a href="/journal/">Trade ჟურნალი</a>
              <a href="/learn/">ჩემი ვიდეოკურსი</a>
            </div>
          </details>
        </div>
      </nav>
    `;
    const burger = document.getElementById('ta-burger');
    const links = document.getElementById('ta-nav-links');
    if (!burger || !links) return;

    function openMenu(){
      links.classList.add('open');
      burger.setAttribute('aria-expanded', 'true');
      burger.setAttribute('aria-label', 'მენიუს დახურვა');
      const first = links.querySelector('a');
      if (first) first.focus();
      document.addEventListener('keydown', onKeydown);
      document.addEventListener('click', onOutsideClick, true);
    }
    function closeMenu(returnFocus){
      links.classList.remove('open');
      burger.setAttribute('aria-expanded', 'false');
      burger.setAttribute('aria-label', 'მენიუს გახსნა');
      document.removeEventListener('keydown', onKeydown);
      document.removeEventListener('click', onOutsideClick, true);
      if (returnFocus) burger.focus();
    }
    function onKeydown(e){ if (e.key === 'Escape') closeMenu(true); }
    function onOutsideClick(e){ if (!links.contains(e.target) && e.target !== burger) closeMenu(false); }

    burger.addEventListener('click', () => { links.classList.contains('open') ? closeMenu(true) : openMenu(); });
    links.querySelectorAll('a').forEach(a => a.addEventListener('click', () => closeMenu(false)));
    // desktop-ზე ეკრანის გაფართოებისას მენიუს "ღია" მდგომარეობა არ უნდა ჩამორჩეს
    window.addEventListener('resize', () => { if (window.innerWidth > 1240) closeMenu(false); });

    initCookieConsent();
    initAnalyticsClicks();
    initNavScrollEffects();
    mountScrollProgress();
    const account=document.getElementById('ta-account-menu');
    const login=document.getElementById('ta-login-link');
    sb.auth.onAuthStateChange((_event,session)=>{
      login.hidden=Boolean(session?.user);
      account.hidden=!login.hidden;
      document.getElementById('ta-forum-bell').hidden=account.hidden;
      if(account.hidden)account.open=false;
    });
    document.addEventListener('click',e=>{if(!account.contains(e.target))account.open=false});
    account.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&account.open){e.stopPropagation();account.open=false;account.querySelector('summary').focus()}
    });
  }

  // ნავიგაციის ზოლს სქროლისას ემატება მსუბუქი ჩრდილი/ბორდერი - "სიღრმის"
  // შეგრძნებისთვის, პრემიუმ SaaS-საიტების მსგავსად.
  function initNavScrollEffects(){
    const nav = document.getElementById('ta-nav');
    if (!nav || nav._taScrollBound) return;
    nav._taScrollBound = true;
    function onScroll(){
      if (window.scrollY > 8) nav.classList.add('scrolled');
      else nav.classList.remove('scrolled');
    }
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  // გვერდის ზედა კიდეზე წვრილი სქროლის პროგრესის ზოლი.
  function mountScrollProgress(){
    if (document.querySelector('.scroll-progress')) return;
    const bar = document.createElement('div');
    bar.className = 'scroll-progress';
    document.body.prepend(bar);
    function update(){
      const h = document.documentElement;
      const scrollTop = h.scrollTop || document.body.scrollTop;
      const height = h.scrollHeight - h.clientHeight;
      const pct = height > 0 ? (scrollTop / height) * 100 : 0;
      bar.style.width = pct + '%';
    }
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
  }

  // ===== Google Analytics (GA4) - მხოლოდ cookie-თანხმობის შემდეგ იტვირთება =====
  const GA_MEASUREMENT_ID = 'G-PQQ7BR83CL';

  function loadGtag(){
    if (window.__gaLoaded) return;
    window.__gaLoaded = true;
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_MEASUREMENT_ID;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function(){ window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', GA_MEASUREMENT_ID);
  }

  // ღონისძიების გაზომვა (ღილაკზე დაჭერა, რეგისტრაცია, კომენტარი და ა.შ.)
  // - თუ მომხმარებელმა cookies არ დაუშვა, უბრალოდ არაფერი ხდება.
  function trackEvent(name, params){
    if (window.gtag) window.gtag('event', name, params || {});
  }

  // ნებისმიერ ელემენტზე `data-ga-event="event_name"` ატრიბუტით - ავტომატურად
  // იგზავნება event დაჭერისას, ცალკე კოდის გარეშე.
  function initAnalyticsClicks(){
    document.querySelectorAll('[data-ga-event]').forEach(el => {
      if (el._gaBound) return;
      el._gaBound = true;
      el.addEventListener('click', () => {
        trackEvent(el.dataset.gaEvent, { event_category: el.dataset.gaCategory || 'engagement', page: location.pathname });
      });
    });
  }

  function initCookieConsent(){
    if (document.querySelector('.cookie-banner')) return; // ერთხელ გვერდზე
    const stored = localStorage.getItem('ta_cookie_consent');
    if (stored === 'accepted'){ loadGtag(); return; }
    if (stored === 'declined') return;

    const el = document.createElement('div');
    el.className = 'cookie-banner';
    el.innerHTML = `
      <div class="cookie-banner-inner">
        <span>საიტი იყენებს ანალიტიკურ cookie-ებს, რომ გავიგოთ, როგორ იყენებთ საიტს. პირადი მონაცემები არ იყიდება და არ გადაეცემა მესამე პირებს რეკლამისთვის.</span>
        <div class="cookie-banner-actions">
          <button type="button" id="cookie-decline" class="btn btn-sm">უარი</button>
          <button type="button" id="cookie-accept" class="btn btn-primary btn-sm">დათანხმება</button>
        </div>
      </div>
    `;
    document.body.appendChild(el);
    document.getElementById('cookie-accept').onclick = () => {
      localStorage.setItem('ta_cookie_consent', 'accepted');
      el.remove();
      loadGtag();
    };
    document.getElementById('cookie-decline').onclick = () => {
      localStorage.setItem('ta_cookie_consent', 'declined');
      el.remove();
    };
  }


  function mountFooter(){
    const el = document.getElementById('ta-footer');
    if (!el) return;
    el.innerHTML = `
      <div class="wrap">
        <span>© ${new Date().getFullYear()} Traders Academy · ყველა უფლება დაცულია</span>
        <div class="footer-links">
          <a href="/about.html">აკადემია</a>
          <a href="/course.html">კურსი</a>
          <a href="/blog/">სტატიები</a>
          <a href="/referrals.html">რესურსები</a>
        </div>
      </div>
      <div class="wrap" style="margin-top:14px; padding-top:14px; border-top:0.5px solid var(--border);">
        <div class="footer-links" style="font-size:12px;">
          <a href="/legal/risk-disclosure.html">რისკის განმარტება</a>
          <a href="/legal/terms.html">წესები და პირობები</a>
          <a href="/legal/affiliate-disclosure.html">პარტნიორული ბმულები</a>
        </div>
      </div>
    `;
  }

  // Coalesce simultaneous requests only; never persist authorization decisions.
  let sessionInFlight = null;
  let verifiedUserInFlight = null;
  const adminInFlight = new Map();
  function getUser(){
    if (!sessionInFlight) {
      const request = (async()=>{
        const { data: { session } } = await sb.auth.getSession();
        return session && session.user ? session.user : null;
      })().finally(()=>{if(sessionInFlight===request)sessionInFlight=null;});
      sessionInFlight=request;
    }
    return sessionInFlight;
  }

  function getVerifiedUser(){
    if(!verifiedUserInFlight){
      const request=sb.auth.getUser().finally(()=>{if(verifiedUserInFlight===request)verifiedUserInFlight=null;});
      verifiedUserInFlight=request;
    }
    return verifiedUserInFlight;
  }

  async function isAdmin(userId){
    if (!userId) return false;
    if(adminInFlight.has(userId))return adminInFlight.get(userId);
    const request = (async()=>{
      try {
        const { data, error } = await sb.from('profiles').select('is_admin').eq('id', userId).single();
        if (error) return false;
        return !!(data && data.is_admin);
      } catch(e){ return false; }
    })().finally(()=>{if(adminInFlight.get(userId)===request)adminInFlight.delete(userId);});
    adminInFlight.set(userId,request);
    return request;
  }
  // Discard pending permission reads on a sign-out or account switch.
  let permissionUserId = null;
  sb.auth.onAuthStateChange((event,session)=>{
    const id=session?.user?.id||null;
    if(event==='SIGNED_OUT'||permissionUserId!==id){adminInFlight.clear();sessionInFlight=null;verifiedUserInFlight=null;}
    permissionUserId=id;
  });

  async function ensureProfile(user){
    if (!user) return;
    try {
      await sb.from('profiles').upsert({ id: user.id, display_name: user.email }, { onConflict: 'id', ignoreDuplicates: true });
    } catch(e){ /* profile უკვე არსებობს ან RLS არ უშვებს - უსაფრთხოდ იგნორირდება */ }
  }

  // კომპაქტური ავტორიზაციის ვიჯეტი - გამოიყენება კომენტარებზე და Admin გვერდზე.
  // container-ში რენდერავს login/register ფორმას; წარმატებული შესვლის შემდეგ
  // იძახებს onAuthChange(user)-ს.
  function renderAuthWidget(container, onAuthChange){
    let mode = 'login'; // 'login' | 'register' | 'verify'
    let pendingEmail = '';

    function render(){
      if (mode === 'login'){
        container.innerHTML = `
          <form id="ta-login-form" class="card" style="max-width:380px;">
            <div class="serif" style="font-size:16px; font-weight:600; margin-bottom:14px;">შესვლა კომენტარისთვის</div>
            <div style="margin-bottom:10px;"><label class="field-label">Email</label><input class="input" type="email" name="email" required/></div>
            <div style="margin-bottom:14px;"><label class="field-label">პაროლი</label><input class="input" type="password" name="password" required/></div>
            <div id="ta-auth-msg"></div>
            <button type="submit" class="btn btn-primary" style="width:100%;">შესვლა</button>
            <div style="margin-top:12px; font-size:13px;"><a href="#" id="ta-to-recovery" style="color:var(--accent);">დაგავიწყდათ პაროლი?</a></div>
            <div style="margin-top:12px; font-size:13px; color:var(--text3);">არ გაქვთ ანგარიში? <a href="#" id="ta-to-register" style="color:var(--accent);">დარეგისტრირდით</a></div>
          </form>
        `;
        container.querySelector('#ta-login-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const msg = container.querySelector('#ta-auth-msg');
          msg.innerHTML = '';
          const { data, error } = await sb.auth.signInWithPassword({ email: fd.get('email'), password: fd.get('password') });
          if (error){ msg.innerHTML = `<div class="status-msg status-error">${escapeHtml(error.message)}</div>`; return; }
          await ensureProfile(data.user);
          trackEvent('login', { method: 'password' });
          onAuthChange(data.user);
        });
        container.querySelector('#ta-to-recovery').onclick = (e) => { e.preventDefault(); mode = 'recovery'; render(); };
        container.querySelector('#ta-to-register').onclick = (e) => { e.preventDefault(); mode = 'register'; render(); };
      } else if (mode === 'recovery'){
        container.innerHTML = `
          <form id="ta-recovery-form" class="card" style="max-width:380px;">
            <div class="serif" style="font-size:17px;font-weight:600;margin-bottom:10px;">პაროლის აღდგენა</div>
            <p style="font-size:13px;color:var(--text2);line-height:1.6;margin-bottom:14px;">შეიყვანეთ ანგარიშის ელფოსტა. გამოგიგზავნით ბმულს, რომლითაც ახალ პაროლს დააყენებთ.</p>
            <div style="margin-bottom:13px;"><label class="field-label">ელფოსტა</label><input class="input" type="email" name="email" autocomplete="email" required/></div>
            <div id="ta-recovery-msg" role="status" aria-live="polite"></div>
            <button type="submit" class="btn btn-primary" style="width:100%;">აღდგენის ბმულის გაგზავნა</button>
            <div style="margin-top:13px;font-size:13px;"><a href="#" id="ta-back-login" style="color:var(--accent);">← შესვლაზე დაბრუნება</a></div>
          </form>`;
        container.querySelector('#ta-back-login').onclick = e=>{e.preventDefault();mode='login';render()};
        container.querySelector('#ta-recovery-form').addEventListener('submit',async e=>{
          e.preventDefault();
          const form=e.currentTarget,button=form.querySelector('[type=submit]'),msg=form.querySelector('#ta-recovery-msg');
          button.disabled=true;msg.textContent='მოთხოვნა იგზავნება...';
          try{
            const email=new FormData(form).get('email').trim();
            const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:window.location.origin+'/reset-password.html'});
            if(error)throw error;
            msg.textContent='თუ ამ ელფოსტაზე ანგარიში არსებობს, პაროლის აღდგენის ბმული გამოგზავნილია. შეამოწმეთ Inbox და Spam.';
          }catch(error){
            msg.textContent=error.message||'გაგზავნა ვერ მოხერხდა. სცადეთ მოგვიანებით.';
          }finally{button.disabled=false}
        });
      } else if (mode === 'register'){
        container.innerHTML = `
          <form id="ta-register-form" class="card" style="max-width:380px;">
            <div class="serif" style="font-size:16px; font-weight:600; margin-bottom:14px;">რეგისტრაცია</div>
            <div style="margin-bottom:10px;"><label class="field-label">სახელი</label><input class="input" type="text" name="name" required/></div>
            <div style="margin-bottom:10px;"><label class="field-label">Email</label><input class="input" type="email" name="email" required/></div>
            <div style="margin-bottom:14px;"><label class="field-label">პაროლი</label><input class="input" type="password" name="password" minlength="6" required/></div>
            <div id="ta-auth-msg"></div>
            <button type="submit" class="btn btn-primary" style="width:100%;">რეგისტრაცია</button>
            <div style="margin-top:12px; font-size:13px; color:var(--text3);">უკვე გაქვთ ანგარიში? <a href="#" id="ta-to-login" style="color:var(--accent);">შედით</a></div>
          </form>
        `;
        container.querySelector('#ta-register-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const msg = container.querySelector('#ta-auth-msg');
          msg.innerHTML = '';
          const { data, error } = await sb.auth.signUp({ email: fd.get('email'), password: fd.get('password'), options: { data: { display_name: fd.get('name') } } });
          if (error){ msg.innerHTML = `<div class="status-msg status-error">${escapeHtml(error.message)}</div>`; return; }
          pendingEmail = fd.get('email');
          mode = 'verify'; render();
        });
        container.querySelector('#ta-to-login').onclick = (e) => { e.preventDefault(); mode = 'login'; render(); };
      } else if (mode === 'verify'){
        container.innerHTML = `
          <form id="ta-verify-form" class="card" style="max-width:380px;">
            <div class="serif" style="font-size:16px; font-weight:600; margin-bottom:10px;">დაადასტურეთ Email</div>
            <div style="font-size:13px; color:var(--text2); margin-bottom:14px;">კოდი გამოგზავნილია მისამართზე ${escapeHtml(pendingEmail)}</div>
            <input class="input" type="text" name="token" placeholder="დამადასტურებელი კოდი" required style="margin-bottom:14px;"/>
            <div id="ta-auth-msg"></div>
            <button type="submit" class="btn btn-primary" style="width:100%;">დადასტურება</button>
          </form>
        `;
        container.querySelector('#ta-verify-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const msg = container.querySelector('#ta-auth-msg');
          const { data, error } = await sb.auth.verifyOtp({ email: pendingEmail, token: fd.get('token'), type: 'signup' });
          if (error){ msg.innerHTML = `<div class="status-msg status-error">${escapeHtml(error.message)}</div>`; return; }
          await ensureProfile(data.user);
          trackEvent('sign_up', { method: 'email' });
          onAuthChange(data.user);
        });
      }
    }
    render();
  }

  // სქროლზე გამოჩენადი ელემენტების ამამუშავებელი - ნებისმიერ გვერდზე
  // საკმარისია `.io-reveal` კლასის დამატება ელემენტზე (და სურვილისამებრ
  // `data-delay="120"` მილიწამებში), ეს ფუნქცია თავად ამატებს `.io-in`-ს,
  // როცა ელემენტი ეკრანზე შემოდის.
  function initScrollReveal(){
    const els = document.querySelectorAll('.io-reveal');
    if (!els.length) return;
    if (!('IntersectionObserver' in window)){ els.forEach(el => el.classList.add('io-in')); return; }
    const io = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting){
          const delay = entry.target.dataset.delay ? Number(entry.target.dataset.delay) : 0;
          setTimeout(() => entry.target.classList.add('io-in'), delay);
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
    els.forEach(el => io.observe(el));
  }

  // ფონური ambient-ნათების ინექცია (ერთხელ გვერდზე) - სუფთა დეკორაცია, კონტენტს არ ეხება
  function mountAmbient(){
    if (document.querySelector('.ambient-glow')) return;
    const el = document.createElement('div');
    el.className = 'ambient-glow';
    el.innerHTML = '<span></span><span></span><span></span>';
    document.body.prepend(el);
  }

  // რიცხვების ეტაპობრივი "დათვლა" 0-დან target-მდე, სქროლზე გამოჩენისას.
  // გამოყენება: <span class="count-up" data-target="100" data-suffix="+"></span>
  function initCountUp(){
    const els = document.querySelectorAll('.count-up[data-target]');
    if (!els.length) return;
    const animate = (el) => {
      const target = Number(el.dataset.target) || 0;
      const suffix = el.dataset.suffix || '';
      const dur = 1400;
      const start = performance.now();
      function step(now){
        const p = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(eased * target) + suffix;
        if (p < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    };
    if (!('IntersectionObserver' in window)){ els.forEach(el => animate(el)); return; }
    const io = new IntersectionObserver((entries) => {
      entries.forEach(entry => { if (entry.isIntersecting){ animate(entry.target); io.unobserve(entry.target); } });
    }, { threshold: 0.4 });
    els.forEach(el => io.observe(el));
  }

  // განმეორებადი reveal - ყოველ ჯერზე ცოცხლდება, როცა ელემენტი
  // ეკრანზე შემოდის (მათ შორის ხელახლა, თუ სქროლით გავედით და დავბრუნდით)
  function initScrollRevealRepeat(){
    const els = document.querySelectorAll('.io-reveal-repeat');
    if (!els.length) return;
    if (!('IntersectionObserver' in window)){ els.forEach(el => el.classList.add('io-in')); return; }
    const io = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        const el = entry.target;
        if (entry.isIntersecting){
          const delay = el.dataset.delay ? Number(el.dataset.delay) : 0;
          clearTimeout(el._taRevealTimer);
          el._taRevealTimer = setTimeout(() => el.classList.add('io-in'), delay);
        } else {
          clearTimeout(el._taRevealTimer);
          el.classList.remove('io-in');
        }
      });
    }, { threshold: 0.2 });
    els.forEach(el => io.observe(el));
  }

  // ვიდეოს ატვირთვა Supabase Storage-ში (testimonials bucket) და
  // საჯარო ბმულის დაბრუნება. onProgress(pct) - სურვილისამებრ callback.
  async function uploadVideoFile(file){
    const ext = (file.name.split('.').pop() || 'mp4').toLowerCase();
    const path = `${Date.now()}-${Math.random().toString(36).slice(2,8)}.${ext}`;
    const { error } = await sb.storage.from('testimonials').upload(path, file, {
      cacheControl: '3600', upsert: false, contentType: file.type || 'video/mp4'
    });
    if (error) throw error;
    const { data } = sb.storage.from('testimonials').getPublicUrl(path);
    return data.publicUrl;
  }

  return { sb, escapeHtml, fmtDate, withTimeout, CATEGORY_LABELS, mountNav, mountFooter, getUser, getVerifiedUser, isAdmin, ensureProfile, renderAuthWidget, initScrollReveal, initScrollRevealRepeat, mountAmbient, initCountUp, uploadVideoFile, trackEvent, initNavScrollEffects, mountScrollProgress };
})();


/* Admin toolbar is available from any page that loads the common site script.
 * The actual edit permission is always verified server-side through RLS. */
(function mountAdminModeScript(){
  if(/^\/forum(?:\/|$)/.test(location.pathname)||document.querySelector('script[data-ta-inline-admin-script]'))return;
  const script=document.createElement('script');
  script.src='/assets/site-admin-mode.js?v=forum-1';
  script.defer=true;
  script.dataset.taInlineAdminScript='true';
  document.head.appendChild(script);
})();
