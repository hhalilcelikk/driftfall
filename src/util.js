import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, x) => clamp((x - a) / (b - a), 0, 1);
export const smooth = (a, b, x) => { const t = invLerp(a, b, x); return t * t * (3 - 2 * t); };
// frame-rate independent exponential smoothing
export const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
export const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
export const easeInCubic = t => t * t * t;
export const easeOutBack = (t, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
export const easeInOut = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export function angleLerp(a, b, t) {
  let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return a + d * t;
}
export function angleDamp(a, b, k, dt) {
  return angleLerp(a, b, 1 - Math.exp(-k * dt));
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const pick = arr => arr[Math.floor(Math.random() * arr.length)];
export const chance = p => Math.random() < p;

// cheap 2D value noise (for CPU-side placement)
function h2(x, y) {
  let n = x * 374761393 + y * 668265263;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) & 0xffff) / 0xffff;
}
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h2(xi, yi), b = h2(xi + 1, yi), c = h2(xi, yi + 1), d = h2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
export function fbm2(x, y, oct = 3) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f); n += a; f *= 2.03; a *= 0.5; }
  return s / n;
}

// ---------------------------------------------------------------- island polygon helpers
export class Polygon {
  constructor(points) {
    this.p = points.map(([x, z]) => ({ x, z }));
    this.n = this.p.length;
    let cx = 0, cz = 0;
    for (const q of this.p) { cx += q.x; cz += q.z; }
    this.cx = cx / this.n; this.cz = cz / this.n;
    this.minX = Math.min(...this.p.map(q => q.x)); this.maxX = Math.max(...this.p.map(q => q.x));
    this.minZ = Math.min(...this.p.map(q => q.z)); this.maxZ = Math.max(...this.p.map(q => q.z));
  }
  contains(x, z) {
    let inside = false;
    const p = this.p;
    for (let i = 0, j = this.n - 1; i < this.n; j = i++) {
      const a = p[i], b = p[j];
      if ((a.z > z) !== (b.z > z) && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
    }
    return inside;
  }
  // nearest point on the boundary; returns {x, z, d, nx, nz} with (nx, nz) the inward normal of that edge
  nearest(x, z) {
    let best = { x, z, d: Infinity, nx: 0, nz: 0 };
    const p = this.p;
    if (this.inward === undefined) this._orient();
    for (let i = 0, j = this.n - 1; i < this.n; j = i++) {
      const a = p[j], b = p[i];
      const ex = b.x - a.x, ez = b.z - a.z, L2 = ex * ex + ez * ez;
      if (L2 < 1e-12) continue;
      const t = clamp(((x - a.x) * ex + (z - a.z) * ez) / L2, 0, 1);
      const qx = a.x + ex * t, qz = a.z + ez * t;
      const d = Math.hypot(x - qx, z - qz);
      if (d < best.d) { const L = Math.sqrt(L2); best = { x: qx, z: qz, d, nx: -ez / L * this.inward, nz: ex / L * this.inward }; }
    }
    return best;
  }
  // which side of the edges is inside (+1: left of a->b, -1: right)
  _orient() {
    let area = 0;
    const p = this.p;
    for (let i = 0, j = this.n - 1; i < this.n; j = i++) area += (p[j].x * p[i].z - p[i].x * p[j].z);
    this.inward = area > 0 ? 1 : -1;
  }
  // signed distance to boundary: positive inside
  sdf(x, z) {
    const n = this.nearest(x, z);
    return this.contains(x, z) ? n.d : -n.d;
  }
  // keep a circle of radius r inside the polygon; mutates v (Vector3).
  // The push is straight out from the nearest edge, so walking into the edge slides along it
  // only by the part of the input that runs along the edge (no sideways kick toward the middle).
  clampInside(v, r = 0) {
    const inside = this.contains(v.x, v.z);
    const n = this.nearest(v.x, v.z);
    if (inside && n.d >= r) return false;
    let dx, dz;
    if (n.d > 1e-5) {
      dx = (v.x - n.x) / n.d; dz = (v.z - n.z) / n.d;
      if (!inside) { dx = -dx; dz = -dz; }
    } else { dx = n.nx; dz = n.nz; }
    v.x = n.x + dx * r;
    v.z = n.z + dz * r;
    return true;
  }
  // keep a circle of radius r outside the polygon (pools, rivers); mutates v
  pushOut(v, r = 0) {
    if (v.x < this.minX - r || v.x > this.maxX + r || v.z < this.minZ - r || v.z > this.maxZ + r) return false;
    const inside = this.contains(v.x, v.z);
    const n = this.nearest(v.x, v.z);
    if (!inside && n.d >= r) return false;
    let dx, dz;
    if (n.d > 1e-5) {
      dx = (v.x - n.x) / n.d; dz = (v.z - n.z) / n.d;
      if (inside) { dx = -dx; dz = -dz; }
    } else { dx = -n.nx; dz = -n.nz; }
    v.x = n.x + dx * r;
    v.z = n.z + dz * r;
    return true;
  }
  // distance from the boundary, negative inside (for clearance maps)
  outside(x, z) {
    const n = this.nearest(x, z);
    return this.contains(x, z) ? -n.d : n.d;
  }
  randomPoint(rng = Math.random, margin = 0) {
    for (let i = 0; i < 200; i++) {
      const x = lerp(this.minX, this.maxX, rng());
      const z = lerp(this.minZ, this.maxZ, rng());
      if (this.contains(x, z) && (margin <= 0 || this.nearest(x, z).d > margin)) return { x, z };
    }
    return { x: this.cx, z: this.cz };
  }
  // radial extent of the outline in a direction from the centroid
  radiusAt(angle) {
    let best = 0;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    for (let i = 0, j = this.n - 1; i < this.n; j = i++) {
      const a = this.p[j], b = this.p[i];
      // ray-segment intersection
      const sx = b.x - a.x, sz = b.z - a.z;
      const den = dx * sz - dz * sx;
      if (Math.abs(den) < 1e-9) continue;
      const ox = a.x - this.cx, oz = a.z - this.cz;
      const t = (ox * sz - oz * sx) / den;
      const u = (ox * dz - oz * dx) / den;
      if (t > 0 && u >= 0 && u <= 1) best = Math.max(best, t);
    }
    return best;
  }
}

export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const tmpV = new THREE.Vector3();
export const tmpV2 = new THREE.Vector3();
export const tmpQ = new THREE.Quaternion();
export const UP = new THREE.Vector3(0, 1, 0);

// find a named node inside a loaded glTF hierarchy. Blender suffixes duplicates with .001
// (sanitised to 001 by GLTFLoader) and GLTFLoader itself may append _1.
export function findNode(root, name) {
  let found = null;
  root.traverse(o => {
    if (found) return;
    if (o.name === name || o.name.replace(/(?:_?\d+)+$/, '') === name) found = o;
  });
  return found;
}

export function fmtTime(s) {
  const m = Math.floor(s / 60), r = Math.floor(s % 60);
  return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
}
