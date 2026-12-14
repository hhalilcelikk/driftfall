import * as THREE from 'three';
import { makeMaterial, U_TIME, styleShared } from './materials.js';
import { cloneRoot } from './assets.js';
import { buildIsland } from './island.js';
import { GLSL_NOISE, C, DECAL } from './vfx.js';
import { mulberry32, lerp, clamp, smooth, fbm2, TAU, rand, damp } from './util.js';

// body-size classes for pathing (metres of radius)
const NAV_SIZES = [0.8, 1.4, 2.4];

// light colours are passed as HDR effect colours; lights only take the hue
function setHue(c, rgb) { const m = Math.max(rgb[0], rgb[1], rgb[2], 1e-4); c.setRGB(rgb[0] / m, rgb[1] / m, rgb[2] / m); }

// ------------------------------------------------------------------ sky dome
const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`;
const SKY_FRAG = /* glsl */`
uniform float uTime;
uniform vec3 uLo, uMid, uN1, uN2, uN3, uGlowC;
varying vec3 vDir;
float h31(vec3 p){ p = fract(p * 0.3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm3(vec3 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * n3(p); p = p * 2.07 + vec3(1.7, 9.2, 3.1); a *= .5; } return s; }
float stars(vec3 d, float scale, float thr){
  vec3 p = d * scale; vec3 c = floor(p); vec3 f = fract(p) - 0.5;
  float h = h31(c);
  if (h < thr) return 0.0;
  vec3 o = vec3(h31(c + 3.1), h31(c + 7.7), h31(c + 1.3)) - 0.5;
  float d2 = length(f - o * 0.6);
  float tw = 0.65 + 0.35 * sin(uTime * (1.0 + h * 3.0) + h * 40.0);
  return smoothstep(0.09, 0.0, d2) * tw * (h - thr) / (1.0 - thr);
}
void main(){
  vec3 d = normalize(vDir);
  float y = d.y;
  vec3 col = mix(uLo, uMid, smoothstep(-0.9, 0.35, y));
  col = mix(col, uLo * 1.4, smoothstep(0.35, 1.0, y));
  // nebula bands
  vec3 q = d * 2.1 + vec3(0.0, uTime * 0.004, 0.0);
  float n = fbm3(q);
  float n2 = fbm3(d * 4.3 + vec3(5.2, 1.0, 3.3));
  float n3v = fbm3(d * 9.0 + vec3(1.3));
  float bq = (d.y + 0.35 + 0.25 * sin(d.x * 2.0 + d.z)) * 1.8;
  float band = exp(-bq * bq);
  float neb = smoothstep(0.38, 0.95, n + band * 0.35) ;
  vec3 teal = uN1, violet = uN2, rose = uN3;
  vec3 nc = mix(teal, violet, smoothstep(0.35, 0.7, n2));
  nc = mix(nc, rose, smoothstep(0.62, 0.85, n2) * 0.7);
  col += nc * neb * (0.7 + n3v * 0.6) * 0.5;
  col += uGlowC * pow(neb, 4.0) * 0.16 * smoothstep(0.5, 0.8, n3v);
  // dust lanes darken
  col *= 1.0 - 0.55 * smoothstep(0.55, 0.8, fbm3(d * 6.0 + vec3(9.0)));
  // stars
  float s = stars(d, 160.0, 0.93) * 0.9 + stars(d, 320.0, 0.965) * 0.5 + stars(d, 60.0, 0.985) * 1.8;
  vec3 sc = mix(vec3(0.8, 0.9, 1.0), vec3(1.0, 0.85, 0.7), h31(floor(d * 160.0)));
  col += sc * s;
  gl_FragColor = vec4(col, 1.0);
}`;

const CLOUD_FRAG = /* glsl */`
uniform float uTime; uniform vec3 uColA; uniform vec3 uColB; uniform float uAlpha; uniform float uScale; uniform vec2 uDrift;
varying vec2 vUv; varying vec3 vWorld;
${GLSL_NOISE}
void main(){
  vec2 p = vWorld.xz * uScale + uDrift * uTime;
  float n = fbm(p);
  float m = fbm(p * 2.3 + vec2(n * 1.5, -n));
  float c = smoothstep(0.42, 0.85, n * 0.7 + m * 0.5);
  float r = length(vUv * 2.0 - 1.0);
  float edge = smoothstep(1.0, 0.45, r);
  vec3 col = mix(uColA, uColB, smoothstep(0.3, 0.8, m));
  float a = c * edge * uAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(col, a);
}`;
const CLOUD_VERT = /* glsl */`
varying vec2 vUv; varying vec3 vWorld;
void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

// ------------------------------------------------------------------ hanging light strands
const STRAND_VERT = /* glsl */`
attribute float aSeed; varying vec2 vUv; varying float vSeed;
void main(){ vUv = uv; vSeed = aSeed; vec4 p = instanceMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * modelViewMatrix * p; }`;
const STRAND_FRAG = /* glsl */`
uniform float uTime; uniform vec3 uColor;
varying vec2 vUv; varying float vSeed;
void main(){
  float edge = 1.0 - abs(vUv.x * 2.0 - 1.0);
  edge = pow(max(edge, 0.0), 1.5);
  float top = pow(clamp(vUv.y, 0.0, 1.0), 1.6);
  float bead = smoothstep(0.82, 1.0, fract(vUv.y * 3.0 + uTime * 0.25 + vSeed * 7.0));
  float fl = 0.75 + 0.25 * sin(uTime * 2.0 + vSeed * 20.0);
  float a = (top * 0.55 + bead * 0.9 * (0.3 + vUv.y)) * edge * fl;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor * (1.0 + bead), a);
}`;

// ------------------------------------------------------------------ fireflies
const FLY_VERT = /* glsl */`
uniform float uTime; uniform vec3 uCenter; uniform float uPix;
uniform vec3 uColA, uColB; uniform float uRise, uSway, uSize;
attribute float aSeed;
varying float vA; varying vec3 vCol;
void main(){
  vec3 box = vec3(48.0, 6.0, 40.0);
  vec3 p = position;
  p.x += sin(uTime * 0.3 + aSeed * 11.0) * 1.5 * uSway;
  p.z += cos(uTime * 0.25 + aSeed * 7.0) * 1.5 * uSway;
  // embers rise, snow falls: wrap the height in a band above the island
  p.y = mod(p.y - 0.3 + uTime * uRise * (0.6 + aSeed), 6.0) + 0.3;
  p.y += sin(uTime * 0.6 + aSeed * 5.0) * 0.6 * uSway;
  vec3 rel = mod(p - uCenter + box * 0.5, box) - box * 0.5;
  vec3 w = uCenter + rel;
  w.y = p.y;
  vec4 mv = modelViewMatrix * vec4(w, 1.0);
  float tw = 0.5 + 0.5 * sin(uTime * (2.0 + aSeed * 3.0) + aSeed * 30.0);
  vA = tw * smoothstep(24.0, 14.0, length(rel.xz));
  vCol = mix(uColA, uColB, step(0.82, fract(aSeed * 13.7)));
  // fade near the top and bottom of the band so wrapping particles don't pop
  vA *= smoothstep(0.3, 1.0, p.y) * smoothstep(6.3, 5.0, p.y);
  gl_PointSize = uPix * uSize * (0.13 + 0.12 * fract(aSeed * 7.3)) / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const FLY_FRAG = /* glsl */`
varying float vA; varying vec3 vCol;
void main(){ vec2 c = gl_PointCoord - 0.5; float r = length(c); float a = exp(-r * r * 22.0) * vA; if (a < 0.01) discard; gl_FragColor = vec4(vCol, a); }`;

export class World {
  constructor(G, assets) {
    this.G = G;
    this.scene = G.scene;
    this.assets = assets;
    this.isl = null;
    this.poly = null;
    this.occluders = [];
    this.colliders = [];
    this.pools = [];
    this.t = 0;
    this.waves = [];
    this.bobbers = [];
    this.decals = [];
    this.cinders = [];

    this._lights();
    this._env();
    this._sky();
    this._makeGrass();
    this._makeStrands();
    this._islets();
    this._fireflies();
  }

  // ------------------------------------------------------------------ lights
  _lights() {
    const s = this.scene;
    this.hemi = new THREE.HemisphereLight(0x86a2d2, 0x342c40, 2.3);
    s.add(this.hemi);
    const moon = new THREE.DirectionalLight(0xccd8ff, 2.5);
    moon.castShadow = true;
    moon.shadow.mapSize.set(this.G.mobile ? 1024 : 2048, this.G.mobile ? 1024 : 2048);
    const cam = moon.shadow.camera;
    cam.left = -20; cam.right = 20; cam.top = 20; cam.bottom = -20; cam.near = 1; cam.far = 110;
    moon.shadow.bias = -0.0006;
    moon.shadow.normalBias = 0.04;
    moon.shadow.radius = 3;
    this.moonOffset = new THREE.Vector3(-16, 34, 12);
    moon.position.copy(this.moonOffset);
    s.add(moon, moon.target);
    this.moon = moon;
    // cold teal back light for silhouettes
    const back = new THREE.DirectionalLight(0x4fe0cc, 0.75);
    back.position.set(6, 10, -22);
    s.add(back);
    this.back = back;
    // the hero's lantern: a warm pool of light that travels with the player
    this.lantern = new THREE.PointLight(0xffb878, 18, 22, 1.6);
    this.lantern.position.set(0, 2.6, 0);
    s.add(this.lantern);
    this.lanternBase = 18;
    // dynamic light pool for spells / impacts
    this.pool = [];
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 10, 1.6);
      l.position.set(0, -50, 0);
      s.add(l);
      this.pool.push({ l, t: 0, life: 1, peak: 0, owner: null });
    }
    // brazier lights, moved onto each island's braziers
    this.braziers = [];
    this.brazierLights = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xff8a3d, 0, 10, 1.8);
      l.position.set(0, -50, 0);
      s.add(l);
      this.brazierLights.push(l);
    }
    // the portal's light
    this.portalLight = new THREE.PointLight(0x7fe8ff, 0, 12, 1.6);
    this.portalLight.position.set(0, -50, 0);
    s.add(this.portalLight);
  }

  pulse(x, y, z, color, intensity, dist = 10, life = 0.3) {
    let best = null, bestRem = Infinity;
    for (const p of this.pool) {
      if (p.owner) continue;
      if (p.l.intensity === 0) { best = p; break; }
      const rem = p.life - p.t;
      if (rem < bestRem) { bestRem = rem; best = p; }
    }
    if (!best) return;
    best.l.position.set(x, y, z);
    setHue(best.l.color, color);
    best.l.distance = dist;
    best.t = 0; best.life = life; best.peak = intensity;
    best.l.intensity = intensity;
  }
  // a light that follows something until released
  hold(color, intensity, dist = 10) {
    const p = this.pool.find(q => !q.owner && q.l.intensity === 0) || this.pool.find(q => !q.owner);
    if (!p) return { set() {}, release() {} };
    p.owner = true;
    setHue(p.l.color, color);
    p.l.distance = dist;
    p.l.intensity = intensity;
    return {
      set: (pos, k = 1) => { p.l.position.copy(pos); p.l.intensity = intensity * k; },
      release: () => { p.owner = null; p.t = 0; p.life = 0.25; p.peak = p.l.intensity; },
    };
  }

  _env(E = { lo: [0.05, 0.03, 0.08], hi: [0.08, 0.22, 0.3], key: [0.25, 0.6, 0.55], fill: [0.45, 0.2, 0.6] }) {
    const r = this.G.renderer;
    const pm = new THREE.PMREMGenerator(r);
    const es = new THREE.Scene();
    const v = a => `vec3(${a.map(x => x.toFixed(3)).join(',')})`;
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vD; void main(){
        float y = vD.y;
        vec3 c = mix(${v(E.lo)}, ${v(E.hi)}, smoothstep(-0.6, 0.8, y));
        c += ${v(E.key)} * pow(max(0.0, dot(vD, normalize(vec3(-0.4,0.8,0.3)))), 24.0) * 2.0;
        c += ${v(E.fill)} * pow(max(0.0, dot(vD, normalize(vec3(0.6,0.1,-0.7)))), 6.0) * 0.6;
        gl_FragColor = vec4(c, 1.0); }`,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), m);
    es.add(mesh);
    const old = this.envRT;
    this.envRT = pm.fromScene(es, 0.02);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.42;
    if (old) old.dispose();
    mesh.geometry.dispose(); m.dispose();
    pm.dispose();
  }
  // sky, fog, light and weather for a world (see worlds.js)
  setAtmosphere(W) {
    if (!W || this.atmo === W.id) return;
    this.atmo = W.id;
    const S = W.sky, U = this.skyU;
    if (S) { U.uLo.value.setRGB(...S.lo); U.uMid.value.setRGB(...S.mid); U.uN1.value.setRGB(...S.n1); U.uN2.value.setRGB(...S.n2); U.uN3.value.setRGB(...S.n3); U.uGlowC.value.setRGB(...S.glow); }
    if (W.fog != null) this.scene.fog.color.setHex(W.fog);
    const L = W.light;
    if (L) {
      this.hemi.color.setHex(L.hemi[0]); this.hemi.groundColor.setHex(L.hemi[1]); this.hemi.intensity = L.hemi[2];
      this.moon.color.setHex(L.moon[0]); this.moon.intensity = L.moon[1];
      this.back.color.setHex(L.back[0]); this.back.intensity = L.back[1];
      this.lantern.color.setHex(L.lantern);
    }
    if (W.env) this._env(W.env);
    if (W.clouds) this.clouds.forEach((c, i) => { const p = W.clouds[i]; if (!p) return; c.material.uniforms.uColA.value.setRGB(...p[0]); c.material.uniforms.uColB.value.setRGB(...p[1]); });
    const F = W.weather;
    if (F) { this.flyU.uColA.value.setRGB(...F.a); this.flyU.uColB.value.setRGB(...F.b); this.flyU.uRise.value = F.rise; this.flyU.uSway.value = F.sway; this.flyU.uSize.value = F.size; }
  }

  // ------------------------------------------------------------------ sky + clouds
  _sky() {
    const V = v => ({ value: new THREE.Color(...v) });
    this.skyU = { uTime: U_TIME, uLo: V([0.002, 0.004, 0.01]), uMid: V([0.006, 0.016, 0.026]), uN1: V([0.03, 0.22, 0.24]), uN2: V([0.17, 0.05, 0.28]), uN3: V([0.34, 0.06, 0.2]), uGlowC: V([0.12, 0.5, 0.45]) };
    const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), new THREE.ShaderMaterial({
      uniforms: this.skyU, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
      side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
    }));
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    this.sky = sky;
    this.scene.add(sky);
    this.scene.fog = new THREE.FogExp2(0x040a10, 0.0085);

    const layer = (y, size, scale, a, b, alpha, drift) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
        uniforms: { uTime: U_TIME, uColA: { value: new THREE.Color(...a) }, uColB: { value: new THREE.Color(...b) }, uAlpha: { value: alpha }, uScale: { value: scale }, uDrift: { value: new THREE.Vector2(...drift) } },
        vertexShader: CLOUD_VERT, fragmentShader: CLOUD_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      }));
      m.position.y = y;
      m.renderOrder = -5;
      this.scene.add(m);
      return m;
    };
    this.clouds = [
      layer(-34, 420, 0.018, [0.012, 0.09, 0.1], [0.07, 0.022, 0.12], 0.8, [0.004, 0.002]),
      layer(-70, 700, 0.011, [0.035, 0.018, 0.075], [0.012, 0.07, 0.075], 0.85, [-0.002, 0.003]),
      layer(-120, 1000, 0.007, [0.03, 0.012, 0.05], [0.008, 0.035, 0.045], 0.75, [0.001, -0.001]),
    ];
  }

  // ------------------------------------------------------------------ islands
  setIsland(spec) {
    this.disposeIsland();
    if (spec.biome && spec.biome.sky) this.setAtmosphere(spec.biome);
    const isl = buildIsland(this.G, spec);
    this.isl = isl;
    this.poly = isl.poly;
    this.colliders = isl.colliders;
    this.pools = isl.pools || [];
    this.scene.add(isl.group);
    for (const o of isl.occluders) this._occluder(o);
    // braziers
    this.braziers = isl.braziers.map((b, i) => ({ x: b.x, z: b.z, l: this.brazierLights[i], acc: rand(0, 0.05) }));
    this.brazierLights.forEach((l, i) => { const b = this.braziers[i]; if (b) l.position.set(b.x, 1.9, b.z); else { l.intensity = 0; l.position.y = -50; } });
    // cinder cracks
    const fx = this.G.fx;
    this.cinders = isl.cinders;
    const CR = (isl.biome && isl.biome.cracks) || null;
    this.crackMotes = CR ? CR.motes || null : null;
    this.crackEmbers = !CR || !!CR.embers;
    const ck = CR && CR.decal != null ? (typeof CR.decal === 'string' ? DECAL[CR.decal] : CR.decal) : DECAL.cinder;
    for (const c of isl.cinders) this.decals.push(fx.decal(ck, c.x, c.z, c.r * 1.25, { color: (CR && CR.color) || [1.0, 0.28, 0.06], color2: (CR && CR.color2) || [0.4, 0.06, 0.02], manual: true, pull: 0.6, alpha: (CR && CR.alpha) || 0.7, gain: 0.5, persistent: true }));
    this._fillGrass();
    this._placeStrands();
    this._buildNav();
    // shadows cover just this island
    const ext = Math.max(isl.rx, isl.rz) + 5;
    const cam = this.moon.shadow.camera;
    cam.left = -ext; cam.right = ext; cam.top = ext; cam.bottom = -ext;
    cam.updateProjectionMatrix();
    return isl;
  }
  disposeIsland() {
    const isl = this.isl;
    if (!isl) return;
    this.scene.remove(isl.group);
    for (const g of isl.geos) g.dispose();
    for (const m of isl.mats) m.dispose();
    for (const oc of this.occluders) for (const m of oc.mats) m.dispose();
    this.occluders.length = 0;
    for (const d of this.decals) this.G.fx.releaseDecal(d);
    this.decals.length = 0;
    this.isl = null;
    this.nav = null;
    this.colliders = [];
    this.pools = [];
    this.cinders = [];
    this.braziers = [];
    for (const l of this.brazierLights) { l.intensity = 0; l.position.y = -50; }
  }

  // tall landmarks fade out when they stand between the camera and the hero
  _occluder(o) {
    const mats = [];
    const cache = {};
    o.traverse(m => {
      if (!m.isMesh) return;
      const k = m.material.userData.kind || 'stone';
      if (!cache[k]) {
        const c = makeMaterial(k);
        c.transparent = true; c.depthWrite = true; c.opacity = 1;
        cache[k] = c; mats.push(c);
      }
      m.material = cache[k];
    });
    o.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(o);
    const sph = box.getBoundingSphere(new THREE.Sphere());
    this.occluders.push({ o, mats, c: sph.center, r: sph.radius * 0.8, a: 1 });
  }
  _fadeOccluders(dt, focus) {
    const cam = this.G.camera;
    if (!this._v1) { this._v1 = new THREE.Vector3(); this._v2 = new THREE.Vector3(); }
    const hp = this._v1.set(focus.x, 1.0, focus.z);
    const dh = cam.position.distanceTo(hp);
    hp.project(cam);
    const tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    for (const oc of this.occluders) {
      const dc = cam.position.distanceTo(oc.c);
      let target = 1;
      if (dc < dh) {
        const cp = this._v2.copy(oc.c).project(cam);
        const rN = oc.r / (dc * tanH);
        const dx = (cp.x - hp.x) * cam.aspect, dy = cp.y - hp.y;
        if (Math.hypot(dx, dy) < rN * 1.05) target = 0.3;
      }
      oc.a = damp(oc.a, target, 8, dt);
      for (const m of oc.mats) m.opacity = oc.a;
    }
  }

  // ------------------------------------------------------------------ grass
  _makeGrass() {
    // blade geometry: 4 levels, tapered
    const pos = [], idx = [];
    const levels = [0, 0.33, 0.66, 1.0];
    for (let i = 0; i < levels.length; i++) {
      const y = levels[i];
      const w = 0.5 * (1 - y) ** 0.9 * 0.12 + (i === levels.length - 1 ? 0 : 0.004);
      const zc = 0.12 * y * y;
      if (i === levels.length - 1) pos.push(0, y, zc);
      else pos.push(-w, y, zc, w, y, zc);
    }
    for (let i = 0; i < 2; i++) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    idx.push(4, 5, 6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    geo.setIndex(idx);

    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    const push = [], waves = [];
    for (let i = 0; i < 8; i++) push.push(new THREE.Vector4(0, 0, 0, 0));
    for (let i = 0; i < 4; i++) waves.push(new THREE.Vector4(0, 0, 0, 0));
    this.grassU = {
      uTime: U_TIME, uPush: { value: push }, uWave: { value: waves },
      uWind: { value: new THREE.Vector2(0.9, 0.35).normalize() },
      uTipGlow: { value: new THREE.Color(0.12, 0.75, 0.62) },
    };
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.grassU);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uTime; uniform vec4 uPush[8]; uniform vec4 uWave[4]; uniform vec2 uWind;
          attribute float aTip; varying float vH; varying float vTip;`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace('#include <begin_vertex>', `
          vec3 transformed = vec3(position);
          float h = clamp(position.y, 0.0, 1.0);
          vH = h; vTip = aTip;
          #ifdef USE_INSTANCING
            vec3 base = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
            vec2 bend = vec2(0.0);
            float gust = sin(uTime * 1.25 + base.x * 0.19 + base.z * 0.15) * 0.5 + 0.5;
            gust *= gust;
            float flutter = sin(uTime * 4.3 + base.x * 1.7 + base.z * 2.3);
            bend += uWind * (0.1 + gust * 0.42) + vec2(flutter, flutter * 0.6) * 0.07;
            for (int i = 0; i < 8; i++) {
              vec2 d = base.xz - uPush[i].xy; float L = length(d);
              float f = smoothstep(uPush[i].z, 0.0, L) * uPush[i].w;
              bend += (L > 0.001 ? d / L : vec2(0.0)) * f * 1.25;
            }
            for (int i = 0; i < 4; i++) {
              vec2 d = base.xz - uWave[i].xy; float L = length(d);
              float wq = (L - uWave[i].z) / 1.4;
              float ring = exp(-wq * wq) * uWave[i].w;
              bend += (L > 0.001 ? d / L : vec2(0.0)) * ring * 1.6;
            }
            float bl = length(bend);
            if (bl > 1.3) { bend *= 1.3 / bl; bl = 1.3; }
            mat3 gim = mat3(instanceMatrix);
            float bh = length(gim[1]);
            vec3 bendW = vec3(bend.x, -bl * 0.5, bend.y) * h * h * bh;
            transformed += inverse(gim) * bendW;
          #endif
        `);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform vec3 uTipGlow; varying float vH; varying float vTip;`)
        .replace('#include <normal_fragment_begin>', `
          float faceDirection = 1.0;
          vec3 normal = normalize(vNormal);
          vec3 nonPerturbedNormal = normal;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb *= mix(0.2, 1.08, pow(clamp(vH, 0.0, 1.0), 0.85));`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance += uTipGlow * vTip * pow(clamp(vH, 0.0, 1.0), 5.0) * 2.2;
          totalEmissiveRadiance += diffuseColor.rgb * vH * vH * 0.1;`);
    };
    mat.customProgramCacheKey = () => 'df-grass';

    const CAP = 16000;
    const inst = new THREE.InstancedMesh(geo, mat, CAP);
    this.grassTips = new Float32Array(CAP);
    geo.setAttribute('aTip', new THREE.InstancedBufferAttribute(this.grassTips, 1));
    inst.count = 0;
    inst.receiveShadow = true;
    inst.castShadow = false;
    inst.frustumCulled = false;
    inst.setColorAt(0, new THREE.Color(0, 0, 0));
    this.scene.add(inst);
    this.grass = inst;
    this.grassCap = CAP;
  }
  _fillGrass() {
    const isl = this.isl, P = this.poly, B = isl.biome, inst = this.grass, tips = this.grassTips;
    const rng = mulberry32(isl.seed * 7 + 11);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    const col = new THREE.Color();
    const area = (P.maxX - P.minX) * (P.maxZ - P.minZ) * 0.78;
    const COUNT = Math.min(this.grassCap, Math.round(area * 30 * B.density * (this.G.mobile ? 0.7 : 1)));
    const blockers = isl.colliders;
    let n = 0, tries = 0;
    while (n < COUNT && tries < COUNT * 10) {
      tries++;
      const x = lerp(P.minX, P.maxX, rng()), z = lerp(P.minZ, P.maxZ, rng());
      if (!P.contains(x, z)) continue;
      if (P.nearest(x, z).d < 0.25) continue;
      let blocked = false;
      for (const o of blockers) { if (Math.hypot(o.x - x, o.z - z) < o.r * 0.75) { blocked = true; break; } }
      if (!blocked) for (const pl of this.pools) { if (pl.poly.outside(x, z) < 0.22) { blocked = true; break; } }
      if (blocked) continue;
      let dc = 9;
      for (const c of this.cinders) dc = Math.min(dc, Math.hypot(x - c.x, z - c.z) / c.r);
      if (dc < 1.0 && rng() > smooth(0.75, 1.15, dc)) continue;
      const nz = fbm2(x * 0.11 + isl.seed % 50, z * 0.11 - 4, 3);
      if (rng() > 0.35 + nz * 1.1) continue;
      const tall = smooth(0.42, 0.72, nz);
      const hgt = lerp(0.3, 0.9, tall) * lerp(0.7, 1.25, rng()) * (dc < 1.4 ? lerp(0.5, 1, smooth(0.9, 1.4, dc)) : 1);
      const w = lerp(0.8, 1.5, rng());
      e.set((rng() - 0.5) * 0.35, rng() * TAU, (rng() - 0.5) * 0.35);
      q.setFromEuler(e);
      p.set(x, -0.02, z);
      sc.set(w, hgt, w);
      m4.compose(p, q, sc);
      inst.setMatrixAt(n, m4);
      const pc = B.grass[Math.floor(rng() * B.grass.length)];
      const v = lerp(0.8, 1.25, rng());
      col.setRGB(pc[0] * v, pc[1] * v, pc[2] * v);
      const glowPatch = fbm2(x * 0.2 - 7, z * 0.2 + 3, 2);
      tips[n] = (glowPatch > 0.6 && rng() < 0.35) ? lerp(0.5, 1.0, rng()) : (rng() < 0.015 ? 0.8 : 0);
      if (tips[n] > 0) col.setRGB(col.r * 0.8, col.g * 1.1, col.b * 1.4);
      inst.setColorAt(n, col);
      n++;
    }
    inst.count = n;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.geometry.attributes.aTip.needsUpdate = true;
    this.grassU.uTipGlow.value.setRGB(...B.tip);
  }

  grassWave(x, z, strength = 1) {
    if (this.waves.length >= 4) this.waves.shift();
    this.waves.push({ x, z, r: 0, s: strength });
  }

  // ------------------------------------------------------------------ islets + distant islands
  _islets() {
    const spots = [
      { n: 'Islet_A', x: -40, y: -5, z: -16, s: 1.0 }, { n: 'Islet_B', x: 36, y: -9, z: -27, s: 1.1 },
      { n: 'Islet_C', x: 47, y: 1, z: 12, s: 0.9 }, { n: 'Islet_A', x: -47, y: -13, z: 22, s: 0.8 },
      { n: 'Islet_B', x: 9, y: -15, z: -46, s: 1.3 }, { n: 'Islet_C', x: -22, y: 4, z: -50, s: 0.8 },
      { n: 'Spire', x: 30, y: -6, z: 34, s: 0.9 }, { n: 'Islet_B', x: -30, y: -20, z: 40, s: 1.0 },
    ];
    const rng = mulberry32(555);
    const deco = ['Fern', 'Mushrooms_Teal', 'Crystal_Violet', 'Bulbs', 'Rock_B', 'Crystal_Teal', 'Fern_Teal'];
    for (const [i, s] of spots.entries()) {
      const o = cloneRoot(this.assets, s.n);
      styleShared(o, { cast: false, receive: true });
      o.position.set(s.x, s.y, s.z);
      o.scale.setScalar(s.s);
      o.rotation.y = rng() * TAU;
      if (s.n !== 'Spire') {
        const count = s.n === 'Islet_C' ? 5 : s.n === 'Islet_A' ? 3 : 2;
        const rad = s.n === 'Islet_C' ? 5 : s.n === 'Islet_A' ? 3.4 : 2;
        for (let k = 0; k < count; k++) {
          const d = cloneRoot(this.assets, deco[Math.floor(rng() * deco.length)]);
          styleShared(d, { cast: false, receive: true });
          const a = rng() * TAU, r = rng() * rad;
          d.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
          d.scale.setScalar(lerp(0.6, 1.2, rng()));
          d.rotation.y = rng() * TAU;
          o.add(d);
        }
      }
      this.scene.add(o);
      this.bobbers.push({ o, y: s.y, ph: rng() * TAU, amp: lerp(0.3, 0.8, rng()), rs: (rng() - 0.5) * 0.02 });
    }
    // far silhouettes
    const far = [
      { n: 'Islet_C', x: -140, y: -40, z: -120, s: 4 }, { n: 'Islet_C', x: 150, y: -25, z: -90, s: 3.2 },
      { n: 'Spire', x: 120, y: -50, z: 80, s: 4 }, { n: 'Islet_A', x: -160, y: -70, z: 60, s: 5 },
      { n: 'Islet_C', x: 20, y: -90, z: -200, s: 6 }, { n: 'Spire', x: -90, y: -20, z: -180, s: 3 },
      { n: 'Islet_A', x: 200, y: -80, z: -10, s: 5 },
    ];
    for (const s of far) {
      const o = cloneRoot(this.assets, s.n);
      styleShared(o, { cast: false, receive: false });
      o.position.set(s.x, s.y, s.z);
      o.scale.setScalar(s.s);
      o.rotation.y = rng() * TAU;
      this.scene.add(o);
      this.bobbers.push({ o, y: s.y, ph: rng() * TAU, amp: 1.5, rs: (rng() - 0.5) * 0.004 });
    }
  }

  // ------------------------------------------------------------------ light strands under the rim
  _makeStrands() {
    const N = 90;
    const geo = new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0);
    this.strandU = { uTime: U_TIME, uColor: { value: new THREE.Color(0.16, 0.8, 0.68) } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.strandU,
      vertexShader: STRAND_VERT, fragmentShader: STRAND_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const inst = new THREE.InstancedMesh(geo, mat, N);
    const seeds = new Float32Array(N);
    for (let i = 0; i < N; i++) seeds[i] = Math.random();
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
    inst.frustumCulled = false;
    inst.renderOrder = 4;
    inst.count = 0;
    this.scene.add(inst);
    this.strands = inst;
  }
  _placeStrands() {
    const isl = this.isl, inst = this.strands, N = inst.instanceMatrix.count;
    const rng = mulberry32(isl.seed + 77);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      const a = rng() * TAU;
      const r = isl.R(a) * lerp(1.03, 1.08, rng());
      const top = -lerp(0.3, 2.6, rng() ** 2);
      p.set(isl.rx * r * Math.cos(a), top, isl.rz * r * Math.sin(a));
      q.identity();
      s.set(lerp(0.05, 0.14, rng()), lerp(1.4, 6.5, rng()), 1);
      m4.compose(p, q, s);
      inst.setMatrixAt(i, m4);
    }
    inst.count = N;
    inst.instanceMatrix.needsUpdate = true;
    const v = isl.biome.cliff.vein;
    const c = new THREE.Color(v);
    this.strandU.uColor.value.setRGB(c.r * 1.6 + 0.05, c.g * 1.6 + 0.05, c.b * 1.6 + 0.05);
  }

  _fireflies() {
    const N = 520;
    const pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = rand(-24, 24); pos[i * 3 + 1] = rand(0.3, 4.5); pos[i * 3 + 2] = rand(-20, 20);
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.flyU = { uTime: U_TIME, uCenter: { value: new THREE.Vector3() }, uPix: { value: 900 },
      uColA: { value: new THREE.Color(0.22, 1.0, 0.82) }, uColB: { value: new THREE.Color(1.0, 0.8, 0.3) },
      uRise: { value: 0 }, uSway: { value: 1 }, uSize: { value: 1 } };
    const pts = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.flyU, vertexShader: FLY_VERT, fragmentShader: FLY_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    pts.frustumCulled = false;
    pts.renderOrder = 12;
    this.scene.add(pts);
  }

  // ------------------------------------------------------------------ collisions
  resolve(pos, radius) {
    for (const c of this.colliders) {
      const dx = pos.x - c.x, dz = pos.z - c.z;
      const d = Math.hypot(dx, dz), m = c.r + radius;
      if (d < m && d > 1e-4) { pos.x = c.x + dx / d * m; pos.z = c.z + dz / d * m; }
    }
    // pools and rivers: walk along their banks
    for (const p of this.pools) p.poly.pushOut(pos, radius * 0.75);
    if (this.poly) this.poly.clampInside(pos, radius * 0.6);
  }
  // the obstacle a circle at (x, z) overlaps, if any (pools count unless pools = false)
  obstacleAt(x, z, r = 0, pools = true) {
    for (const c of this.colliders) {
      const dx = x - c.x, dz = z - c.z, m = c.r + r;
      if (dx * dx + dz * dz < m * m) return c;
    }
    if (pools) for (const p of this.pools) if (p.poly.outside(x, z) < r) return p;
    return null;
  }
  // ------------------------------------------------------------------ navigation
  // A coarse grid over the island holds each cell's clearance (room to the nearest obstacle,
  // pool or edge). Three flow fields, one per body size, are flooded from the hero: a chaser
  // only walks cells its body fits through, so big monsters go round gaps small ones squeeze
  // through instead of wedging between two rocks.
  _buildNav() {
    const P = this.poly, cell = 0.5;
    const x0 = P.minX - cell, z0 = P.minZ - cell;
    const nx = Math.ceil((P.maxX - P.minX) / cell) + 3, nz = Math.ceil((P.maxZ - P.minZ) / cell) + 3;
    const cO = new Float32Array(nx * nz), cE = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell, k = j * nx + i;
      if (!P.contains(x, z)) { cO[k] = -1; cE[k] = -1; continue; }
      cE[k] = P.nearest(x, z).d;
      let c = 99;
      for (const o of this.colliders) c = Math.min(c, Math.hypot(x - o.x, z - o.z) - o.r);
      for (const p of this.pools) c = Math.min(c, p.poly.outside(x, z));
      cO[k] = c;
    }
    const fields = NAV_SIZES.map(r => {
      const walk = new Uint8Array(nx * nz);
      for (let k = 0; k < nx * nz; k++) walk[k] = cO[k] >= r * 0.9 && cE[k] >= r * 0.6 ? 1 : 0;
      return { r, walk, dist: new Int16Array(nx * nz).fill(-1) };
    });
    this.nav = { x0, z0, cell, nx, nz, cO, cE, fields, queue: new Int32Array(nx * nz), t: 1, hx: 1e9, hz: 1e9 };
  }
  updateNav(dt, hx, hz) {
    const N = this.nav;
    if (!N) return;
    N.t += dt;
    if (N.t < 0.25 && Math.hypot(hx - N.hx, hz - N.hz) < N.cell) return;
    N.t = 0; N.hx = hx; N.hz = hz;
    for (const F of N.fields) this._flood(N, F, hx, hz);
  }
  _flood(N, F, hx, hz) {
    const { nx, nz, queue } = N, { walk, dist } = F;
    dist.fill(-1);
    let head = 0, tail = 0;
    const ci = Math.floor((hx - N.x0) / N.cell), cj = Math.floor((hz - N.z0) / N.cell);
    // seed from the hero's cell, or the nearest cells the body fits in that can still see the hero
    const reach = Math.ceil((F.r + 1.5) / N.cell);
    for (let r = 0; r <= reach && tail === 0; r++) {
      for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
        if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
        if (r > 0 && Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue;
        const k = j * nx + i;
        if (walk[k] && dist[k] < 0 && (r === 0 || !this.blocked(N.x0 + (i + 0.5) * N.cell, N.z0 + (j + 0.5) * N.cell, hx, hz, 0.2))) { dist[k] = 0; queue[tail++] = k; }
      }
    }
    while (head < tail) {
      const k = queue[head++], i = k % nx, j = (k - i) / nx, d = dist[k] + 1;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
        const n = b * nx + a;
        if (!walk[n] || dist[n] >= 0) continue;
        // no corner cutting past an obstacle
        if (di && dj && (!walk[j * nx + a] || !walk[b * nx + i])) continue;
        dist[n] = d; queue[tail++] = n;
      }
    }
  }
  // direction to walk from (x, z) toward the hero around obstacles, for a body of radius r;
  // false when there is no path
  navDir(x, z, r, out) {
    const N = this.nav;
    if (!N) return false;
    const F = N.fields.find(f => f.r >= r) || N.fields[N.fields.length - 1];
    const { nx, nz } = N, { dist } = F;
    let i = Math.floor((x - N.x0) / N.cell), j = Math.floor((z - N.z0) / N.cell);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return false;
    // pressed off the field (against a rock or the rim): start from the best cell close by
    if (dist[j * nx + i] < 0) {
      let bk = -1, bd = 1e9;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
        const d = dist[b * nx + a];
        if (d >= 0 && d + Math.hypot(di, dj) < bd) { bd = d + Math.hypot(di, dj); bk = b * nx + a; }
      }
      if (bk < 0) return false;
      i = bk % nx; j = (bk - i) / nx;
    }
    // walk a few cells downhill and aim at the last one: smoother than chasing the next cell
    for (let step = 0; step < 3; step++) {
      const here = dist[j * nx + i];
      if (here <= 0) break;
      let best = -1, bd = here;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
        const d = dist[b * nx + a];
        if (d >= 0 && d < bd) { bd = d; best = b * nx + a; }
      }
      if (best < 0) break;
      i = best % nx; j = (best - i) / nx;
    }
    out.x = N.x0 + (i + 0.5) * N.cell - x; out.z = N.z0 + (j + 0.5) * N.cell - z;
    const L = Math.hypot(out.x, out.z);
    if (L < 1e-3) return false;
    out.x /= L; out.z /= L;
    return true;
  }
  // true when an obstacle stands on the straight line between two points
  // (shots: true ignores pools and low ground hazards, which block walking but not missiles)
  blocked(ax, az, bx, bz, pad = 0, shots = false) {
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    if (L2 < 1e-6) return false;
    // walking lines are also cut by pools and rivers; shots fly over them
    if (!shots && this.pools.length) {
      const L = Math.sqrt(L2), n = Math.ceil(L / 0.5);
      for (const p of this.pools) {
        const P = p.poly;
        if (Math.max(ax, bx) < P.minX - pad || Math.min(ax, bx) > P.maxX + pad || Math.max(az, bz) < P.minZ - pad || Math.min(az, bz) > P.maxZ + pad) continue;
        for (let i = 0; i <= n; i++) { const t = i / n; if (P.outside(ax + dx * t, az + dz * t) < pad) return true; }
      }
    }
    for (const c of this.colliders) {
      const t = clamp(((c.x - ax) * dx + (c.z - az) * dz) / L2, 0, 1);
      const px = ax + dx * t - c.x, pz = az + dz * t - c.z, r = c.r + pad;
      if (px * px + pz * pz < r * r) return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ per-frame
  update(dt, focus, pushers) {
    this.t += dt;
    const t = this.t;
    const fx = this.G.fx;
    this._fadeOccluders(dt, focus);
    // light pool decay
    for (const p of this.pool) {
      if (p.owner) continue;
      if (p.l.intensity > 0) {
        p.t += dt;
        const k = Math.max(0, 1 - p.t / Math.max(0.001, p.life));
        p.l.intensity = p.peak * k * k;
        if (k <= 0) { p.l.intensity = 0; p.l.position.y = -50; }
      }
    }
    // shadow + lantern follow the hero
    this.lantern.position.set(focus.x + 0.3, 3.4, focus.z + 0.9);
    this.lantern.intensity = this.lanternBase * (0.94 + 0.04 * Math.sin(t * 2.3) + 0.02 * Math.sin(t * 7.1));
    const P = this.poly;
    if (P) {
      const mx = (P.minX + P.maxX) / 2, mz = (P.minZ + P.maxZ) / 2;
      this.moon.position.set(mx + this.moonOffset.x, this.moonOffset.y, mz + this.moonOffset.z);
      this.moon.target.position.set(mx, 0, mz);
    }
    // braziers
    for (const b of this.braziers) {
      b.l.intensity = 4.6 + Math.sin(t * 11 + b.x) * 0.7 + Math.sin(t * 23.1 + b.z) * 0.55 + (Math.random() - 0.5) * 0.7;
      b.acc += dt;
      while (b.acc > 0.05) {
        b.acc -= 0.05;
        fx.fire({ x: b.x, y: 1.2, z: b.z }, 1, { size: 0.4, spread: 0.13, rise: 1.9, life: 0.7, hot: [1.3, 0.48, 0.1], heat: 0.24, opacity: 0.55 });
        if (Math.random() < 0.2) fx.embers({ x: b.x, y: 1.4, z: b.z }, 1, C.ember, 0.2, 1.6);
      }
    }
    // cinder embers
    for (const c of this.cinders) {
      if (Math.random() < dt * 14) {
        const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * c.r;
        if (this.crackEmbers) fx.embers({ x: c.x + Math.cos(a) * r, y: 0.1, z: c.z + Math.sin(a) * r }, 1, C.ember, 0.1, 1.3);
        else if (this.crackMotes) fx.motes({ x: c.x + Math.cos(a) * r, y: 0.1, z: c.z + Math.sin(a) * r }, 1, this.crackMotes, { radius: 0.2, rise: 1.1, life: 1.0, size: 0.05 });
      }
    }
    // islets bob
    for (const b of this.bobbers) {
      b.o.position.y = b.y + Math.sin(t * 0.45 + b.ph) * b.amp;
      b.o.rotation.y += b.rs * dt;
    }
    for (const c of this.clouds) c.position.set(focus.x * 0.2, c.position.y, focus.z * 0.2);
    this.sky.position.copy(this.G.camera.position);
    this.flyU.uCenter.value.set(focus.x, 0, focus.z);
    this.flyU.uPix.value = this.G.renderer.domElement.height * 1.2;
    // grass interaction
    const pu = this.grassU.uPush.value;
    for (let i = 0; i < 8; i++) {
      const p = pushers[i];
      if (p) pu[i].set(p.x, p.z, p.r, p.s); else pu[i].set(0, 0, 0, 0);
    }
    const wu = this.grassU.uWave.value;
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.r += dt * 15; w.s = damp(w.s, 0, 2.2, dt);
      if (w.s < 0.02) this.waves.splice(i, 1);
    }
    for (let i = 0; i < 4; i++) {
      const w = this.waves[i];
      if (w) wu[i].set(w.x, w.z, w.r, w.s); else wu[i].set(0, 0, 0, 0);
    }
  }
}
