/**
 * A small tiling picture of cloudy noise, as plain numbers: always the same one. The road's shader reads it as a texture, and map/puddles.ts reads it for the
 * tyres, so that what one sees is what one drives through.
 */
import { clamp, lerp, random } from './math';

/** Texels from one side to the other. */
export const NOISE_SIZE = 256;
/** Blotches per tile in each channel: red and green broad, blue medium, alpha fine. Each is made of `octaves` layers. */
const CHANNELS = [{ cells: 4, octaves: 5 }, { cells: 4, octaves: 5 }, { cells: 16, octaves: 3 }, { cells: 64, octaves: 1 }];
/** Stretches the values so they use most of 0..1; the average stays one half. */
const CONTRAST = 1.7;

let made: Uint8Array<ArrayBuffer> | null = null;

/** Four bytes for every texel, row by row. Nobody may change them. */
export function cloudyNoise(): Uint8Array<ArrayBuffer> {
  if (made) return made;
  const data = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4);
  CHANNELS.forEach(({ cells, octaves }, channel) => {
    const sum = new Float32Array(NOISE_SIZE * NOISE_SIZE);
    for (let o = 0; o < octaves; o++) addLayer(sum, cells << o, 0.5 ** (o + 1), 71 * channel + 13 * o + 5);
    const mean = sum.reduce((a, b) => a + b, 0) / sum.length;
    const gain = CONTRAST / (1 - 0.5 ** octaves);
    for (let k = 0; k < sum.length; k++) data[k * 4 + channel] = clamp((sum[k]! - mean) * gain + 0.5, 0, 1) * 255;
  });
  return (made = data);
}

/** Adds random values on a coarse grid, smoothly joined up and wrapping round at the edges. */
function addLayer(sum: Float32Array, cells: number, weight: number, seed: number): void {
  const next = random(seed);
  const grid = Float32Array.from({ length: cells * cells }, next);
  const ease = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0, k = 0; y < NOISE_SIZE; y++) {
    const v = (y / NOISE_SIZE) * cells;
    const r0 = Math.floor(v);
    const r1 = (r0 + 1) % cells;
    const fv = ease(v - r0);
    for (let x = 0; x < NOISE_SIZE; x++, k++) {
      const u = (x / NOISE_SIZE) * cells;
      const c0 = Math.floor(u);
      const c1 = (c0 + 1) % cells;
      const fu = ease(u - c0);
      const top = lerp(grid[r0 * cells + c0]!, grid[r0 * cells + c1]!, fu);
      const low = lerp(grid[r1 * cells + c0]!, grid[r1 * cells + c1]!, fu);
      sum[k]! += lerp(top, low, fv) * weight;
    }
  }
}
