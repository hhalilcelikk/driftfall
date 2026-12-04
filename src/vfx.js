import * as THREE from 'three';
import { U_TIME } from './materials.js';
import { rand, TAU, clamp, lerp } from './util.js';

// =====================================================================================
//  VFX ENGINE
//  - GPU particles: spawn once, simulated in the vertex shader (additive + premultiplied)
//  - premultiplied fire: starts as glowing flame, cools into dark, fire-lit smoke
//  - 3D debris that bounces and settles, persistent scorch/goo splats
//  - ground decals (telegraphs, shock rings, lava veins, frost, sigils), domes, beams,
//    lightning ribbons, weapon trails and slash arcs
// =====================================================================================

export const GLSL_NOISE = /* glsl */`
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash12(i), hash12(i + vec2(1., 0.)), u.x), mix(hash12(i + vec2(0., 1.)), hash12(i + vec2(1., 1.)), u.x), u.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p *= 2.03; a *= .5; } return s; }
float voronoiEdge(vec2 p){
  vec2 n = floor(p), f = fract(p); float md = 8.; vec2 mr = vec2(0.), mg = vec2(0.);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)); vec2 o = hash22(n + g); vec2 r = g + o - f; float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; } }
  md = 8.;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { vec2 g = mg + vec2(float(i), float(j)); vec2 o = hash22(n + g); vec2 r = g + o - f;
    if (dot(mr - r, mr - r) > 0.00001) md = min(md, dot(0.5 * (mr + r), normalize(r - mr))); }
  return md;
}
`;

// linear HDR colours. Kept deliberately modest: only cores go above ~1.5
export const C = {
  white: [1.2, 1.2, 1.25], teal: [0.25, 1.1, 0.95], cyan: [0.35, 0.95, 1.5], ice: [0.6, 1.1, 1.6],
  ember: [1.6, 0.55, 0.12], fire: [1.7, 0.7, 0.16], flame: [1.0, 0.24, 0.04], gold: [1.5, 1.0, 0.35],
  violet: [0.75, 0.28, 1.6], void: [0.5, 0.14, 1.1], magenta: [1.5, 0.2, 0.7], pink: [1.6, 0.4, 0.95],
  storm: [0.45, 0.7, 1.8], blood: [1.3, 0.1, 0.18], green: [0.5, 1.4, 0.6],
  smoke: [0.03, 0.027, 0.034], dust: [0.05, 0.047, 0.055], ash: [0.04, 0.037, 0.04],
};

// ------------------------------------------------------------------ shared noise texture
function makeNoiseTexture(size = 128) {
  const hash = (x, y, s) => {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s + 1, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const vn = (x, y, p, s) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const w = i => ((i % p) + p) % p;
    const a = hash(w(xi), w(yi), s), b = hash(w(xi + 1), w(yi), s), c = hash(w(xi), w(yi + 1), s), d = hash(w(xi + 1), w(yi + 1), s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const data = new Uint8Array(size * size * 4);
  const bases = [4, 8, 3, 16];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    for (let ch = 0; ch < 4; ch++) {
      let sum = 0, amp = 0.5, norm = 0, f = bases[ch];
      for (let o = 0; o < 4; o++) { sum += amp * vn(x / size * f, y / size * f, f, ch * 17 + o * 31); norm += amp; amp *= 0.5; f *= 2; }
      data[(y * size + x) * 4 + ch] = Math.round(sum / norm * 255);
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipMapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
export const NOISE_TEX = makeNoiseTexture();

// ------------------------------------------------------------------ GPU particles
const PART_VERT = /* glsl */`
uniform float uTime;
attribute vec3 aP; attribute vec3 aV; attribute vec4 aT; attribute vec4 aS; attribute vec4 aC0; attribute vec4 aC1; attribute vec4 aM; attribute vec2 aE;
varying vec4 vCol; varying vec2 vUv; varying float vShape; varying float vSeed; varying float vK; varying float vFade;
void main(){
  float age = uTime - aT.x;
  float k = age / aT.y;
  vUv = position.xy; vShape = aM.x; vSeed = aS.z; vK = clamp(k, 0.0, 1.0);
  if (age < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec4(0.0); vFade = 0.0; return; }
  float dr = aT.z;
  float e = exp(-dr * age);
  float tt = dr > 0.001 ? (1.0 - e) / dr : age;
  vec3 p = aP + aV * tt;
  p.y -= 0.5 * aT.w * age * age;
  if (aM.w > 0.5) p.y = max(p.y, 0.06);
  vec3 vel = aV * (dr > 0.001 ? e : 1.0);
  vel.y -= aT.w * age;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float size = mix(aS.x, aS.y, k);
  vec2 q = position.xy;
  if (aM.y > 0.0) {
    vec3 vv = (modelViewMatrix * vec4(vel, 0.0)).xyz;
    vec2 dir = vv.xy; float L = length(dir);
    dir = L > 1e-4 ? dir / L : vec2(1.0, 0.0);
    vec2 perp = vec2(-dir.y, dir.x);
    float len = size + L * aM.y;
    mv.xy += dir * q.x * len + perp * q.y * size;
  } else {
    float rot = aS.z * 6.2831853 + aS.w * age;
    float c = cos(rot), s = sin(rot);
    mv.xy += vec2(c * q.x - s * q.y, s * q.x + c * q.y) * size;
  }
  gl_Position = projectionMatrix * mv;
  float cv = aM.z, a;
  if (cv < 0.5) a = 1.0 - k;
  else if (cv < 1.5) a = sin(3.14159265 * k);
  else if (cv < 2.5) a = k < 0.08 ? k / 0.08 : pow(1.0 - (k - 0.08) / 0.92, 1.5);
  else a = k < 0.75 ? 1.0 : (1.0 - k) / 0.25;
  float ck = pow(k, aE.x);
  vCol = mix(aC0, aC1, ck);
  vFade = a;
}`;
const PART_FRAG = /* glsl */`
uniform sampler2D tNoise; uniform float uGain; uniform float uPremul;
varying vec4 vCol; varying vec2 vUv; varying float vShape; varying float vSeed; varying float vK; varying float vFade;
void main(){
  float r = length(vUv);
  float m;
  if (vShape < 0.5) {
    m = exp(-r * r * 4.0) * smoothstep(1.0, 0.7, r);
  } else if (vShape < 1.5) {
    float ax = abs(vUv.x), ay = abs(vUv.y);
    m = (1.0 - smoothstep(0.0, 1.0, ax)) * exp(-ay * ay * 10.0);
  } else if (vShape < 2.5) {
    m = smoothstep(0.12, 0.0, abs(r - 0.8)) * smoothstep(1.0, 0.92, r);
  } else if (vShape < 3.5) {
    vec2 uv = vUv * 0.5 + 0.5;
    float n1 = texture2D(tNoise, uv * 0.6 + vec2(vSeed * 3.7, vSeed * 1.3) + vec2(0.0, -vK * 0.2)).r;
    float n2 = texture2D(tNoise, uv * 1.35 - vec2(vSeed * 2.1, vK * 0.35)).g;
    float d = r + (n1 - 0.5) * 0.55;
    float body = 1.0 - smoothstep(0.2, 1.0, d);
    body *= body;
    float erode = vK * 0.45;
    m = clamp((body * mix(0.6, 1.2, n2) - erode) / (1.0 - erode), 0.0, 1.0);
  } else if (vShape < 4.5) {
    float core = exp(-r * r * 10.0);
    float rays = max(0.0, 1.0 - abs(vUv.x) * 16.0) * max(0.0, 1.0 - abs(vUv.y)) + max(0.0, 1.0 - abs(vUv.y) * 16.0) * max(0.0, 1.0 - abs(vUv.x));
    m = core + rays * 0.6;
  } else if (vShape < 5.5) {
    vec2 p = vUv; p.y += 0.3;
    float n = texture2D(tNoise, vec2(p.x * 0.35 + vSeed * 5.0, p.y * 0.3 - vK * 0.6)).r;
    float d = length(vec2(p.x * (1.5 + p.y * 0.8), p.y * 0.75));
    m = smoothstep(0.95, 0.25, d + (n - 0.5) * 0.8);
  } else {
    m = smoothstep(0.92, 0.8, abs(vUv.x) * 1.7 + abs(vUv.y));
  }
  float a = m * vFade;
  if (a * max(vCol.a, 0.05) < 0.002) discard;
  if (uPremul > 0.5) gl_FragColor = vec4(vCol.rgb * a, clamp(vCol.a * a, 0.0, 1.0));
  else gl_FragColor = vec4(vCol.rgb * a * vCol.a * uGain, 0.0);
}`;

export const SHAPE = { glow: 0, spark: 1, ring: 2, puff: 3, star: 4, flame: 5, shard: 6 };
export const CURVE = { out: 0, inout: 1, punch: 2, hold: 3 };

export class GPUParticles {
  constructor(scene, cap, premul, gain = 0.5) {
    this.cap = cap; this.head = 0; this.written = 0; this.start = 0;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = n => new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n).setUsage(THREE.DynamicDrawUsage);
    this.a = { aP: mk(3), aV: mk(3), aT: mk(4), aS: mk(4), aC0: mk(4), aC1: mk(4), aM: mk(4), aE: mk(2) };
    for (const [k, v] of Object.entries(this.a)) g.setAttribute(k, v);
    for (let i = 0; i < cap; i++) { this.a.aT.array[i * 4] = -1e6; this.a.aT.array[i * 4 + 1] = 1; this.a.aE.array[i * 2] = 1; }
    g.instanceCount = cap;
    this.geo = g;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: U_TIME, tNoise: { value: NOISE_TEX }, uGain: { value: gain }, uPremul: { value: premul ? 1 : 0 } },
      vertexShader: PART_VERT, fragmentShader: PART_FRAG, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: premul ? THREE.OneMinusSrcAlphaFactor : THREE.OneFactor,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = premul ? 11 : 13;
    scene.add(this.mesh);
  }
  // x,y,z vx,vy,vz life s0,s1 c0[rgba] c1[rgba] shape curve drag grav stretch spin ground cpow
  emit(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, shape = 0, curve = 0, drag = 0, grav = 0, stretch = 0, spin = 0, ground = 0, cpow = 1) {
    const i = this.head;
    this.head = (i + 1) % this.cap;
    this.written++;
    const A = this.a, i3 = i * 3, i4 = i * 4;
    A.aP.array[i3] = x; A.aP.array[i3 + 1] = y; A.aP.array[i3 + 2] = z;
    A.aV.array[i3] = vx; A.aV.array[i3 + 1] = vy; A.aV.array[i3 + 2] = vz;
    const t = A.aT.array; t[i4] = U_TIME.value; t[i4 + 1] = life; t[i4 + 2] = drag; t[i4 + 3] = grav;
    const s = A.aS.array; s[i4] = s0; s[i4 + 1] = s1; s[i4 + 2] = Math.random(); s[i4 + 3] = spin;
    const a0 = A.aC0.array, a1 = A.aC1.array, c = c1 || c0;
    a0[i4] = c0[0]; a0[i4 + 1] = c0[1]; a0[i4 + 2] = c0[2]; a0[i4 + 3] = c0.length > 3 ? c0[3] : 1;
    a1[i4] = c[0]; a1[i4 + 1] = c[1]; a1[i4 + 2] = c[2]; a1[i4 + 3] = c.length > 3 ? c[3] : (c0.length > 3 ? c0[3] : 1);
    const m = A.aM.array; m[i4] = shape; m[i4 + 1] = stretch; m[i4 + 2] = curve; m[i4 + 3] = ground;
    A.aE.array[i * 2] = cpow;
  }
  flush() {
    const n = this.written;
    if (!n) return;
    for (const attr of Object.values(this.a)) {
      attr.clearUpdateRanges();
      const k = attr.itemSize;
      if (n >= this.cap) attr.addUpdateRange(0, this.cap * k);
      else if (this.start + n <= this.cap) attr.addUpdateRange(this.start * k, n * k);
      else {
        const first = this.cap - this.start;
        attr.addUpdateRange(this.start * k, first * k);
        attr.addUpdateRange(0, (n - first) * k);
      }
      attr.needsUpdate = true;
    }
    this.written = 0;
    this.start = this.head;
  }
  clear() {
    const t = this.a.aT.array;
    for (let i = 0; i < this.cap; i++) t[i * 4] = -1e6;
    for (const attr of Object.values(this.a)) attr.clearUpdateRanges();
    this.a.aT.needsUpdate = true;
    this.written = 0; this.start = this.head;
  }
}

// ------------------------------------------------------------------ rigid debris
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
class DebrisPool {
  constructor(scene, geo, mat, cap) {
    this.cap = cap; this.head = 0;
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.items = [];
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < cap; i++) { this.items.push({ i, live: false }); this.mesh.setMatrixAt(i, _m); }
    this.active = [];
    scene.add(this.mesh);
  }
  spawn(x, y, z, vx, vy, vz, s, life = 5) {
    const it = this.items[this.head];
    this.head = (this.head + 1) % this.cap;
    if (it.live) { const j = this.active.indexOf(it); if (j >= 0) this.active.splice(j, 1); }
    Object.assign(it, { live: true, x, y, z, vx, vy, vz, s, s0: s, rx: rand(0, TAU), ry: rand(0, TAU), rz: rand(0, TAU),
      wx: rand(-9, 9), wy: rand(-9, 9), wz: rand(-9, 9), t: 0, life, rest: 0 });
    this.active.push(it);
  }
  update(dt) {
    if (!this.active.length) return;
    for (let k = this.active.length - 1; k >= 0; k--) {
      const it = this.active[k];
      it.t += dt;
      const h = it.s * 0.45;
      if (it.rest < 0.2) {
        it.vy -= 22 * dt;
        it.x += it.vx * dt; it.y += it.vy * dt; it.z += it.vz * dt;
        it.rx += it.wx * dt; it.ry += it.wy * dt; it.rz += it.wz * dt;
        if (it.y < h) {
          it.y = h;
          if (it.vy < -2) it.vy *= -0.3; else it.vy = 0;
          it.vx *= 0.55; it.vz *= 0.55; it.wx *= 0.5; it.wy *= 0.5; it.wz *= 0.5;
          if (Math.abs(it.vx) + Math.abs(it.vz) + Math.abs(it.vy) < 0.4) it.rest += dt;
        }
      }
      if (it.t > it.life) {
        it.s = it.s0 * Math.max(0, 1 - (it.t - it.life) / 0.8);
        it.y -= dt * 0.15;
        if (it.s <= 0.001) {
          it.live = false;
          this.active.splice(k, 1);
          _m.makeScale(0, 0, 0); this.mesh.setMatrixAt(it.i, _m);
          continue;
        }
      }
      _e.set(it.rx, it.ry, it.rz); _q.setFromEuler(_e);
      _m.compose(_v.set(it.x, it.y, it.z), _q, _s.set(it.s, it.s * 0.8, it.s));
      this.mesh.setMatrixAt(it.i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  clear() {
    _m.makeScale(0, 0, 0);
    for (const it of this.active) { it.live = false; this.mesh.setMatrixAt(it.i, _m); }
    this.active.length = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ persistent splats (scorch, goo, frost dust)
const SPLAT_VERT = /* glsl */`
uniform float uTime;
attribute vec4 aCol; attribute vec2 aLife;
varying vec2 vUv; varying vec4 vCol; varying float vK; varying float vSeed;
void main(){
  vUv = uv; vCol = aCol;
  vK = (uTime - aLife.x) / max(0.001, aLife.y);
  vSeed = fract(aLife.x * 7.13);
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vec4 mv = viewMatrix * wp;
  float L = length(mv.xyz); mv.xyz *= max(0.05, 1.0 - 0.3 / L);
  gl_Position = projectionMatrix * mv;
}`;
const SPLAT_FRAG = /* glsl */`
uniform sampler2D tNoise;
varying vec2 vUv; varying vec4 vCol; varying float vK; varying float vSeed;
void main(){
  if (vK < 0.0 || vK > 1.0) discard;
  vec2 p = vUv * 2.0 - 1.0; float r = length(p);
  float n = texture2D(tNoise, vUv * 0.7 + vSeed).r;
  float n2 = texture2D(tNoise, vUv * 1.9 + vSeed * 3.0).a;
  float d = r + (n - 0.5) * 0.7;
  float core = smoothstep(0.62, 0.5, d);
  float n3 = texture2D(tNoise, vUv * 3.3 + vSeed * 5.0).b;
  float drops = smoothstep(0.64, 0.72, n3) * smoothstep(1.0, 0.62, r) * (1.0 - core);
  float m = core * (0.8 + 0.2 * n2) + drops * 0.85;
  float fade = (1.0 - smoothstep(0.65, 1.0, vK)) * smoothstep(0.0, 0.04, vK);
  float a = m * vCol.a * fade;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vCol.rgb, a);
}`;
class SplatPool {
  constructor(scene, cap) {
    this.cap = cap; this.head = 0;
    const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.life = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2).setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < cap; i++) { this.life.array[i * 2] = -1e6; this.life.array[i * 2 + 1] = 1; }
    g.setAttribute('aCol', this.col); g.setAttribute('aLife', this.life);
    const mat = new THREE.ShaderMaterial({ uniforms: { uTime: U_TIME, tNoise: { value: NOISE_TEX } }, vertexShader: SPLAT_VERT, fragmentShader: SPLAT_FRAG, transparent: true, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(g, mat, cap);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < cap; i++) this.mesh.setMatrixAt(i, _m);
    scene.add(this.mesh);
  }
  add(x, z, size, rgba, life = 10) {
    const i = this.head;
    this.head = (i + 1) % this.cap;
    _e.set(0, rand(0, TAU), 0); _q.setFromEuler(_e);
    _m.compose(_v.set(x, 0.03 + (i % 9) * 0.002, z), _q, _s.set(size * rand(0.9, 1.5), 1, size * rand(0.55, 1.0)));
    this.mesh.setMatrixAt(i, _m);
    this.col.array.set(rgba, i * 4);
    this.life.array[i * 2] = U_TIME.value; this.life.array[i * 2 + 1] = life;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.col.needsUpdate = true; this.life.needsUpdate = true;
  }
  clear() {
    for (let i = 0; i < this.cap; i++) this.life.array[i * 2] = -1e6;
    this.life.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ ground decals
const DECAL_VERT = /* glsl */`
uniform float uPull;
varying vec2 vUv; varying vec3 vWorld;
void main(){
  vUv = uv * 2.0 - 1.0;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vec4 mv = viewMatrix * wp;
  float L = length(mv.xyz);
  mv.xyz *= max(0.05, 1.0 - uPull / L);
  gl_Position = projectionMatrix * mv;
}`;
const DECAL_FRAG = /* glsl */`
uniform float uTime; uniform float uAge; uniform vec3 uColor; uniform vec3 uColor2; uniform float uAlpha; uniform vec4 uP; uniform float uSeed; uniform float uGain;
varying vec2 vUv; varying vec3 vWorld;
${GLSL_NOISE}
#define PI 3.14159265
void main(){
  vec2 uv = vUv; float r = length(uv); float ang = atan(uv.y, uv.x);
  vec3 col = uColor; float a = 0.0;
#if KIND == 0
  float R = 1.0 - pow(1.0 - uAge, 3.0);
  float w = mix(uP.x, 0.02, uAge);
  float ring = smoothstep(w, 0.0, abs(r - R));
  float inner = smoothstep(R, R * 0.6, r) * 0.08 * (1.0 - uAge);
  a = (ring + inner) * pow(1.0 - uAge, 1.4);
  col = mix(uColor, uColor2, ring);
#elif KIND == 1
  float edge = smoothstep(1.0, 0.975, r) * smoothstep(0.925, 0.975, r);
  float charge = smoothstep(0.035, 0.0, abs(r - uAge)) * step(r, 0.97) * 0.75;
  float fill = step(r, uAge) * (0.035 + 0.09 * smoothstep(uAge - 0.25, uAge, r));
  float base = 0.025 * step(r, 1.0);
  float pulse = 0.75 + 0.25 * sin(uTime * 18.0);
  a = edge * pulse + charge + fill + base;
  col = mix(uColor, uColor2, clamp(edge * 0.5 + charge, 0.0, 1.0));
#elif KIND == 2
  float spin = uTime * 0.5;
  float o1 = smoothstep(0.025, 0.0, abs(r - 0.96));
  float o2 = smoothstep(0.015, 0.0, abs(r - 0.8));
  float seg = fract((ang + spin) / (2.0 * PI) * 24.0);
  float ticks = step(0.84, r) * step(r, 0.93) * step(0.4, seg) * step(seg, 0.6);
  float runes = step(0.5, r) * step(r, 0.74) * step(0.55, hash12(floor(vec2((ang - spin * 0.7) / (2.0 * PI) * 18.0, r * 8.0)) + uSeed)) * 0.25;
  float tri = 0.0;
  for (int k = 0; k < 3; k++) { float th = float(k) * 2.094 - spin * 1.2; vec2 d = vec2(cos(th), sin(th)); tri += smoothstep(0.01, 0.0, abs(dot(uv, d) - 0.4)); }
  tri *= step(r, 0.8);
  float wave = smoothstep(0.06, 0.0, abs(r - uP.x)) * step(0.001, uP.x) * (1.0 - uP.x);
  a = (o1 + o2 * 0.7 + ticks * 0.7 + runes + tri * 0.4) * uP.y + wave * 1.2;
  a *= step(r, 1.0);
  col = mix(uColor, uColor2, wave);
#elif KIND == 3
  vec2 p = uv * 1.5 + uSeed;
  vec2 wv = vec2(fbm(p * 1.2), fbm(p * 1.2 + 7.1));
  float f = fbm(p * 2.3 + wv * 1.7);
  float ridge = 1.0 - abs(f * 2.0 - 1.0);
  float veins = pow(ridge, 9.0);
  float mask = smoothstep(1.0, 0.35, r + (fbm(uv * 3.0 + uSeed) - 0.5) * 0.6);
  float heat = pow(1.0 - uAge, 1.6);
  float core = smoothstep(0.55, 0.0, r) * heat * heat;
  a = (veins * (0.2 + heat * 1.2) + core * 0.35) * mask;
  col = mix(uColor2, uColor, clamp(heat * (0.4 + veins), 0.0, 1.0));
#elif KIND == 4
  float spin = uTime * 2.5;
  float R = mix(1.0, 0.55, uAge);
  float ring = smoothstep(0.03, 0.0, abs(r - R));
  float segm = step(0.5, fract((ang + spin) / (2.0 * PI) * 4.0));
  float cross1 = (smoothstep(0.015, 0.0, abs(uv.x)) + smoothstep(0.015, 0.0, abs(uv.y))) * step(0.25, r) * step(r, 0.95);
  a = (ring * (0.35 + segm * 0.65) + cross1 * 0.35 + smoothstep(0.1, 0.0, r) * uAge) * step(r, 1.0);
#elif KIND == 5
  float along = uv.x * 0.5 + 0.5;
  float edgeY = smoothstep(0.08, 0.0, abs(abs(uv.y) - 0.92));
  float fill = step(along, uAge) * (0.04 + 0.12 * smoothstep(uAge - 0.2, uAge, along)) * step(abs(uv.y), 0.92);
  a = (edgeY * 0.75 + fill + 0.025) * smoothstep(1.0, 0.96, abs(uv.x)) * step(abs(uv.y), 1.0);
#elif KIND == 6
  vec2 p = vWorld.xz * 0.32;
  vec2 wv = vec2(fbm(p), fbm(p + 5.2));
  float f = fbm(p * 1.8 + wv * 1.5);
  float veins = pow(1.0 - abs(f * 2.0 - 1.0), 12.0);
  float mask = smoothstep(1.0, 0.5, r + (fbm(vWorld.xz * 0.3) - 0.5) * 0.5);
  float flick = 0.6 + 0.4 * sin(uTime * 1.7 + vWorld.x * 1.1 + vWorld.z * 0.7);
  a = veins * mask * (0.35 + 0.65 * flick) + mask * 0.03;
  col = mix(uColor2, uColor, veins);
#elif KIND == 7
  float R = 1.0 - pow(1.0 - min(1.0, uAge * 3.0), 3.0);
  float n = fbm(uv * 4.0 + uSeed);
  float spikes = pow(abs(cos(ang * 6.0 + n * 1.5)), 8.0);
  float field = smoothstep(R, R - 0.3, r) * (0.15 + spikes * 0.5);
  float cr = smoothstep(0.035, 0.0, voronoiEdge(uv * 5.0 + uSeed)) * smoothstep(R, 0.0, r);
  float rim = smoothstep(0.04, 0.0, abs(r - R)) * (1.0 - uAge);
  a = (field * 0.35 + cr * 0.45 + rim) * pow(1.0 - uAge, 0.9);
#elif KIND == 8
  a = smoothstep(1.0, 0.0, r) * 0.5;
  col = vec3(0.0);
#elif KIND == 9
  float aa = abs(atan(uv.x, uv.y));
  float ins = step(aa, uP.x) * step(r, 1.0);
  float edge = (smoothstep(0.92, 0.98, r) + smoothstep(uP.x - 0.06, uP.x, aa)) * ins;
  a = ins * (0.05 + 0.55 * edge + 0.2 * step(r, uAge));
#endif
  a *= uAlpha;
  if (a < 0.003) discard;
#if KIND == 8
  gl_FragColor = vec4(col, a);
#else
  gl_FragColor = vec4(col * a * uGain, 0.0);
#endif
}`;

export const DECAL = { ring: 0, telegraph: 1, sigil: 2, lava: 3, reticle: 4, strip: 5, cinder: 6, frost: 7, shadow: 8, sector: 9 };
const decalGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
const decalTemplates = {};
function decalTemplate(kind) {
  if (decalTemplates[kind]) return decalTemplates[kind];
  const additive = kind !== DECAL.shadow;
  const m = new THREE.ShaderMaterial({
    defines: { KIND: kind },
    uniforms: {
      uTime: U_TIME, uAge: { value: 0 }, uColor: { value: new THREE.Color() }, uColor2: { value: new THREE.Color() },
      uAlpha: { value: 1 }, uP: { value: new THREE.Vector4() }, uSeed: { value: 0 }, uPull: { value: 0.9 }, uGain: { value: 0.6 },
    },
    vertexShader: DECAL_VERT, fragmentShader: DECAL_FRAG, transparent: true, depthWrite: false,
    blending: additive ? THREE.CustomBlending : THREE.NormalBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  });
  decalTemplates[kind] = m;
  return m;
}
export class Decal {
  constructor(kind) {
    this.kind = kind;
    this.mat = decalTemplate(kind).clone();
    this.mat.uniforms.uTime = U_TIME;
    this.mesh = new THREE.Mesh(decalGeo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = kind === DECAL.shadow ? 1 : 5;
    this.u = this.mat.uniforms;
    this.active = false;
  }
}

// ------------------------------------------------------------------ slash arcs (also used by flying lashes)
const SLASH_VERT = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SLASH_FRAG = /* glsl */`
uniform float uHead; uniform float uFade; uniform vec3 uColor; uniform vec3 uCore; uniform float uSeed; uniform float uSym; uniform sampler2D tNoise;
varying vec2 vUv;
void main(){
  float u = vUv.x, v = vUv.y;
  float behind = uHead - u;
  if (uSym < 0.5 && behind < 0.0) discard;
  float tail = uSym > 0.5 ? 1.0 - smoothstep(0.2, 0.5, abs(u - 0.5)) : exp(-behind * 2.6);
  float outer = 1.0 - smoothstep(0.965, 1.0, v);
  float inner = smoothstep(0.32, 0.85, v);
  float body = inner * inner * outer;
  float n = texture2D(tNoise, vec2(u * 3.0 - uHead * 1.2 + uSeed, v * 0.5)).r;
  float streak = mix(0.6, 1.0, smoothstep(0.3, 0.8, n));
  float edge = smoothstep(0.88, 0.985, v) * outer;
  float a = (body * 0.5 * streak + edge * 0.9) * tail * uFade;
  a *= smoothstep(0.0, 0.06, u) * smoothstep(1.0, 0.88, u);
  if (a < 0.004) discard;
  vec3 col = mix(uColor, uCore, clamp(edge * 0.9 + 0.3 * tail * inner, 0.0, 1.0));
  gl_FragColor = vec4(col * a, 0.0);
}`;
export function slashGeometry(arc = 2.6, r0 = 0.45, r1 = 2.6, segs = 40, rows = 4) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs, a = -arc / 2 + arc * u;
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      const r = lerp(r0, r1, v) * (1 - 0.18 * Math.pow(Math.abs(u - 0.5) * 2, 3));
      pos.push(Math.sin(a) * r, 0, Math.cos(a) * r);
      uv.push(u, v);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < rows; j++) {
    const a = i * (rows + 1) + j, b = a + rows + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
export function slashMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uHead: { value: 0 }, uFade: { value: 1 }, uColor: { value: new THREE.Color() }, uCore: { value: new THREE.Color() }, uSeed: { value: 0 }, uSym: { value: 0 }, tNoise: { value: NOISE_TEX } },
    vertexShader: SLASH_VERT, fragmentShader: SLASH_FRAG, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide,
  });
}

// ------------------------------------------------------------------ ribbons (trails + lightning)
const RIBBON_VERT = /* glsl */`attribute float aT; attribute float aSide; varying float vT; varying float vSide;
void main(){ vT = aT; vSide = aSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RIBBON_FRAG = /* glsl */`
uniform vec3 uColor; uniform vec3 uCore; uniform float uAlpha; uniform float uCoreW;
varying float vT; varying float vSide;
void main(){
  float s = abs(vSide);
  float glow = exp(-s * s * 3.5);
  float core = exp(-s * s * uCoreW);
  float a = (glow * 0.45 + core) * vT * uAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(uColor, uCore, core) * a, 0.0);
}`;
export class Ribbon {
  constructor(maxPts, { color = C.cyan, core = C.white, coreW = 30, alpha = 1 } = {}) {
    this.max = maxPts;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(maxPts * 6);
    this.t = new Float32Array(maxPts * 2);
    const side = new Float32Array(maxPts * 2);
    for (let i = 0; i < maxPts; i++) { side[i * 2] = -1; side[i * 2 + 1] = 1; }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aT', new THREE.BufferAttribute(this.t, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    const idx = [];
    for (let i = 0; i < maxPts - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(...color) }, uCore: { value: new THREE.Color(...core) }, uAlpha: { value: alpha }, uCoreW: { value: coreW } },
      vertexShader: RIBBON_VERT, fragmentShader: RIBBON_FRAG, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 15;
    this._d = new THREE.Vector3(); this._c = new THREE.Vector3(); this._s = new THREE.Vector3();
  }
  build(pts, camPos, widthFn, fadeFn) {
    const n = Math.min(pts.length, this.max);
    for (let i = 0; i < n; i++) {
      const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      this._d.subVectors(b, a);
      if (this._d.lengthSq() < 1e-8) this._d.set(1, 0, 0);
      this._c.subVectors(camPos, p);
      this._s.crossVectors(this._d, this._c).normalize().multiplyScalar(widthFn(i, n));
      const o = i * 6;
      this.pos[o] = p.x - this._s.x; this.pos[o + 1] = p.y - this._s.y; this.pos[o + 2] = p.z - this._s.z;
      this.pos[o + 3] = p.x + this._s.x; this.pos[o + 4] = p.y + this._s.y; this.pos[o + 5] = p.z + this._s.z;
      const f = fadeFn(i, n);
      this.t[i * 2] = f; this.t[i * 2 + 1] = f;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aT.needsUpdate = true;
    this.geo.setDrawRange(0, Math.max(0, (n - 1) * 6));
  }
}
export class Trail {
  constructor(fx, { max = 24, life = 0.22, width = 0.2, color = C.cyan, core = C.white, coreW = 30, alpha = 1 } = {}) {
    this.fx = fx; this.life = life; this.width = width; this.max = max;
    this.ribbon = new Ribbon(max, { color, core, coreW, alpha });
    this.pts = []; this.ages = [];
    fx.scene.add(this.ribbon.mesh);
  }
  push(p, dt) {
    for (let i = 0; i < this.ages.length; i++) this.ages[i] += dt;
    while (this.ages.length && this.ages[this.ages.length - 1] > this.life) { this.ages.pop(); this.pts.pop(); }
    if (p) {
      if (this.pts.length && this.pts[0].distanceToSquared(p) < 0.0004) { this.pts[0].copy(p); this.ages[0] = 0; }
      else { this.pts.unshift(p.clone()); this.ages.unshift(0); }
      if (this.pts.length > this.max) { this.pts.pop(); this.ages.pop(); }
    }
    if (this.pts.length < 2) { this.ribbon.geo.setDrawRange(0, 0); return; }
    const L = this.life;
    this.ribbon.build(this.pts, this.fx.camera.position, i => this.width * Math.pow(Math.max(0, 1 - this.ages[i] / L), 0.7), i => Math.max(0, 1 - this.ages[i] / L));
  }
  reset() { this.pts.length = 0; this.ages.length = 0; this.ribbon.geo.setDrawRange(0, 0); }
  dispose() { this.fx.scene.remove(this.ribbon.mesh); this.ribbon.geo.dispose(); this.ribbon.mat.dispose(); }
}

// ------------------------------------------------------------------ beams, rings, domes
const SHELL_VERT = /* glsl */`varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const SHELL_FRAG = /* glsl */`
uniform vec3 uColor; uniform vec3 uCore; uniform float uAlpha; uniform float uTime; uniform float uMode; uniform sampler2D tNoise;
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main(){
  float f = clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);
  float a; vec3 col;
  if (uMode < 0.5) {
    float n = texture2D(tNoise, vec2(vUv.x * 2.0, vUv.y * 3.0 - uTime * 4.0)).r;
    float core = pow(f, 7.0);
    a = (pow(f, 1.6) * (0.35 + n * 0.6) + core * 1.2) * smoothstep(0.0, 0.08, vUv.y);
    col = mix(uColor, uCore, core);
  } else if (uMode < 1.5) {
    float fall = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 2.0);
    float n = texture2D(tNoise, vec2(vUv.x * 6.0, vUv.y * 0.5 - uTime * 0.8)).g;
    a = fall * (0.3 + 0.7 * n) * 0.45;
    col = mix(uColor, uCore, fall * 0.5);
  } else {
    float rim = pow(1.0 - f, 3.0);
    float n = texture2D(tNoise, vUv * vec2(3.0, 2.0) + uTime * 0.2).b;
    a = rim * (0.6 + 0.6 * n) + 0.05;
    col = mix(uColor, uCore, rim);
  }
  a *= uAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(col * a, 0.0);
}`;
function shellMaterial(mode, color, core) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(...color) }, uCore: { value: new THREE.Color(...core) }, uAlpha: { value: 1 }, uTime: U_TIME, uMode: { value: mode }, tNoise: { value: NOISE_TEX } },
    vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide,
  });
}

// ====================================================================================== FX facade
export class FX {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    this.add = new GPUParticles(scene, 9000, false, 0.42);
    this.pm = new GPUParticles(scene, 4000, true);
    this.splats = new SplatPool(scene, 160);
    const stone = new THREE.MeshStandardMaterial({ color: 0x3c3a48, roughness: 0.9, flatShading: true });
    const crystal = new THREE.MeshStandardMaterial({ color: 0x2a1a4a, emissive: 0x7a3cff, emissiveIntensity: 0.9, roughness: 0.3, flatShading: true });
    const chitin = new THREE.MeshStandardMaterial({ color: 0x2a1d38, roughness: 0.5, flatShading: true });
    const ice = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, emissive: 0x2a6aa0, emissiveIntensity: 0.6, roughness: 0.2, flatShading: true });
    this.debrisPools = {
      rock: new DebrisPool(scene, new THREE.DodecahedronGeometry(0.5, 0), stone, 220),
      crystal: new DebrisPool(scene, new THREE.OctahedronGeometry(0.5, 0).scale(0.6, 1.3, 0.6), crystal, 120),
      chitin: new DebrisPool(scene, new THREE.TetrahedronGeometry(0.5, 0), chitin, 160),
      ice: new DebrisPool(scene, new THREE.OctahedronGeometry(0.5, 0).scale(0.5, 1.4, 0.5), ice, 100),
      bit: new DebrisPool(scene, new THREE.BoxGeometry(0.35, 0.12, 1.0), new THREE.MeshStandardMaterial({ color: 0x4a2050, emissive: 0x8a2a78, emissiveIntensity: 0.55, roughness: 0.6 }), 260),
    };
    this.debrisPools.bit.mesh.castShadow = false;
    this.decals = []; this.decalPool = {};
    this.slashes = []; this.slashPool = []; this.slashGeos = {}; this.wavePool = []; this.waveGeos = {};
    this.bolts = []; this.shells = []; this.timed = [];
    this.beamGeo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0);
    this.ringGeo = new THREE.CylinderGeometry(1, 1, 1, 48, 1, true).translate(0, 0.5, 0);
    this.domeGeo = new THREE.SphereGeometry(1, 32, 12, 0, TAU, 0, Math.PI / 2);
    this.world = null; // owner of the light pool, set by World
  }

  // ---------------------------------------------------------------- decals
  decal(kind, x, z, radius, { color = C.white, color2 = null, life = 1, alpha = 1, rot = 0, sx = 1, sz = 1, p = null, y = 0.04, pull = 0.9, follow = null, manual = false, gain = 0.6, persistent = false } = {}) {
    const pool = this.decalPool[kind] || (this.decalPool[kind] = []);
    const d = pool.pop() || new Decal(kind);
    d.active = true; d.age = 0; d.life = life; d.manual = manual; d.follow = follow; d.persistent = persistent;
    d.mesh.position.set(x, y, z);
    d.mesh.rotation.set(0, rot, 0);
    d.mesh.scale.set(radius * sx, 1, radius * sz);
    d.u.uColor.value.setRGB(...color);
    d.u.uColor2.value.setRGB(...(color2 || color));
    d.u.uAlpha.value = alpha; d.u.uAge.value = 0; d.u.uSeed.value = Math.random() * 10; d.u.uPull.value = pull; d.u.uGain.value = gain;
    if (p) d.u.uP.value.set(...p); else d.u.uP.value.set(0.2, 1, 0, 0);
    this.scene.add(d.mesh);
    this.decals.push(d);
    return d;
  }
  releaseDecal(d) {
    if (!d || !d.active) return;
    d.active = false;
    this.scene.remove(d.mesh);
    (this.decalPool[d.kind] || (this.decalPool[d.kind] = [])).push(d);
  }
  telegraph(x, z, r, life, color = [1.4, 0.16, 0.5], color2 = [1.8, 0.7, 1.2], manual = false) {
    return this.decal(DECAL.telegraph, x, z, r, { color, color2, life, manual, pull: 1.1, gain: 0.6 });
  }
  // the hero's own target marker
  reticle(x, z, r, life, color, color2) {
    return this.decal(DECAL.reticle, x, z, r, { color, color2, life, pull: 0.8, gain: 0.45 });
  }

  // ---------------------------------------------------------------- slashes
  slashGeo(arc) {
    const key = arc.toFixed(2);
    return this.slashGeos[key] || (this.slashGeos[key] = slashGeometry(arc, 0.45, 2.6, arc > 4 ? 72 : 40));
  }
  slash(pos, yaw, { arc = 2.6, radius = 2.6, color = C.cyan, core = C.white, dur = 0.1, linger = 0.14, tilt = 0, flip = false, y = 0.9 } = {}) {
    let s = this.slashPool.pop();
    if (!s) {
      const mat = slashMaterial();
      s = { mesh: new THREE.Mesh(undefined, mat), mat };
      s.mesh.frustumCulled = false;
      s.mesh.renderOrder = 16;
    }
    s.mesh.geometry = this.slashGeo(arc);
    s.mat.uniforms.uSym.value = 0;
    s.mat.uniforms.uColor.value.setRGB(...color);
    s.mat.uniforms.uCore.value.setRGB(...core);
    s.mat.uniforms.uSeed.value = Math.random();
    s.t = 0; s.dur = dur; s.linger = linger;
    s.mesh.position.set(pos.x, y, pos.z);
    s.mesh.rotation.set(0, 0, 0);
    s.mesh.rotateY(yaw);
    s.mesh.rotateZ(tilt);
    const k = radius / 2.6;
    s.mesh.scale.set(flip ? -k : k, k, k);
    this.scene.add(s.mesh);
    this.slashes.push(s);
    return s;
  }

  // flying crescent (warrior lash). The caller moves it and drives uFade.
  wave(color, core, { arc = 1.9, radius = 1.8 } = {}) {
    let w = this.wavePool.pop();
    if (!w) {
      const mat = slashMaterial();
      mat.uniforms.uSym.value = 1; mat.uniforms.uHead.value = 1;
      w = { mesh: new THREE.Mesh(undefined, mat), mat };
      w.mesh.frustumCulled = false;
      w.mesh.renderOrder = 16;
    }
    const key = arc.toFixed(2);
    w.mesh.geometry = this.waveGeos[key] || (this.waveGeos[key] = slashGeometry(arc, 1.55, 2.6, 36, 3));
    w.mat.uniforms.uColor.value.setRGB(...color);
    w.mat.uniforms.uCore.value.setRGB(...core);
    w.mat.uniforms.uSeed.value = Math.random();
    w.mat.uniforms.uFade.value = 1;
    w.mesh.scale.setScalar(radius / 2.6);
    this.scene.add(w.mesh);
    return w;
  }
  releaseWave(w) { this.scene.remove(w.mesh); this.wavePool.push(w); }

  // ---------------------------------------------------------------- lightning
  bolt(a, b, { width = 0.22, life = 0.2, color = C.storm, core = [1.4, 1.6, 2.0], branches = 2, segs = 14, jag = 1 } = {}) {
    const r = new Ribbon(segs + 1, { color, core, coreW: 26 });
    this.scene.add(r.mesh);
    const bolt = { r, a: a.clone(), b: b.clone(), width, life, t: 0, segs, regen: 0, jag, children: [] };
    this.bolts.push(bolt);
    for (let i = 0; i < branches; i++) {
      const t0 = rand(0.25, 0.7);
      const start = a.clone().lerp(b, t0);
      const end = start.clone().add(new THREE.Vector3(rand(-2.5, 2.5), -rand(1, 3), rand(-2.5, 2.5)));
      if (end.y < 0.1) end.y = 0.1;
      const cr = new Ribbon(8, { color, core, coreW: 26 });
      this.scene.add(cr.mesh);
      bolt.children.push({ r: cr, a: start, b: end, width: width * 0.5, segs: 7 });
    }
    this._buildBolt(bolt);
    return bolt;
  }
  _jag(a, b, segs, amp) {
    const pts = [], len = a.distanceTo(b);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, p = a.clone().lerp(b, t);
      if (i > 0 && i < segs) { const k = Math.sin(Math.PI * t) * amp * len * 0.07; p.x += rand(-1, 1) * k; p.z += rand(-1, 1) * k; p.y += rand(-0.5, 0.5) * k; }
      pts.push(p);
    }
    return pts;
  }
  _buildBolt(bolt) {
    const cam = this.camera.position;
    const pts = this._jag(bolt.a, bolt.b, bolt.segs, bolt.jag);
    bolt.r.build(pts, cam, (i, n) => bolt.width * (0.6 + 0.4 * Math.sin(Math.PI * i / (n - 1) + 0.3)), () => 1);
    for (const c of bolt.children) {
      const cp = this._jag(c.a, c.b, c.segs, 1.3);
      c.r.build(cp, cam, (i, n) => c.width * (1 - i / n), (i, n) => 1 - i / n);
    }
  }

  // ---------------------------------------------------------------- shells
  beam(x, z, { radius = 0.8, height = 40, life = 0.4, color = C.cyan, core = C.white } = {}) {
    const mat = shellMaterial(0, color, core);
    const m = new THREE.Mesh(this.beamGeo, mat);
    m.position.set(x, 0, z); m.scale.set(radius, height, radius);
    m.frustumCulled = false; m.renderOrder = 17;
    this.scene.add(m);
    this.shells.push({ m, mat, t: 0, life, radius, mode: 0 });
  }
  ring3D(x, z, { radius = 4, height = 1.2, life = 0.4, color = C.white, core = C.white, y = 0 } = {}) {
    const mat = shellMaterial(1, color, core);
    const m = new THREE.Mesh(this.ringGeo, mat);
    m.position.set(x, y, z);
    m.frustumCulled = false; m.renderOrder = 17;
    this.scene.add(m);
    this.shells.push({ m, mat, t: 0, life, radius, height, mode: 1 });
  }
  dome(x, z, { radius = 3, life = 0.35, color = C.white, core = C.white, y = 0 } = {}) {
    const mat = shellMaterial(2, color, core);
    const m = new THREE.Mesh(this.domeGeo, mat);
    m.position.set(x, y, z);
    m.frustumCulled = false; m.renderOrder = 17;
    this.scene.add(m);
    this.shells.push({ m, mat, t: 0, life, radius, mode: 2 });
  }

  after(delay, fn) { this.timed.push({ t: delay, fn }); }
  light(x, y, z, color, intensity, dist = 9, life = 0.25) { if (this.world) this.world.pulse(x, y, z, color, intensity, dist, life); }

  // ================================================================ presets
  glow(p, size, color, life = 0.2, alpha = 1, y = null) {
    this.add.emit(p.x, y ?? p.y, p.z, 0, 0, 0, life, size, size * 1.3, [...color, alpha], null, SHAPE.glow, CURVE.punch);
  }
  flare(p, size, color, life = 0.16, alpha = 1) {
    this.add.emit(p.x, p.y, p.z, 0, 0, 0, life, size, size * 0.4, [...color, alpha], null, SHAPE.star, CURVE.punch);
  }
  spark(p, n, color, { speed = 9, up = 3, spread = 1, dir = null, size = 0.055, life = 0.4, grav = 16, stretch = 0.04, drag = 2 } = {}) {
    for (let i = 0; i < n; i++) {
      let vx, vy, vz;
      if (dir) { vx = dir.x + rand(-spread, spread); vz = dir.z + rand(-spread, spread); vy = rand(0, 0.7); }
      else { const a = rand(0, TAU), e = rand(-0.2, 1.1); vx = Math.cos(a) * Math.cos(e); vz = Math.sin(a) * Math.cos(e); vy = Math.sin(e); }
      const L = Math.hypot(vx, vy, vz) || 1, s = speed * rand(0.35, 1.05);
      this.add.emit(p.x, p.y, p.z, vx / L * s, vy / L * s + up * rand(0.2, 1), vz / L * s, life * rand(0.5, 1.2), size, size * 0.5, [...color, 1], null, SHAPE.spark, CURVE.out, drag, grav, stretch, 0, 1);
    }
  }
  embers(p, n, color = C.ember, spread = 0.4, rise = 1.6) {
    for (let i = 0; i < n; i++) {
      this.add.emit(p.x + rand(-spread, spread), p.y + rand(0, 0.3), p.z + rand(-spread, spread), rand(-0.4, 0.4), rand(0.5, 1.4) * rise, rand(-0.4, 0.4),
        rand(0.8, 2.0), rand(0.03, 0.065), 0.01, [...color, 1], [color[0] * 0.5, color[1] * 0.25, color[2] * 0.2, 1], SHAPE.glow, CURVE.inout, 0.6, -0.25);
    }
  }
  burst(p, n, color, { speed = 3, life = 0.6, size = 0.12, up = 0.5 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), e = rand(-1, 1.2), s = speed * rand(0.4, 1);
      this.add.emit(p.x, p.y, p.z, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s + up, Math.sin(a) * Math.cos(e) * s, life * rand(0.5, 1.1), size * rand(0.6, 1.2), size * 0.3, [...color, 1], null, SHAPE.glow, CURVE.out, 2.5, 0);
    }
  }
  // fire that cools into fire-lit smoke (premultiplied)
  fire(p, n, { size = 0.9, spread = 0.3, rise = 2.6, life = 0.9, hot = [1.6, 0.65, 0.15], smoke = [0.03, 0.026, 0.03], heat = 0.18, opacity = 0.7 } = {}) {
    for (let i = 0; i < n; i++) {
      this.pm.emit(p.x + rand(-spread, spread), p.y + rand(-0.05, 0.2), p.z + rand(-spread, spread),
        rand(-0.4, 0.4), rise * rand(0.6, 1.2), rand(-0.4, 0.4), life * rand(0.7, 1.15),
        size * rand(0.55, 0.9), size * rand(1.3, 1.9), [hot[0], hot[1], hot[2], heat], [smoke[0], smoke[1], smoke[2], opacity],
        SHAPE.puff, CURVE.punch, 1.2, -0.6, 0, rand(-1.5, 1.5), 0, 0.45);
    }
  }
  smoke(p, n, { size = 1.2, spread = 0.4, rise = 1.0, life = 1.6, color = C.smoke, opacity = 0.55, outward = 0 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      this.pm.emit(p.x + Math.cos(a) * rand(0, spread), p.y + rand(0, 0.3), p.z + Math.sin(a) * rand(0, spread),
        Math.cos(a) * outward * rand(0.5, 1), rise * rand(0.5, 1.1), Math.sin(a) * outward * rand(0.5, 1), life * rand(0.7, 1.2),
        size * rand(0.5, 0.8), size * rand(1.3, 1.9), [color[0], color[1], color[2], opacity], null, SHAPE.puff, CURVE.inout, 1.4, -0.15, 0, rand(-0.6, 0.6));
    }
  }
  dust(p, n, radius, { size = 0.8, speed = 5, color = C.dust, opacity = 0.32, life = 0.8 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-0.2, 0.2), s = speed * rand(0.6, 1.1);
      this.pm.emit(p.x + Math.cos(a) * radius * 0.3, 0.22, p.z + Math.sin(a) * radius * 0.3, Math.cos(a) * s, rand(0.3, 1.1), Math.sin(a) * s,
        life * rand(0.7, 1.2), size * rand(0.6, 1), size * rand(1.6, 2.3), [color[0], color[1], color[2], opacity], null, SHAPE.puff, CURVE.out, 4.5, -0.2, 0, rand(-1, 1));
    }
  }
  implode(p, n, color, radius = 3.5, life = 0.32) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), r = radius * rand(0.6, 1);
      const sx = p.x + Math.cos(a) * r, sz = p.z + Math.sin(a) * r, sy = p.y + rand(-0.5, 1);
      const k = 1 / life;
      this.add.emit(sx, sy, sz, (p.x - sx) * k, (p.y - sy) * k, (p.z - sz) * k, life, 0.06, 0.02, [...color, 1], null, SHAPE.spark, CURVE.inout, 0, 0, 0.05);
    }
  }
  motes(p, n, color, { radius = 1, rise = 1.4, life = 1.1, size = 0.06 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), r = rand(0, radius);
      this.add.emit(p.x + Math.cos(a) * r, p.y + rand(0, 0.5), p.z + Math.sin(a) * r, rand(-0.25, 0.25), rise * rand(0.5, 1.3), rand(-0.25, 0.25),
        life * rand(0.6, 1.2), size * rand(0.7, 1.3), size * 0.3, [...color, 1], null, SHAPE.glow, CURVE.inout, 0.6, -0.2);
    }
  }
  shards(p, n, color, { speed = 7, up = 6, size = 0.12, life = 0.7 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), s = speed * rand(0.4, 1);
      this.add.emit(p.x, p.y, p.z, Math.cos(a) * s, up * rand(0.4, 1.1), Math.sin(a) * s, life * rand(0.6, 1.1), size, size * 0.6, [...color, 1], null, SHAPE.shard, CURVE.out, 1.5, 18, 0, rand(-14, 14), 1);
    }
  }
  debris(kind, p, n, { speed = 5, up = 6, scale = 0.25, life = 4 } = {}) {
    const pool = this.debrisPools[kind];
    if (!pool) return;
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), s = speed * rand(0.3, 1);
      pool.spawn(p.x + rand(-0.2, 0.2), (p.y || 0) + rand(0.2, 0.6), p.z + rand(-0.2, 0.2), Math.cos(a) * s, up * rand(0.5, 1.2), Math.sin(a) * s, scale * rand(0.5, 1.3), life * rand(0.7, 1.3));
    }
  }
  scorch(x, z, size, life = 12, rgba = [0.012, 0.01, 0.012, 0.75]) { this.splats.add(x, z, size, rgba, life); }
  splat(x, z, size, rgba, life = 8) { this.splats.add(x, z, size, rgba, life); }
  shock(p, radius, color, { life = 0.35, thick = 0.12, color2 = null, wall = false, wallH = 1 } = {}) {
    this.decal(DECAL.ring, p.x, p.z, radius, { color, color2: color2 || color, life, p: [thick, 0, 0, 0], gain: 0.55 });
    if (wall) this.ring3D(p.x, p.z, { radius, height: wallH, life: life * 0.9, color: color2 || color, core: color });
  }
  lava(x, z, r, life = 5, color = [1.6, 0.5, 0.1], color2 = [0.35, 0.05, 0.01]) {
    return this.decal(DECAL.lava, x, z, r, { color, color2, life, pull: 0.5, gain: 0.7 });
  }

  // ================================================================ update
  update(dt) {
    this.add.flush(); this.pm.flush();
    for (const k in this.debrisPools) this.debrisPools[k].update(dt);
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      if (!d.active) { this.decals.splice(i, 1); continue; }
      if (d.follow) { d.mesh.position.x = d.follow.x; d.mesh.position.z = d.follow.z; }
      if (d.manual) continue;
      d.age += dt;
      d.u.uAge.value = Math.min(1, d.age / d.life);
      if (d.age >= d.life) { this.releaseDecal(d); this.decals.splice(i, 1); }
    }
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i];
      s.t += dt;
      s.mat.uniforms.uHead.value = Math.min(1.25, s.t / s.dur);
      s.mat.uniforms.uFade.value = s.t < s.dur ? 1 : Math.max(0, 1 - (s.t - s.dur) / s.linger);
      if (s.t > s.dur + s.linger) { this.scene.remove(s.mesh); this.slashes.splice(i, 1); this.slashPool.push(s); }
    }
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.t += dt; b.regen -= dt;
      if (b.regen <= 0) { this._buildBolt(b); b.regen = 0.04; }
      const k = Math.max(0, 1 - b.t / b.life);
      const fl = (0.65 + 0.35 * Math.sin(b.t * 80)) * k;
      b.r.mat.uniforms.uAlpha.value = fl;
      for (const c of b.children) c.r.mat.uniforms.uAlpha.value = fl * 0.7;
      if (b.t >= b.life) {
        this.scene.remove(b.r.mesh); b.r.geo.dispose(); b.r.mat.dispose();
        for (const c of b.children) { this.scene.remove(c.r.mesh); c.r.geo.dispose(); c.r.mat.dispose(); }
        this.bolts.splice(i, 1);
      }
    }
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.t += dt;
      const k = Math.min(1, s.t / s.life);
      if (s.mode === 0) {
        const w = k < 0.15 ? lerp(0.3, 1.4, k / 0.15) : lerp(1.4, 0, (k - 0.15) / 0.85);
        s.m.scale.x = s.m.scale.z = s.radius * Math.max(0.01, w);
        s.mat.uniforms.uAlpha.value = clamp(1.3 - k, 0, 1);
      } else if (s.mode === 1) {
        const e = 1 - Math.pow(1 - k, 2.6), R = Math.max(0.05, s.radius * e);
        s.m.scale.set(R, s.height * (1 - k * 0.7), R);
        s.mat.uniforms.uAlpha.value = Math.pow(1 - k, 1.5);
      } else {
        const e = 1 - Math.pow(1 - k, 3), R = Math.max(0.05, s.radius * e);
        s.m.scale.set(R, R * 0.75, R);
        s.mat.uniforms.uAlpha.value = Math.pow(1 - k, 1.8);
      }
      if (s.t >= s.life) { this.scene.remove(s.m); s.mat.dispose(); this.shells.splice(i, 1); }
    }
    for (let i = this.timed.length - 1; i >= 0; i--) {
      const t = this.timed[i];
      t.t -= dt;
      if (t.t <= 0) { this.timed.splice(i, 1); t.fn(); }
    }
  }

  clearTransient() {
    this.add.clear(); this.pm.clear(); this.splats.clear();
    for (const k in this.debrisPools) this.debrisPools[k].clear();
    for (const d of this.decals) if (d.active && !d.persistent) { d.active = false; this.scene.remove(d.mesh); (this.decalPool[d.kind] ||= []).push(d); }
    this.decals = this.decals.filter(d => d.active);
    for (const s of this.slashes) this.scene.remove(s.mesh);
    this.slashPool.push(...this.slashes); this.slashes.length = 0;
    for (const s of this.shells) { this.scene.remove(s.m); s.mat.dispose(); }
    this.shells.length = 0;
    for (const b of this.bolts) { this.scene.remove(b.r.mesh); for (const c of b.children) this.scene.remove(c.r.mesh); }
    this.bolts.length = 0;
    this.timed.length = 0;
  }
}
