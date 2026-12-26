/** Four soft wisps of dust, two by two in one picture. The shader turns them and wears them away, so no two puffs look alike. */
import * as THREE from 'three';
import { clamp, smoothstep } from '../core/math';
import { cloud, CLOUD_SIZE } from '../world/terrain/noise';

/** Pixels along one side of a wisp. */
const SIZE = 128;
/** How far the outline of a wisp is pulled about, as a share of its radius. */
const RAGGED = 0.5;
/** Pixels over which the slope of the density is measured: bigger is rounder, smaller shows finer folds. */
const FOLD = 5;

/** One picture for all: dust, smoke and the mist of a wet road are drawn with it. */
let made: THREE.DataTexture | null = null;

/** Alpha: density, 0 at the rim. Red and green: which way the outside of the cloud faces, right and up (0.5 = towards us). */
export function makePuffs(): THREE.DataTexture {
  if (made) return made;
  const data = new Uint8Array(4 * SIZE * SIZE * 4);
  for (let n = 0; n < 4; n++) {
    const wisp = density(cloud(1200 + n), cloud(3400 + n));
    const at = (x: number, y: number) => wisp[clamp(y, 0, SIZE - 1) * SIZE + clamp(x, 0, SIZE - 1)]!;
    const byte = (v: number) => 255 * clamp(v, 0, 1);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const o = ((y + (n >> 1) * SIZE) * 2 * SIZE + x + (n & 1) * SIZE) * 4;
        data[o] = byte(0.5 + 1.6 * (at(x - FOLD, y) - at(x + FOLD, y)));
        data[o + 1] = byte(0.5 + 1.6 * (at(x, y - FOLD) - at(x, y + FOLD)));
        data[o + 3] = byte(at(x, y));
      }
    }
  }
  const t = new THREE.DataTexture(data, 2 * SIZE, 2 * SIZE, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return (made = t);
}

/** A ball that gets thinner outwards, made uneven by one cloud pattern and pulled out of shape by another. */
function density(billows: Float32Array, pull: Float32Array): Float32Array {
  const out = new Float32Array(SIZE * SIZE);
  const read = (c: Float32Array, x: number, y: number) => c[(y % CLOUD_SIZE) * CLOUD_SIZE + (x % CLOUD_SIZE)]!;
  for (let y = 0, k = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++, k++) {
      const u = (2 * x + 1) / SIZE - 1;
      const v = (2 * y + 1) / SIZE - 1;
      const ball = Math.hypot(u + RAGGED * (read(pull, x, y) - 0.5), v + RAGGED * (read(pull, x + 40, y + 70) - 0.5));
      out[k] = smoothstep(0.98, 0.1, ball) * smoothstep(0.96, 0.8, Math.hypot(u, v)) * (0.5 + 0.7 * read(billows, x, y));
    }
  }
  return out;
}
