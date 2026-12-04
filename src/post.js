import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Final pass: tone map + grade + vignette + film grain + dither, done by hand so the
// look is fully controlled (fitted ACES, cool desaturated shadows, warm highlights).
const FinalShader = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) },
    uExposure: { value: 1.0 }, uVig: { value: 0.5 }, uCA: { value: 0.0012 },
    uFlashColor: { value: new THREE.Color(1, 1, 1) }, uFlash: { value: 0 }, uHurt: { value: 0 },
    uGrain: { value: 0.022 }, uSat: { value: 1.0 }, uFade: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uRes; uniform float uExposure; uniform float uVig; uniform float uCA;
    uniform vec3 uFlashColor; uniform float uFlash; uniform float uHurt; uniform float uGrain; uniform float uSat; uniform float uFade;
    varying vec2 vUv;
    vec3 rrtOdt(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
    vec3 aces(vec3 c){
      const mat3 IN = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
      const mat3 OUT = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
      return clamp(OUT * rrtOdt(IN * c), 0.0, 1.0);
    }
    float b2(vec2 q){ return mod(2.0 * q.x + 3.0 * q.y, 4.0); }
    float bayer(vec2 p){ vec2 q = mod(floor(p), 4.0); return (4.0 * b2(mod(q, 2.0)) + b2(floor(q * 0.5))) / 16.0; }
    void main(){
      vec2 uv = vUv; vec2 c = uv - 0.5;
      float r2 = dot(c, c);
      vec2 off = c * uCA * (0.4 + r2 * 3.0);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + off).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - off).b;
      col = max(col, 0.0);
      col += uFlashColor * uFlash;
      col = aces(col * uExposure);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      // shadows desaturate and cool, highlights warm slightly
      col = mix(vec3(l), col, mix(0.66, 1.05, smoothstep(0.03, 0.5, l)) * uSat);
      col += vec3(-0.010, -0.002, 0.020) * (1.0 - smoothstep(0.0, 0.3, l));
      col *= mix(vec3(1.0), vec3(1.05, 1.0, 0.93), smoothstep(0.35, 1.0, l));
      // vignette
      float v = smoothstep(0.95, 0.25, length(c * vec2(1.0, 1.15)));
      col *= mix(1.0 - uVig, 1.0, v);
      col = mix(col, vec3(0.22, 0.01, 0.03), clamp(uHurt, 0.0, 1.0) * (1.0 - v) * 0.42);
      col *= 1.0 - uFade;
      col = max(col, 0.0);
      col = pow(col, vec3(1.0 / 2.2));
      float g = fract(sin(dot(uv * uRes + fract(uTime * 7.13) * 61.0, vec2(12.9898, 78.233))) * 43758.5453);
      col += (g - 0.5) * uGrain;
      col += (bayer(gl_FragCoord.xy) - 0.5) / 255.0;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export function makePost(renderer, scene, camera, samples = 4) {
  const pr = renderer.getPixelRatio();
  const rt = new THREE.WebGLRenderTarget(innerWidth * pr, innerHeight * pr, { type: THREE.HalfFloatType, samples });
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(pr);
  composer.setSize(innerWidth, innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.32, 0.5, 1.15);
  composer.addPass(bloom);
  const grade = new ShaderPass(FinalShader);
  composer.addPass(grade);
  const resize = () => {
    composer.setSize(innerWidth, innerHeight);
    const p = renderer.getPixelRatio();
    grade.uniforms.uRes.value.set(innerWidth * p, innerHeight * p);
  };
  resize();
  return { composer, bloom, grade, resize };
}
