/**
 * A small picture of tiling cloudy noise. Used at several sizes to break up anything that would look
 * regular. Because it is a real texture the graphics card smooths it with distance, so it never shimmers.
 */
import * as THREE from 'three';
import { clamp, lerp, random } from '../../core/math';

const SIZE = 256;
/** Blotches per tile in each channel: red and green broad, blue medium, alpha fine. Each is made of `octaves` layers. */
const CHANNELS = [{ cells: 4, octaves: 5 }, { cells: 4, octaves: 5 }, { cells: 16, octaves: 3 }, { cells: 64, octaves: 1 }];
/** Stretches the values so they use most of 0..1; the average stays one half. */
const CONTRAST = 1.7;

export function makeNoiseTexture(anisotropy: number): THREE.DataTexture {
  const data = new Uint8Array(SIZE * SIZE * 4);
  CHANNELS.forEach(({ cells, octaves }, channel) => {
    const sum = new Float32Array(SIZE * SIZE);
    for (let o = 0; o < octaves; o++) addLayer(sum, cells << o, 0.5 ** (o + 1), 71 * channel + 13 * o + 5);
    const mean = sum.reduce((a, b) => a + b, 0) / sum.length;
    const gain = CONTRAST / (1 - 0.5 ** octaves);
    for (let k = 0; k < sum.length; k++) data[k * 4 + channel] = clamp((sum[k]! - mean) * gain + 0.5, 0, 1) * 255;
  });
  const t = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

/** Adds random values on a coarse grid, smoothly joined up and wrapping round at the edges. */
function addLayer(sum: Float32Array, cells: number, weight: number, seed: number): void {
  const next = random(seed);
  const grid = Float32Array.from({ length: cells * cells }, next);
  const ease = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0, k = 0; y < SIZE; y++) {
    const v = (y / SIZE) * cells;
    const r0 = Math.floor(v);
    const r1 = (r0 + 1) % cells;
    const fv = ease(v - r0);
    for (let x = 0; x < SIZE; x++, k++) {
      const u = (x / SIZE) * cells;
      const c0 = Math.floor(u);
      const c1 = (c0 + 1) % cells;
      const fu = ease(u - c0);
      const top = lerp(grid[r0 * cells + c0]!, grid[r0 * cells + c1]!, fu);
      const low = lerp(grid[r1 * cells + c0]!, grid[r1 * cells + c1]!, fu);
      sum[k]! += lerp(top, low, fv) * weight;
    }
  }
}
