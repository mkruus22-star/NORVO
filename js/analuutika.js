/* NORVO: küpsiste nõusolek + Meta Pixel + Google Analytics 4 (koos serveripoolse saatmisega /api/sundmus).
   Ilma külastaja nõusolekuta ei laadita ega saadeta midagi. ID-d tulevad Cloudflare'i seadetest (GET /api/sundmus). */
(function(){
  'use strict';
  var KEY = 'norvo-nousolek', VER = 1, MAX_AGE = 180 * 864e5;      // küsime uuesti 180 päeva pärast
  var en = document.documentElement.lang === 'en';
  var embed = window.self !== window.top;
  // pakkumise lingi aadressis (#pakkumine=…) on kliendi andmed: seal ei jälgita midagi
  var isPrivate = function(){ return location.hash.indexOf('pakkumine=') > -1; };
  var cleanUrl = function(){ return location.origin + location.pathname + location.search; };

  // Konfiguraator avalehe raamis: kasutame avalehe jälgimist, et sündmusi ei tekiks topelt
  if (embed){
    window.norvoTrack = function(){ try { if (window.parent.norvoTrack && window.parent.location.origin === location.origin) window.parent.norvoTrack.apply(null, arguments); } catch(e){} };
    return;
  }

  var T = en ? {
    title:'Cookies', text:'With your consent we use analytics cookies to improve the website and marketing cookies to measure our ads. Nothing is loaded before you choose.',
    textA:'With your consent we use analytics cookies to improve the website. Nothing is loaded before you choose.', textM:'With your consent we use marketing cookies to measure our ads. Nothing is loaded before you choose.',
    more:'Privacy policy', href:'/en/privacy/', all:'Accept all', none:'Only necessary', set:'Settings', save:'Save choice',
    a:'Analytics', ad:'Google Analytics: how visitors use the site', m:'Marketing', md:'Meta (Facebook, Instagram): ad measurement and audiences', n:'Necessary', nd:'Always on: remembers your cookie choice', link:'Cookie settings'
  } : {
    title:'Küpsised', text:'Sinu nõusolekul kasutame analüütikaküpsiseid, et veebilehte paremaks teha, ja turundusküpsiseid, et mõõta oma reklaame. Enne sinu valikut ei laadita midagi.',
    textA:'Sinu nõusolekul kasutame analüütikaküpsiseid, et veebilehte paremaks teha. Enne sinu valikut ei laadita midagi.', textM:'Sinu nõusolekul kasutame turundusküpsiseid, et mõõta oma reklaame. Enne sinu valikut ei laadita midagi.',
    more:'Privaatsuspoliitika', href:'/privaatsus/', all:'Luban kõik', none:'Ainult vajalikud', set:'Seaded', save:'Salvesta valik',
    a:'Analüütika', ad:'Google Analytics: kuidas külastajad lehte kasutavad', m:'Turundus', md:'Meta (Facebook, Instagram): reklaamide mõõtmine ja sihtrühmad', n:'Vajalikud', nd:'Alati sees: jätab meelde sinu küpsisevaliku', link:'Küpsiste seaded'
  };

  var cfg = null, consent = read(), loaded = {ga:false, px:false}, queue = [];
  function read(){ try { var c = JSON.parse(localStorage.getItem(KEY)); return c && c.v === VER && Date.now() - c.t < MAX_AGE ? c : null; } catch(e){ return null; } }
  function cookie(n){ var m = document.cookie.match('(?:^|; )' + n + '=([^;]*)'); return m ? decodeURIComponent(m[1]) : ''; }
  function uid(){ return window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2); }
  function script(src){ var s = document.createElement('script'); s.async = true; s.src = src; document.head.appendChild(s); }

  /* ---- teenuste laadimine (ainult nõusolekuga) ---- */
  function gtag(){ window.dataLayer.push(arguments); }
  function start(){
    if (!cfg || !consent || isPrivate()) return;
    if (consent.a && cfg.ga && !loaded.ga){
      loaded.ga = true;
      window.dataLayer = window.dataLayer || []; window.gtag = gtag;
      var ads = consent.m ? 'granted' : 'denied';
      gtag('consent', 'default', {analytics_storage:'granted', ad_storage:ads, ad_user_data:ads, ad_personalization:ads});
      gtag('js', new Date());
      gtag('config', cfg.ga, {page_location:cleanUrl()});          // saadab ka page_view
      script('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(cfg.ga));
    }
    if (consent.m && cfg.px && !loaded.px){
      loaded.px = true;
      /* eslint-disable */
      !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
      /* eslint-enable */
      fbq('set', 'autoConfig', false, cfg.px);                     // nuppude ja vormide automaatset kogumist ei kasuta
      fbq('init', cfg.px);
      send('PageView', null, {}, null);
    }
    var q = queue; queue = []; q.forEach(function(a){ window.norvoTrack.apply(null, a); });
  }

  function whenCookie(n, cb){ var i = 0; (function f(){ if (cookie(n) || i++ > 12) cb(); else setTimeout(f, 250); })(); }
  function gaIds(cb){
    var done = false, r = {}, end = function(){ if (!done){ done = true; cb(r); } };
    if (!loaded.ga) return end();
    var n = 0; ['client_id', 'session_id'].forEach(function(k){ gtag('get', cfg.ga, k, function(v){ r[k] = String(v || ''); if (++n === 2) end(); }); });
    setTimeout(end, 2000);                                         // reklaamiblokeerija puhul
  }

  /* Üks sündmus: Pixel (brauser) + CAPI (server) sama event_id-ga; GA4 kas serverist või brauserist, mitte mõlemast */
  function send(meta, ga, params, user){
    var id = uid(), px = loaded.px && meta, gaOn = loaded.ga && ga;
    if (px) fbq(/^(PageView|Lead|Contact|ViewContent)$/.test(meta) ? 'track' : 'trackCustom', meta, metaData(params), {eventID:id});
    var viaServer = gaOn && cfg.mp;
    if (gaOn && !viaServer) gtag('event', ga, params);
    var capi = px && cfg.capi;
    if (!capi && !viaServer) return;
    gaIds(function(g){
      if (viaServer && !g.client_id){ viaServer = false; if (!capi) return; }
      var go = function(){
        var b = {id:id, url:location.origin + location.pathname, params:params || {}};
        if (capi) b.meta = {name:meta, fbp:cookie('_fbp'), fbc:cookie('_fbc'), user:user || {}};
        if (viaServer) b.ga = {name:ga, cid:g.client_id, sid:g.session_id, ads:!!consent.m};
        fetch('/api/sundmus', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(b), keepalive:true}).catch(function(){});
      };
      if (capi) whenCookie('_fbp', go); else go();
    });
  }
  function metaData(p){ var d = {}; p = p || {}; if (p.value > 0){ d.value = p.value; d.currency = 'EUR'; } if (p.model) d.content_name = 'NORVO ' + p.model; if (p.form) d.content_category = p.form; return d; }

  // norvoTrack('lead', {form, model, size, value, currency}, {em, ph, name, city}) | norvoTrack('contact', {method})
  window.norvoTrack = function(type, params, user){
    if (!consent || (!consent.a && !consent.m)) return;
    if (!cfg){ queue.push([type, params, user]); return; }
    if (type === 'lead') send('Lead', 'generate_lead', params, user);
    else if (type === 'contact') send('Contact', 'contact_click', params, null);
  };

  document.addEventListener('click', function(e){
    var a = e.target.closest && e.target.closest('a[href^="tel:"],a[href^="mailto:info@norvo.ee"]');
    if (a) window.norvoTrack('contact', {method:a.protocol === 'tel:' ? 'phone' : 'email'});
  });

  /* ---- nõusoleku riba ---- */
  var box;
  function wipe(){
    var host = location.hostname.replace(/^www\./, '');
    document.cookie.split('; ').forEach(function(c){ var n = c.split('=')[0]; if (/^(_ga|_gid|_fbp|_fbc)/.test(n)) ['', '; domain=.' + host, '; domain=' + host].forEach(function(d){ document.cookie = n + '=; Max-Age=0; path=/' + d; }); });
  }
  function choose(a, m){
    a = !!(a && cfg.ga); m = !!(m && cfg.px);                       // luba kehtib ainult teenustele, mille kohta küsiti
    var before = consent, had = before && ((before.a && !a) || (before.m && !m));
    consent = {v:VER, t:Date.now(), a:a, m:m, qa:!!cfg.ga, qm:!!cfg.px};
    try { localStorage.setItem(KEY, JSON.stringify(consent)); } catch(e){}
    if (box){ box.remove(); box = null; }
    if (had){ wipe(); location.reload(); return; }                 // tagasivõtmine peatab juba laetud teenused
    if (loaded.ga) gtag('consent', 'update', {ad_storage:m ? 'granted' : 'denied', ad_user_data:m ? 'granted' : 'denied', ad_personalization:m ? 'granted' : 'denied'});
    start();
  }
  function css(){
    if (document.getElementById('nk-css')) return;
    var s = document.createElement('style'); s.id = 'nk-css';
    s.textContent = '.nk{position:fixed;z-index:90;left:16px;right:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));max-width:460px;max-height:calc(100vh - 32px);overflow:auto;padding:22px;background:#fff;color:#1B2420;border:1px solid rgba(27,36,32,.14);box-shadow:0 18px 50px rgba(27,36,32,.24);font:400 14px/1.55 Manrope,Arial,sans-serif}'
      + '.nk *{box-sizing:border-box}.nk h2{margin:0 0 6px;font:500 26px/1.1 "Cormorant Garamond",Georgia,serif;color:inherit}.nk p{margin:0 0 16px;color:#5F625C}.nk a{color:#26372F}'
      + '.nk-b{display:grid;grid-template-columns:1fr 1fr;gap:8px}.nk button{min-height:46px;padding:10px 12px;border:1px solid #26372F;background:#26372F;color:#fff;font:600 14px/1.2 Manrope,Arial,sans-serif;cursor:pointer;border-radius:0}'
      + '.nk button.t{grid-column:1/-1;min-height:40px;background:none;color:#26372F;border:0;text-decoration:underline;font-weight:500}.nk :focus-visible{outline:2px solid #26372F;outline-offset:2px}'
      + '.nk label{display:grid;grid-template-columns:20px 1fr;gap:10px;padding:10px 0;border-top:1px solid rgba(27,36,32,.14)}.nk input{width:18px;height:18px;margin:2px 0 0;accent-color:#26372F}.nk small{display:block;color:#5F625C;font-size:13px}.nk-o{margin-bottom:14px}';
    document.head.appendChild(s);
  }
  function banner(open){
    css(); if (box) box.remove();
    box = document.createElement('div'); box.className = 'nk'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', T.title); box.tabIndex = -1;
    var row = function(k, t, d, on, dis){ return '<label><input type="checkbox" data-k="' + k + '"' + (on ? ' checked' : '') + (dis ? ' disabled' : '') + '><span><b>' + t + '</b><small>' + d + '</small></span></label>'; };
    box.innerHTML = '<h2>' + T.title + '</h2><p>' + (cfg.ga && cfg.px ? T.text : cfg.ga ? T.textA : T.textM) + ' <a href="' + T.href + '">' + T.more + '</a></p>'
      + '<div class="nk-o"' + (open ? '' : ' hidden') + '>' + row('n', T.n, T.nd, true, true) + (cfg.ga ? row('a', T.a, T.ad, consent && consent.a) : '') + (cfg.px ? row('m', T.m, T.md, consent && consent.m) : '') + '</div>'
      + '<div class="nk-b"><button type="button" data-c="none">' + T.none + '</button><button type="button" data-c="all">' + T.all + '</button><button type="button" class="t" data-c="' + (open ? 'save' : 'set') + '">' + (open ? T.save : T.set) + '</button></div>';
    box.addEventListener('click', function(e){
      var c = e.target.getAttribute && e.target.getAttribute('data-c'); if (!c) return;
      if (c === 'all') choose(true, true);
      else if (c === 'none') choose(false, false);
      else if (c === 'set'){ box.querySelector('.nk-o').hidden = false; e.target.setAttribute('data-c', 'save'); e.target.textContent = T.save; }
      else { var on = function(k){ var i = box.querySelector('[data-k=' + k + ']'); return !!i && i.checked; }; choose(on('a'), on('m')); }
    });
    document.body.appendChild(box); if (open) box.focus();
  }

  /* ---- käivitus: kui ID-sid pole seadistatud, ei näidata ka riba ---- */
  fetch('/api/sundmus').then(function(r){ return r.ok ? r.json() : null; }).then(function(c){
    if (!c || (!c.ga && !c.px)) return;
    cfg = c;
    document.querySelectorAll('[data-kypsised]').forEach(function(l){ l.hidden = false; l.addEventListener('click', function(e){ e.preventDefault(); banner(true); }); });
    var asked = consent && (!cfg.ga || consent.qa) && (!cfg.px || consent.qm);   // uue teenuse lisandumisel küsime uuesti
    if (consent) start();
    if (!asked && !isPrivate()) banner(false);
  }).catch(function(){});
})();
