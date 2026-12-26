// A page with pictures of leaves that tools/plants has made, on which there is room for pictures of the whole plant.
import { readFileSync } from 'node:fs';
import { readPng } from '../../shared/pictures.mjs';
import { webp } from './webp.mjs';

/** Repeatable random numbers, so every build makes the same plants: those of src/core/math.ts. */
export function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const mix = (a, b, t) => a + (b - a) * t;

export class Picture {
  /** Colours as in any picture, 0 to 1, with alpha: four numbers for each pixel. `plant` is the name of the one that wears it. */
  constructor(plant, width, height) {
    this.plant = plant;
    this.width = width;
    this.height = height;
    this.data = new Float32Array(width * height * 4);
  }

  /** The page of a plant as tools/plants/build.py has made it. */
  static from(folder, plant) {
    const { width, height, values } = readPng(readFileSync(`${folder}${plant}.png`));
    const page = new Picture(plant, width, height);
    values.forEach((v, k) => (page.data[k] = v / 255));
    return page;
  }

  webp(quality) {
    const rgba = this.data.slice();
    bleed(rgba, this.width, this.height);
    return webp(this.plant, { width: this.width, height: this.height, data: Uint8Array.from(rgba, (v) => Math.round(Math.min(1, Math.max(0, v)) * 255)) }, quality);
  }
}

/** Spreads leaf colour into the empty pixels around it, or distant leaves would get dark outlines. */
function bleed(p, w, h) {
  let edge = [];
  const done = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) if (p[k * 4 + 3] > 0) { done[k] = 1; edge.push(k); }
  while (edge.length) {
    const next = [];
    for (const k of edge) {
      const x = k % w;
      const y = (k - x) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [i, j] = [x + dx, y + dy];
        if (i < 0 || j < 0 || i >= w || j >= h || done[j * w + i]) continue;
        const o = j * w + i;
        done[o] = 1;
        for (let c = 0; c < 3; c++) p[o * 4 + c] = p[k * 4 + c];
        next.push(o);
      }
    }
    edge = next;
  }
}
