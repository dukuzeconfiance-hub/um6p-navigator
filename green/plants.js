/* Green version of the realistic campus: a few very simple plants on top of the page in ../real/, which is loaded unchanged.
   plants.json comes from SCRIPTS/vegetation/light_vegetation.py, leaves.webp from TEXTURES/VEGETATION (see green_page.py).
   Every plant shape is stored once and drawn many times. Near trees have 34 to 38 triangles, far ones 18 to 24; bushes and grass only close to the visitor. */
(async () => {
const T = THREE, HERE = '../green/', NEAR = 55, SMALL = 75;
const picture = async f => { const i = new Image(); i.src = HERE + f; await i.decode(); return i; };
const [D, img] = await Promise.all([fetch(HERE + 'plants.json').then(r => r.json()), picture('leaves.webp')]);
while (!window.nav) await new Promise(r => setTimeout(r, 50));
const nav = window.nav, own = nav.look3.own, tex = new T.Texture(img); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
const mat = new T.ShaderMaterial({side: T.DoubleSide, uniforms: {tex: {value: tex}, expo: own.expo, curveA: own.curveA, curveB: own.curveB, sunD: own.sunD, sunE: own.sunE, openB: own.openB, sh: own.sh, topView: own.topView},
vertexShader: `
attribute float shade; attribute vec3 lit; uniform vec3 sunD, sunE, openB, sh[9]; uniform float topView; varying vec2 q; varying vec3 light; varying float hz, dist;
void main() {
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vec3 N = normalize(mat3(instanceMatrix) * normal);
  vec3 irr = sh[0] * .886227 + 1.023328 * (sh[1] * N.y + sh[2] * N.z + sh[3] * N.x) + .858086 * (sh[4] * N.x * N.y + sh[5] * N.y * N.z + sh[7] * N.x * N.z) + .247708 * sh[6] * (3. * N.z * N.z - 1.) + .429043 * sh[8] * (N.x * N.x - N.y * N.y);
  light = (max(irr, 0.) * mix(.25, .9, lit.y) + openB * .9 + sunE * lit.x * (max(dot(N, sunD), 0.) * .85 + .2)) * shade * lit.z / 3.14159265;   // a little sun always comes through the leaves
  dist = length(cameraPosition - w.xyz); hz = topView > .5 ? 0. : clamp((dist - 250.) / 6250., 0., 1.) * .8; q = uv; gl_Position = projectionMatrix * viewMatrix * w;
}`, fragmentShader: `
uniform sampler2D tex; uniform vec3 curveA; uniform vec2 curveB; uniform float expo, topView; varying vec2 q; varying vec3 light; varying float hz, dist;
vec3 view(vec3 c) { vec3 t = clamp(c * expo / 1.5, 0., 1.); c = t * (curveA.x + t * (curveA.y + t * (curveA.z + t * (curveB.x + t * curveB.y)))); c = clamp(c, 0., 1.); return mix(c * 12.92, 1.055 * pow(max(c, vec3(.0031308)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main() {
  vec2 px = q * 1024.; float lod = max(0., .5 * log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px))) + 1e-6)); vec4 c = texture2D(tex, q, -.5);
  if (c.a * (1. + lod * .22) < .45) discard;                                                                                                          // far leaves keep their size
  if (topView < .5 && dist < 1.4 && fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5) > (dist - .5) / .9) discard;                       // a leaf in front of the eyes fades
  gl_FragColor = vec4(view(mix(c.rgb * light, vec3(.29, .36, .47), hz)), 1.);
}`});
const depth = new T.MeshDepthMaterial({depthPacking: T.RGBADepthPacking, map: tex, alphaTest: .4, side: T.DoubleSide});
const rows = D.rows, group = new T.Group(), sets = new Map(), m = new T.Matrix4(), up = new T.Vector3(0, 1, 0), qt = new T.Quaternion(), ps = new T.Vector3(), sc = new T.Vector3(), lots = [];
for (const r of rows) { const k = r[0] * 10 + r[1]; if (!sets.has(k)) sets.set(k, []); sets.get(k).push(r); }
const turn = a => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i += 3) { o[i] = a[i]; o[i + 1] = a[i + 2]; o[i + 2] = -a[i + 1]; } return o; };      // Blender x, y, z becomes x, z, -y
for (const [k, R] of sets) {
  const kind = Math.floor(k / 10), small = kind > 2, mt = new Float32Array(R.length * 16), li = new Float32Array(R.length * 3);
  R.forEach((r, i) => { m.compose(ps.set(r[2], r[4], -r[3]), qt.setFromAxisAngle(up, r[6]), sc.setScalar(r[5])).toArray(mt, i * 16); li.set([r[8], r[9], r[7] * (kind === 1 || kind === 3 ? 1.45 : 1.12)], i * 3); });
  const mesh = D.shapes[kind][k % 10].map(s => {
    const g = new T.BufferGeometry(), at = (n, a, w) => g.setAttribute(n, new T.BufferAttribute(a, w)); at('position', turn(s.p), 3); at('normal', turn(s.n), 3); at('uv', new Float32Array(s.t), 2); at('shade', new Float32Array(s.c), 1); g.setIndex(s.i);
    const lit = new T.InstancedBufferAttribute(new Float32Array(R.length * 3), 3); lit.setUsage(T.DynamicDrawUsage); g.setAttribute('lit', lit);
    const x = new T.InstancedMesh(g, mat, R.length); x.count = 0; x.frustumCulled = false; x.castShadow = !small; x.customDepthMaterial = depth; x.instanceMatrix.setUsage(T.DynamicDrawUsage); group.add(x); return x;
  });
  lots.push({R, mt, li, small, mesh});
}
function sort(u, v, all) {                                                // which plants are near, far or not drawn
  for (const L of lots) {
    const n = [0, 0];
    L.R.forEach((r, i) => {
      const d = Math.hypot(r[2] - u, r[3] - v); if (L.small && !all && d > SMALL) return;
      const f = d > (L.small ? 25 : NEAR) ? 1 : 0, x = L.mesh[f], k = n[f]++; x.instanceMatrix.array.set(L.mt.subarray(i * 16, i * 16 + 16), k * 16); x.geometry.attributes.lit.array.set(L.li.subarray(i * 3, i * 3 + 3), k * 3);
    });
    L.mesh.forEach((x, f) => { x.count = n[f]; x.instanceMatrix.needsUpdate = true; x.geometry.attributes.lit.needsUpdate = true; });
  }
}
let blocked = 0;                                                          // nobody walks through a trunk; the trees stand on grass only, so no path is closed
for (const r of rows) { if (r[0] > 2) continue; const c = nav.cellOf(r[2], r[3]); if (c >= 0 && nav.cost[c] >= 200 && c !== nav.cellOf(nav.me.u, nav.me.v)) { nav.cost[c] = 0; blocked++; } }
let pu = 1e9, pv = 1e9, pt = null;
function follow() {
  const top = own.topView.value > .5;
  if (top !== pt || Math.hypot(nav.me.u - pu, nav.me.v - pv) > 4) { pt = top; pu = nav.me.u; pv = nav.me.v; sort(pu, pv, top); }
  requestAnimationFrame(follow);
}
nav.scene.add(group); follow(); nav.look3.changed = true;
nav.plants = {group, lots, rows, blocked, get triangles() { return lots.reduce((a, L) => a + L.mesh.reduce((b, x) => b + x.count * x.geometry.index.count / 3, 0), 0); }};
})().catch(e => console.error('plants', e));
