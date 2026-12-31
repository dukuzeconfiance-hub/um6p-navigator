/* Green version of the realistic campus: the measured plants on top of the page in ../real/, which is loaded unchanged.
   plants.json (shapes) and plants.bin (places) come from SCRIPTS/vegetation/plant_campus.py, leaves.webp from TEXTURES/VEGETATION (see green_page.py).
   Every plant shape is stored once and drawn many times, in three levels: full detail close to the visitor, simple in the middle, very simple far away.
   Between two levels both are drawn for a few metres, one dissolving into the other, so nothing jumps. */
(async () => {
const T = THREE, HERE = '../green/', TREE = [30, 75, 420], SMALL = [13, 34, 80], BAND = 3, STEP = 4;
const get = async f => { const r = await fetch(HERE + f); if (!r.ok) throw new Error(f + ' ' + r.status); return r; }, picture = async f => { const i = new Image(); i.src = HERE + f; await i.decode(); return i; };
const [D, B, img] = await Promise.all([get('plants.json').then(r => r.json()), get('plants.bin').then(r => r.arrayBuffer()), picture('leaves.webp')]);
while (!window.nav) await new Promise(r => setTimeout(r, 50));
const nav = window.nav, own = nav.look3.own, I = new Int16Array(B), N = I.length / 10, tex = new T.Texture(img); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
const eye = {value: new T.Vector2()}, reach = {value: 0};
const vs = `
attribute float shade; attribute vec3 lit; uniform vec3 sunD, sunE, openB, sh[9]; uniform float topView, band, reach; uniform vec2 eye, range; varying vec2 q; varying vec3 light; varying float hz, dist; varying vec2 mixing; varying vec3 ray;
void main() {
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vec3 N = normalize(mat3(instanceMatrix) * normal); float d = distance(eye, instanceMatrix[3].xz);
  mixing = vec2(range.x > 0. ? smoothstep(range.x - band, range.x + band, d) : 1., reach > .5 && range.y > 400. ? 0. : smoothstep(range.y - band, range.y + band, d));
  vec3 irr = sh[0] * .886227 + 1.023328 * (sh[1] * N.y + sh[2] * N.z + sh[3] * N.x) + .858086 * (sh[4] * N.x * N.y + sh[5] * N.y * N.z + sh[7] * N.x * N.z) + .247708 * sh[6] * (3. * N.z * N.z - 1.) + .429043 * sh[8] * (N.x * N.x - N.y * N.y);
  light = (max(irr, 0.) * mix(.25, .9, lit.y) + openB * .9 + sunE * lit.x * (max(dot(N, sunD), 0.) * .85 + .2)) * shade * lit.z / 3.14159265;   // a little sun always comes through the leaves
  ray = w.xyz - cameraPosition; dist = length(ray); hz = topView > .5 ? 0. : clamp((dist - 250.) / 6250., 0., 1.) * .8; q = uv; gl_Position = projectionMatrix * viewMatrix * w;
}`, fs = `
uniform sampler2D tex; uniform vec3 curveA; uniform vec2 curveB; uniform float expo, topView; uniform vec3 tint; varying vec2 q; varying vec3 light; varying float hz, dist; varying vec2 mixing; varying vec3 ray;
vec3 view(vec3 c) { vec3 t = clamp(c * expo / 1.5, 0., 1.); c = t * (curveA.x + t * (curveA.y + t * (curveA.z + t * (curveB.x + t * curveB.y)))); c = clamp(c, 0., 1.); return mix(c * 12.92, 1.055 * pow(max(c, vec3(.0031308)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main() {
  float n = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))); if (n >= mixing.x || n < mixing.y) discard;            // one level dissolves into the next
  vec2 px = q * vec2(2048., 1024.); float lod = max(0., .5 * log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px))) + 1e-6)); vec4 c = texture2D(tex, q, -.5);
  if (c.a * (1. + lod * .22) < .45) discard;                                                                                                          // far leaves keep their size
  if (topView < .5 && dist < 1.6 && n > (dist - .6) / 1.) discard;                                                                                    // a leaf in front of the eyes fades
  if (q.y > .5) { float edge = abs(dot(normalize(cross(dFdx(ray), dFdy(ray))), normalize(ray))); if (n > (edge - .1) / .22) discard; }                    // a leaf card seen from its side fades instead of making a streak
  gl_FragColor = vec4(view(mix(c.rgb * tint * light, vec3(.29, .36, .47), hz)), 1.);
}`;
const shared = {tex: {value: tex}, expo: own.expo, curveA: own.curveA, curveB: own.curveB, sunD: own.sunD, sunE: own.sunE, openB: own.openB, sh: own.sh, topView: own.topView, eye, reach};
const matOf = {}, mats = (small, tint) => matOf[small + ':' + tint] ||= [small ? SMALL : TREE].flatMap(R => R.map((r, l) => new T.ShaderMaterial({side: T.DoubleSide, vertexShader: vs, fragmentShader: fs, uniforms: {...shared, band: {value: BAND * (R === SMALL ? .7 : 1)}, range: {value: new T.Vector2(l ? R[l - 1] : 0, r)}, tint: {value: new T.Vector3(...tint)}}})));
const depth = new T.MeshDepthMaterial({depthPacking: T.RGBADepthPacking, map: tex, alphaTest: .4, side: T.DoubleSide});
const BRIGHT = {LEAFY: 1.02, PEPPER: 1.15, FAN: 1.12, DATE: 1.1, CYPRESS: 1.35, ROUND: 1.25, ORANGE: 1.2, SHRUB: 1.4, SILVER: 1, GRASS: 1.1, OLIVE: 1.15, VINE: 1.25, BLUE: 1.1};
const group = new T.Group(), m = new T.Matrix4(), up = new T.Vector3(0, 1, 0), qt = new T.Quaternion(), ps = new T.Vector3(), sc = new T.Vector3(), lots = [], sets = new Map();
for (let i = 0; i < N; i++) { const k = I[i * 10] * 10 + I[i * 10 + 1]; if (!sets.has(k)) sets.set(k, []); sets.get(k).push(i); }
const turn = a => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i += 3) { o[i] = a[i]; o[i + 1] = a[i + 2]; o[i + 2] = -a[i + 1]; } return o; };      // Blender x, y, z becomes x, z, -y
for (const [k, R] of sets) {
  const kind = Math.floor(k / 10), small = D.small[kind], n = R.length, mt = new Float32Array(n * 16), li = new Float32Array(n * 3), at = new Float32Array(n * 2), br = BRIGHT[D.kinds[kind]] || 1;
  R.forEach((i, j) => { const r = I.subarray(i * 10, i * 10 + 10), u = r[2] / 32, v = r[3] / 32; at[j * 2] = u; at[j * 2 + 1] = v; m.compose(ps.set(u, r[4] / 100, -v), qt.setFromAxisAngle(up, r[6] / 1000), sc.setScalar(r[5] / 1000)).toArray(mt, j * 16); li.set([r[8] / 100, r[9] / 100, r[7] / 100 * br], j * 3); });
  const mesh = D.shapes[kind][k % 10].map((s, l) => {
    const g = new T.BufferGeometry(), a = (nm, d, w) => g.setAttribute(nm, new T.BufferAttribute(d, w)); a('position', turn(s.p), 3); a('normal', turn(s.n), 3); a('uv', new Float32Array(s.t), 2); a('shade', new Float32Array(s.c), 1); g.setIndex(s.i);
    const lit = new T.InstancedBufferAttribute(new Float32Array(n * 3), 3); lit.setUsage(T.DynamicDrawUsage); g.setAttribute('lit', lit);
    const x = new T.InstancedMesh(g, mats(small, D.tint[kind])[l], n); x.count = 0; x.frustumCulled = false; x.castShadow = !small; x.customDepthMaterial = depth; x.instanceMatrix.setUsage(T.DynamicDrawUsage); group.add(x); return x;
  });
  lots.push({n, mt, li, at, small, mesh, kind});
}
function sort(u, v, all) {                                                // which plants are drawn in which level
  for (const L of lots) {
    const R = L.small ? SMALL : TREE, c = [0, 0, 0], a = L.mesh.map(x => x.instanceMatrix.array), b = L.mesh.map(x => x.geometry.attributes.lit.array), pad = BAND + STEP + 1;
    for (let i = 0; i < L.n; i++) {
      const du = L.at[i * 2] - u, dv = L.at[i * 2 + 1] - v, d = Math.sqrt(du * du + dv * dv);
      for (let l = 0; l < 3; l++) if (d > (l ? R[l - 1] - pad : -1) && (d < R[l] + pad || (l === 2 && all && !L.small))) { const k = c[l]++; for (let q = 0; q < 16; q++) a[l][k * 16 + q] = L.mt[i * 16 + q]; for (let q = 0; q < 3; q++) b[l][k * 3 + q] = L.li[i * 3 + q]; }
    }
    L.mesh.forEach((x, l) => { x.count = c[l]; if (!c[l]) return; for (const [q, w] of [[x.instanceMatrix, 16], [x.geometry.attributes.lit, 3]]) { q.clearUpdateRanges(); q.addUpdateRange(0, c[l] * w); q.needsUpdate = true; } });
  }
}
let blocked = 0; const G = nav.D.grid, here = nav.cellOf(nav.me.u, nav.me.v);      // nobody walks through a trunk; ways keep a little away from trees on paving
for (const L of lots) if (D.solid[L.kind]) for (let i = 0; i < L.n; i++) {
  const c = nav.cellOf(L.at[i * 2], L.at[i * 2 + 1]); if (c < 0 || !nav.cost[c] || c === here) continue; nav.cost[c] = 0; blocked++;
  for (const d of [1, -1, G.nx, -G.nx, G.nx + 1, G.nx - 1, 1 - G.nx, -1 - G.nx]) { const x = nav.cost[c + d]; if (x && x < 200) nav.cost[c + d] = Math.min(60, x + 20); }
}
// The campus shapes come from the realistic page and hold the simple plants of the western garden: leave these surfaces out here (materials found by their colours, see WGAR_ in build_outdoor_blocks.py)
const X = nav.D.mats, is = (i, c) => X[i] && c.every((q, k) => Math.abs(X[i][k] - q) < .002), leaf = X.findIndex((_, i) => is(i, [.15487, .33186, .06637]) && is(i + 1, [.35398, .5531, .13274]) && is(i + 2, [.9292, .04425, .15487]) && is(i + 5, [.42722, .30063, .18987]) && is(i + 14, [1, .81858, .35398]) && is(i + 15, [.53097, .73009, .64159]));
let bare = null;
if (leaf < 0) console.warn('plants: garden materials not found, its simple plants stay');
else {
  const gone = `if (${[0, 1, 2, 5, 13, 14, 15].map(k => `abs(mid - ${leaf + k}.) < .5`).join(' || ')}) gl_Position = vec4(0., 0., -2., 1.);`;
  bare = new T.MeshDepthMaterial({depthPacking: T.RGBADepthPacking}); bare.onBeforeCompile = s => { s.vertexShader = 'attribute float mid;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + gone); };
  for (const x of new Set(nav.look3.group.children.map(c => c.material))) if (x.vertexShader.includes('attribute float mid;')) { x.vertexShader = x.vertexShader.replace('#include <shadowmap_vertex>', '#include <shadowmap_vertex>\n' + gone); x.needsUpdate = true; }
}
const strip = () => { if (bare) for (const c of nav.look3.group.children) if (c.castShadow && c.customDepthMaterial !== bare) c.customDepthMaterial = bare; };      // the same for their shadows, also in squares that arrive later
let pu = 1e9, pv = 1e9, pt = null;
function follow() {
  const e = own.topView.value > .5 ? {u: nav.me.u, v: nav.me.v, z: 99} : nav.view(), all = e.z > 10; eye.value.set(e.u, -e.v); reach.value = all ? 1 : 0;
  if (all !== pt || Math.hypot(e.u - pu, e.v - pv) > STEP) { pt = all; pu = e.u; pv = e.v; sort(pu, pv, all); }
  strip(); requestAnimationFrame(follow);
}
nav.scene.add(group); follow(); nav.look3.changed = true;
nav.plants = {group, lots, rows: N, blocked, sort, get triangles() { return lots.reduce((a, L) => a + L.mesh.reduce((b, x) => b + x.count * x.geometry.index.count / 3, 0), 0); }};
})().catch(e => console.error('plants', e));
