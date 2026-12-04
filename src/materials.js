import * as THREE from 'three';

// Shared time uniform for animated materials
export const U_TIME = { value: 0 };

// Material kinds by Blender material name
const KIND_BY_NAME = {
  DF_Stone: 'stone', DF_Ground: 'ground', DF_Glow: 'glow', DF_Crystal: 'crystal', DF_Plant: 'plant',
  DF_Leaf: 'leaf', DF_Cloth: 'cloth', DF_Armor: 'armor', DF_Gold: 'gold', DF_Iron: 'iron',
  DF_Blade: 'blade', DF_Ember: 'ember', DF_Chitin: 'chitin', DF_Eye: 'eye',
};

const PRESETS = {
  stone:   { rough: 0.92, metal: 0.0 },
  ground:  { rough: 0.95, metal: 0.0 },
  plant:   { rough: 0.8, metal: 0.0 },
  leaf:    { rough: 0.75, metal: 0.0, double: true, translucent: 0.12 },
  cloth:   { rough: 0.85, metal: 0.0, double: true },
  armor:   { rough: 0.42, metal: 0.05 },
  gold:    { rough: 0.32, metal: 0.85 },
  iron:    { rough: 0.5, metal: 0.6 },
  chitin:  { rough: 0.38, metal: 0.1 },
  glow:    { rough: 0.6, metal: 0.0, glow: 1.7, double: true, baseDim: 0.35 },
  eye:     { rough: 0.4, metal: 0.0, glow: 4.2, double: true, baseDim: 0.2 },
  blade:   { rough: 0.25, metal: 0.2, glow: 1.1, baseDim: 0.45 },
  ember:   { rough: 0.7, metal: 0.0, glow: 3.0, flicker: 1, baseDim: 0.3 },
  crystal: { rough: 0.22, metal: 0.1, glow: 1.05, fresnel: 1.6, baseDim: 0.55, pulse: 1 },
};

export function kindOf(material) {
  if (!material) return 'stone';
  if (material.userData && material.userData.kind) return material.userData.kind;
  const base = (material.name || '').replace(/[._]?\d+$/, '');
  return KIND_BY_NAME[base] || KIND_BY_NAME[material.name] || 'stone';
}

/**
 * Build a styled MeshStandardMaterial.
 * opts.rim: [r,g,b] rim/fresnel colour for characters, opts.rimPow, opts.rimStr
 * opts.hit: true adds per-material flash + tint uniforms (enemies / hero)
 */
export function makeMaterial(kind, opts = {}) {
  const p = Object.assign({}, PRESETS[kind] || PRESETS.stone, opts.override || {});
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: p.rough,
    metalness: p.metal,
    side: p.double ? THREE.DoubleSide : THREE.FrontSide,
    color: opts.color ? new THREE.Color(opts.color) : new THREE.Color(1, 1, 1),
  });
  m.userData.kind = kind;
  const uniforms = {
    uGlow: { value: p.glow || 0 },
    uBaseDim: { value: p.baseDim ?? 1 },
    uFresnel: { value: p.fresnel || 0 },
    uRim: { value: new THREE.Color(...(opts.rim || [0, 0, 0])) },
    uRimPow: { value: opts.rimPow || 2.6 },
    uFlash: { value: 0 },
    uFlashColor: { value: new THREE.Color(1, 1, 1) },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uTintAmt: { value: 0 },
    uGlowBoost: { value: 1 },
    uTime: U_TIME,
  };
  m.userData.uniforms = uniforms;
  const flags = [
    p.glow ? 'G' : '', p.flicker ? 'F' : '', p.fresnel ? 'R' : '', opts.rim ? 'M' : '',
    opts.hit ? 'H' : '', p.translucent ? 'T' : '', p.pulse ? 'P' : '',
  ].join('');
  m.customProgramCacheKey = () => 'df-' + flags;
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uGlow; uniform float uBaseDim; uniform float uFresnel; uniform vec3 uRim; uniform float uRimPow;
        uniform float uFlash; uniform vec3 uFlashColor; uniform vec3 uTint; uniform float uTintAmt; uniform float uGlowBoost; uniform float uTime;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 dfViewDir = normalize( vViewPosition );
        float dfNV = clamp( dot( normal, dfViewDir ), 0.0, 1.0 );
        ${p.glow ? `
          vec3 vc = diffuseColor.rgb;
          float g = uGlow * uGlowBoost;
          ${p.flicker ? 'g *= 0.75 + 0.25 * sin( uTime * 13.0 + vViewPosition.x * 4.0 ) * sin( uTime * 7.3 + vViewPosition.y * 3.0 );' : ''}
          ${p.pulse ? 'g *= 0.85 + 0.15 * sin( uTime * 1.7 + vViewPosition.x * 0.4 );' : ''}
          ${p.fresnel ? 'g *= 0.55 + uFresnel * pow( 1.0 - dfNV, 2.0 );' : ''}
          totalEmissiveRadiance += vc * g;
          diffuseColor.rgb *= uBaseDim;
        ` : ''}
        ${opts.rim ? 'totalEmissiveRadiance += uRim * pow( 1.0 - dfNV, uRimPow );' : ''}
        ${p.translucent ? `totalEmissiveRadiance += vColor.rgb * ${p.translucent.toFixed(3)};` : ''}
      `)
      .replace('#include <opaque_fragment>', `
        ${opts.hit ? `
          outgoingLight = mix( outgoingLight, outgoingLight * uTint + uTint * 0.08, uTintAmt );
          outgoingLight = mix( outgoingLight, uFlashColor, uFlash );
        ` : ''}
        #include <opaque_fragment>`);
  };
  return m;
}

// Shared environment materials (one per kind)
const SHARED = {};
export function sharedMaterial(kind) {
  if (!SHARED[kind]) SHARED[kind] = makeMaterial(kind);
  return SHARED[kind];
}

/** Replace glTF materials in a hierarchy with styled shared materials. */
export function styleShared(root, { cast = true, receive = true } = {}) {
  root.traverse(o => {
    if (!o.isMesh) return;
    const kind = kindOf(o.material);
    o.material = sharedMaterial(kind);
    o.castShadow = cast && kind !== 'glow' && kind !== 'eye';
    o.receiveShadow = receive;
  });
  return root;
}

/**
 * Give a cloned character its own materials so hit flashes are per-instance.
 * Returns the list of materials (to drive uniforms).
 */
export function styleInstance(root, { rim = [0.2, 0.9, 0.85], rimPow = 2.6, hit = true, cast = true } = {}) {
  const cache = {};
  const mats = [];
  root.traverse(o => {
    if (!o.isMesh) return;
    const kind = kindOf(o.material);
    if (!cache[kind]) {
      const glowy = kind === 'glow' || kind === 'eye' || kind === 'blade' || kind === 'crystal' || kind === 'ember';
      cache[kind] = makeMaterial(kind, { rim: glowy ? null : rim, rimPow, hit });
      mats.push(cache[kind]);
    }
    o.material = cache[kind];
    o.castShadow = cast;
    o.receiveShadow = true;
  });
  return mats;
}

export function setFlash(mats, v, color) {
  for (const m of mats) {
    m.userData.uniforms.uFlash.value = v;
    if (color) m.userData.uniforms.uFlashColor.value.copy(color);
  }
}
export function setTint(mats, color, amt) {
  for (const m of mats) {
    m.userData.uniforms.uTint.value.copy(color);
    m.userData.uniforms.uTintAmt.value = amt;
  }
}
