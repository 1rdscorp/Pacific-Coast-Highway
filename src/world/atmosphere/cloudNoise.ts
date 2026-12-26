/**
 * Noise for clouds: a cube of 64 x 64 x 64 numbers that fits together with itself on all sides, painted once on the graphics card. Red has round lumps with ragged edges, green fine
 * lumps, blue large soft ones, and alpha plain waves without any lumps. The method is that of A. Schneider, "The Real-time Volumetric Cloudscapes of Horizon Zero Dawn" (2015).
 */
import * as THREE from 'three';
import { DICE_GLSL } from '../../core/dice';
import { PaintedOnce, Painter } from '../ocean/Painter';

export const NOISE_SIZE = 64;

const fragmentShader = /* glsl */ `
uniform float slice;
${DICE_GLSL}
vec3 random3(vec3 p) { return dice(ivec3(p)).xyz; }
/** 1 at points strewn at random, n of them along each side, and less the further away from them. */
float lumps(vec3 p, float n) {
  p *= n;
  vec3 cell = floor(p), f = p - cell;
  float nearest = 1.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 o = vec3(x, y, z);
    vec3 d = o + random3(mod(cell + o, n)) - f;
    nearest = min(nearest, dot(d, d));
  }
  return 1.0 - sqrt(nearest);
}
float corner(vec3 cell, vec3 f, vec3 o, float n) { return dot(random3(mod(cell + o, n) + 77.0) * 2.0 - 1.0, f - o); }
float waves(vec3 p, float n) {
  p *= n;
  vec3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(corner(i, f, vec3(0, 0, 0), n), corner(i, f, vec3(1, 0, 0), n), u.x), mix(corner(i, f, vec3(0, 1, 0), n), corner(i, f, vec3(1, 1, 0), n), u.x), u.y),
             mix(mix(corner(i, f, vec3(0, 0, 1), n), corner(i, f, vec3(1, 0, 1), n), u.x), mix(corner(i, f, vec3(0, 1, 1), n), corner(i, f, vec3(1, 1, 1), n), u.x), u.y), u.z);
}
void main() {
  vec3 p = vec3(vUv, slice);
  float sum = 0.0, much = 0.6;
  for (float n = 4.0; n < 40.0; n *= 2.0) {
    sum += much * waves(p, n);
    much *= 0.55;
  }
  sum = clamp(0.5 + 0.9 * sum, 0.0, 1.0);
  float soft = 0.62 * lumps(p, 4.0) + 0.26 * lumps(p, 8.0) + 0.12 * lumps(p, 16.0);
  float ragged = clamp((sum - (soft - 1.0)) / (1.0 - (soft - 1.0)), 0.0, 1.0);
  float fine = 0.62 * lumps(p + 0.31, 8.0) + 0.26 * lumps(p, 16.0) + 0.12 * lumps(p, 28.0);
  gl_FragColor = vec4(ragged, fine, soft, sum);
}`;

export const cloudNoise = (): PaintedOnce => new PaintedOnce(new Painter('CloudNoise', { slice: { value: 0 } }, fragmentShader), (gl, painter) => {
  const target = new THREE.WebGL3DRenderTarget(NOISE_SIZE, NOISE_SIZE, NOISE_SIZE, {
    depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  });
  const { texture } = target;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  for (let k = 0; k < NOISE_SIZE; k++) {
    painter.material.uniforms.slice!.value = (k + 0.5) / NOISE_SIZE;
    texture.mipmapsAutoUpdate = k === NOISE_SIZE - 1; // the smaller cubes are made once, from the finished one
    painter.paint(gl, target, k);
  }
  return target;
});
