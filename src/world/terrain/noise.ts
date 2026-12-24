/** A small seamless cloud-like texture. The ground shader uses it for hummocks, ragged edges and large patches. */
import * as THREE from 'three';
import { random } from '../../core/math';

export const CLOUD_SIZE = 128;
/** Waves per side of the first layer; each further layer doubles them at a little over half the strength. */
const FIRST = 4;
const LAYERS = 5;
const FALLOFF = 0.56;
/** Stored slope = height change over two pixels times this. As large as fits into a byte. */
const SLOPE_SCALE = 2.2;
/** Turns a stored slope (after removing the 0.5) into height change per repeat of the texture. */
export const NOISE_SLOPE = CLOUD_SIZE / 2 / SLOPE_SCALE;

/** Red: height 0..1. Green and blue: its slope along u and v (0.5 = level). Alpha: a second, unrelated pattern. */
export function makeNoise(): THREE.DataTexture {
  const a = cloud(7919);
  const b = cloud(104729);
  const data = new Uint8Array(CLOUD_SIZE * CLOUD_SIZE * 4);
  const at = (x: number, y: number) => a[((y + CLOUD_SIZE) % CLOUD_SIZE) * CLOUD_SIZE + ((x + CLOUD_SIZE) % CLOUD_SIZE)]!;
  const byte = (v: number) => Math.round(Math.min(Math.max(v, 0), 1) * 255);
  for (let y = 0, k = 0; y < CLOUD_SIZE; y++) {
    for (let x = 0; x < CLOUD_SIZE; x++, k += 4) {
      data[k] = byte(at(x, y));
      data[k + 1] = byte(0.5 + (at(x + 1, y) - at(x - 1, y)) * SLOPE_SCALE);
      data[k + 2] = byte(0.5 + (at(x, y + 1) - at(x, y - 1)) * SLOPE_SCALE);
      data[k + 3] = byte(b[y * CLOUD_SIZE + x]!);
    }
  }
  const t = new THREE.DataTexture(data, CLOUD_SIZE, CLOUD_SIZE, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Layers of smooth random bumps that repeat without a seam, scaled to 0..1. */
export function cloud(seed: number): Float32Array {
  const rnd = random(seed);
  const out = new Float32Array(CLOUD_SIZE * CLOUD_SIZE);
  let strength = 1;
  for (let layer = 0; layer < LAYERS; layer++, strength *= FALLOFF) {
    const n = FIRST << layer;
    const grid = Float32Array.from({ length: n * n }, rnd);
    for (let y = 0, k = 0; y < CLOUD_SIZE; y++) {
      const gy = (y / CLOUD_SIZE) * n;
      const y0 = Math.floor(gy);
      const fy = ease(gy - y0);
      const r0 = y0 * n;
      const r1 = ((y0 + 1) % n) * n;
      for (let x = 0; x < CLOUD_SIZE; x++, k++) {
        const gx = (x / CLOUD_SIZE) * n;
        const x0 = Math.floor(gx);
        const x1 = (x0 + 1) % n;
        const fx = ease(gx - x0);
        const top = grid[r0 + x0]! + (grid[r0 + x1]! - grid[r0 + x0]!) * fx;
        const low = grid[r1 + x0]! + (grid[r1 + x1]! - grid[r1 + x0]!) * fx;
        out[k]! += (top + (low - top) * fy) * strength;
      }
    }
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of out) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return out.map((v) => (v - lo) / (hi - lo));
}

const ease = (t: number): number => t * t * (3 - 2 * t);
