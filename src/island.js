import * as THREE from 'three';
import { makeMaterial, styleShared } from './materials.js';
import { cloneRoot } from './assets.js';
import { Polygon, mulberry32, lerp, clamp, smooth, fbm2, vnoise, TAU } from './util.js';
import { GLSL_NOISE } from './vfx.js';
import { U_TIME } from './materials.js';

// =====================================================================================
//  Procedural floating islands (a port of the Blender generator in blender/build_assets.py)
//  Every island in a run is built here: outline shape, mossy top, rock cliff and underside,
//  hanging roots and crystals, edge dressing, obstacles with colliders, braziers and the
//  places where the hero lands and the portal opens.
// =====================================================================================

const lin = hex => new THREE.Color(hex);
const mixC = (a, b, t) => a.clone().lerp(b, clamp(t, 0, 1));

// prop radius cache (measured from the model's footprint)
const RADII = {};
function propRadius(assets, name) {
  if (RADII[name] == null) {
    const o = cloneRoot(assets, name);
    o.updateMatrixWorld(true);
    const s = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
    RADII[name] = 0.42 * Math.max(s.x, s.z);
  }
  return RADII[name];
}

// ------------------------------------------------------------------ outline shapes
export const SHAPES = ['oval', 'bean', 'peanut', 'kite', 'teardrop', 'clover', 'quad', 'hourglass', 'hex', 'blob'];
function shapeFn(rng, preset) {
  const p = [rng() * TAU, rng() * TAU, rng() * TAU, rng() * 100];
  const side = rng() < 0.5 ? 0 : Math.PI;
  const noise = preset === 'blob' ? 0.2 : 0.08;
  return th => {
    let r = 1 + 0.07 * Math.sin(2 * th + p[0]) + 0.05 * Math.sin(3 * th + p[1]) + 0.03 * Math.sin(5 * th + p[2]);
    r += noise * (vnoise(Math.cos(th) * 1.7 + p[3], Math.sin(th) * 1.7) - 0.5);
    if (preset === 'bean') {
      let d = Math.atan2(Math.sin(th - side), Math.cos(th - side));
      r *= 1 - 0.2 * Math.exp(-(d * d) / 0.3);
    } else if (preset === 'peanut') {
      r *= 1 - 0.17 * Math.pow(Math.abs(Math.cos(th)), 3);
    } else if (preset === 'kite') {
      r *= 1 + 0.09 * Math.cos(4 * th + Math.PI / 4) * 0.8;
    } else if (preset === 'teardrop') {
      r *= 1 + 0.12 * Math.sin(th);
    } else if (preset === 'clover') {
      // three broad lobes
      r *= 1 + 0.15 * Math.cos(3 * th + p[0] * 0.3 + Math.PI / 2);
    } else if (preset === 'quad') {
      // a rounded square with soft corners
      r *= 1 + 0.11 * Math.cos(4 * th);
    } else if (preset === 'hourglass') {
      // a narrow waist across the middle: two halves joined by a neck
      r *= 1 - 0.3 * Math.pow(Math.abs(Math.cos(th)), 4);
    } else if (preset === 'hex') {
      // a flat-sided plateau
      const k = ((th + p[0] * 0.2) % (Math.PI / 3) + Math.PI / 3) % (Math.PI / 3) - Math.PI / 6;
      r *= lerp(1, Math.cos(Math.PI / 6) / Math.cos(k) * 1.06, 0.7);
    }
    return r;
  };
}

// obstacle layouts, in island-normalised coords: u = x / rx, v = z / rz (v = -1 is the far, north end).
// Obstacle entries: { u, v, t: category }. Terrain: pools { pool: radius in m } and rivers
// { river: v, fords: [u...] } that block walking (shots fly over them).
const LAYOUTS = {
  pillars: [{ u: -0.44, v: -0.2, t: 'tall' }, { u: 0.44, v: -0.2, t: 'tall' }, { u: -0.3, v: 0.3, t: 'rock' }, { u: 0.32, v: 0.3, t: 'rock' }],
  center: [{ u: 0, v: -0.1, t: 'cluster' }, { u: -0.56, v: 0.3, t: 'small' }, { u: 0.55, v: -0.45, t: 'small' }],
  wall: [{ u: -0.58, v: -0.22, t: 'crystal', g: 0.2 }, { u: -0.32, v: -0.2, t: 'crystal', g: 0.2 }, { u: -0.06, v: -0.24, t: 'crystal', g: 0.2 }, { u: 0.45, v: 0.28, t: 'rock' }],
  ruins: [{ u: -0.36, v: -0.3, t: 'block' }, { u: 0.4, v: -0.02, t: 'short' }, { u: -0.12, v: 0.34, t: 'rock' }, { u: 0.5, v: 0.42, t: 'small' }],
  grove: [{ u: 0.4, v: -0.34, t: 'shroom' }, { u: -0.46, v: 0.04, t: 'rock' }, { u: 0.12, v: 0.26, t: 'small' }, { u: -0.4, v: -0.5, t: 'shroom' }],
  diamond: [{ u: 0, v: -0.42, t: 'tall' }, { u: -0.46, v: 0, t: 'rock' }, { u: 0.46, v: 0, t: 'rock' }, { u: 0, v: 0.34, t: 'small' }],
  lanes: [{ u: -0.3, v: -0.45, t: 'short' }, { u: 0.3, v: -0.15, t: 'short' }, { u: -0.3, v: 0.15, t: 'short' }, { u: 0.3, v: 0.42, t: 'small' }],
  scatter: null,
  // a pond in the middle, rocks on its banks
  pond: [{ u: 0, v: -0.08, pool: 3.4 }, { u: -0.55, v: 0.32, t: 'rock' }, { u: 0.55, v: -0.5, t: 'small' }],
  // two pools with a path between them
  twinPools: [{ u: -0.42, v: -0.12, pool: 2.6 }, { u: 0.44, v: 0.12, pool: 2.4 }, { u: 0, v: -0.5, t: 'tall' }, { u: 0.02, v: 0.42, t: 'small' }],
  // a river across the island with two fords
  river: [{ river: -0.05, fords: [-0.3, 0.32] }, { u: -0.4, v: -0.48, t: 'rock' }, { u: 0.42, v: 0.38, t: 'rock' }],
  // two rivers make three bands
  rivers: [{ river: -0.34, fords: [0.12] }, { river: 0.3, fords: [-0.32, 0.36] }, { u: 0.55, v: 0, t: 'small' }],
  // a line of stones across with a gap in the middle
  gate: [{ u: -0.66, v: -0.12, t: 'block', g: 0.1 }, { u: -0.4, v: -0.12, t: 'short', g: 0.1 }, { u: 0.4, v: -0.12, t: 'short', g: 0.1 }, { u: 0.66, v: -0.12, t: 'block', g: 0.1 }, { u: 0, v: 0.38, t: 'rock' }],
  // a ring of pillars around the middle
  ring: [{ u: 0, v: -0.42, t: 'short' }, { u: 0.5, v: -0.16, t: 'short' }, { u: 0.42, v: 0.28, t: 'short' }, { u: -0.42, v: 0.28, t: 'short' }, { u: -0.5, v: -0.16, t: 'short' }],
  // two walls down the island making a corridor
  corridor: [{ u: -0.38, v: -0.42, t: 'block', g: 0.1 }, { u: -0.38, v: -0.22, t: 'short', g: 0.1 }, { u: -0.38, v: 0.0, t: 'block', g: 0.1 }, { u: 0.38, v: -0.3, t: 'block', g: 0.1 }, { u: 0.38, v: -0.08, t: 'short', g: 0.1 }, { u: 0.38, v: 0.14, t: 'block', g: 0.1 }, { u: 0, v: 0.45, t: 'small' }],
  // little pools dotted about
  puddles: [{ u: -0.45, v: -0.4, pool: 1.7 }, { u: 0.42, v: -0.18, pool: 1.9 }, { u: -0.3, v: 0.28, pool: 1.6 }, { u: 0.35, v: 0.42, t: 'rock' }],
  // the world map's diorama: an open plaza for the monsters, a pool and rocks behind them
  showcase: [{ u: 0.08, v: -0.6, pool: 2.4 }, { u: -0.64, v: -0.38, t: 'short' }, { u: 0.68, v: -0.22, t: 'rock' }, { u: -0.62, v: 0.5, t: 'small' }],
  arena: [{ u: -0.62, v: -0.42, t: 'short' }, { u: 0.62, v: -0.42, t: 'short' }, { u: -0.62, v: 0.4, t: 'short' }, { u: 0.62, v: 0.4, t: 'short' }],
  // boss arena with pools in two corners
  arenaPools: [{ u: -0.6, v: -0.45, pool: 2.0 }, { u: 0.6, v: 0.42, pool: 2.0 }, { u: 0.62, v: -0.42, t: 'short' }, { u: -0.62, v: 0.4, t: 'short' }],
};
export const NORMAL_LAYOUTS = ['pillars', 'center', 'wall', 'ruins', 'grove', 'diamond', 'lanes', 'scatter', 'pond', 'twinPools', 'river', 'rivers', 'gate', 'ring', 'corridor', 'puddles'];

// ------------------------------------------------------------------ pools and rivers
// Pools are polygons on top of the island: walking stops at their banks, shots fly over.
const POOL_VERT = `
attribute float aEdge;
varying vec3 vW; varying float vEdge;
void main() { vEdge = aEdge; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const POOL_FRAG = `
uniform float uTime, uKind;
uniform vec3 uDeep, uSurf, uGlow;
varying vec3 vW; varying float vEdge;
${GLSL_NOISE}
void main() {
  vec2 p = vW.xz;
  float e = clamp(vEdge / 1.1, 0.0, 1.0);
  vec3 V = normalize(cameraPosition - vW);
  float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.0);
  vec3 col;
  if (uKind < 0.5) {
    // still water: lighter shallows, dark depths, slow ripples, glints, a thin wet line at the bank
    float n = fbm(p * 0.55 + vec2(uTime * 0.06, -uTime * 0.045));
    float n2 = fbm(p * 1.6 + vec2(-uTime * 0.1, uTime * 0.08) + n * 0.6);
    col = mix(uSurf, uDeep, smoothstep(0.0, 0.85, e));
    col *= 0.85 + 0.3 * n;
    float glint = smoothstep(0.6, 0.7, n2) * (0.5 + 0.5 * sin(uTime * 2.6 + n * 18.0));
    col += uGlow * glint * 0.12 * (0.3 + 0.7 * e);
    // the nebula's glow lying on the surface
    col += uGlow * 0.035 * (0.6 + 0.4 * fbm(p * 0.18 + vec2(uTime * 0.02, 0.0)));
    col += uGlow * pow(1.0 - abs(n2 * 2.0 - 1.0), 14.0) * 0.05 * (1.0 - e);
    float wet = smoothstep(0.16, 0.0, vEdge);
    col = mix(col, uGlow * 0.18 + uSurf, wet * 0.7);
    col += uGlow * 0.06 * fres;
  } else if (uKind < 1.5) {
    // glowing crystal liquid: dark violet with bright facet veins
    vec2 q = p * 0.55 + vec2(uTime * 0.02, -uTime * 0.015);
    float v = voronoiEdge(q * 1.3);
    float vein = smoothstep(0.05, 0.0, v);
    float n = fbm(q * 0.8);
    col = mix(uDeep, uSurf, n * 0.5);
    col += uGlow * vein * (0.45 + 0.35 * sin(uTime * 1.7 + n * 9.0)) * (0.25 + 0.6 * e);
    col = mix(uSurf * 1.6, col, smoothstep(0.0, 0.3, vEdge));
    col += uGlow * 0.05 * fres;
  } else {
    // lava: a dark cooling crust split by glowing cracks, molten where the crust breaks up,
    // and a hot seam along the bank
    vec2 q = p * 0.3 + vec2(uTime * 0.025, uTime * 0.018);
    float n = fbm(q);
    float v = voronoiEdge(q * 2.0 + n * 0.8);
    float seam = 1.0 - smoothstep(0.0, 0.075, v);
    float pulse = 0.8 + 0.2 * sin(uTime * 1.3 + n * 7.0);
    vec3 hot = mix(uSurf, uGlow, smoothstep(0.35, 0.8, n)) * pulse;
    vec3 crust = uDeep * (0.7 + 0.8 * n) + uSurf * 0.045;
    float melt = smoothstep(0.6, 0.82, n) * smoothstep(0.3, 0.9, e);
    col = mix(crust, hot, clamp(seam * 0.85 + melt, 0.0, 1.0));
    col = mix(col, hot * 0.75, smoothstep(0.2, 0.0, vEdge) * 0.65);
  }
  gl_FragColor = vec4(col, 1.0);
}`;
const POOL_KIND = { water: 0, crystal: 1, lava: 2 };
function poolMaterial(B) {
  const P = B.pool || { kind: 'water', deep: [0.006, 0.03, 0.04], surf: [0.03, 0.12, 0.12], glow: [0.3, 0.9, 0.85] };
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: U_TIME, uKind: { value: POOL_KIND[P.kind] ?? 0 },
      uDeep: { value: new THREE.Color(...P.deep) }, uSurf: { value: new THREE.Color(...P.surf) }, uGlow: { value: new THREE.Color(...P.glow) },
    },
    vertexShader: POOL_VERT, fragmentShader: POOL_FRAG,
  });
}

/**
 * spec: { seed, biome, kind: 'normal' | 'elite' | 'boss', rx, rz, preset, layout }
 */
export function buildIsland(G, spec) {
  const assets = G.assets, B = spec.biome;
  const rng = mulberry32(spec.seed);
  const rx = spec.rx, rz = spec.rz;
  const R = shapeFn(rng, spec.preset);
  const group = new THREE.Group();
  group.name = 'Island';
  const geos = [], mats = [];
  const N = 112;
  const ths = Array.from({ length: N }, (_, j) => (j / N) * TAU);
  const Rs = ths.map(R);

  // ---------------------------------------------------------------- top surface
  const [gDark, gMid, gRim, gLip] = B.top.map(lin);
  const seedF = (spec.seed % 997) * 0.37;
  const rings = [0.06, 0.14, 0.23, 0.32, 0.41, 0.5, 0.59, 0.68, 0.76, 0.84, 0.9, 0.93, 0.96, 0.985, 1.0];
  const lip = 0.32;
  const pos = [0, 0, 0], col = [], idx = [];
  const topCol = (x, z, t) => {
    const n = fbm2(x * 0.11 + seedF, z * 0.11 - seedF, 3);
    const d = fbm2(x * 0.32 + 7 + seedF, z * 0.32 - 3, 2);
    let c = mixC(gDark, gMid, (n - 0.28) * 2.2);
    c = mixC(c, gDark, smooth(0.62, 0.8, d) * 0.45);
    c = mixC(c, gRim, smooth(0.86, 0.95, t));
    c = mixC(c, gLip, smooth(0.965, 1.0, t));
    return c;
  };
  let c0 = topCol(0, 0, 0); col.push(c0.r, c0.g, c0.b);
  const ringIdx = [];
  for (const t of rings) {
    const y = t <= 0.9 ? 0 : -lip * ((t - 0.9) / 0.1) ** 2;
    const ring = [];
    for (let j = 0; j < N; j++) {
      const x = rx * Rs[j] * t * Math.cos(ths[j]), z = rz * Rs[j] * t * Math.sin(ths[j]);
      ring.push(pos.length / 3);
      pos.push(x, y, z);
      const c = topCol(x, z, t);
      col.push(c.r, c.g, c.b);
    }
    ringIdx.push(ring);
  }
  for (let j = 0; j < N; j++) idx.push(0, ringIdx[0][(j + 1) % N], ringIdx[0][j]);
  for (let k = 0; k < ringIdx.length - 1; k++) {
    const A = ringIdx[k], Bq = ringIdx[k + 1];
    for (let j = 0; j < N; j++) {
      const j1 = (j + 1) % N;
      idx.push(A[j], A[j1], Bq[j1], A[j], Bq[j1], Bq[j]);
    }
  }
  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  topGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  topGeo.setIndex(idx);
  topGeo.computeVertexNormals();
  const topMat = makeMaterial('ground');
  const top = new THREE.Mesh(topGeo, topMat);
  top.receiveShadow = true;
  group.add(top);
  geos.push(topGeo); mats.push(topMat);

  // ---------------------------------------------------------------- cliff + underside (flat-shaded rock)
  const C = B.cliff;
  const cA = lin(C.a), cB = lin(C.b), cMoss = lin(C.moss), cDeep = lin(C.deep), cVein = lin(C.vein), cLip = lin(C.lip);
  const cliffH = spec.kind === 'boss' ? 4.2 : 3.8, underH = 10 + rz * 0.35, U = 11;
  const baseProf = [[1.0, -0.32, 0], [1.012, -0.7, 0.6], [1.004, -1.25, 1], [0.982, -1.55, 1], [0.988, -2.2, 1],
    [0.962, -2.55, 1], [0.968, -3.2, 1], [0.938, -3.6, 1], [0.935, -4.3, 1], [0.885, -4.9, 0.8]];
  const prof = baseProf.map(([s, z, a]) => [s, -lip - (cliffH - lip) * ((-z - 0.32) / (4.9 - 0.32)), a]);
  for (let i = 1; i <= U; i++) { const u = i / U; prof.push([0.885 * (1 - u) ** 1.25, -cliffH - underH * u ** 0.85, 2 + u]); }
  const rp = [], rc = [], ri = [], rrings = [];
  for (let k = 0; k < prof.length; k++) {
    const [s, y, kind] = prof[k];
    const u = kind >= 2 ? kind - 2 : 0;
    const ox = 0.12 * rx * u, oz = 0.08 * rz * u;
    const ring = [];
    for (let j = 0; j < N; j++) {
      const ct = Math.cos(ths[j]), st = Math.sin(ths[j]);
      const jf = kind < 2 ? 1 + 0.035 * kind * (fbm2(ct * 5 + seedF, st * 5 + k * 0.9, 2) - 0.5) * 4
                          : 1 + 0.18 * (fbm2(ct * 2.2 + seedF, st * 2.2 + u * 3, 3) - 0.5) * 3.2;
      const x = ox + rx * Rs[j] * s * jf * ct, z = oz + rz * Rs[j] * s * jf * st;
      ring.push(rp.length / 3);
      rp.push(x, y, z);
      const n = vnoise(ct * 4 + seedF, st * 4 + y * 0.35);
      let c;
      if (kind < 2) {
        c = (k % 2 === 0 ? cA : cB).clone();
        if (k <= 1) c = mixC(c, cLip, 0.7);
        c = mixC(c, cMoss, smooth(0.45, 0.8, n) * (k < 4 ? 0.8 : 0.25));
        c.multiplyScalar(0.88 + 0.22 * n);
      } else {
        c = mixC(cB, cDeep, smooth(0, 0.7, u));
        const v = fbm2(ct * 3 + seedF, st * 3 + y * 0.25, 3);
        c = mixC(c, cVein, smooth(0.62, 0.72, v) * 0.6);
        c.multiplyScalar(0.85 + 0.25 * n);
      }
      rc.push(c.r, c.g, c.b);
    }
    rrings.push(ring);
  }
  for (let k = 0; k < rrings.length - 1; k++) {
    const A = rrings[k], Bq = rrings[k + 1];
    for (let j = 0; j < N; j++) { const j1 = (j + 1) % N; ri.push(Bq[j], Bq[j1], A[j1], Bq[j], A[j1], A[j]); }
  }
  const tip = rp.length / 3;
  rp.push(0.12 * rx, -cliffH - underH - 1.4, 0.08 * rz); rc.push(cDeep.r, cDeep.g, cDeep.b);
  const last = rrings[rrings.length - 1];
  for (let j = 0; j < N; j++) ri.push(tip, last[j], last[(j + 1) % N]);
  const rockGeo = new THREE.BufferGeometry();
  rockGeo.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  rockGeo.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3));
  rockGeo.setIndex(ri);
  rockGeo.computeVertexNormals();
  const rockMat = makeMaterial('stone');
  rockMat.flatShading = true;
  const rock = new THREE.Mesh(rockGeo, rockMat);
  rock.receiveShadow = true;
  group.add(rock);
  geos.push(rockGeo); mats.push(rockMat);

  // ---------------------------------------------------------------- hanging roots
  const rootGeos = [];
  const cTop = new THREE.Color(0x2b2232), cBot = lin(C.vein).multiplyScalar(0.8);
  for (let i = 0; i < 12; i++) {
    const th = rng() * TAU, r = R(th) * 0.86;
    const y0 = -cliffH * lerp(0.55, 1.0, rng());
    const L = lerp(2.5, 7.0, rng());
    const pts = [];
    for (let k = 0; k < 7; k++) {
      const t = k / 6;
      pts.push(new THREE.Vector3(
        rx * r * Math.cos(th) + Math.cos(th) * 0.4 * t + Math.sin(t * 3 + i) * 0.35 * t,
        y0 - L * t,
        rz * r * Math.sin(th) + Math.sin(th) * 0.4 * t + Math.cos(t * 2.3 + i) * 0.35 * t));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const g = new THREE.TubeGeometry(curve, 10, 0.11, 5, false);
    // taper + gradient
    const pa = g.attributes.position, cols = new Float32Array(pa.count * 3);
    const segs = 11, radial = 6;
    for (let s = 0; s < segs; s++) {
      const t = s / (segs - 1);
      const cc = cTop.clone().lerp(cBot, t * t);
      const center = curve.getPointAt(t);
      for (let q = 0; q < radial; q++) {
        const vi = s * radial + q;
        if (vi >= pa.count) continue;
        const k = 1 - 0.8 * t;
        pa.setXYZ(vi, center.x + (pa.getX(vi) - center.x) * k, center.y + (pa.getY(vi) - center.y) * k, center.z + (pa.getZ(vi) - center.z) * k);
        cols.set([cc.r, cc.g, cc.b], vi * 3);
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.computeVertexNormals();
    rootGeos.push(g);
  }
  if (rootGeos.length) {
    const rootMat = makeMaterial('plant');
    for (const g of rootGeos) { const m = new THREE.Mesh(g, rootMat); group.add(m); geos.push(g); }
    mats.push(rootMat);
  }

  // ---------------------------------------------------------------- props helper
  const place = (name, x, z, { s = 1, rot = null, y = 0, cast = true, parent = group } = {}) => {
    const o = cloneRoot(assets, name);
    styleShared(o, { cast, receive: true });
    o.position.set(x, y, z);
    o.rotation.y = rot ?? rng() * TAU;
    o.scale.setScalar(s);
    parent.add(o);
    return o;
  };

  // outcrops on the cliff and crystals growing out of the underside
  for (let i = 0; i < 7; i++) {
    const th = rng() * TAU, r = R(th) * lerp(0.97, 1.01, rng());
    const y = -lerp(0.9, cliffH * 0.85, rng());
    const rocks = B.rocks || ['Rock_A', 'Rock_B', 'Rock_C', 'Rock_D'];
    const o = place(rocks[i % rocks.length], rx * r * Math.cos(th), rz * r * Math.sin(th), { s: lerp(1.1, 2.0, rng()), y, cast: false });
    o.rotation.x = (rng() - 0.5) * 0.8;
  }
  for (let i = 0; i < 6; i++) {
    const th = rng() * TAU, u = lerp(0.08, 0.5, rng());
    const s = 0.885 * (1 - u) ** 1.25 * 0.97, r = R(th);
    const y = -cliffH - underH * u ** 0.85;
    const o = place(B.crystals[i % B.crystals.length], 0.12 * rx * u + rx * r * s * Math.cos(th), 0.08 * rz * u + rz * r * s * Math.sin(th), { s: lerp(1.6, 3.0, rng()), y, cast: false });
    const dir = new THREE.Vector3(Math.cos(th) * 0.7, -1, Math.sin(th) * 0.7).normalize();
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  }

  // ---------------------------------------------------------------- outline + key points
  const outline = [];
  for (let i = 0; i < 96; i++) { const th = (i / 96) * TAU, r = R(th) * 0.915; outline.push([rx * r * Math.cos(th), rz * r * Math.sin(th)]); }
  const poly = new Polygon(outline);
  const start = { x: 0, z: poly.maxZ - 3.0 };
  const portal = { x: 0, z: poly.minZ + 2.9 };
  const colliders = [];
  const occluders = [];
  const used = [{ x: start.x, z: start.z, r: 2.6 }, { x: portal.x, z: portal.z, r: 3.0 }];
  const free = (x, z, r, gap = 1.9) => poly.contains(x, z) && poly.nearest(x, z).d > r + 0.9 && used.every(o => Math.hypot(o.x - x, o.z - z) > o.r + r + gap);

  // portal frame: two stones flanking the gate
  for (const sx of [-1, 1]) {
    const x = portal.x + sx * 1.75, z = portal.z - 0.2;
    const ps = B.portalStone || 'Pillar_Short';
    const o = place(ps, x, z, { s: 0.8, rot: sx > 0 ? 0.3 : -0.3 });
    const r = propRadius(assets, ps) * 0.8;
    colliders.push({ x, z, r, tall: true });
  }

  // ---------------------------------------------------------------- braziers by the gate
  const braziers = [];
  const bspots = [{ x: portal.x - 3.3, z: portal.z + 1.3 }, { x: portal.x + 3.3, z: portal.z + 1.3 }, { x: rx * 0.5, z: rz * 0.12 }];
  for (let i = 0; i < Math.min(B.braziers, bspots.length); i++) {
    const b = bspots[i];
    if (!poly.contains(b.x, b.z) || poly.nearest(b.x, b.z).d < 0.9) continue;
    place('Brazier', b.x, b.z, { s: 1.15 });
    used.push({ x: b.x, z: b.z, r: 0.55 });
    colliders.push({ x: b.x, z: b.z, r: 0.48, tall: false });
    braziers.push({ x: b.x, z: b.z });
  }

  // props a world tags as rocks ([name, weight, 'rock']) sit sunk into the ground like the stock rocks
  const hasTag = (list, name, tag) => !!(list || []).find(o => o[0] === name && o[2] && o[2].split(/[ ,|]+/).includes(tag));
  const isRockName = name => name.startsWith('Rock') || hasTag(B.obstacles, name, 'rock') || hasTag(B.obstacles, name, 'small') || hasTag(B.edge, name, 'rock') || hasTag(B.poolEdge, name, 'rock') || hasTag(B.inner, name, 'rock');
  const pickW = list => {
    let sum = 0;
    for (const o of list) sum += o[1];
    let r = rng() * sum;
    for (const [n, w] of list) { r -= w; if (r <= 0) return n; }
    return list[0][0];
  };
  // ---------------------------------------------------------------- pools and rivers
  const pools = [];
  const pMat = poolMaterial(B);
  const bankMat = makeMaterial('ground');
  bankMat.polygonOffset = true; bankMat.polygonOffsetFactor = -1; bankMat.polygonOffsetUnits = -2;
  pMat.polygonOffset = true; pMat.polygonOffsetFactor = -2; pMat.polygonOffsetUnits = -4;
  mats.push(pMat, bankMat);
  const bankC = lin((B.pool && B.pool.bank) || '#1a2622');
  const mesh = (posA, colA, idxA, edgeA, mat) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(posA, 3));
    if (colA) g.setAttribute('color', new THREE.Float32BufferAttribute(colA, 3));
    if (edgeA) g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edgeA, 1));
    g.setIndex(idxA);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = !edgeA;
    group.add(m);
    geos.push(g);
    return m;
  };
  // a soft muddy band just outside a bank, fading into the island's own ground colour
  const bank = (pts, normals) => {
    const bp = [], bc = [], bi = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const [x, z] = pts[i], [nx, nz] = normals[i];
      const ox = x + nx * 0.42, oz = z + nz * 0.42;
      bp.push(x, 0.012, z, ox, 0.0, oz);
      const g = topCol(ox, oz, 0.5);
      bc.push(bankC.r, bankC.g, bankC.b, g.r, g.g, g.b);
    }
    const closed = pts.closed;
    for (let i = 0; i < n - (closed ? 0 : 1); i++) {
      const a = i * 2, b = ((i + 1) % n) * 2;
      bi.push(a, b, b + 1, a, b + 1, a + 1);
    }
    mesh(bp, bc, bi, null, bankMat);
  };
  const dressBank = (pts, normals, every) => {
    const list = (B.poolEdge || B.edge);
    for (let i = 0; i < pts.length; i += every) {
      if (rng() > 0.5) continue;
      const [x, z] = pts[i], [nx, nz] = normals[i];
      const d = lerp(0.3, 0.6, rng());
      const px = x + nx * d, pz = z + nz * d;
      if (Math.hypot(px - start.x, pz - start.z) < 2.4 || Math.hypot(px - portal.x, pz - portal.z) < 3) continue;
      const type = pickW(list);
      const rk = isRockName(type);
      const sc = rk ? lerp(0.35, 0.7, rng()) : lerp(0.55, 0.9, rng());
      place(type, px, pz, { s: sc, y: rk ? -0.12 * sc : 0, cast: false });
    }
  };
  const addPool = (cx, cz, rad) => {
    const ph = [rng() * TAU, rng() * TAU, rng() * 100];
    const Rp = th => rad * (1 + 0.12 * Math.sin(2 * th + ph[0]) + 0.08 * Math.sin(3 * th + ph[1]) + 0.05 * Math.sin(5 * th + ph[0] * 2) + 0.26 * (vnoise(Math.cos(th) * 1.4 + ph[2], Math.sin(th) * 1.4) - 0.5));
    const M = 44, outline = [], normals = [];
    for (let j = 0; j < M; j++) {
      const th = (j / M) * TAU, r = Rp(th);
      const x = cx + r * Math.cos(th), z = cz + r * Math.sin(th);
      if (!poly.contains(x, z) || poly.nearest(x, z).d < 1.3) return false;
      outline.push([x, z]);
      normals.push([Math.cos(th), Math.sin(th)]);
    }
    if (used.some(o => Math.hypot(o.x - cx, o.z - cz) < o.r + rad + 1.2)) return false;
    // surface: rings from the bank inward; aEdge = metres from the bank
    const ts = [1, 0.88, 0.7, 0.45, 0.2];
    const pp = [], pe = [], pi = [];
    for (const t of ts) for (let j = 0; j < M; j++) {
      const th = (j / M) * TAU, r = Rp(th);
      pp.push(cx + r * t * Math.cos(th), 0.02, cz + r * t * Math.sin(th));
      pe.push((1 - t) * r);
    }
    const ci = pp.length / 3;
    pp.push(cx, 0.02, cz); pe.push(rad);
    for (let k = 0; k < ts.length - 1; k++) for (let j = 0; j < M; j++) {
      const a = k * M + j, b = k * M + (j + 1) % M, c2 = (k + 1) * M + (j + 1) % M, d = (k + 1) * M + j;
      pi.push(a, d, c2, a, c2, b);
    }
    const last = (ts.length - 1) * M;
    for (let j = 0; j < M; j++) pi.push(last + j, ci, last + (j + 1) % M);
    mesh(pp, null, pi, pe, pMat);
    outline.closed = true;
    bank(outline, normals);
    dressBank(outline, normals, 3);
    const P = new Polygon(outline);
    pools.push({ poly: P, kind: (B.pool && B.pool.kind) || 'water', x: cx, z: cz, r: rad * 1.2 });
    used.push({ x: cx, z: cz, r: rad * 1.15 });
    return true;
  };
  const addRiver = (v0, fords) => {
    const z0 = v0 * rz * 0.92, w = lerp(1.05, 1.35, rng()), A = lerp(0.5, 1.2, rng()), k = lerp(0.22, 0.38, rng()), ph = rng() * TAU;
    const zc = x => z0 + A * Math.sin(k * x + ph);
    // run from rim to rim, ending a metre inside so the banks can still be walked round
    let xL = 0, xR = 0;
    while (xL > -rx * 1.2 && poly.contains(xL - 0.2, zc(xL - 0.2)) && poly.nearest(xL - 0.2, zc(xL - 0.2)).d > 0.75) xL -= 0.2;
    while (xR < rx * 1.2 && poly.contains(xR + 0.2, zc(xR + 0.2)) && poly.nearest(xR + 0.2, zc(xR + 0.2)).d > 0.75) xR += 0.2;
    if (xR - xL < 6) return false;
    const cuts = fords.map(u => u * rx * 0.92).filter(x => x > xL + 1.5 && x < xR - 1.5).sort((a, b) => a - b);
    const spans = [];
    let a = xL;
    for (const f of cuts) { spans.push([a, f - 1.35]); a = f + 1.35; }
    spans.push([a, xR]);
    let made = 0;
    for (const [s0, s1] of spans) {
      if (s1 - s0 < 1.6) continue;
      const n = Math.max(4, Math.ceil((s1 - s0) / 0.35));
      const left = [], right = [], nl = [], nr = [], pp = [], pe = [], pi = [];
      for (let i = 0; i <= n; i++) {
        const x = lerp(s0, s1, i / n), z = zc(x);
        const dzdx = A * k * Math.cos(k * x + ph), L = Math.hypot(1, dzdx);
        const nx = -dzdx / L, nz = 1 / L;
        const ww = w * Math.sqrt(smooth(0, 1.3, Math.min(x - s0, s1 - x)));
        left.push([x + nx * ww, z + nz * ww]); nl.push([nx, nz]);
        right.push([x - nx * ww, z - nz * ww]); nr.push([-nx, -nz]);
        pp.push(x + nx * ww, 0.02, z + nz * ww, x, 0.02, z, x - nx * ww, 0.02, z - nz * ww);
        pe.push(0, ww, 0);
        used.push({ x, z, r: ww + 0.4 });
      }
      for (let i = 0; i < n; i++) {
        const a0 = i * 3, b0 = (i + 1) * 3;
        pi.push(a0, b0, b0 + 1, a0, b0 + 1, a0 + 1, a0 + 1, b0 + 1, b0 + 2, a0 + 1, b0 + 2, a0 + 2);
      }
      mesh(pp, null, pi, pe, pMat);
      bank(left, nl); bank(right, nr);
      dressBank(left, nl, 4); dressBank(right, nr, 4);
      const outline = [...left, ...right.slice().reverse()];
      pools.push({ poly: new Polygon(outline), kind: (B.pool && B.pool.kind) || 'water', x: (s0 + s1) / 2, z: z0, r: (s1 - s0) / 2 + w });
      made++;
    }
    return made > 0;
  };

  // ---------------------------------------------------------------- obstacles
  const byCat = cat => {
    const names = B.obstacles.map(o => o[0]);
    // a world can tag its own props with the categories they stand in for: [name, weight, 'tall rock', fit]
    const tagged = B.obstacles.filter(o => o[2] && o[2].split(/[ ,|]+/).includes(cat)).map(o => o[0]);
    if (tagged.length) return tagged[Math.floor(rng() * tagged.length)];
    const want = {
      tall: ['Pillar_Tall', 'Crystal_Violet_Big', 'GiantShroom', 'Basalt', 'DeadTree', 'Pillar_Short'],
      short: ['Pillar_Short', 'Block', 'Basalt', 'Obsidian'], block: ['Block', 'Basalt', 'Pillar_Short', 'Crystal_Violet_Big'],
      rock: ['Rock_A', 'Rock_C', 'Rock_B', 'Rock_D', 'Obsidian'], small: ['Rock_C', 'Rock_D', 'Rock_B', 'Rock_A', 'Obsidian'],
      crystal: ['Crystal_Violet_Big', 'Crystal_Teal', 'Crystal_Violet', 'Obsidian', 'Pillar_Short'], shroom: ['GiantShroom', 'DeadTree', 'Pillar_Tall', 'Crystal_Violet_Big', 'Pillar_Short'],
    }[cat] || ['Rock_A'];
    const have = want.filter(n => names.includes(n));
    return have.length ? have[Math.floor(rng() * have.length)] : want[0];
  };
  const SCALE = { tall: [1.0, 1.15], short: [1.0, 1.15], block: [0.85, 1.0], rock: [1.1, 1.35], small: [0.75, 0.95], crystal: [0.8, 0.95], shroom: [0.5, 0.6] };
  const FIT = { Crystal_Teal: 1.45, Crystal_Violet: 1.5, Crystal_Violet_Big: 0.95, GiantShroom: 0.55 };
  const addObstacle = (cat, x, z, gap = null) => {
    if (cat === 'cluster') {
      let n = 0;
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * TAU + rng(), d = 0.9;
        if (addObstacle('rock', x + Math.cos(a) * d, z + Math.sin(a) * d)) n++;
      }
      return n > 0;
    }
    const name = byCat(cat);
    const [s0, s1] = SCALE[cat] || [1, 1.2];
    let s = lerp(s0, s1, rng());
    const fit = FIT[name] || (B.obstacles.find(o => o[0] === name) || [])[3];
    if (fit && (cat !== 'shroom' || !FIT[name])) s = fit * lerp(0.9, 1.05, rng());
    if (name === 'GiantShroom') s = lerp(0.5, 0.6, rng());
    // the giant mushroom only blocks with its stem; its cap overhangs
    const r = name === 'GiantShroom' ? 3.2 * s * 0.28 : propRadius(assets, name) * s;
    if (!free(x, z, r, gap ?? (cat === 'rock' && used.length > 2 ? 1.0 : 1.9))) return false;
    const isRock = isRockName(name);
    const o = place(name, x, z, { s, y: isRock ? -0.18 * s : 0 });
    used.push({ x, z, r });
    const tall = !isRock || s > 1.8;
    colliders.push({ x, z, r: r * (isRock ? 0.9 : 0.95), tall });
    if (!isRock && name !== 'Crystal_Violet' && !hasTag(B.obstacles, name, 'low')) occluders.push(o);
    return true;
  };
  let layout = LAYOUTS[spec.layout];
  if (spec.layout === 'scatter' || !layout) {
    layout = [];
    const cats = ['tall', 'rock', 'small', 'short', 'rock', 'crystal'];
    for (let i = 0; i < 5; i++) layout.push({ u: lerp(-0.6, 0.6, rng()), v: lerp(-0.55, 0.45, rng()), t: cats[Math.floor(rng() * cats.length)] });
  }
  const mirror = rng() < 0.5 ? -1 : 1;
  for (const o of layout) {
    if (o.river !== undefined) addRiver(o.river + (rng() - 0.5) * 0.06, o.fords.map(u => u * mirror));
    else if (o.pool) {
      // shrink the pool until it fits
      const x = (o.u * mirror + (rng() - 0.5) * 0.06) * rx * 0.92, z = (o.v + (rng() - 0.5) * 0.05) * rz * 0.92;
      for (let r = o.pool * lerp(0.95, 1.1, rng()); r > 1.2; r *= 0.85) if (addPool(x, z, r)) break;
    }
  }
  for (const o of layout) {
    if (!o.t) continue;
    const jit = o.g != null ? 0.01 : 1;
    const x = (o.u * mirror + (rng() - 0.5) * 0.08 * jit) * rx * 0.92, z = (o.v + (rng() - 0.5) * 0.06 * jit) * rz * 0.92;
    addObstacle(o.t, x, z, o.g);
  }

  // ---------------------------------------------------------------- edge band + sparse interior dressing
  const perim = TAU * Math.sqrt((rx * rx + rz * rz) / 2);
  const nEdge = Math.round(perim * 0.85);
  const dress = [];
  for (let i = 0; i < nEdge; i++) {
    const th = (i / nEdge) * TAU + (rng() - 0.5) * 0.08;
    const f = lerp(0.84, 1.0, Math.sqrt(rng()));
    const r = R(th) * f;
    const x = rx * r * Math.cos(th), z = rz * r * Math.sin(th);
    if (Math.hypot(x - portal.x, z - portal.z) < 3.4) continue;
    let type = pickW(B.edge);
    let s = lerp(0.7, 1.4, rng());
    if (isRockName(type)) s = lerp(0.45, 1.25, rng() * rng() + 0.15);
    const south = Math.sin(th) > 0.3;
    // the near (camera) side keeps low plants so nothing tall hides the fight
    if (south) { s *= 0.7; if (type.startsWith('Crystal') || type === 'Bulbs' || hasTag(B.edge, type, 'tall')) type = B.lowEdge || 'Fern'; }
    const rk = isRockName(type);
    const rr = (rk ? 0.8 : 0.5) * s;
    if (dress.some(d => Math.hypot(d.x - x, d.z - z) < d.r + rr * 0.8)) continue;
    dress.push({ x, z, r: rr });
    place(type, x, z, { s, y: rk ? -0.15 * s : 0, cast: rk });
  }
  const inner = B.inner || [['Mushrooms_Teal', 0.3], ['Bulbs', 0.25], ['Fern', 0.25], ['Mushrooms_Violet', 0.2]];
  for (let i = 0, tries = 0; i < 6 && tries < 120; tries++) {
    const q = poly.randomPoint(rng, 2.2);
    if (!free(q.x, q.z, 0.5, 1.2)) continue;
    // the diorama keeps its plaza clear for the monsters on show
    if (spec.layout === 'showcase' && Math.abs(q.x) < rx * 0.55 && q.z > -rz * 0.4) continue;
    place(pickW(inner), q.x, q.z, { s: lerp(0.6, 0.95, rng()), cast: false });
    used.push({ x: q.x, z: q.z, r: 0.4 });
    i++;
  }

  // cinder patches (glowing cracks) for the ember biome
  // (other worlds: B.cracks = { decal, color, color2, n, motes } for their own glowing ground patches)
  const cinders = [];
  if (B.cinder || B.cracks) {
    const nC = (B.cracks && B.cracks.n) || 2;
    for (let i = 0, tries = 0; i < nC && tries < 60; tries++) {
      const q = poly.randomPoint(rng, 3);
      if (Math.hypot(q.x - start.x, q.z - start.z) < 5 || Math.hypot(q.x - portal.x, q.z - portal.z) < 5) continue;
      cinders.push({ x: q.x, z: q.z, r: lerp(2.4, 3.4, rng()) });
      i++;
    }
  }

  return {
    group, geos, mats, poly, outline, colliders, occluders, start, portal, braziers, cinders, pools,
    rx, rz, R, kind: spec.kind, biome: B, seed: spec.seed,
    blockers: used.filter(u => u.r > 1.1),
  };
}
