/* Realistic look for the campus page: one shader for every surface.
   All surfaces share two texture arrays (colour, relief), so the phone never swaps textures between buildings.
   Light = sun with a live shadow near the person + measured sky light + light bounced from floor and walls (baked by pack_real.py).
   Large shapes are always there (campus.bin). Small shapes and the 1 m light come in squares of 128 m (c_i_j.bin) that load near the visitor and leave again; further away the light has 4 m cells.
   Same sun, sky, view curve and haze as UM6P_CAMPUS_REALISTIC in Blender. */
window.LOOK = (() => {
const T = THREE;
const picture = async f => { const r = await fetch(f); if (!r.ok) throw new Error(f + ' ' + r.status); const u = URL.createObjectURL(await r.blob()), i = new Image(); i.src = u; await i.decode(); URL.revokeObjectURL(u); return i; };
function layers(img, n, cols, ch) {                                       // cut the sheet into 512 px layers
  const S = img.naturalWidth / cols, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d', {willReadFrequently: true}), out = new Uint8Array(S * S * ch * n);
  for (let l = 0; l < n; l++) { x.drawImage(img, -(l % cols) * S, -Math.floor(l / cols) * S); const d = x.getImageData(0, 0, S, S).data; if (ch === 4) out.set(d, l * S * S * 4); else for (let i = 0, o = l * S * S * 2; i < d.length; i += 4) { out[o++] = d[i]; out[o++] = d[i + 1]; } }
  const t = new T.DataArrayTexture(out, S, S, n); t.format = ch === 4 ? T.RGBAFormat : T.RGFormat; if (ch === 4) t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; }; return t;
}
const common = `
precision highp sampler2DArray; precision highp sampler3D;
uniform sampler2D skyT; uniform float smax; uniform vec3 curveA; uniform vec2 curveB; uniform float expo;
vec3 skyAt(vec3 d, float lod) { vec2 q = vec2(atan(d.x, -d.z) / 6.2831853 + (d.x < 0. ? 1. : 0.), acos(clamp(d.y, 0.002, 1.)) / 1.5707963); return pow(textureLod(skyT, vec2(q.x, min(q.y, .995)), lod).rgb, vec3(2.2)) * smax; }
vec3 view(vec3 c) { vec3 t = clamp(c * expo / 1.5, 0., 1.); c = t * (curveA.x + t * (curveA.y + t * (curveA.z + t * (curveB.x + t * curveB.y)))); c = clamp(c, 0., 1.);
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(.0031308)), vec3(1. / 2.4)) - .055, step(.0031308, c)); return c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5) - .5) / 255.; }`;
const vs = `
attribute vec4 nr; attribute float mid; attribute vec2 st; uniform sampler2D matT;
varying vec3 wp, wn; varying vec2 vst; flat varying vec4 mA, mB; flat varying vec3 mC;
#include <common>
#include <shadowmap_pars_vertex>
void main() {
  int i = int(mid + .5); mA = texelFetch(matT, ivec2(0, i), 0); mB = texelFetch(matT, ivec2(1, i), 0); mC = texelFetch(matT, ivec2(2, i), 0).xyz;
  wn = nr.xyz; vst = st; vec4 worldPosition = modelMatrix * vec4(position, 1.); wp = worldPosition.xyz; vec3 transformedNormal = (viewMatrix * vec4(nr.xyz, 0.)).xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
  #include <shadowmap_vertex>
}`;
const fs = `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
${common}
uniform sampler2DArray baseT, normT; uniform sampler2D winT; uniform sampler3D volT, thruT, volC; uniform vec3 b0, bn, c0, cn, sunD, sunE, openB, sh[9]; uniform float bmax, lite, shR; uniform vec2 shC; uniform float topView;
varying vec3 wp, wn; varying vec2 vst; flat varying vec4 mA, mB; flat varying vec3 mC;
float h2(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec3 V = topView > .5 ? vec3(0, 1, 0) : normalize(cameraPosition - wp), N = normalize(wn); if (dot(N, V) < 0.) N = -N; vec3 G = N;
  vec3 col = mA.rgb; float ro = mB.x, al = mB.w, dist = length(cameraPosition - wp);
  vec3 dx = dFdx(wp), dy = dFdy(wp); vec2 s1 = dFdx(vst), s2 = dFdy(vst);
  if (mA.a > -.5) {
    vec2 q = vec2(vst.x, 1. - vst.y); vec3 l = vec3(q, mA.a); vec2 g1 = vec2(s1.x, -s1.y), g2 = vec2(s2.x, -s2.y);
    vec3 tx = textureGrad(baseT, l, g1, g2).rgb; if (mC.z > .5) { al = smoothstep(.12, .75, 1. - tx.g); if (al < .02) discard; tx = vec3(.012, .12, .06); } col *= tx;      // fence bars: the white of the image is a gap
    if (lite < .5 && dist < 60. && topView < .5) { float det = s1.x * s2.y - s1.y * s2.x; if (abs(det) > 1e-12) { vec3 t = (dx * s2.y - dy * s1.y) * sign(det), b = (dy * s1.x - dx * s2.x) * sign(det); vec2 n = textureGrad(normT, l, g1, g2).rg * 2. - 1.; N = normalize(N * sqrt(max(.05, 1. - dot(n, n))) + (normalize(t) * n.x + normalize(b) * n.y) * (1. - dist / 60.)); if (dot(N, V) < 0.) N = G; } }
  } else if (mA.a < -1.5) { vec3 w = texture2D(winT, vec2(vst.x, vst.y)).rgb; col *= w; }
  if (mB.z > 0.) { vec2 p = (abs(G.y) > .5 ? wp.xz : vec2(wp.x + wp.z, wp.y)) * mB.z * 1.6; float n = vn(p) * .6 + vn(p * 2.7 + 9.) * .4; col *= mix(mC.x, mC.y, smoothstep(.2, .8, n)); }
  vec3 c = (wp + G - b0) / bn, e = min(c, 1. - c) * bn; float in_ = smoothstep(1., 14., min(e.x, e.z)), top_ = 1. - smoothstep(18., 20., wp.y); vec4 v = in_ > 0. ? texture(volT, vec3(c.x, c.z, clamp(c.y, .5 / bn.y, 1. - .5 / bn.y))) : vec4(0.);
  if (in_ < 1.) { vec3 q = (wp + G * 2.5 - c0) / cn; float o = smoothstep(0., 16., min(min(q.x, 1. - q.x) * cn.x, min(q.z, 1. - q.z) * cn.z)); v = mix(mix(vec4(sqrt(openB / bmax), 1.), texture(volC, vec3(q.x, q.z, clamp(q.y, .1, .9))), o), v, in_); }
  vec3 bounce = mix(openB, v.rgb * v.rgb * bmax, top_); float up = .5 + .5 * G.y, vis = mix(1., clamp(v.a / max(.25, up), 0., 1.), top_);
  vec3 irr = sh[0] * .886227 + 1.023328 * (sh[1] * N.y + sh[2] * N.z + sh[3] * N.x) + .858086 * (sh[4] * N.x * N.y + sh[5] * N.y * N.z + sh[7] * N.x * N.z) + .247708 * sh[6] * (3. * N.z * N.z - 1.) + .429043 * sh[8] * (N.x * N.x - N.y * N.y);
  irr = max(irr, 0.) * vis * .82 + bounce * 1.2;                     // bounced light counted once in the bake: a little more for the later bounces (checked against Blender)
  float ns = dot(N, sunD), sd = 0.;
  if (ns > 0. && dot(G, sunD) > 0.) { sd = 1.;
    #if NUM_DIR_LIGHT_SHADOWS > 0
    float far_ = smoothstep(.8, .98, max(abs(wp.x - shC.x), abs(wp.z - shC.y)) / shR);
    if (far_ < 1.) sd = mix(getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]), 1., far_);
    #endif
    if (in_ > 0.) { vec3 k = (wp + G * .6 - b0) / bn; sd *= mix(1., texture(thruT, k.xzy).r, in_ * top_); }
  }
  vec3 dif = col * (irr + sunE * max(ns, 0.) * sd) / 3.14159265;
  float nv = max(dot(N, V), 0.), F = mB.y + (1. - mB.y) * pow(1. - nv, 5.) * (1. - ro) * (1. - ro); vec3 R = reflect(-V, N);
  float hz = (1. - vis) * .55 * (1. - .85 * max(G.y, 0.)); vec3 env = mix(bounce / 3.14159265 * 1.1, skyAt(vec3(R.x, max(R.y, .004), R.z), ro * 7.), smoothstep(hz - .05 - ro * .9, hz + .05 + ro * .9, R.y)) * mix(1., vis, ro);
  vec3 H = normalize(V + sunD); float a = max(ro * ro, .02), nh = max(dot(N, H), 0.), dn = nh * nh * (a * a - 1.) + 1., D = a * a / (3.14159265 * dn * dn); vec3 spec = env * F + sunE * sd * max(ns, 0.) * min(D, 60.) * F * .25;
  if (topView > .5) spec *= .25; if (mC.z > .5) { spec = vec3(0.); F = 0.; }
  float hzv = topView > .5 ? 0. : clamp((dist - 250.) / 6250., 0., 1.) * .8; vec3 haze = vec3(.29, .36, .47);
  #ifdef SEE
  float a2 = clamp(al + F, 0., 1.), th = pow(1. - a2, .4545); vec3 behind = vec3(.2);                 // panes are mixed on the screen after the view curve: corrected so that they look as in Blender
  gl_FragColor = vec4(max(view(mix(dif * al + spec, haze * al, hzv) + behind * (1. - a2)) - view(behind) * th, 0.), 1. - th);
  #else
  gl_FragColor = vec4(view(mix(dif + spec, haze, hzv)), 1.);
  #endif
}`;
const vol3 = (data, x, y, z, rgba) => { const t = new T.Data3DTexture(data, x, y, z); t.format = rgba ? T.RGBAFormat : T.RedFormat; t.minFilter = t.magFilter = T.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
async function unzip(blob) { const h = new Uint8Array(await blob.slice(0, 2).arrayBuffer()); return h[0] === 31 && h[1] === 139 ? new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : blob.arrayBuffer(); }
async function load(D, buf) {
  const L = D.light, [bi, ni_, wi, si] = await Promise.all(['base.jpg', 'normal.jpg', 'windows.jpg', 'sky.jpg'].map(picture)), n = D.mats.length;
  const mt = new Float32Array(n * 12); D.mats.forEach((q, i) => mt.set(q, i * 12)); const matT = new T.DataTexture(mt, 3, n, T.RGBAFormat, T.FloatType); matT.needsUpdate = true;
  const plain = (i, srgb) => { const t = new T.Texture(i); if (srgb) t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; return t; }, winT = plain(wi, true), skyT = plain(si, false); winT.anisotropy = 4; skyT.flipY = false; skyT.wrapS = T.RepeatWrapping;
  const Q = L.q, HY = L.hy, WW = 256, [cx, cy, cz] = L.cn, CV = new Uint8Array(buf.slice(L.vol, L.vol + cx * cy * cz * 4)), CT = new Uint8Array(buf.slice(L.thru, L.thru + cx * cy * cz));
  const fineV = new Uint8Array(WW * WW * HY * 4), fineT = new Uint8Array(WW * WW * HY).fill(255), volT = vol3(fineV, WW, WW, HY, true), thruT = vol3(fineT, WW, WW, HY, false), volC = vol3(CV, cx, cz, cy, true);
  const own = {baseT: {value: layers(bi, D.layers, D.cols, 4)}, normT: {value: layers(ni_, D.layers, D.cols, 2)}, matT: {value: matT}, winT: {value: winT}, skyT: {value: skyT}, volT: {value: volT}, thruT: {value: thruT}, volC: {value: volC}, c0: {value: new T.Vector3(...L.cb)}, cn: {value: new T.Vector3(cx, cy, cz).multiplyScalar(L.cc)}, smax: {value: L.smax}, expo: {value: L.expo}, curveA: {value: new T.Vector3(...L.curve.slice(0, 3))}, curveB: {value: new T.Vector2(...L.curve.slice(3))},
    b0: {value: new T.Vector3(1e6, 0, 1e6)}, bn: {value: new T.Vector3(WW, HY, WW)}, bmax: {value: L.bmax}, sunD: {value: new T.Vector3(...L.sun)}, sunE: {value: new T.Vector3(...L.esun)}, openB: {value: new T.Vector3(...L.open)}, sh: {value: L.sh.map(q => new T.Vector3(...q))}, lite: {value: 0}, topView: {value: 0}, shC: {value: new T.Vector2()}, shR: {value: 95}};
  const make = see => new T.ShaderMaterial({uniforms: {...T.UniformsUtils.clone(T.UniformsLib.lights), ...own}, lights: true, side: T.DoubleSide, defines: see ? {SEE: 1} : {}, vertexShader: vs, fragmentShader: fs,
    ...(see ? {transparent: true, depthWrite: false, forceSinglePass: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor} : {})});
  const mats = [make(false), make(true)], group = new T.Group();
  const free = function() { this.array = null; }, AT = (a, k, nm) => { const q = new T.BufferAttribute(a, k, !!nm); q.onUpload(free); return q; };      // the phone keeps the shapes once, on the graphics side
  const addTiles = (list, buf) => list.map(t => {
    const g = new T.BufferGeometry(); g.setAttribute('position', AT(t.f ? new Float32Array(buf, t.p, t.n * 3) : new Int16Array(buf, t.p, t.n * 3), 3)); g.setAttribute('nr', AT(new Int8Array(buf, t.r, t.n * 4), 4, true));
    g.setAttribute('mid', AT(new Uint16Array(buf, t.m, t.n), 1)); g.setAttribute('st', AT(new Float32Array(buf, t.x, t.n * 2), 2)); g.setIndex(AT(new (t.big ? Uint32Array : Uint16Array)(buf, t.i, t.k), 1));
    const sc = t.f ? 1 : 1 / 256; g.boundingSphere = new T.Sphere(new T.Vector3((t.b[0] - t.o[0]) / sc, (t.b[1] - t.o[1]) / sc, (t.b[2] - t.o[2]) / sc), t.b[3] / sc);
    const m = new T.Mesh(g, mats[t.t]); m.position.set(...t.o); m.scale.setScalar(sc); m.castShadow = !t.t; m.receiveShadow = true; m.updateMatrix(); m.matrixAutoUpdate = false; group.add(m); return m;
  });
  addTiles(D.tiles, buf);

  // ---------- squares near the visitor ----------
  const NEAR = 170, GONE = 260, all = new Map(D.chunks.map(c => [c.i + ',' + c.j, c])), live = new Map(); let busy = 0, wx = 1e9, wz = 1e9, stale = false, lastFill = 0;
  const far = (c, x, z) => Math.hypot(Math.max(0, c.i * Q - x, x - (c.i + 1) * Q), Math.max(0, c.j * Q - z, z - (c.j + 1) * Q));
  async function fetchOne(c) {
    busy++; c.st = 1;
    try {
      const r = await fetch(`c_${c.i}_${c.j}.bin`); if (!r.ok) throw new Error(r.status); const b = await unzip(await r.blob()); c.meshes = addTiles(c.tiles, b);
      if (c.light >= 0) { const N = Q * Q * HY, s = new Uint8Array(b, c.light, N * 5), v = new Uint8Array(N * 4); for (let i = 0, o = 0; i < N; i++) { v[o++] = s[i]; v[o++] = s[i + N]; v[o++] = s[i + 2 * N]; v[o++] = s[i + 3 * N]; } c.v = v; c.th = s.slice(N * 4); stale = true; }
      c.st = 2; live.set(c.i + ',' + c.j, c); api.changed = true;
    } catch (e) { console.warn('square', c.i, c.j, e); c.st = 0; c.wait = performance.now() + 4000; } busy--;
  }
  function fill(x0, z0) {                                                   // fine light around the visitor; the coarse light stands in where no square is loaded
    for (let j = Math.floor(z0 / Q); j * Q < z0 + WW; j++) for (let i = Math.floor(x0 / Q); i * Q < x0 + WW; i++) {
      const c = live.get(i + ',' + j), xa = Math.max(x0, i * Q), xb = Math.min(x0 + WW, (i + 1) * Q), za = Math.max(z0, j * Q), zb = Math.min(z0 + WW, (j + 1) * Q), n = xb - xa;
      for (let y = 0; y < HY; y++) for (let z = za; z < zb; z++) {
        const d = (y * WW + z - z0) * WW + xa - x0;
        if (c && c.v) { const s = (y * Q + z - j * Q) * Q + xa - i * Q; fineV.set(c.v.subarray(s * 4, (s + n) * 4), d * 4); fineT.set(c.th.subarray(s, s + n), d); continue; }
        const qz = Math.floor((z + .5 - L.cb[2]) / L.cc), qy = Math.floor(y / L.cc);
        for (let x = xa, o = d; x < xb; x++, o++) { const qx = Math.floor((x + .5 - L.cb[0]) / L.cc), a = o * 4; if (qx < 0 || qz < 0 || qx >= cx || qz >= cz) { fineV[a] = open8[0]; fineV[a + 1] = open8[1]; fineV[a + 2] = open8[2]; fineV[a + 3] = fineT[o] = 255; continue; } const s = (qy * cz + qz) * cx + qx, b = s * 4; fineV[a] = CV[b]; fineV[a + 1] = CV[b + 1]; fineV[a + 2] = CV[b + 2]; fineV[a + 3] = CV[b + 3]; fineT[o] = CT[s]; }
      }
    }
    wx = x0; wz = z0; own.b0.value.set(x0, 0, z0); volT.needsUpdate = thruT.needsUpdate = true; stale = false; lastFill = performance.now(); api.changed = true;
  }
  const open8 = L.open.map(q => Math.round(Math.sqrt(Math.min(1, q / L.bmax)) * 255));
  function update(u, v) {                                                   // called a few times a second with the place that is looked at
    const x = u, z = -v, t = performance.now();
    for (const [k, c] of live) if (far(c, x, z) > GONE) { c.meshes.forEach(m => { group.remove(m); m.geometry.dispose(); }); c.meshes = c.v = c.th = null; c.st = 0; live.delete(k); }
    if (busy < 3) [...all.values()].filter(c => !c.st && !(c.wait > t)).map(c => [far(c, x, z), c]).filter(q => q[0] < NEAR).sort((a, b) => a[0] - b[0]).slice(0, 3 - busy).forEach(q => fetchOne(q[1]));
    const moved = Math.max(Math.abs(x - wx - WW / 2), Math.abs(z - wz - WW / 2)); if (moved > 28 || (stale && t - lastFill > 400)) fill(Math.round(x / 16) * 16 - WW / 2, Math.round(z / 16) * 16 - WW / 2);
  }
  const ready = async (u, v, r) => { for (let k = 0; k < 200; k++) { update(u, v); if (![...all.values()].some(c => far(c, u, -v) < r && c.st !== 2 && !c.wait)) break; await new Promise(q => setTimeout(q, 60)); } stale = true; lastFill = 0; update(u, v); };
  const dome = new T.Mesh(new T.SphereGeometry(1000, 32, 16), new T.ShaderMaterial({uniforms: own, side: T.BackSide, depthWrite: false, depthTest: false, vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); }',
    fragmentShader: `${common} uniform vec3 sunD; varying vec3 d; void main() { vec3 n = normalize(d); float s = max(dot(n, sunD), 0.); vec3 c = skyAt(n, 0.) + vec3(1., .95, .86) * (smoothstep(.99992, .99997, s) * 20. + pow(s, 1800.) * 1.2 + pow(s, 90.) * .12); gl_FragColor = vec4(view(mix(vec3(.36, .33, .3), c, smoothstep(-.012, .004, n.y))), 1.); }`}));
  dome.frustumCulled = false; dome.renderOrder = -1; group.add(dome);
  const api = {group, own, dome, update, ready, live, changed: false}; return api;
}
return {load, unzip};
})();
