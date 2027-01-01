/* UM6P campus navigator, realistic version of the whole campus. Made from app.js of the folder above: loading, scene, sun, speed steps and limits differ; the look and the loading near the visitor are in look.js.
   Frame: u along the campus streets, v across them, in metres. In three.js x = u, y = up, z = -v.
   Yaw 0 looks along +v and grows clockwise. True north is at yaw 41.45 degrees.
   campus.json, the .bin files and the pictures come from SCRIPTS/navigator/pack_real.py, map.jpg from render_map.py. */
{
const $ = id => document.getElementById(id), T = THREE, EYE = 1.7, WALK = 4, RUN = 11, TURN = 41.45 * Math.PI / 180, KEY = 'um6p-real-test';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const me = {u: -8, v: 14, y: 0, yaw: 1.42, pitch: .06};
let D, look3, G, floor, cost, scene, cam, ren, sun, route = null, offer = null, lead, beacon, pick = null, auto = false, run = false, top3 = false, going = false;
const mapImg = new Image(), keys = {};

// ---------- loading ----------
async function load() {
  D = await (await fetch('campus.json')).json(); G = D.grid;
  try { D.more = await (await fetch('places.json')).json(); } catch { D.more = {names: {}, more: [], services: []}; }
  const r = await fetch('campus.bin'); if (!r.ok) throw new Error('campus.bin ' + r.status);
  const rd = r.body.getReader(), parts = []; let got = 0;
  for (;;) {
    const {done, value} = await rd.read(); if (done) break;
    parts.push(value); got += value.length; const f = Math.min(1, got / D.bytes);
    $('bar').firstChild.style.width = f * 100 + '%'; $('status').textContent = Math.round(f * 100) + '%';
  }
  return LOOK.unzip(new Blob(parts));
}

// ---------- scene ----------
async function build(buf) {
  floor = new Int16Array(buf, G.floor, G.nx * G.ny); cost = new Uint8Array(buf, G.cost, G.nx * G.ny);
  morePlaces(); scene = new T.Scene(); cam = new T.PerspectiveCamera(68, 1, .2, 2600); cam.rotation.order = 'YXZ';
  ren = new T.WebGLRenderer({canvas: $('view'), antialias: true, powerPreference: 'high-performance'});
  ren.setClearColor('#8d6d50', 1); ren.shadowMap.enabled = true; ren.shadowMap.type = T.PCFSoftShadowMap; ren.shadowMap.autoUpdate = false;
  sun = new T.DirectionalLight('#fff', 1); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .06;
  Object.assign(sun.shadow.camera, {left: -95, right: 95, top: 95, bottom: -95, near: 1, far: 420}); scene.add(sun, sun.target);
  look3 = await LOOK.load(D, buf); scene.add(look3.group);
  lead = GUIDE.make(scene); beacon = lead.beacon;
}
let shU = 1e9, shV = 1e9, shR = 0;
function shade(u, v, R) {                                                 // shadows only around the part that is seen
  if (R === shR && Math.hypot(u - shU, v - shV) < R * .15) return; const f = R / 95, c = sun.shadow.camera; if (R !== shR) { Object.assign(c, {left: -R, right: R, top: R, bottom: -R, far: 420 * f}); c.updateProjectionMatrix(); } shU = u; shV = v; shR = R;
  sun.target.position.set(u, 0, -v); sun.position.set(u, 0, -v).addScaledVector(look3.own.sunD.value, 210 * f); look3.own.shC.value.set(u, -v); look3.own.shR.value = R; sun.target.updateMatrixWorld(); ren.shadowMap.needsUpdate = true;
}

// ---------- walking ----------
const cellOf = (u, v) => { const i = Math.floor((u - G.u) / G.cs), j = Math.floor((v - G.v) / G.cs); return i < 0 || j < 0 || i >= G.nx || j >= G.ny ? -1 : j * G.nx + i; };
const uOf = c => G.u + (c % G.nx + .5) * G.cs, vOf = c => G.v + (Math.floor(c / G.nx) + .5) * G.cs;
function near(u, v, rad = 60, most = 255) {                             // closest free cell; most = 200: on paving only
  let best = -1, bd = 1e9; const ci = Math.floor((u - G.u) / G.cs), cj = Math.floor((v - G.v) / G.cs), R = Math.ceil(rad / G.cs);
  for (let r = 0; r <= R && r <= bd + 1; r++) for (let k = -r; k <= r; k++) for (const [i, j] of [[ci + k, cj - r], [ci + k, cj + r], [ci - r, cj + k], [ci + r, cj + k]]) {
    if (i < 0 || j < 0 || i >= G.nx || j >= G.ny || !cost[j * G.nx + i] || cost[j * G.nx + i] > most) continue; const d = Math.hypot(i - ci, j - cj); if (d < bd) { bd = d; best = j * G.nx + i; }
  }
  return best;
}
function free(u, v, from) {
  const c = cellOf(u, v); if (c < 0 || !cost[c] || Math.abs(floor[c] - from) > 45) return false;
  for (const [a, b] of [[.22, 0], [-.22, 0], [0, .22], [0, -.22]]) { const k = cellOf(u + a, v + b); if (k < 0 || !cost[k]) return false; }
  return true;
}
function step(du, dv) {
  const n = Math.max(1, Math.ceil(Math.hypot(du, dv) / .2)); let moved = false; du /= n; dv /= n;
  for (let i = 0; i < n; i++) {
    const f = floor[cellOf(me.u, me.v)];
    if (free(me.u + du, me.v + dv, f)) { me.u += du; me.v += dv; moved = true; }
    else if (free(me.u + du, me.v, f)) { me.u += du; moved = true; }
    else if (free(me.u, me.v + dv, f)) { me.v += dv; moved = true; }
  }
  return moved;
}
function place(c, yaw) { me.u = uOf(c); me.v = vOf(c); me.y = floor[c] / 100; if (yaw !== undefined) me.yaw = yaw; me.pitch = 0; }

// ---------- routes: shortest comfortable way on the walking grid ----------
let gs, from, mark, stamp = 0;
function findRoute(a, goals) {
  const N = G.nx * G.ny, nx = G.nx; if (!gs) { gs = new Int32Array(N); from = new Int32Array(N); mark = new Int32Array(N); }
  stamp += 2; const goal = new Set(goals); let gu = 0, gv = 0, R = 0; goals.forEach(c => { gu += c % nx; gv += Math.floor(c / nx); }); gu /= goals.length; gv /= goals.length; goals.forEach(c => R = Math.max(R, Math.hypot(c % nx - gu, Math.floor(c / nx) - gv)));
  const h = c => Math.floor(Math.max(0, Math.hypot(c % nx - gu, Math.floor(c / nx) - gv) - R) * 99), Q = new Map(); let pr = Math.floor(h(a) / 64), left = 1;
  const push = (c, f) => { const b = Math.max(pr, Math.floor(f / 64)); let q = Q.get(b); if (!q) Q.set(b, q = []); q.push(c); };
  const NB = [[1, 0, 100], [-1, 0, 100], [0, 1, 100], [0, -1, 100], [1, 1, 141], [1, -1, 141], [-1, 1, 141], [-1, -1, 141]];
  gs[a] = 0; mark[a] = stamp; from[a] = -1; push(a, h(a));
  while (left > 0) {
    const q = Q.get(pr); if (!q || !q.length) { Q.delete(pr); pr++; continue; }
    const c = q.pop(); left--; if (mark[c] === stamp + 1) continue; mark[c] = stamp + 1;
    if (goal.has(c)) { const p = []; for (let x = c; x >= 0; x = from[x]) p.push(x); return tidy(p.reverse()); }
    const i = c % nx, j = (c - i) / nx;
    for (const [di, dj, w] of NB) {
      const x = i + di, y = j + dj; if (x < 0 || y < 0 || x >= nx || y >= G.ny) continue; const n = y * nx + x;
      if (!cost[n] || mark[n] === stamp + 1 || Math.abs(floor[n] - floor[c]) > 45) continue;
      if (di && dj && (!cost[c + di] || !cost[c + dj * nx])) continue;
      const g = gs[c] + w * (cost[c] + cost[n]) / 20 | 0; if (mark[n] === stamp && gs[n] <= g) continue;
      gs[n] = g; mark[n] = stamp; from[n] = c; push(n, g + h(n)); left++;
    }
  }
  return null;
}
function lineCost(a, b) {                                               // cost of the straight line, or Infinity when blocked
  const u0 = uOf(a), v0 = vOf(a), du = uOf(b) - u0, dv = vOf(b) - v0, L = Math.hypot(du, dv), n = Math.ceil(L / .08); let s = 0, pf = floor[a];
  for (let i = 0; i <= n; i++) { const c = cellOf(u0 + du * i / n, v0 + dv * i / n); if (!cost[c] || Math.abs(floor[c] - pf) > 45) return Infinity; pf = floor[c]; s += cost[c]; }
  return s / (n + 1) * L * 20;
}
function offPath(a, b) {                                                 // does this straight line touch grass or a wall?
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / .2); for (let i = 1; i < n; i++) { const c = cellOf(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n); if (!cost[c] || cost[c] >= 200) return true; } return false;
}
function tidy(p) {                                                       // straighten the grid path where that costs nothing
  const key = [p[0]]; let i = 0;
  while (i < p.length - 1) {
    let best = i + 1;
    for (let k = 2; i + k < p.length && k < 700; k = Math.ceil(k * 1.35)) { const j = i + k, L = lineCost(p[i], p[j]); if (L <= (gs[p[j]] - gs[p[i]]) * 1.03 + 60) best = j; else if (L === Infinity && k > 60) break; }
    key.push(p[best]); i = best;
  }
  let q = key.map(c => [uOf(c), vOf(c)]);
  for (let more = true; more;) { more = false; for (let k = 1; k < q.length - 1; k++) { const [a, b, c] = [q[k - 1], q[k], q[k + 1]], t = Math.abs(wrap(Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1]))); if (t < .06 && !offPath(a, c)) { q.splice(k, 1); more = true; break; } } }
  const len = [0]; for (let k = 1; k < q.length; k++) len.push(len[k - 1] + Math.hypot(q[k][0] - q[k - 1][0], q[k][1] - q[k - 1][1]));
  return {q, len, total: len[len.length - 1], turns: turnsOf(q, len)};
}
function at(r, s) { s = clamp(s, 0, r.total); let k = 1; while (k < r.len.length - 1 && r.len[k] < s) k++; const a = r.q[k - 1], b = r.q[k] || a, t = (s - r.len[k - 1]) / ((r.len[k] - r.len[k - 1]) || 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
function turnsOf(q, len) {                                               // compare the direction 6 m before and after each corner
  const r = {q, len, total: len[len.length - 1]}, out = [];
  for (let k = 1; k < q.length - 1; k++) {
    const s = len[k], a = at(r, s - 6), b = at(r, s), c = at(r, s + 6), t = wrap(Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1]));
    if (Math.abs(t) < .6) continue; const l = out[out.length - 1];
    if (l && s - l.s < 8) { if (Math.abs(t) > Math.abs(l.t)) out[out.length - 1] = {s, t}; } else out.push({s, t});
  }
  return out;
}
function along(r) {                                                      // where we are on the route, searching near the last place
  let best = 1e9, bs = r.pos || 0;
  for (let k = 1; k < r.q.length; k++) {
    if (r.len[k] < (r.pos || 0) - 15 || r.len[k - 1] > (r.pos || 0) + 60) continue;
    const a = r.q[k - 1], b = r.q[k], L = r.len[k] - r.len[k - 1] || 1, t = clamp(((me.u - a[0]) * (b[0] - a[0]) + (me.v - a[1]) * (b[1] - a[1])) / (L * L), 0, 1), d = Math.hypot(me.u - a[0] - (b[0] - a[0]) * t, me.v - a[1] - (b[1] - a[1]) * t);
    if (d < best) { best = d; bs = r.len[k - 1] + L * t; }
  }
  r.pos = bs; r.off = best; return r;
}
const goalsOf = p => p.goals.map(([i, j]) => j * G.nx + i), startCell = () => near(me.u, me.v);
const mins = m => Math.max(1, Math.round(m / 78)), meters = m => m < 95 ? Math.max(5, Math.round(m / 5) * 5) + ' m' : Math.round(m / 10) * 10 + ' m';
function navigate(p) {
  const r = findRoute(startCell(), goalsOf(p)); if (!r) { say('No route'); return false; }
  route = Object.assign(r, {p, pos: 0, show: 1}); auto = false; const e = r.q[r.q.length - 1]; beacon.position.set(e[0], 30, -e[1]); return true;
}
function endRoute() { route = null; auto = going = false; ui(); save(); }
const SIGN = {on: '<path d="M15 26V5M7 12l8-8 8 8"/>', turn: '<path d="M8 26V12h15M17 5l7 7-7 7"/>', back: '<path d="M22 26V12a7 7 0 0 0-14 0v10M2 17l6 6 6-6"/>'};
let lastTurn = '', again = 0;
function guide() {                                                       // one sign and one distance
  if (!route) return; along(route);                                       // also before the guidance is started: the arrows and the distance follow the person
  if (route.off > 9 && !auto && performance.now() > again) { again = performance.now() + 2000; navigate(route.p); ui(); return; }
  if (!going) { info($('cInfo'), route); return; }
  const rest = route.total - route.pos; if (rest < 4) { const n = route.p.n; track('arrive', n, route.total); endRoute(); say('✓ ' + n); return; }
  const n = route.turns.find(x => x.s > route.pos + 1.5), d = n ? n.s - route.pos : rest, w = at(route, route.pos + 4), o = at(route, route.pos), face = wrap(Math.atan2(w[0] - o[0], w[1] - o[1]) - me.yaw), lost = !auto && Math.abs(face) > 1.05;
  const side = lost ? face : n && d <= 40 ? n.t : 0, sign = lost && Math.abs(face) > 2.3 ? 'back' : side ? 'turn' : 'on', dist = lost ? '' : meters(d), key = sign + (side < 0) + dist;
  if (key !== lastTurn) { lastTurn = key; $('turn').innerHTML = `<svg viewBox="0 0 30 30" aria-hidden="true"><g transform="${side < 0 && sign === 'turn' ? 'translate(30 0) scale(-1 1)' : ''}">${SIGN[sign]}</g></svg>`; $('turn').append(dist); $('turn').setAttribute('aria-label', (sign === 'back' ? 'Turn around' : sign === 'on' ? 'Straight on' : side < 0 ? 'Turn left' : 'Turn right') + (dist && ', ' + dist)); }
  info($('cInfo'), route);
}
const high = (u, v) => { const c = cellOf(u, v); return c >= 0 && cost[c] ? floor[c] / 100 : me.y; };      // guide.js draws the way in 3D

// ---------- symbols (24 x 24, the usual map signs) ----------
const PATHS = {
  Gates: 'M2 3h3v18H2zM19 3h3v18h-3zM7 8h2v11H7zM11 8h2v11h-2zM15 8h2v11h-2zM5 10h14v2H5zM5 15h14v2H5z',
  ATM: 'M11 17h2v-1h1c.55 0 1-.45 1-1v-3c0-.55-.45-1-1-1h-3v-1h4V8h-2V7h-2v1h-1c-.55 0-1 .45-1 1v3c0 .55.45 1 1 1h3v1H9v2h2v1zm9-13H4c-1.11 0-1.99.89-1.99 2L2 18c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V6c0-1.11-.89-2-2-2zm0 14H4V6h16v12z',
  Coffee: 'M20 3H4v10c0 2.21 1.79 4 4 4h6c2.21 0 4-1.79 4-4v-3h2c1.11 0 2-.9 2-2V5c0-1.11-.89-2-2-2zm0 5h-2V5h2v3zM4 19h16v2H4z',
  Cart: 'M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zM1 2v2h2l3.6 7.59-1.35 2.45c-.16.28-.25.61-.25.96 0 1.1.9 2 2 2h12v-2H7.42c-.14 0-.25-.11-.25-.25l.03-.12.9-1.63h7.45c.75 0 1.41-.41 1.75-1.03l3.58-6.49A1 1 0 0 0 20 4H5.21l-.94-2H1zm16 16c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2z',
  Laundry: 'M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM7 4a1 1 0 0 0 0 2 1 1 0 0 0 0-2zM10 4a1 1 0 0 0 0 2 1 1 0 0 0 0-2zM12 8a6 6 0 0 0 0 12 6 6 0 0 0 0-12zM9.17 16.83a4 4 0 0 0 5.66-5.66z',
  Cut: 'M9.64 7.64c.23-.5.36-1.05.36-1.64 0-2.21-1.79-4-4-4S2 3.79 2 6s1.79 4 4 4c.59 0 1.14-.13 1.64-.36L10 12l-2.36 2.36C7.14 14.13 6.59 14 6 14c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4c0-.59-.13-1.14-.36-1.64L12 14l7 7h3v-1L9.64 7.64zM6 8c-1.1 0-2-.89-2-2s.9-2 2-2 2 .89 2 2-.9 2-2 2zm0 12c-1.1 0-2-.89-2-2s.9-2 2-2 2 .89 2 2-.9 2-2 2zM19 3l-6 6 2 2 7-7V3z',
  Book: 'M12 11.55C9.64 9.35 6.48 8 3 8v11c3.48 0 6.64 1.35 9 3.55 2.36-2.19 5.52-3.55 9-3.55V8c-3.48 0-6.64 1.35-9 3.55zM12 8c1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3 1.34 3 3 3z',
  Work: 'M20 6h-4V4c0-1.11-.89-2-2-2h-4c-1.11 0-2 .89-2 2v2H4c-1.11 0-1.99.89-1.99 2L2 19c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V8c0-1.11-.89-2-2-2zm-6 0h-4V4h4v2z',
  Mosque: 'M12 3c-4.97 0-9 4.03-9 9s4.03 9 9 9 9-4.03 9-9c0-.46-.04-.92-.1-1.36-.98 1.37-2.58 2.26-4.4 2.26-2.98 0-5.4-2.42-5.4-5.4 0-1.81.89-3.42 2.26-4.4C12.92 3.04 12.46 3 12 3z',
  Health: 'M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5z', Parking: 'M6 3h7a6 6 0 0 1 0 12h-3v6H6zM10 7v4h3a2 2 0 0 0 0-4z',
  search: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z',
  directions: 'M21.71 11.29l-9-9a1 1 0 0 0-1.41 0l-9 9a1 1 0 0 0 0 1.41l9 9c.39.39 1.02.39 1.41 0l9-9a1 1 0 0 0 0-1.41zM14 14.5V12h-4v3H8v-4c0-.55.45-1 1-1h5V7.5l3.5 3.5-3.5 3.5z',
  nav: 'M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z',
  loc: 'M12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm8.94 3A8.994 8.994 0 0 0 13 3.06V1h-2v2.06A8.994 8.994 0 0 0 3.06 11H1v2h2.06A8.994 8.994 0 0 0 11 20.94V23h2v-2.06A8.994 8.994 0 0 0 20.94 13H23v-2h-2.06zM12 19c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z',
  noloc: 'M20.94 11A8.994 8.994 0 0 0 13 3.06V1h-2v2.06c-1.13.12-2.19.46-3.16.97l1.5 1.5A6.995 6.995 0 0 1 18.47 14.66l1.5 1.5c.5-.97.84-2.03.97-3.16H23v-2h-2.06zM3 4.27l2.04 2.04A8.9 8.9 0 0 0 3.06 11H1v2h2.06A8.994 8.994 0 0 0 11 20.94V23h2v-2.06c1.77-.2 3.38-.91 4.69-1.98L19.73 21 21 19.73 4.27 3 3 4.27zm13.27 13.27A6.995 6.995 0 0 1 6.46 7.73l9.81 9.81z',
  run: 'M13.49 5.48c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm-3.6 13.9l1-4.4 2.1 2v6h2v-7.5l-2.1-2 .6-3c1.3 1.5 3.3 2.5 5.5 2.5v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1l-5.2 2.2v4.7h2v-3.4l1.8-.7-1.6 8.1-4.9-1-.4 2 7 1.4z',
  walk: 'M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9L7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7',
  person: 'M12 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM8.5 9A1.5 1.5 0 0 0 7 10.5V15h2v7h6v-7h2v-4.5A1.5 1.5 0 0 0 15.5 9z',
  close: 'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z', back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20z',
  play: 'M8 5v14l11-7z', pause: 'M6 19h4V5H6zm8-14v14h4V5z', plus: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z', minus: 'M19 13H5v-2h14z',
  pin: 'M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z',
  Study: 'M5 13.18v4L12 21l7-3.82v-4L12 17zM12 3L1 9l11 6 9-4.91V17h2V9z',
  'Eat and shop': 'M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z',
  Sport: 'M20.57 14.86L22 13.43 20.57 12 17 15.57 8.43 7 12 3.43 10.57 2 9.14 3.43 7.71 2 5.57 4.14 4.14 2.71 2.71 4.14l1.43 1.43L2 7.71l1.43 1.43L2 10.57 3.43 12 7 8.43 15.57 17 12 20.57 13.43 22l1.43-1.43L16.29 22l2.14-2.14 1.43 1.43 1.43-1.43-1.43-1.43L22 16.29z',
  Live: 'M7 13c1.66 0 3-1.34 3-3S8.66 7 7 7s-3 1.34-3 3 1.34 3 3 3zm12-6h-8v7H3V5H1v15h2v-3h18v3h2v-9c0-2.21-1.79-4-4-4z', Outdoors: 'M17 12h2L12 2 5.05 12H7l-3.9 6h6.92v4h3.95v-4H21z'
}, HUE = {Gates: '#6d5f58', ATM: '#2e6b3a', Mosque: '#1c7a5a', Health: '#b3261e', Parking: '#1f5fbf', Study: '#5a4fa3', 'Eat and shop': '#c45a00', Sport: '#0a7d74', Live: '#a23a6b', Outdoors: '#3d7f2c'};
const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[n]}"/></svg>`, setIcon = (id, n) => { if ($(id).dataset.now !== n) { $(id).dataset.now = n; $(id).innerHTML = icon(n); } };
document.querySelectorAll('[data-i]').forEach(e => e.insertAdjacentHTML('afterbegin', icon(e.dataset.i)));

// ---------- small things ----------
let noteT; function say(t) { $('note').textContent = t; $('note').hidden = false; clearTimeout(noteT); noteT = setTimeout(() => $('note').hidden = true, 3200); }
function save() { try { localStorage.setItem(KEY, JSON.stringify({u: me.u, v: me.v, yaw: me.yaw})); } catch {} }
function restore() { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && [s.u, s.v, s.yaw].every(Number.isFinite) && cost[cellOf(s.u, s.v)]) Object.assign(me, {u: s.u, v: s.v, yaw: s.yaw}); } catch {} }
const info = (box, r) => { box.innerHTML = icon('walk'); box.append(r ? `${mins(r.total - (r.pos || 0))} min · ${meters(r.total - (r.pos || 0))}` : '–'); };

// ---------- what is on the screen: 3D or top view; place, route or guidance ----------
const extras = () => [lead.group, look3.dome];
function ui() {
  const c = document.body.classList; c.toggle('top', top3); c.toggle('sheet', !!(pick || route || offer)); c.toggle('go', !!route);
  $('big').hidden = $('walk').hidden = $('north').hidden = !top3; if (top3) $('home').hidden = true; $('mini').hidden = $('labels').hidden = $('run').hidden = top3; $('open').hidden = going; $('turn').hidden = !going; $('card').hidden = !pick && !route && !offer;
  $('cDir').hidden = !pick; $('cSee').hidden = !pick; $('cStart').hidden = !route || going; $('cAuto').hidden = !going || (real.follow && real.fix && !real.out); setIcon('cAuto', auto ? 'pause' : 'play');
  if (pick) { $('cName').textContent = pick.n; info($('cInfo'), pick.way); } else if (route) { $('cName').textContent = route.p.n; info($('cInfo'), route); } else if (offer) { $('cName').textContent = offer.n; $('cInfo').textContent = offer.at.length + (offer.at.length > 1 ? ' places' : ' place'); }
  dirty = true;
}
function show3D() { top3 = false; offer = null; fly = null; shR = 0; F.on = false; F.fly = null; Z.want = Z.d = Z.b = 0; ui(); }
function showTop() { if (!top3) { top3 = true; shR = 0; M.k = Math.max(M.k0 || 0, Math.min(innerWidth, innerHeight) / 260); M.u = me.u; M.v = me.v; M.lock = true; } ui(); }
function choose(p, seen) {                                               // zoom in on the place, in the view one is in; seen: tapped, so it is on the screen already
  if (route) endRoute(); pick = p; p.way = findRoute(startCell(), goalsOf(p)); track('place', p.n, top3 ? 'top view' : '3D'); if (top3) nearTo(p); else if (!seen) seePlace(p); ui();
}
function nearTo(p) { const m = Math.min(innerWidth, innerHeight), o = 22 * 130 / m; M.lock = false; flyTo(p.u - Math.sin(M.a) * o, p.v - Math.cos(M.a) * o, m / (p.spot ? 90 : 140)); }
function directions(p) {                                                 // zoom out until the person and the destination both fit
  if (real.fix && !real.out) real.follow = true; if (!navigate(p)) return; track('route', p.n, route.total); pick = offer = null; if (top3) { route.show = 0; M.lock = false; fitRoute(); } else seeRoute(); ui();
}
function fitRoute() { fit(route.q.map(q => q[0]).concat(me.u), route.q.map(q => q[1]).concat(me.v), 1500); }
function fit(us, vs, ms) {
  const co = Math.cos(M.a), si = Math.sin(M.a), X = us.map((u, i) => u * co - vs[i] * si), Y = us.map((u, i) => u * si + vs[i] * co), a = Math.min(...X), b = Math.max(...X), c = Math.min(...Y), d = Math.max(...Y), T0 = 100, B0 = 130, S0 = 66;
  const k = clamp(Math.min((innerWidth - 2 * S0) / (b - a + 1), (innerHeight - T0 - B0) / (d - c + 1)), minK(), 9), x = (a + b) / 2, y = (c + d) / 2 + (T0 - B0) / 2 / k; flyTo(x * co + y * si, y * co - x * si, k, ms);
}
function openTo(c, yaw) {                                                // looks at the place, but never straight at a wall
  const free = y => { let q = .5; for (; q < 25; q += .5) { const k = cellOf(uOf(c) + Math.sin(y) * q, vOf(c) + Math.cos(y) * q); if (k < 0 || !cost[k]) break; } return q; }; if (free(yaw) > 4) return yaw;
  let best = yaw, m = 0; for (let i = 0; i < 16; i++) { const y = wrap(yaw + i * Math.PI / 8), d = free(y) * (1.3 - Math.abs(wrap(y - yaw)) / 10); if (d > m) { m = d; best = y; } } return best;
}
function start() { track('start', route.p.n, route.total); going = true; Z.want = 0; if (!phone.on) { const q = at(route, 5); me.yaw = Math.atan2(q[0] - me.u, q[1] - me.v); me.pitch = 0; } show3D(); guide(); }
$('cDir').onclick = () => directions(pick); $('cStart').onclick = start; $('cAuto').onclick = () => { auto = !auto; if (top3) M.lock = auto; ui(); };
$('cX').onclick = () => { if (going) track('stop', route.p.n, route.total - route.pos); if (route) endRoute(); else if (!pick) offer = null; pick = null; ui(); };
$('cSee').onclick = () => { track('jump', pick.n); const p = pick, c = goalsOf(p)[0], y = Math.atan2(p.u - uOf(c), p.v - vOf(c)); real.follow = false; Z.want = 0; place(c, openTo(c, p.spot ? me.yaw : y)); if (phone.on) phone.trim = wrap(me.yaw - phone.yaw); pick = null; show3D(); locIcon(); save(); };
$('mini').onclick = () => { showTop(); if (route) { M.lock = false; route.show = 1; fitRoute(); } else if (pick) nearTo(pick); else if (offer) { M.lock = false; fit(offer.at.map(p => p.u).concat(me.u), offer.at.map(p => p.v).concat(me.v), 1100); } }; $('walk').onclick = show3D; $('run').onclick = () => { run = !run; $('run').setAttribute('aria-pressed', run); };

// ---------- search ----------
// places.json: other names, and places that are found by their name only (no sign on the map, no name in 3D)
const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), shut = s => s.replace(/ /g, '');
function morePlaces() {
  const {names, more, services, later = ''} = D.more; unknown = new Set(plain(later).split(' ')); D.more = more.map(p => {
    const b = p.in && D.places.find(q => q.n === p.in); if (b) return {...b, n: p.n, g: p.g, a: p.a};
    if (!p.at && !p.uv) return null; const [u, v] = p.uv || toUV(...p.at), c = near(...(p.door || [u, v]), 90, 200), e = !p.door && (D.doors || []).find(e => u > e.box[0] && u < e.box[1] && v > e.box[2] && v < e.box[3]);
    if (e) { const s = e.at.map(q => Math.hypot(q[0] - u, q[1] - v)), m = Math.min(...s); return {n: p.n, g: p.g, a: p.a, u, v, h: 0, goals: e.d.filter((q, i) => s[i] < m + 8)}; }      // inside a building: its nearest entrance
    return c < 0 ? null : {n: p.n, g: p.g, a: p.a, u, v, h: 0, goals: [[c % G.nx, Math.floor(c / G.nx)]]};
  }).filter(Boolean);
  for (const p of D.places) p.a = names[p.n];
  const all = [...D.places, ...D.more]; D.services = services.map(q => ({...q, find: ' ' + plain(q.n + ' ' + q.a) + ' ', at: q.at.map(n => all.find(p => p.n === n)).filter(Boolean)})).filter(q => q.at.length);
  for (const p of all) p.own = ' ' + plain(p.n + ' ' + (p.a || '')), p.find = ' ' + plain([p.n, p.a || '', p.g, 'UM6P', ...D.services.filter(q => q.at.includes(p)).map(q => q.n + ' ' + q.a)].join(' ')) + ' ';
}
// one word of the visitor against the words of a place or service: "clinics" finds "clinic", "libraries" finds "library", "الصلاة" finds "صلاة"
const forms = y => [y, ...(y.length > 3 ? [y.endsWith('ies') && y.slice(0, -3) + 'y', y.endsWith('es') && y.slice(0, -2), /[sx]$/.test(y) && y.slice(0, -1), y.startsWith('ال') && y.slice(2)].filter(z => z && z.length > 2) : [])];
const has = (f, y) => y.length < 3 && !/\d/.test(y) ? f.includes(' ' + y + ' ') : forms(y).some(z => f.includes(' ' + z));
function search(q) {                                                     // whole words first, then the nearest
  const s = plain(q), w = s.split(' '), far = p => Math.hypot(p.u - me.u, p.v - me.v); if (!s) return D.places.map(p => [far(p), p]).sort((a, b) => a[0] - b[0]);
  const rank = p => plain(p.n) === s ? -2 : plain(p.n).startsWith(s + ' ') || w.length > 1 && plain(p.n).endsWith(' ' + s) ? -1 : w.every(x => p.find.includes(' ' + x + ' ')) || p.find.includes(' ' + shut(s) + ' ') ? 0 : w.every(x => has(p.find, x)) ? 1 : s.length > 2 && (w.every(x => p.own.includes(x)) || shut(p.own).includes(shut(s))) ? 2 : 3;
  return [...D.places, ...D.more].map(p => [far(p), p, rank(p)]).filter(x => x[2] < 3).sort((a, b) => a[2] - b[2] || a[0] - b[0]);
}
const FILL = new Set('where what is are can could i we you the a an to do of in on at my me for near nearest closest find get need want have there please looking some go ou est sont je peux puis veux un une le la les des du de au pour trouver plus proche cherche besoin d l j aller place places somewhere around here now today tell show give looking using use how much many get got open who which it its there that this near by close from with or and any good best how go going take lost ya fin feen fine wach kayn kayna bghit bghina 3afak chi l li dyal ou se trouve trouvent ici cherche cherchons avoir besoin mon ma mes proches اين أين فين بغيت هل يوجد من في الى'.split(' ').map(plain));
const bare = q => plain(q).split(' ').filter(x => !FILL.has(x)).join(' ');     // "where can I eat" -> "eat"
function services(q) { const s = plain(q), w = s.split(' '); return s.length < 2 ? [] : D.services.filter(x => w.every(y => has(x.find, y))).sort((x, y) => plain(y.n).startsWith(s) - plain(x.n).startsWith(s)); }
function apart(a, b, max) {                                             // how many letters are wrong, missing, extra or swapped
  if (Math.abs(a.length - b.length) > max) return 9; let o = [], p = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) { c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], o[j - 2] + 1); } o = p; p = c; }
  return p[b.length];
}
let words, unknown = new Set();                                          // unknown: asked often, but nobody told us where it is: better no answer than a wrong one
function mend(y) {                                                      // a typing mistake: the closest known word, or nothing
  words = words || [...new Set([...D.places, ...D.more, ...D.services].flatMap(x => x.find.trim().split(' ')))]; if (words.some(k => forms(y).some(z => k.startsWith(z)))) return y;
  const max = y.length > 7 ? 2 : y.length > 3 ? 1 : 0; let best = null, d0 = max + .5; if (/\d/.test(y)) return null;
  for (const k of words) { if (k.length < 4 || (y.length < 6 && k[0] !== y[0])) continue; const d = apart(y, k, max) + (k[0] !== y[0]) * .3; if (d < d0) { d0 = d; best = k; } }
  return best;
}
const p2 = x => x[1].own;
function resolve(q) {                                                    // as typed; without filler words; with mistakes mended; then the best part of it
  if (bare(q).split(' ').some(y => unknown.has(y))) return {q, hit: [], sv: []};
  const go = q => { const hit = search(q), sv = services(q); return hit.length || sv.length ? {q, hit, sv} : null; }, b = bare(q); let r = go(q) || (b && go(b)); if (r || !b) return r || {q, hit: [], sv: []};
  const w = b.split(' ').map(mend).filter(Boolean); if (!w.length) return {q, hit: [], sv: []}; if (r = go(w.join(' '))) return r;
  const n = x => w.filter(y => has(x.find, y)).length, all = [...D.places, ...D.more], top = Math.max(...all.map(n), ...D.services.map(n)); if (!top) return {q, hit: [], sv: []};
  const sv = D.services.filter(x => n(x) === top), key = sv.length ? w.find(y => has(sv[0].find, y)) : w[0]; return {q: key, sv, hit: sv.length ? [] : all.filter(p => n(p) === top).map(p => [Math.hypot(p.u - me.u, p.v - me.v), p]).sort((a, b) => a[0] - b[0])};
}
function showOffer(x) { track('service', x.n);
  if (x.at.length === 1) { $('places').hidden = true; offer = null; return choose(x.at[0]); }                                                  // all the places with this service on the map
  if (route) endRoute(); pick = null; offer = x; $('places').hidden = true; if (!top3) seeAll(x.at); else M.lock = false, fit(x.at.map(p => p.u).concat(me.u), x.at.map(p => p.v).concat(me.v), 1100); ui();
}
function list(q = '') {
  const box = $('list'), row = (sign, col, name, small, go) => { const b = document.createElement('button'), t = document.createElement('span'), n = document.createElement('b'), m = document.createElement('small'); t.className = 'tag'; t.style.background = col; t.innerHTML = icon(sign); n.textContent = name; m.append(small); b.append(t, n, m); b.onclick = go; box.append(b); return b; };
  let {hit, sv, q: said} = resolve(q);
  if (sv.length) {                                                       // a service: its places first, nearest on top, then places with this name
    const s = plain(said), w = s.split(' '), exact = w.length > 1 ? hit.filter(([, p]) => plain(p.n) === s) : [], at = new Set(sv.flatMap(x => x.at)), far = p => Math.hypot(p.u - me.u, p.v - me.v);
    exact.forEach(x => at.delete(x[1])); hit = [...exact, ...[...at].map(p => [far(p), p]).sort((a, b) => a[0] - b[0]), ...hit.filter(x => !exact.includes(x) && !at.has(x[1]) && w.every(y => has(p2(x), y)))];
  }
  box.textContent = ''; box.scrollTop = 0;
  if (!plain(q)) { const c = document.createElement('div'); c.className = 'chips'; D.services.forEach(x => { const b = document.createElement('button'); b.innerHTML = icon(x.i); b.style.color = x.c; const n = document.createElement('span'); n.textContent = x.n; b.append(n); b.onclick = () => showOffer(x); c.append(b); }); box.append(c); }
  sv.filter(x => x.at.length > 1).forEach(x => { const b = row(x.i, x.c, x.n, '', () => showOffer(x)); b.className = 'offer'; b.lastChild.innerHTML = x.at.length + ' ' + icon('pin'); });
  hit.forEach(([d, p]) => row(p.g, HUE[p.g], p.n, meters(d), () => { $('places').hidden = true; offer = null; choose(p); }));
  if (!box.firstChild) { const p = document.createElement('p'); p.style.padding = '16px'; p.textContent = 'No results'; box.append(p); }
}
$('open').onclick = () => { $('places').hidden = false; $('find').value = ''; list(); $('find').focus(); }; $('closeList').onclick = () => $('places').hidden = true; $('find').oninput = e => list(e.target.value);
$('find').onkeydown = e => { if (e.key === 'Enter') { const b = $('list').querySelector(':scope > button'); if (b) { $('find').blur(); b.click(); } } };

// ---------- top view: the 3D model seen from straight above, signs drawn over it ----------
const M = {u: 0, v: 0, k: 1, a: 0, lock: false}, big = $('big'), mc = big.getContext('2d'), P2 = {}; let mw = 0, mh = 0, dirty = true, fly = null, topCam = null;
function track(k, a, b) { if (typeof stats !== 'undefined') stats.add(k, a, b); }                    // anonymous statistics, see stats.js
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches, minK = () => Math.min(innerWidth / 1160, innerHeight / 1380) * .95;
function flyTo(u, v, k, ms = 1100, a = fly ? fly.b.a : M.a) { const t = {u: clamp(u, -520, 640), v: clamp(v, -850, 530), k: clamp(k, minK(), 30), a}; if (calm) { Object.assign(M, t); if (route) route.show = 1; } else fly = {a: {u: M.u, v: M.v, k: M.k, a: M.a}, b: t, t0: performance.now(), ms}; dirty = true; }
function animate(t) {
  if (fly) {
    const x = clamp((t - fly.t0) / fly.ms, 0, 1), e = x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2, {a, b} = fly, far = Math.hypot(b.u - a.u, b.v - a.v), dip = Math.min(.85, far * Math.min(a.k, b.k) / innerWidth * .35) * Math.sin(Math.PI * x);
    M.k = Math.max(minK(), Math.exp(Math.log(a.k) + (Math.log(b.k) - Math.log(a.k)) * e - dip)); M.u = a.u + (b.u - a.u) * e; M.v = a.v + (b.v - a.v) * e; M.a = wrap(a.a + wrap(b.a - a.a) * e); if (route) route.show = Math.max(route.show, clamp((x - .35) / .65, 0, 1)); if (x === 1) { fly = null; if (route) route.show = 1; } dirty = true;
  } else if (M.lock && Math.hypot(M.u - me.u, M.v - me.v) > .05) { M.u = me.u; M.v = me.v; dirty = true; }
  M.k0 = 0;
}
const mx = (u, v) => { const c = Math.cos(M.a), s = Math.sin(M.a), x = u - M.u, y = v - M.v; return [mw / 2 + (x * c - y * s) * M.k, mh / 2 - (x * s + y * c) * M.k]; };      // M.a: the direction at the upper edge of the map
const wu = (x, y) => { const c = Math.cos(M.a), s = Math.sin(M.a), p = (x - innerWidth / 2) / M.k, q = (innerHeight / 2 - y) / M.k; return [M.u + p * c + q * s, M.v - p * s + q * c]; };
function glyph(c, n, x, y, s, col) { c.save(); c.translate(x - s / 2, y - s / 2); c.scale(s / 24, s / 24); c.fillStyle = col; c.fill(P2[n] || (P2[n] = new Path2D(PATHS[n])), 'nonzero'); c.restore(); }
function meDot(c, x, y, yaw, s) {                                         // blue dot with the direction the person looks to
  c.save(); c.translate(x, y); c.rotate(yaw); const g = c.createRadialGradient(0, 0, 4 * s, 0, 0, 44 * s); g.addColorStop(0, '#0b6fd0b0'); g.addColorStop(1, '#0b6fd000'); c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 44 * s, -Math.PI / 2 - .5, -Math.PI / 2 + .5); c.closePath(); c.fill(); c.restore();
  c.beginPath(); c.arc(x, y, 11 * s, 0, 7); c.fillStyle = '#fff'; c.shadowColor = '#0006'; c.shadowBlur = 5 * s; c.fill(); c.shadowBlur = 0; c.beginPath(); c.arc(x, y, 8 * s, 0, 7); c.fillStyle = '#0b6fd0'; c.fill();
}
const WAY = '#2488ff';
function way(c, X, k, w, chev) {                                          // route line with arrows on it
  const r = route, end = r.pos + (r.total - r.pos) * (r.show ?? 1), pts = [X(...at(r, r.pos))]; r.q.forEach((q, i) => { if (r.len[i] > r.pos && r.len[i] < end) pts.push(X(...q)); }); pts.push(X(...at(r, end)));
  c.save(); c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.lineJoin = 'miter'; c.lineCap = 'butt';
  c.shadowColor = WAY; c.shadowBlur = chev ? 18 : 8; c.strokeStyle = WAY; c.lineWidth = w; c.stroke(); if (chev) c.stroke(); c.shadowBlur = 0;
  if (chev) {
    const gap = Math.max(4, 30 / k); c.strokeStyle = '#fff'; c.lineWidth = 2.4;
    for (let s = r.pos + gap * .7; s < end - gap * .4; s += gap) { const a = X(...at(r, s - .8)), b = X(...at(r, s + .8)), [x, y] = X(...at(r, s)); c.save(); c.translate(x, y); c.rotate(Math.atan2(b[1] - a[1], b[0] - a[0])); c.beginPath(); c.moveTo(-2, -3.8); c.lineTo(2, 0); c.lineTo(-2, 3.8); c.stroke(); c.restore(); }
  }
  c.restore();
}
function pin(c, x, y) { c.shadowColor = '#0005'; c.shadowBlur = 6; glyph(c, 'pin', x, y - 20, 48, '#d93025'); c.shadowBlur = 0; }
function drawMap() { dirty = true; }
const FIRST = {Study: 14, Health: 10, 'Eat and shop': 5, Sport: 3, Outdoors: -6, Gates: -20, Parking: -24}, weight = p => p.h + (FIRST[p.g] || 0) - (/ \d+$/.test(p.n) ? 6 : 0);      // which names stay when there is no room for all
const cutUp = new Map(); function lines(t) {                              // long names in two lines of about the same length
  let r = cutUp.get(t); if (r) return r; r = [t]; if (t.length > 15) { let best = 99; for (let i = t.indexOf(' '); i > 0; i = t.indexOf(' ', i + 1)) { const m = Math.max(i, t.length - i - 1); if (m < best) { best = m; r = [t.slice(0, i), t.slice(i + 1)]; } } } cutUp.set(t, r); return r;
}
function drawTop() {
  const dpr = Math.min(2, devicePixelRatio || 1); mw = innerWidth; mh = innerHeight; if (big.width !== Math.round(mw * dpr) || big.height !== Math.round(mh * dpr)) { big.width = Math.round(mw * dpr); big.height = Math.round(mh * dpr); }
  if (!topCam) { topCam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 330); topCam.rotation.order = 'YXZ'; topCam.rotation.x = -Math.PI / 2; }
  const hw = mw / 2 / M.k, hh = mh / 2 / M.k; Object.assign(topCam, {left: -hw, right: hw, top: hh, bottom: -hh}); topCam.updateProjectionMatrix(); topCam.position.set(M.u, 200, -M.v); topCam.rotation.y = -M.a; $('north').firstElementChild.style.transform = `rotate(${TURN - M.a}rad)`; topCam.updateMatrixWorld();
  if (!fly || !shR) { const need = Math.hypot(hw, hh); shade(M.u, M.v, [95, 190, 380, 760].find(r => r >= need) || 760); }
  lead.group.visible = look3.dome.visible = false; look3.own.topView.value = 1; ren.render(scene, topCam);
  mc.setTransform(dpr, 0, 0, dpr, 0, 0); mc.clearRect(0, 0, mw, mh); if (route) way(mc, mx, M.k, 10, true);
  mc.font = '600 13px Archivo,sans-serif'; mc.textAlign = 'center'; mc.textBaseline = 'middle'; const used = [], hit = (x, y, w, h) => used.some(q => Math.abs(q[0] - x) < q[2] + w && Math.abs(q[1] - y) < q[3] + h), dest = pick || (route && route.p);
  used.push([...mx(me.u, me.v), 12, 12]); if (dest) { const e = route ? route.q[route.q.length - 1] : [dest.u, dest.v]; used.push([...mx(...e), 26, 34]); }
  // names always, the most important first; small signs that leave when the map is far away (user, 2026-12-31)
  const signs = offer || M.k > .95, rad = offer ? 8 : clamp(3.6 + M.k * 1.5, 5, 8.5), fs = M.k > 1.6 ? 12 : 11; mc.font = `600 ${fs}px Archivo,sans-serif`; mc.lineJoin = 'round';
  marks = []; [...(offer ? offer.at : D.places)].sort((a, b) => weight(b) - weight(a)).forEach(p => {
    if (p === dest) return; const [x, y] = mx(p.u, p.v); if (x < -60 || y < -20 || x > mw + 60 || y > mh + 20 || (signs && hit(x, y, rad, rad))) return; mc.globalAlpha = route ? .8 : 1;
    if (signs) { used.push([x, y, rad, rad]); marks.push([x, y, p, rad, rad]); mc.beginPath(); mc.arc(x, y, rad, 0, 7); mc.fillStyle = offer ? offer.c : HUE[p.g]; mc.fill(); mc.lineWidth = 1.2; mc.strokeStyle = '#fff'; mc.stroke(); if (rad > 6) glyph(mc, offer ? offer.i : p.g, x, y, rad * 1.2, '#fff'); }
    const t = lines(p.n.split(',')[0]), w = Math.max(...t.map(q => mc.measureText(q).width)) / 2 + 2, h = t.length * (fs + 1) / 2, o = rad + h + 1;
    for (const [i, j] of signs ? [[0, o], [0, -o], [rad + w + 1, 0], [-rad - w - 1, 0]] : [[0, 0], [0, -h], [0, h], [w * .5, 0], [-w * .5, 0]]) {
      if (hit(x + i, y + j, w, h)) continue; used.push([x + i, y + j, w, h]); marks.push([x + i, y + j, p, w, h]); mc.lineWidth = 3.4; mc.strokeStyle = '#fff'; mc.fillStyle = '#2a211d';
      t.forEach((q, n) => { const l = y + j + (n - (t.length - 1) / 2) * (fs + 1); mc.strokeText(q, x + i, l); mc.fillText(q, x + i, l); }); break;
    } mc.globalAlpha = 1;
  });
  meDot(mc, ...mx(me.u, me.v), me.yaw - M.a, 1); if (dest) pin(mc, ...mx(...(route ? route.q[route.q.length - 1] : [dest.u, dest.v])));
}
let marks = [];
function zoomAt(f, x = innerWidth / 2, y = innerHeight / 2, nx = x, ny = y, tw = 0) {      // what lies under x, y comes to nx, ny: zooming, moving and turning in one
  fly = null; if (route) route.show = 1; const [u, v] = wu(x, y); M.k = clamp(M.k * f, minK(), 30); M.a = wrap(M.a - tw); const [a, b] = wu(nx, ny); M.u = clamp(M.u + u - a, -520, 640); M.v = clamp(M.v + v - b, -850, 530); dirty = true;
}
$('zin').onclick = () => top3 ? flyTo(M.u, M.v, M.k * 1.8, 300) : F.on ? zoomTo(innerWidth / 2, innerHeight / 2, 1 / 1.8) : zoom3(1 / 1.8); $('zout').onclick = () => top3 ? flyTo(M.u, M.v, M.k / 1.8, 300) : F.on ? zoomTo(innerWidth / 2, innerHeight / 2, 1.8) : zoom3(1.8);
$('north').onclick = () => flyTo(M.u, M.v, M.k, 500, Math.abs(wrap(M.a - TURN)) < .02 ? 0 : TURN);      // north up; once more: straight along the streets
// two fingers: scale, turn (after a clear twist only) and the middle between them
const twist = {id: 0, sum: 0, on: false};
function pair(o, n, q) {
  const a = Math.hypot(o[0] - q[0], o[1] - q[1]), b = Math.hypot(n[0] - q[0], n[1] - q[1]); let t = wrap(Math.atan2(n[1] - q[1], n[0] - q[0]) - Math.atan2(o[1] - q[1], o[0] - q[0])); if (a < 5 || b < 5) return null;
  twist.sum += t; if (!twist.on) { if (Math.abs(twist.sum) > .14) twist.on = true; t = 0; } return {f: b / a, t, x: (o[0] + q[0]) / 2, y: (o[1] + q[1]) / 2, nx: (n[0] + q[0]) / 2, ny: (n[1] + q[1]) / 2};
}
const P = new Map(); let drag = 0, lastTap = 0; big.oncontextmenu = e => e.preventDefault();
big.onpointerdown = e => { big.setPointerCapture(e.pointerId); if (!P.size) drag = 0; P.set(e.pointerId, [e.clientX, e.clientY]); Object.assign(twist, {sum: 0, on: false}); };
big.onpointermove = e => {
  const o = P.get(e.pointerId); if (!o) return; const n = [e.clientX, e.clientY];
  if (P.size === 1) { drag += Math.hypot(n[0] - o[0], n[1] - o[1]); P.set(e.pointerId, n); if (drag > 6) { M.lock = false; if (e.buttons & 2 || e.shiftKey) zoomAt(1, innerWidth / 2, innerHeight / 2, innerWidth / 2, innerHeight / 2, (o[0] - n[0]) * .008); else zoomAt(1, ...o, ...n); } }
  else { drag = 99; const q = [...P.entries()].find(x => x[0] !== e.pointerId)[1], g = pair(o, n, q); P.set(e.pointerId, n); if (g) { M.lock = false; zoomAt(g.f, g.x, g.y, g.nx, g.ny, g.t); } }
};
big.onpointercancel = e => P.delete(e.pointerId);
const spotAt = (u, v) => { const n = near(u, v); return n < 0 ? null : {n: 'Dropped pin', g: 'Outdoors', u: uOf(n), v: vOf(n), h: 0, spot: true, goals: [[n % G.nx, Math.floor(n / G.nx)]]}; };
function placeAt(u, v, wall) {                                           // the building at this spot, or a pin; the same in the top view and in 3D
  const c = cellOf(u, v), h = D.places.map(p => [Math.hypot(p.u - u, p.v - v), p]).sort((a, b) => a[0] - b[0])[0]; return h[0] < (!wall && c >= 0 && cost[c] ? 6 : 34) ? h[1] : spotAt(u, v);
}
big.onpointerup = e => {
  if (!P.delete(e.pointerId) || drag > 6 || P.size) return; const now = performance.now(), x = e.clientX, y = e.clientY; if (now - lastTap < 300) { lastTap = 0; clearTimeout(big.tap); zoomAt(2, x, y); return; } lastTap = now; if (going || e.button === 2) return;
  const m = marks.map(q => [Math.hypot(Math.max(0, Math.abs(q[0] - x) - q[3]), Math.max(0, Math.abs(q[1] - y) - q[4])), q[2]]).sort((a, b) => a[0] - b[0])[0], [u, v] = wu(x, y);
  big.tap = setTimeout(() => { const p = m && m[0] < 12 ? m[1] : placeAt(u, v); if (p) choose(p); }, 300);      // wait a moment: a second tap means zoom
};
big.onwheel = e => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * .0015), e.clientX, e.clientY); };
const nc = $('mini').firstElementChild.getContext('2d');
function drawMini() {
  const k = 1.4; nc.setTransform(1, 0, 0, 1, 0, 0); nc.fillStyle = '#f5ead9'; nc.fillRect(0, 0, 224, 224); nc.translate(112, 112); nc.rotate(-me.yaw); const X = (u, v) => [(u - me.u) * k, -(v - me.v) * k];
  if (mapImg.complete && mapImg.naturalWidth) nc.drawImage(mapImg, ...X(-520, 530), 1160 * k, 1380 * k); if (route) way(nc, X, k, 8, false); nc.setTransform(1, 0, 0, 1, 0, 0); meDot(nc, 112, 112, 0, 1.4);
}

// ---------- names over the buildings in 3D ----------
const tags = [], V = new T.Vector3();
function names() {
  const w = innerWidth, h = innerHeight, e = view(), out = e.z > 20; let i = 0; const used = [];
  for (const [d, p] of (offer ? offer.at : D.places).map(p => [Math.hypot(p.u - e.u, p.v - e.v), p]).sort((a, b) => a[0] - b[0])) {
    if (!offer && (d > 100 + e.z * 1.8 || i > 2 + e.z / 12)) break; V.set(p.u, out ? p.h + 1 : clamp(p.h * .55, 2.4, 6), -p.v).project(cam); if (V.z > 1 || Math.abs(V.x) > .94 || V.y < -.8 || V.y > .74) continue;
    const t = p.n.split(',')[0], x = (V.x + 1) / 2 * w, y = (1 - V.y) / 2 * h, r = t.length * 3.1 + 9; if (used.some(q => Math.abs(q[0] - x) < q[2] + r && Math.abs(q[1] - y) < 22) && !offer) continue; const bare = used.some(q => Math.abs(q[0] - x) < q[2] + r && Math.abs(q[1] - y) < 22); used.push([x, y, bare ? 10 : r]);
    let s = tags[i]; if (!s) { s = tags[i] = document.createElement('span'); $('labels').append(s); } i++; const k = t + (offer ? offer.i + bare : ''); if (s.dataset.k !== k) { s.dataset.k = k; s.textContent = bare ? '' : t; if (offer) { const g = document.createElement('i'); g.innerHTML = icon(offer.i); g.style.background = offer.c; s.prepend(g); } } s.hidden = false; s.at = [x, y, r, p]; s.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
  }
  for (; i < tags.length; i++) tags[i].hidden = true;
}

// ---------- the free camera (user, 2026-12-31): two fingers zoom to what lies between them; the person stays where they are ----------
const F = {on: false, pos: new T.Vector3(), yaw: 0, pitch: 0, fly: null, check: false, rise: 0}, R1 = new T.Vector3(), R2 = new T.Vector3(), EU = new T.Euler(0, 0, 0, 'YXZ');
const ground = (u, v) => { const c = cellOf(u, v); return c >= 0 && cost[c] ? floor[c] / 100 : 0; };
function view() {                                                        // the part of the campus that is looked at, and how far out the camera is
  if (!F.on) return {u: me.u, v: me.v, z: Z.d}; const h = Math.max(0, F.pos.y - EYE), a = h < 6 ? 0 : Math.min(250, h / Math.tan(Math.max(.3, -F.pitch))); return {u: F.pos.x + Math.sin(F.yaw) * a, v: -F.pos.z + Math.cos(F.yaw) * a, z: h * 1.35};
}
function ray(x, y, out, yaw = F.yaw, pitch = F.pitch) { const t = Math.tan(cam.fov * RAD / 2); return out.set((x / innerWidth * 2 - 1) * t * innerWidth / innerHeight, (1 - y / innerHeight * 2) * t, -1).applyEuler(EU.set(pitch, -yaw, 0, 'YXZ')); }      // one metre deep
let probeT = null, probeM = null, downCam = null; const px4 = new Uint8Array(4);
function depthOf(c) {                                                    // draws one single point and reads how deep it is; 1 = nothing there
  if (!probeT) { probeT = new T.WebGLRenderTarget(1, 1); probeM = new T.MeshDepthMaterial({depthPacking: T.RGBADepthPacking, side: T.DoubleSide}); }
  const bg = scene.background, col = ren.getClearColor(new T.Color()), al = ren.getClearAlpha(), X = extras(), vis = X.map(x => x.visible); X.forEach(x => x.visible = false); scene.background = null; scene.overrideMaterial = probeM; ren.setClearColor('#ffffff', 1); ren.setRenderTarget(probeT); ren.clear(); ren.render(scene, c); ren.readRenderTargetPixels(probeT, 0, 0, 1, 1, px4);
  ren.setRenderTarget(null); ren.setClearColor(col, al); scene.overrideMaterial = null; scene.background = bg; X.forEach((x, i) => x.visible = vis[i]); return (px4[0] / 16777216 + px4[1] / 65536 + px4[2] / 256 + px4[3]) / 256;
}
function pointAt(x, y) {                                                 // the real spot under a finger: wall, roof, plant or ground
  cam.setViewOffset(innerWidth, innerHeight, clamp(Math.floor(x), 0, innerWidth - 1), clamp(Math.floor(y), 0, innerHeight - 1), 1, 1); const d = depthOf(cam); cam.clearViewOffset(); cam.updateProjectionMatrix();
  if (d < .99999) return new T.Vector3(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2, d * 2 - 1).unproject(cam);
  const r = ray(x, y, new T.Vector3(), -cam.rotation.y, cam.rotation.x), t = r.y < -.02 ? cam.position.y / -r.y : 80; return r.multiplyScalar(Math.min(t, 700)).add(cam.position);
}
function roofAt(u, v) {
  if (!downCam) { downCam = new T.OrthographicCamera(-.2, .2, .2, -.2, 1, 160); downCam.rotation.x = -Math.PI / 2; } downCam.position.set(u, 150, -v); downCam.updateMatrixWorld(); const d = depthOf(downCam); return d < .9999 ? 149 - d * 159 : 0;
}
function hold() { const p = F.pos; p.x = clamp(p.x, -1000, 1120); p.z = clamp(p.z, -1010, 1330); p.y = clamp(p.y, ground(p.x, -p.z) + .4, 1100); }
function freeOn() { if (F.on) return; Object.assign(F, {on: true, yaw: me.yaw, pitch: cam.rotation.x, fly: null, check: false, rise: 0}); F.pos.copy(cam.position); Z.want = Z.d = Z.b = 0; }
function pull(Q, x, y, s, tw = 0) {                                      // the spot Q comes under the screen point x, y; s < 1: closer
  const deep = R2.copy(Q).sub(F.pos).dot(ray(innerWidth / 2, innerHeight / 2, R1)); F.fly = null; F.rise = 0; if (s > 1) { F.check = true; if (F.pitch > -.95) F.pitch = Math.max(-.95, F.pitch - .45 * Math.log(s)); }
  F.yaw = wrap(F.yaw - tw); F.pos.copy(Q).addScaledVector(ray(x, y, R1), -clamp(deep * s, 1.2, 1100)); hold();
}
function flyCam(pos, yaw, pitch, ms, home = false) { if (calm) ms = 1; F.fly = {p0: F.pos.clone(), a0: F.yaw, b0: F.pitch, p1: pos, a1: yaw, b1: pitch, t0: performance.now(), ms, home}; F.rise = 0; F.check = false; }
function zoomTo(x, y, s) { freeOn(); if (F.fly && !F.fly.home) endFly(); const Q = pointAt(x, y), p = F.pos.clone(), a = F.yaw, b = F.pitch; pull(Q, x, y, s); const n = [F.pos.clone(), F.yaw, F.pitch]; F.pos.copy(p); F.yaw = a; F.pitch = b; flyCam(...n, 300); F.check = s > 1; }
function endFly() { const f = F.fly; F.pos.copy(f.p1); F.yaw = f.a1; F.pitch = f.b1; F.fly = null; cam.position.copy(F.pos); cam.rotation.set(F.pitch, -F.yaw, 0); cam.updateMatrixWorld(); }
const away = () => F.on || Z.want > 0;
function home() {                                                       // one tap: back to the eyes of the person
  if (!phone.live) Z.level = true; if (F.on) flyCam(new T.Vector3(me.u, me.y + EYE, -me.v), me.yaw, 0, clamp(F.pos.distanceTo(R1.set(me.u, me.y, -me.v)) * 4, 350, 1100), true); else Z.want = 0;
}
$('home').onclick = home;
let eye2 = null;
function fit3(pts, yaw, pitch, ms = 1300) {                              // a view from the air that holds all these points, between the search field and the card
  freeOn(); eye2 = eye2 || new T.PerspectiveCamera(); eye2.fov = cam.fov; eye2.aspect = innerWidth / innerHeight; eye2.near = 1; eye2.far = 4000; eye2.rotation.order = 'YXZ'; eye2.updateProjectionMatrix(); const box = new T.Box3().setFromPoints(pts), C = box.getCenter(new T.Vector3()), f = ray(innerWidth / 2, innerHeight / 2, new T.Vector3(), yaw, pitch), side = 1 - 150 / Math.max(320, innerWidth);
  for (let d = 35; d < 1300; d *= 1.06) { eye2.position.copy(C).addScaledVector(f, -d); eye2.position.y -= d * .06; eye2.rotation.set(pitch, -yaw, 0); eye2.updateMatrixWorld(); if (pts.every(p => { V.copy(p).project(eye2); return V.z < 1 && Math.abs(V.x) < side && V.y < .68 && V.y > -.6; })) break; }
  flyCam(eye2.position.clone(), yaw, pitch, ms);
}
const from2 = p => Math.hypot(p.u - me.u, p.v - me.v) > 5 ? Math.atan2(p.u - me.u, p.v - me.v) : me.yaw;
function seePlace(p) { const r = p.spot ? 18 : p.h < 5 ? 25 : 42; fit3([[-r, -r], [-r, r], [r, -r], [r, r]].flatMap(([a, b]) => [new T.Vector3(p.u + a, 0, -p.v - b), new T.Vector3(p.u + a, p.h, -p.v - b)]), from2(p), -.7); }
function seeRoute() { const p = route.p; fit3([...route.q.map(q => new T.Vector3(q[0], high(...q), -q[1])), new T.Vector3(me.u, me.y + 2, -me.v), new T.Vector3(p.u, p.h, -p.v)], from2(p), -.95, 1500); }
function seeAll(L) {                                                    // looked at along their longest line: they fit the upright screen best
  const A = L.concat(me), n = A.length, mu = A.reduce((s, p) => s + p.u, 0) / n, mv = A.reduce((s, p) => s + p.v, 0) / n; let a = 0, b = 0, c = 0; for (const p of A) { a += (p.u - mu) ** 2; b += (p.u - mu) * (p.v - mv); c += (p.v - mv) ** 2; }
  let yaw = .5 * Math.atan2(2 * b, c - a); if (innerWidth > innerHeight) yaw += Math.PI / 2; if (Math.cos(yaw - me.yaw) < 0) yaw += Math.PI; fit3([...L.map(p => new T.Vector3(p.u, p.h, -p.v)), new T.Vector3(me.u, me.y, -me.v)], wrap(yaw), -.95);
}
function placeFree(dt) {
  const f = F.fly;
  if (f) {
    const x = clamp((performance.now() - f.t0) / f.ms, 0, 1), e = x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; if (f.home) { f.p1.set(me.u, me.y + EYE, -me.v); f.a1 = me.yaw; f.b1 = me.pitch; }
    F.pos.lerpVectors(f.p0, f.p1, e); F.yaw = wrap(f.a0 + wrap(f.a1 - f.a0) * e); F.pitch = f.b0 + (f.b1 - f.b0) * e; if (x === 1) { F.fly = null; if (f.home) { F.on = false; Z.want = Z.d = Z.b = 0; return placeCam(dt); } }
  } else if (F.check && cp.size < 2 && tick % 8 === 0) {                 // never stop inside a building: rise above its roof
    F.check = false; const c = cellOf(F.pos.x, -F.pos.z); if (c >= 0 && !cost[c] && F.pos.y < 45) { const r = roofAt(F.pos.x, -F.pos.z) + 2.5; if (r > F.pos.y + 1.5) F.rise = r; }
  }
  if (F.rise) { F.pos.y += (F.rise - F.pos.y) * (1 - Math.exp(-dt * 7)); if (F.rise - F.pos.y < .1) F.rise = 0; }
  const h = F.pos.y, nr = Math.max(.2, (h - 28) * .5); if (Math.abs(cam.near - nr) > nr * .1) { cam.near = nr; cam.updateProjectionMatrix(); }
  if (Z.level) { me.pitch *= Math.exp(-dt * 9); if (Math.abs(me.pitch) < .005) Z.level = false; }
  cam.position.copy(F.pos); cam.rotation.set(clamp(F.pitch, -1.55, 1.1), -F.yaw, 0); cam.updateMatrixWorld(); return h < 45 ? 95 : h < 120 ? 190 : 380;
}
function markers() {                                                     // the person and the pin
  const w = innerWidth, h = innerHeight, put = (e, u, y, v, show, turn = 0) => { if (show) { V.set(u, y, -v).project(cam); show = V.z < 1 && Math.abs(V.x) < 1.1 && Math.abs(V.y) < 1.1; } e.hidden = !show; if (show) e.style.transform = `translate(${(V.x + 1) / 2 * w}px,${(1 - V.y) / 2 * h}px) rotate(${turn}rad)`; };
  put($('here'), me.u, me.y + 1, me.v, F.on ? F.pos.distanceTo(R1.set(me.u, me.y + EYE, -me.v)) > 4 : Z.d >= 4, F.on ? me.yaw - F.yaw : 0);
  const p = pick || (route && route.p); if (!p) $('flag').hidden = true; else if (route) { const e = route.q[route.q.length - 1]; put($('flag'), e[0], high(...e) + .2, e[1], true); } else put($('flag'), p.u, p.spot ? high(p.u, p.v) + .1 : view().z > 20 ? p.h + 1 : clamp(p.h * .4, 1.5, 4), p.v, true);
  if ($('home').hidden === away()) $('home').hidden = !away();
}

// ---------- zooming out in 3D: the camera goes back and up behind the person ----------
const Z = {want: 0, d: 0, b: 0, max: 420};
function zoom3(f) { Z.want = clamp((Z.want + 8) * f - 8, 0, Z.max); if (f < 1 && Z.want < 1.5) Z.want = 0; }
function openBehind(L) {                                                 // metres free behind the person before a building starts
  const s = Math.sin(me.yaw), c = Math.cos(me.yaw); for (let q = .5; q <= L; q += .5) { const k = cellOf(me.u - s * q, me.v - c * q); if (k >= 0 && !cost[k]) return Math.max(0, q - 1); } return L;
}
function placeCam(dt) {
  if (Z.level) { me.pitch *= Math.exp(-dt * 9); if (Math.abs(me.pitch) < .005) Z.level = false; }
  const k = 1 - Math.exp(-dt * 8); Z.d += (Z.want - Z.d) * k; if (!Z.want && Z.d < .05) Z.d = Z.b = 0;
  const e = .62 + .2 * Math.min(1, Z.d / 200), up = Z.d * Math.sin(e), L = Z.d * Math.cos(e), over = clamp((up - 16) / 8, 0, 1), room = over < 1 && L > .5 ? Math.min(L, openBehind(L)) : L;
  Z.b += (room + (L - room) * over - Z.b) * (Z.d ? k : 1);
  const aim = Z.d ? Math.atan2(up, Math.max(Z.b, up * .55)) * Math.min(1, Z.d / 6) : 0, nr = Math.max(.2, (up - 26) * .5);
  if (Math.abs(cam.near - nr) > nr * .1) { cam.near = nr; cam.updateProjectionMatrix(); }      // far away: finer depth, so that surfaces do not flicker
  cam.position.set(me.u - Math.sin(me.yaw) * Z.b, me.y + EYE + up, -(me.v - Math.cos(me.yaw) * Z.b)); cam.rotation.set(clamp(me.pitch - aim, -1.55, 1.1), -me.yaw, 0); cam.updateMatrixWorld();
  return Z.d < 60 ? 95 : Z.d < 160 ? 190 : 380;                           // how far the shadows reach
}

// ---------- controls ----------
const cv = $('view'), stick = {x: 0, y: 0, id: null}; cp = new Map(); let look = null;
cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); cp.set(e.pointerId, [e.clientX, e.clientY]); tap3 = cp.size === 1 ? {x: e.clientX, y: e.clientY, t: performance.now()} : null; two = null; Object.assign(twist, {sum: 0, on: false}); look = cp.size === 1 ? {id: e.pointerId, x: e.clientX, y: e.clientY} : null; cv.focus({preventScroll: true}); };
let tap3 = null, two = null, wheel = null, tapped = 0;
cv.onpointermove = e => {
  const o = cp.get(e.pointerId), n = [e.clientX, e.clientY]; if (!o) return; cp.set(e.pointerId, n);
  if (cp.size > 1) {                                                     // two fingers: apart = closer to what lies between them; together = the known zooming out
    const g = pair(o, n, [...cp.entries()].find(x => x[0] !== e.pointerId)[1]); if (!g) return; two = two || {sum: 1, how: F.on ? 'free' : ''}; two.sum *= g.f;
    if (!two.how) { if (two.sum > 1.04) two.how = 'free'; else if (two.sum < .96) { two.how = 'back'; zoom3(1 / two.sum); return; } else return; }
    if (two.how === 'back') return zoom3(1 / g.f); if (!two.Q) { freeOn(); if (F.fly) F.fly = null; two.Q = pointAt(g.x, g.y); } return pull(two.Q, g.nx, g.ny, 1 / g.f, g.t);
  }
  if (tap3 && Math.hypot(n[0] - tap3.x, n[1] - tap3.y) > 7) tap3 = null;
  if (!look || look.id !== e.pointerId) return; const k = e.pointerType === 'touch' ? .0052 : .0035, dx = (e.clientX - look.x) * k, dy = (e.clientY - look.y) * k * .8; look.x = e.clientX; look.y = e.clientY; if (tap3) { look.x = tap3.x; look.y = tap3.y; return; } Z.level = false;
  if (F.on && !(F.fly && F.fly.home)) { F.fly = null; F.yaw = wrap(F.yaw - dx); F.pitch = clamp(F.pitch + dy, -1.5, 1.1); } else if (phone.live) { phone.trim = wrap(phone.trim - dx); phone.level -= dy; } else { me.yaw = wrap(me.yaw - dx); me.pitch = clamp(me.pitch + dy, -1.1, 1.1); }
};
cv.onwheel = e => {
  e.preventDefault(); const s = Math.exp(clamp(e.deltaY, -240, 240) * (e.ctrlKey ? .008 : .0015)), t = performance.now(), x = e.clientX, y = e.clientY; if (!F.on && s > 1) return zoom3(s);
  if (!F.on || !wheel || t - wheel.t > 350 || Math.hypot(x - wheel.x, y - wheel.y) > 12) { freeOn(); F.fly = null; wheel = {x, y, Q: pointAt(x, y)}; } wheel.t = t; pull(wheel.Q, x, y, s);
};
function tapIn3D(x, y) {                                                 // a name, a building or a spot on the ground
  const s = tags.filter(s => !s.hidden && s.at && Math.abs(s.at[0] - x) < s.at[2] + 4 && Math.abs(s.at[1] - y) < 16)[0]; if (s) return choose(s.at[3], true);
  const Q = pointAt(x, y), d = R1.copy(Q).sub(cam.position).normalize(), u = Q.x + d.x * .5, v = -Q.z - d.z * .5; if (Q.distanceTo(cam.position) > 1500 || u < -540 || u > 660 || v < -870 || v > 550) return; const p = placeAt(u, v, Q.y > ground(Q.x, -Q.z) + 2.2); if (p) choose(p, true);
}
cv.onpointerup = cv.onpointercancel = e => {
  cp.delete(e.pointerId); two = null; if (look && look.id === e.pointerId) { look = null; save(); } if (cp.size === 1) { const [id, [x, y]] = [...cp][0]; look = {id, x, y}; }
  if (!tap3 || cp.size || e.type !== 'pointerup' || e.button === 2) return; const t = performance.now(), {x, y} = tap3; if (t - tap3.t > 500) return void (tap3 = null); tap3 = null; clearTimeout(cv.tap);
  if (t - tapped < 300) { tapped = 0; zoomTo(x, y, .5); return; } tapped = t; if (!going) cv.tap = setTimeout(() => { if (!top3) tapIn3D(x, y); }, 300);
};
const sk = $('stick'), knob = sk.firstElementChild, setStick = e => { const r = sk.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / 42, y = (e.clientY - r.top - r.height / 2) / 42; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = x; stick.y = y; knob.style.transform = `translate(${x * 34}px,${y * 34}px)`; };
sk.onpointerdown = e => { sk.setPointerCapture(e.pointerId); stick.id = e.pointerId; setStick(e); }; sk.onpointermove = e => { if (stick.id === e.pointerId) setStick(e); };
sk.onpointerup = sk.onpointercancel = () => { stick.x = stick.y = 0; stick.id = null; knob.style.transform = ''; save(); };
addEventListener('keydown', e => {
  if (e.code === 'Escape') { if (!$('places').hidden) $('places').hidden = true; else if (pick) $('cX').click(); else if (top3) show3D(); else if (away()) home(); return; } if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return; keys[e.code] = true; if (/^Arrow/.test(e.code)) e.preventDefault();
  if (e.key === '+' || e.key === '=') $('zin').click(); if (e.key === '-') $('zout').click(); if (!e.repeat && (e.key === 'm' || e.key === 'M')) top3 ? show3D() : $('mini').click();
});
addEventListener('keyup', e => { keys[e.code] = false; save(); }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
function size() { const w = innerWidth, h = innerHeight; ren.setPixelRatio(ratio); ren.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); dirty = true; }
let ratio = Math.min(1.75, devicePixelRatio || 1);

// ---------- the view follows the phone: compass gives the direction, the tilt gives up and down ----------
const phone = {on: false, live: false, abs: false, off: null, trim: 0, level: null, yaw: 0, pitch: 0, t0: 0, tries: 0}, RAD = Math.PI / 180;
function pose(e) {                                                       // direction the back of the phone points to, in the sensor's own frame (x east, y north, z up)
  const a = e.alpha * RAD, b = e.beta * RAD, g = e.gamma * RAD, [sa, ca, sb, cb, sg, cg] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(g), Math.cos(g)];
  const X = [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg], Y = [-cb * sa, ca * cb, sb], F = [-(ca * sg + cg * sa * sb), -(sa * sg - ca * cg * sb), -cb * cg];
  const s = ((screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0) * RAD, U = Y.map((y, i) => y * Math.cos(s) + X[i] * Math.sin(s)), k = Math.max(0, -F[2]);
  return {head: Math.atan2(F[0] + U[0] * k, F[1] + U[1] * k), top: Math.atan2(Y[0], Y[1]), flat: Math.hypot(Y[0], Y[1]), pitch: Math.asin(clamp(F[2], -1, 1))};   // held low, the upper edge of the screen counts
}
function onPose(e) {
  if (!phone.on || e.alpha === null || e.beta === null) return; const c = e.webkitCompassHeading, isAbs = e.type === 'deviceorientationabsolute' || e.absolute === true;
  if (isAbs) phone.abs = true; else if (phone.abs) return;
  const p = pose(e);
  if (isAbs) phone.off = TURN;
  else if (Number.isFinite(c) && c >= 0 && !(e.webkitCompassAccuracy < 0)) { const o = wrap(c * RAD + TURN - p.top); if (phone.off === null) phone.off = o; else if (p.flat > .35) phone.off = wrap(phone.off + wrap(o - phone.off) * .04); }
  else if (phone.off === null) { if (performance.now() - phone.t0 < 900) return; phone.off = wrap(me.yaw - p.head); }
  if (phone.level === null) phone.level = clamp(p.pitch, -1, .3);
  phone.yaw = wrap(p.head + phone.off); phone.pitch = p.pitch; phone.live = true;
}
function followPhone(dt) {
  if (!phone.on || !phone.live) return; const k = 1 - Math.exp(-dt * 11);
  me.yaw = wrap(me.yaw + wrap(phone.yaw + phone.trim - me.yaw) * k); me.pitch += (clamp(phone.pitch - phone.level, -1.3, 1.3) - me.pitch) * k;
}
function stopPhone() { phone.on = phone.live = false; removeEventListener('deviceorientationabsolute', onPose); removeEventListener('deviceorientation', onPose); }
let asked = false, busy = false;
async function startPhone(tap) {                                         // always on: tried at the start, then again on the first taps (iPhones and claude.ai want a tap)
  if (phone.on || busy || phone.tries > 4) return; busy = true;
  try {
    if (tap && !asked && window.top !== window && window.claude && claude.use) { const pm = await claude.use('permissions'); if (pm && pm.request) await pm.request(['motion']); asked = true; }
    if (!DeviceOrientationEvent.requestPermission || await DeviceOrientationEvent.requestPermission() === 'granted') {
      Object.assign(phone, {on: true, live: false, abs: false, off: null, trim: 0, level: null, t0: performance.now()}); addEventListener('deviceorientationabsolute', onPose); addEventListener('deviceorientation', onPose); setTimeout(() => { if (phone.on && !phone.live) stopPhone(); }, 2500);
    }
  } catch {} busy = false; if (tap) phone.tries++;
}
function alwaysOn() {
  startGps(); if (!window.DeviceOrientationEvent || !matchMedia('(any-pointer:coarse)').matches) return; startPhone(false); const t = () => { if (!phone.on) startPhone(true); }; addEventListener('click', t, true); addEventListener('touchend', t, true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !phone.on) startPhone(false); });
}

// ---------- live position: always on wherever the browser allows it ----------
const real = {fix: false, follow: true, out: false, off: false, id: null, u: 0, v: 0};
const toUV = (lat, lon) => { const x = (lon + 7.9370) * 94178.3 + 196.4, y = (lat - 32.2185) * 110852 + 249.9, c = Math.cos(TURN), s = Math.sin(TURN); return [x * c + y * s, -x * s + y * c]; };
function locIcon() { $('loc').classList.toggle('on', real.fix && real.follow && !real.out); setIcon('loc', real.off || real.out ? 'noloc' : 'loc'); }
function startGps() {
  if (!navigator.geolocation) { real.off = true; return locIcon(); } if (real.id !== null) navigator.geolocation.clearWatch(real.id);
  real.id = navigator.geolocation.watchPosition(p => {
    const [u, v] = toUV(p.coords.latitude, p.coords.longitude), c = near(u, v), first = !real.fix; real.off = false; real.out = c < 0; real.fix = true; if (c >= 0) { real.u = uOf(c); real.v = vOf(c); if (first && real.follow) { place(c); if (top3 && M.lock) flyTo(me.u, me.v, M.k); } } locIcon(); ui();
  }, e => { if (e.code === 1) { real.off = true; real.fix = false; locIcon(); } }, {enableHighAccuracy: true, maximumAge: 1000});
}
$('loc').onclick = () => {
  phone.trim = 0; phone.level = null; if (real.off) { startGps(); say(window.top !== window ? 'Live location is blocked on claude.ai' : 'Location is off'); } else if (real.out) say('You are outside the campus'); else real.follow = true;
  locIcon(); if (top3) { flyTo(real.fix && !real.out ? real.u : me.u, real.fix && !real.out ? real.v : me.v, Math.max(M.k, Math.min(innerWidth, innerHeight) / 180)); M.lock = true; } ui();
};

// ---------- every frame ----------
let last = 0, tick = 0, slow = 0, count = 0, seen = '';
const glide = () => !F.on && Z.d > 30 && !going;                           // far out the person is moved over the buildings, and lands on the nearest free ground
function travel(du, dv) { if (!glide()) return step(du, dv); me.u = clamp(me.u + du, -518, 638); me.v = clamp(me.v + dv, -848, 528); }
function move(dt) {
  const f = top3 ? 0 : (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - stick.y, r = top3 ? 0 : (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + stick.x, own = F.on && !(F.fly && F.fly.home), turn = top3 ? 0 : ((keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0)) * dt * 1.8; if (own) F.yaw += turn; else me.yaw += turn;
  const l = Math.hypot(f, r), sp = (run || keys.ShiftLeft || keys.ShiftRight ? RUN : WALK) * dt, far = 1 + Z.d / 16;      // the further out, the faster: it looks the same (user, 2026-12-31)
  if (l > .08 && own) { F.fly = null; F.rise = 0; const k = sp * (1 + Math.max(0, F.pos.y - EYE) / 11) / Math.max(1, l), s = Math.sin(F.yaw), c = Math.cos(F.yaw); F.pos.x += (f * s + r * c) * k; F.pos.z -= (f * c - r * s) * k; F.check = true; hold(); }
  else if (l > .08) { if (auto) { auto = false; ui(); } if (real.follow && real.fix) { real.follow = false; locIcon(); ui(); } const k = sp * far / Math.max(1, l), s = Math.sin(me.yaw), c = Math.cos(me.yaw); travel((f * s + r * c) * k, (f * c - r * s) * k); }
  else if (real.follow && real.fix && !real.out) { const k = 1 - Math.exp(-dt * 3); me.u += (real.u - me.u) * k; me.v += (real.v - me.v) * k; }
  else if (auto && route) { route.pos = Math.min(route.total, route.pos + sp * 1.25 * Math.min(6, far)); [me.u, me.v] = at(route, route.pos); const q = at(route, route.pos + 5); if (!phone.live) { me.yaw = wrap(me.yaw + wrap(Math.atan2(q[0] - me.u, q[1] - me.v) - me.yaw) * (1 - Math.exp(-dt * 3.2))); me.pitch *= .95; } }
  followPhone(dt); let c = cellOf(me.u, me.v); if (!(real.follow && real.fix) && (c < 0 || !cost[c]) && !auto && !(l > .08 && glide())) { const n = near(me.u, me.v, 300); if (n >= 0) { me.u = uOf(n); me.v = vOf(n); c = n; } }
  if (c >= 0 && cost[c]) me.y += (floor[c] / 100 - me.y) * (1 - Math.exp(-dt * 12));
}
function frame(t) {
  requestAnimationFrame(frame); const raw = t - last, dt = Math.min(.1, raw / 1000); last = t; move(dt); if (++tick % 10 === 0) guide(); if (tick % 12 === 0) { top3 ? look3.update(M.u, M.v) : look3.update(view().u, view().v); if (look3.changed) { look3.changed = false; shR = 0; dirty = true; } }
  if (top3) { animate(performance.now()); const s = [me.u.toFixed(1), me.v.toFixed(1), me.yaw.toFixed(2)] + ''; if (s !== seen) { seen = s; dirty = true; } if (dirty) { dirty = false; drawTop(); } return; }
  if (tick > 150 && !document.hidden && raw < 200) { slow += raw; if (++count === 60) { const ms = slow / 60; if (ms > 30) { if (ratio > 1.25) ratio = 1.25; else if (ratio > 1) ratio = 1; else if (!look3.own.lite.value) look3.own.lite.value = 1; else if (ratio > .7) ratio = .7; size(); } slow = count = 0; } }
  const R = F.on ? placeFree(dt) : placeCam(dt), e = view(); markers(); shade(e.u, e.v, R); look3.dome.visible = true; look3.own.topView.value = 0; lead.draw(route, t, at, high, me, 1 + e.z / 80); if (tick % 3 === 0) { drawMini(); names(); } ren.render(scene, cam);
}
load().then(async buf => {
  await build(buf); buf = null; restore(); await look3.ready(me.u, me.v, 60); me.y = floor[cellOf(me.u, me.v)] / 100; mapImg.src = 'map.jpg'; size(); addEventListener('resize', size); locIcon(); ui(); alwaysOn();
  await new Promise(r => setTimeout(r, 60)); ren.compile(scene, cam); $('load').hidden = true; requestAnimationFrame(t => { last = t; frame(t); });
  window.nav = {F, view, pointAt, zoomTo, home, placeAt, wu, mx, Z, zoom3, services, resolve, showOffer, list, search, look3, me, D, M, real, findRoute, goalsOf, near, cellOf, uOf, vOf, navigate, choose, directions, start, toUV, ren, scene, cam, step, phone, startPhone, get route() { return route; }, get auto() { return auto; }, get cost() { return cost; }, get floor() { return floor; }};
}).catch(e => { console.error(e); track('loadfail', e.message); $('status').textContent = 'Could not load. Check the connection and reload.'; });
}
