/**
 * What the fog bank is torn and rolled by: a picture of noise that fits together with itself on all sides, as plain numbers and always the same one. Shaders
 * read it as a texture (FogMap.ts) and scripts by `lookUp`, so what the driver sees is what auto-drive goes by.
 *
 * Red has the thicker and thinner parts, green long swells, blue lumps that are round on top with creases in between, alpha fine lumps. All of them have an
 * average of 0.5.
 */
import { clamp, random } from '../../core/math';

/** Texels from one side to the other. */
export const FOG_NOISE_SIZE = 256;
/**
 * How many waves the coarsest layer has from side to side, how many layers there are, each twice as fine, and what is left of the strength from one to the
 * next.
 */
const CHANNELS = [
  { cells: 4, layers: 4, left: 0.5, lumps: false }, { cells: 4, layers: 2, left: 0.4, lumps: false },
  { cells: 5, layers: 3, left: 0.45, lumps: true }, { cells: 7, layers: 3, left: 0.5, lumps: true },
];
/** The numbers spread around their average by so much, as a standard deviation. */
const SPREAD = 0.2;

let made: Float32Array | null = null;

/** Four numbers from 0 to 1 for every texel, row by row. Nobody may change them. */
export function fogNoise(): Float32Array {
  if (made) return made;
  const size = FOG_NOISE_SIZE ** 2;
  const data = new Float32Array(size * 4);
  CHANNELS.forEach(({ cells, layers, left, lumps }, channel) => {
    const sum = new Float32Array(size);
    for (let k = 0; k < layers; k++) addLayer(sum, cells << k, left ** k, 97 * channel + 31 * k + 3, lumps);
    const mean = sum.reduce((a, b) => a + b, 0) / size;
    const spread = Math.sqrt(sum.reduce((a, b) => a + (b - mean) ** 2, 0) / size);
    for (let k = 0; k < size; k++) data[k * 4 + channel] = clamp(0.5 + ((sum[k]! - mean) * SPREAD) / spread, 0, 1);
  });
  return (made = data);
}

const ease = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Adds smooth waves (gradient noise after K. Perlin), wrapping round at the edges. */
function addLayer(sum: Float32Array, cells: number, weight: number, seed: number, lumps: boolean): void {
  const next = random(seed);
  const turns = Float32Array.from({ length: cells * cells }, () => next() * 2 * Math.PI);
  const [east, south] = [turns.map(Math.cos), turns.map(Math.sin)];
  for (let y = 0, k = 0; y < FOG_NOISE_SIZE; y++) {
    const v = ((y + 0.5) / FOG_NOISE_SIZE) * cells;
    const r0 = Math.floor(v);
    const fv = v - r0;
    const [top, low, ev] = [r0 * cells, ((r0 + 1) % cells) * cells, ease(fv)];
    for (let x = 0; x < FOG_NOISE_SIZE; x++, k++) {
      const u = ((x + 0.5) / FOG_NOISE_SIZE) * cells;
      const c0 = Math.floor(u);
      const c1 = (c0 + 1) % cells;
      const fu = u - c0;
      const eu = ease(fu);
      const a = east[top + c0]! * fu + south[top + c0]! * fv;
      const b = east[top + c1]! * (fu - 1) + south[top + c1]! * fv;
      const c = east[low + c0]! * fu + south[low + c0]! * (fv - 1);
      const d = east[low + c1]! * (fu - 1) + south[low + c1]! * (fv - 1);
      const n = a + (b - a) * eu + (c + (d - c) * eu - a - (b - a) * eu) * ev;
      sum[k]! += weight * (lumps ? Math.sqrt(n * n + 0.002) : n);
    }
  }
}

/** One channel at a place on the picture, where 1 is once from side to side: as a graphics card reads it, between the four nearest texels. */
export function lookUp(channel: number, u: number, v: number): number {
  const data = fogNoise();
  const x = (u - Math.floor(u)) * FOG_NOISE_SIZE - 0.5;
  const y = (v - Math.floor(v)) * FOG_NOISE_SIZE - 0.5;
  const [c, r] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [x - c, y - r];
  const at = (i: number, j: number) => data[(((r + j) & (FOG_NOISE_SIZE - 1)) * FOG_NOISE_SIZE + ((c + i) & (FOG_NOISE_SIZE - 1))) * 4 + channel]!;
  return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy;
}
