import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const FILES = ['islets', 'props', 'hero', 'monsters', 'proj'];

export async function loadAssets(onProgress) {
  const loader = new GLTFLoader();
  const out = { roots: {} };
  let done = 0;
  const total = FILES.length;
  const tick = label => { done++; onProgress && onProgress(done / total, label); };

  const jobs = FILES.map(name => new Promise((resolve, reject) => {
    loader.load(`assets/models/${name}.glb`, gltf => {
      out[name] = gltf.scene;
      for (const child of gltf.scene.children) out.roots[normal(child.name)] = child;
      tick(name);
      resolve();
    }, undefined, err => reject(new Error(`Could not load ${name}.glb: ${err.message || err}`)));
  }));
  await Promise.all(jobs);
  return out;
}

function normal(n) { return n.replace(/(?:_?\d+)+$/, ''); }

// World packs (props, monsters and bosses of one world) load when they are first needed.
const packs = {};
export function loadPack(assets, name) {
  if (!name) return Promise.resolve();
  if (!packs[name]) {
    packs[name] = new Promise((resolve, reject) => {
      new GLTFLoader().load(`assets/models/${name}.glb`, gltf => {
        assets[name] = gltf.scene;
        for (const child of gltf.scene.children) assets.roots[normal(child.name)] = child;
        resolve();
      }, undefined, err => { delete packs[name]; reject(new Error(`Could not load ${name}.glb: ${err.message || err}`)); });
    });
  }
  return packs[name];
}
export const packReady = name => !name || (packs[name] && packs[name].done);

/** Clone a named root (props, monsters, islets) with zeroed placement. */
export function cloneRoot(assets, name) {
  const src = assets.roots[name];
  if (!src) throw new Error('Missing asset root: ' + name);
  const c = src.clone(true);
  c.position.set(0, 0, 0);
  c.rotation.set(0, 0, 0);
  c.scale.set(1, 1, 1);
  return c;
}

/** Pull the first mesh geometry out of a named root (for instancing). */
export function rootGeometry(assets, name) {
  let geo = null;
  assets.roots[name].traverse(o => { if (!geo && o.isMesh) geo = o.geometry; });
  return geo;
}
