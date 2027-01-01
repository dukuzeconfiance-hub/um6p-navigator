/* Anonymous visit statistics for the campus map (user, 2026-12-31). Shared by the simple, realistic and green page; loaded before app.js.
   Sends to the user's own Google Sheet (NAVIGATOR/DASHBOARD/Code.gs). While SEND_TO is empty nothing is recorded or sent.
   Recorded: length of the visit, phone type, language, time zone, searches, places, directions, views, pictures per second, errors. Never: name, email, IP address, position, or a number that recognises a person.
   Not recorded: visitors who switched it off (line under the search list, or the address with ?stats=off), browsers that ask not to be tracked, localhost (except with ?stats=test). */
const SEND_TO = 'https://script.google.com/macros/s/AKfycbzTaXimTb451kalfyvr1E7mlI5lh4ydkTVGSIpGiiwoi0kgKuOP4tDAws1OM3gXVZHOOg/exec';
const stats = (() => {
  const off = {add() {}}, q = new URLSearchParams(location.search).get('stats'), get = k => { try { return localStorage.getItem(k); } catch { return null; } }, set = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  if (q === 'off' || q === 'on') set('um6p-stats', q);
  const url = SEND_TO || (q === 'test' && window.STATS_TEST) || '', local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
  if (!url || (local && q !== 'test')) return off;
  const no = () => get('um6p-stats') === 'off' || navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';
  const $ = id => document.getElementById(id), GAP = 30 * 60e3, day = new Date().toDateString();
  let S, last = Date.now(), touched = Date.now(), box = [], dirty = true;
  function device() {
    const a = navigator.userAgent; return /iPhone|iPod/.test(a) ? 'iPhone' : /iPad/.test(a) || (/Macintosh/.test(a) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(a) ? (/Mobile/.test(a) ? 'Android phone' : 'Android tablet') : 'Computer';
  }
  function browser() { const a = navigator.userAgent; return /Edg/.test(a) ? 'Edge' : /SamsungBrowser/.test(a) ? 'Samsung' : /OPR|Opera/.test(a) ? 'Opera' : /Firefox|FxiOS/.test(a) ? 'Firefox' : /Instagram|FBAN|FBAV|WhatsApp/.test(a) ? 'Inside an app' : /Chrome|CriOS/.test(a) ? 'Chrome' : /Safari/.test(a) ? 'Safari' : 'Other'; }
  function fresh() {
    let m = {}; try { m = JSON.parse(get('um6p-visits')) || {}; } catch {} const n = (m.n | 0) + 1, today = m.day !== day; set('um6p-visits', JSON.stringify({n, day}));      // only how many visits, no number that recognises the phone
    let from = ''; try { const h = document.referrer && new URL(document.referrer).hostname; if (h && h !== location.hostname) from = h; } catch {}
    S = {v: 1, id: 'v' + [...crypto.getRandomValues(new Uint8Array(10))].map(x => (x % 36).toString(36)).join(''), seq: 0, page: /\/green\//.test(location.pathname) ? 'Green' : /\/real\//.test(location.pathname) ? 'Realistic' : 'Simple',
      n: Math.min(n, 999), today: today ? 1 : 0, dev: device(), br: browser(), lang: (navigator.language || '').slice(0, 2).toLowerCase(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '', w: innerWidth, h: innerHeight, from,
      load: 0, secs: 0, eye: 0, far: 0, top: 0, fps: 0, low: 0, lite: 0, gps: 'unknown', places: 0, routes: 0, starts: 0, done: 0, finds: 0, errs: 0}; box = [];
  }
  fresh.keep = () => { try { sessionStorage.setItem('um6p-visit', JSON.stringify({t: Date.now(), path: location.pathname, S})); } catch {} };
  try { const o = JSON.parse(sessionStorage.getItem('um6p-visit')); if (o && o.path === location.pathname && Date.now() - o.t < GAP && !no()) S = o.S; } catch {}      // the page was only reloaded: the same visit goes on
  if (!S && !no()) fresh(); if (!S) { fresh(); try { localStorage.removeItem('um6p-visits'); } catch {} }
  const COUNT = {place: 'places', route: 'routes', start: 'starts', arrive: 'done', search: 'finds', error: 'errs', loadfail: 'errs'};
  function add(k, a = '', b = '') { if (no() || S.seq > 390) return; if (COUNT[k]) S[COUNT[k]]++; if (box.length < 60) box.push([S.secs, k, String(a).slice(0, 80), typeof b === 'number' ? Math.round(b) : String(b).slice(0, 80)]); dirty = true; }
  function send(bye) {
    if (no() || !dirty || S.seq > 400) return; S.seq++; const body = JSON.stringify({...S, ev: box}); box = []; dirty = false; fresh.keep();
    if (!(bye && navigator.sendBeacon && navigator.sendBeacon(url, body))) fetch(url, {method: 'POST', mode: 'no-cors', body, keepalive: true}).catch(() => {});      // text/plain: no question to the server first
  }
  // ---------- seconds, views, pictures per second ----------
  let frames = 0, t0 = 0, sum = 0, cnt = 0, was = '';
  requestAnimationFrame(function f(t) {
    requestAnimationFrame(f); if (!t0) t0 = t; frames++; const d = t - t0; if (d < 1000) return; const r = frames * 1000 / d; frames = 0; t0 = t;
    if (d < 1500 && window.nav && !document.hidden && !document.body.classList.contains('top') && S.secs > 5) { sum += r; cnt++; S.fps = Math.round(sum / cnt); S.low = S.low ? Math.min(S.low, Math.round(r)) : Math.round(r); if (nav.look3 && nav.look3.own.lite.value) S.lite = 1; }
  });
  for (const e of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(e, () => touched = Date.now(), {passive: true, capture: true});
  setInterval(() => {
    if (document.hidden) return; const now = Date.now(); last = now; const N = window.nav; if (!N) return; if (!S.load) S.load = Math.max(1, Math.round(performance.now() / 1000));
    const at = N.me.u.toFixed(0) + N.me.v.toFixed(0); if (at !== was) { was = at; touched = now; } if (now - touched > 180e3) return;                         // three minutes without touching or moving: the phone just lies there
    S.secs++; S[document.body.classList.contains('top') ? 'top' : N.F.on || N.Z.d > 4 ? 'far' : 'eye']++; dirty = true;
    S.gps = N.real.fix ? (N.real.out ? 'outside' : S.gps === 'outside' && N.real.out ? 'outside' : 'on campus') : S.gps === 'unknown' && N.real.off ? 'off' : S.gps;
    if (S.secs === 8 || S.secs % 60 === 0) send();
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { flush(); last = Date.now(); send(true); } else if (Date.now() - last > GAP) { fresh(); sum = cnt = 0; dirty = true; } });
  addEventListener('pagehide', () => { flush(); send(true); });
  addEventListener('error', e => { if (e.message && S.errs < 5) add('error', e.message, (e.filename || '').split('/').pop() + ':' + (e.lineno || 0)); });
  // ---------- searches: the text after a short pause, and how many results it gave ----------
  let typed = '', wait = 0, sent = ''; const results = () => document.querySelectorAll('#list > button').length;
  function flush() { clearTimeout(wait); if (typed.length > 1 && typed !== sent) { sent = typed; add('search', typed.toLowerCase(), results()); } typed = ''; }
  $('find').addEventListener('input', e => { typed = e.target.value.trim(); clearTimeout(wait); wait = setTimeout(flush, 1800); }); $('list').addEventListener('click', flush, true); $('closeList').addEventListener('click', flush, true); $('open').addEventListener('click', () => sent = '');
  // ---------- the visitor is told, and can switch it off ----------
  const p = document.createElement('p'), b = document.createElement('button'), say = document.createElement('span'); p.style.cssText = 'margin:0;padding:8px 16px calc(8px + env(safe-area-inset-bottom));display:flex;gap:10px;align-items:center;font-size:13px;color:var(--soft);border-top:1px solid var(--line)'; b.style.cssText = 'text-decoration:underline;padding:8px 4px';
  const show = () => { const o = get('um6p-stats') === 'off'; say.textContent = o ? 'Anonymous visit statistics are off' : 'Anonymous visit statistics help improve this map'; b.textContent = o ? 'Turn on' : 'Turn off'; }; b.onclick = () => { set('um6p-stats', get('um6p-stats') === 'off' ? 'on' : 'off'); box = []; show(); }; show(); p.append(say, b); $('places').append(p);
  return {add, send, get now() { return S; }};
})();
