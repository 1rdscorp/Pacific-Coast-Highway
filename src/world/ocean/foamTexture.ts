/**
 * Patterns for foam, wind patches and kelp, painted once at start.
 * Red: the lace that foam leaves on the water. Green: large soft blotches. Blue: fine bubbles. Alpha: other blotches.
 * Red, green and alpha are spread evenly between 0 and 1, so "brighter than 1 - x" covers a share x of the water.
 */
import * as THREE from 'three';
import { Painter } from './Painter';

const PIXELS = 512;

const fragmentShader = /* glsl */ `
vec2 hash(vec2 p) { // two random numbers for a cell, from whole-number arithmetic
  uint a = uint(int(p.x) + 4096) * 0x9e3779b1u + uint(int(p.y) + 4096) * 0x85ebca6bu;
  a = (a ^ (a >> 15)) * 0xc2b2ae35u;
  a ^= a >> 13;
  uint b = (a ^ (a >> 7)) * 0x9e3779b1u;
  return vec2(a >> 8, (b ^ (b >> 16)) >> 8) / 16777216.0;
}
float noise(vec2 p, float size) { // smooth, repeats after "size" cells
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define CORNER(o) dot(hash(mod(i + o, size) + size) * 2.0 - 1.0, f - o)
  return 0.5 + mix(mix(CORNER(vec2(0, 0)), CORNER(vec2(1, 0)), u.x), mix(CORNER(vec2(0, 1)), CORNER(vec2(1, 1)), u.x), u.y);
}
float cloud(vec2 p, float size) {
  float sum = 0.0, share = 0.5;
  for (int k = 0; k < 5; k++) { sum += share * (noise(p * size, size) - 0.5); size *= 2.0; share *= 0.55; }
  return sum;
}
float web(vec2 p, float size) { // distance to the thin walls between randomly placed bubbles
  p *= size;
  vec2 i = floor(p), f = fract(p);
  float first = 8.0, second = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(x, y);
    float d = length(o + hash(mod(i + o, size) + 7.0 * size) - f);
    if (d < first) { second = first; first = d; } else second = min(second, d);
  }
  return second - first;
}
float even(float v, float spread) { return 1.0 / (1.0 + exp(-1.7 * v / spread)); } // bell curve to evenly spread
void main() {
  vec2 warp = vec2(cloud(vUv, 6.0), cloud(vUv + 0.37, 6.0)) * 0.16;
  float lace = min(web(vUv + warp, 9.0), 0.12 + 1.25 * web(vUv + warp * 1.6 + 0.5, 23.0));
  float patches = cloud(vUv + 0.13, 5.0);
  float laceValue = clamp(1.0 - 1.35 * pow(lace, 0.62) + patches * 1.1, 0.0, 1.0);
  float bubbles = 1.0 - smoothstep(0.0, 0.5, web(vUv, 90.0)) * noise(vUv * 60.0, 60.0);
  gl_FragColor = vec4(laceValue, even(cloud(vUv, 4.0), 0.115), bubbles, even(cloud(vUv + 0.71, 7.0), 0.115));
}`;

export function paintFoam(gl: THREE.WebGLRenderer, anisotropy: number): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(PIXELS, PIXELS, {
    depthBuffer: false, generateMipmaps: true, anisotropy,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
  });
  const painter = new Painter('Foam', {}, fragmentShader);
  painter.paint(gl, target);
  painter.dispose();
  return target;
}
