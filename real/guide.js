/* The way in 3D (user, 2026-12-29): plain arrows with sharp corners in ONE shade of light blue with a soft glow of the same blue, and a light column at the destination. No path, no lines, no white: that was "too much".
   Screen colours, premultiplied blending: the arrow covers the ground, its glow is laid over it. The same blue is WAY in app.js and the turn sign in index.html. */
const GUIDE = (() => {
const T = THREE, STEP = 4, SEEN = 100, MAX = 26, BLUE = '#2488ff';
const base = {transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendEquation: T.AddEquation};
const head = `uniform vec3 blue; float ss(float a, float b, float x) { x = clamp((x - a) / (b - a), 0., 1.); return x * x * (3. - 2. * x); }`;
const chevV = `attribute float far; varying vec2 p; varying float f; void main() { p = position.xy; f = far; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position.x, 0., -position.y, 1.); }`;
const chevF = `varying vec2 p; varying float f; uniform float zoom; ${head}
void main() {
  vec2 v[6]; v[0] = vec2(0., .86); v[1] = vec2(.8, -.2); v[2] = vec2(.8, -.7); v[3] = vec2(0., .36); v[4] = vec2(-.8, -.7); v[5] = vec2(-.8, -.2);      // sharp corners
  float d = 9., sg = 1.; for (int i = 0; i < 6; i++) { vec2 a = v[i], b = v[(i + 5) % 6], e = b - a, w = p - a, h = w - e * clamp(dot(w, e) / dot(e, e), 0., 1.); d = min(d, dot(h, h)); bvec3 c = bvec3(p.y >= a.y, p.y < b.y, e.x * w.y > e.y * w.x); if (all(c) || all(not(c))) sg = -sg; }
  d = sg * sqrt(d); float aa = length(vec2(dFdx(p.y), dFdy(p.y))) * .7 + 1e-4;
  float body = 1. - ss(-aa, aa, d), g = max(0., 1. - max(d, 0.) / .6), glow = g * g * .85, k = ss(${SEEN.toFixed(1)} * zoom, ${(SEEN * .8).toFixed(1)} * zoom, f) * ss(1.6, 2.6, f);
  float o = max(body, glow); gl_FragColor = vec4(blue * o, mix(glow * .6, 1., body)) * k;
}`;
const colV = `varying vec2 q; void main() { q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const colF = `varying vec2 q; ${head} void main() { float k = pow(1. - q.y, 1.6) * .55; gl_FragColor = vec4(blue * k, k * .7); }`;

function make(scene) {
  const own = {zoom: {value: 1}, blue: {value: new T.Color().setStyle(BLUE, T.LinearSRGBColorSpace)}}, mat = (v, f) => new T.ShaderMaterial({uniforms: own, vertexShader: v, fragmentShader: f, ...base}), still = matchMedia('(prefers-reduced-motion:reduce)');
  const cg = new T.PlaneGeometry(2.8, 3), far = new T.InstancedBufferAttribute(new Float32Array(MAX), 1); cg.setAttribute('far', far);
  const arrows = new T.InstancedMesh(cg, mat(chevV, chevF), MAX); arrows.renderOrder = 6; arrows.frustumCulled = false;
  const beacon = new T.Mesh(new T.CylinderGeometry(.6, .6, 60, 20, 1, true), mat(colV, colF)); beacon.renderOrder = 4;
  const group = new T.Group(), O = new T.Object3D(); O.rotation.order = 'YXZ'; group.add(arrows, beacon); group.visible = false; scene.add(group);
  function draw(route, t, at, high, me, zoom = 1) {                       // high(u, v): height of the ground; zoom: larger arrows, further apart, when the camera is far away
    group.visible = !!route; if (!route) return;
    own.zoom.value = zoom; arrows.material.depthTest = beacon.material.depthTest = zoom < 1.4; const gap = STEP * zoom, end = Math.min(route.total, route.pos + SEEN * zoom), list = [], first = Math.ceil(route.pos / gap) * gap + (still.matches ? 0 : t / 2000 % 1 * gap); for (let s = first; s < end - .6 && list.length < MAX; s += gap) list.push(s);
    list.reverse().forEach((s, i) => {                                    // far ones first, so that near ones lie over them
      const a = at(route, s), b = at(route, Math.min(route.total, s + .8)), z = at(route, Math.max(0, s - .8)); O.position.set(a[0], high(a[0], a[1]) + .4 + Math.min(1, (s - route.pos) / 60) * .35, -a[1]); O.rotation.set(.28, -Math.atan2(b[0] - z[0], b[1] - z[1]), 0); O.scale.setScalar((1 + Math.min(1, (s - route.pos) / 60) * .7) * zoom); O.updateMatrix(); arrows.setMatrixAt(i, O.matrix); far.setX(i, Math.hypot(a[0] - me.u, a[1] - me.v));
    });
    arrows.count = list.length; arrows.instanceMatrix.needsUpdate = far.needsUpdate = true;
  }
  return {group, beacon, draw};
}
return {make};
})();
