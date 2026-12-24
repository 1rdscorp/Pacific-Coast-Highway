/** Paints the route map's land and sea from the terrain heights, away from the main thread so driving never stutters. */
import { smoothstep } from '../../core/math';
import { shoreMetres } from '../../map/decode';
import { COASTLINE, DEEP, HIGH_LAND, LOW_LAND, SHADE, SHALLOW, SUNLIT, type Rgb } from './colours';
import type { ReliefRequest } from './relief';

/** Land reaches its upland colour at this height, and the sea its deepest colour this far from the coast, metres. */
const UPLAND = 900;
const OPEN_SEA = 5500;
/** The sea's tint follows the mainland, not every rock offshore: only land this far from the water counts, metres. */
const MAINLAND = 40;
/** Hills are drawn steeper than they are, so ridges read at map size. Light comes from the north-west, as on printed maps. */
const RELIEF_STRETCH = 1.9;
const LIGHT = unit([-1, 1.4, -1]);
/** How strongly slopes darken or brighten, 0..1. */
const LAND_CONTRAST = 0.62;
const SEA_CONTRAST = 0.16;
const COASTLINE_METRES = 20;
/** The picture melts into plain sea along its western edge, metres. */
const EDGE_FADE = 2500;
/** Slopes are measured this many pixels to each side, so the picture needs a border as wide. */
const REACH = 2;

function unit(v: Rgb): Rgb {
  const length = Math.hypot(...v);
  return [v[0] / length, v[1] / length, v[2] / length];
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** `light` is 1 on level ground, less on slopes in shade, more on slopes facing the light. */
function lit(colour: Rgb, light: number, contrast: number): Rgb {
  return light < 1 ? mix(colour, SHADE, (1 - light) * contrast) : mix(colour, SUNLIT, Math.min(light - 1, 1) * contrast);
}

/** Terrain height at every pixel and in the border around the picture. */
function sampleHeights(r: ReliefRequest): Float32Array {
  const tiles = new Map(r.tiles.map((t) => [`${t.level}/${t.i}/${t.j}`, t.heights]));
  const coarseToFine = [...new Set(r.tiles.map((t) => t.level))].sort((a, b) => b - a);
  const w = r.width + 2 * REACH;
  const h = r.height + 2 * REACH;
  const n = r.cells + 3; // samples along a tile, including its own border of one
  const out = new Float32Array(w * h).fill(NaN);
  for (let row = 0; row < h; row++) {
    const z = r.z0 + (row - REACH + 0.5) * r.step;
    for (const level of coarseToFine) { // finer tiles overwrite coarser ones
      const spacing = 1 << level;
      const size = r.cells * spacing;
      const j = Math.floor(z / size);
      const fz = (z - j * size) / spacing + 1;
      const r0 = Math.floor(fz);
      let i = NaN;
      let heights: Float32Array | undefined;
      for (let col = 0; col < w; col++) {
        const x = r.x0 + (col - REACH + 0.5) * r.step;
        const at = Math.floor(x / size);
        if (at !== i) heights = tiles.get(`${level}/${(i = at)}/${j}`);
        if (!heights) continue;
        const fx = (x - at * size) / spacing + 1;
        const c0 = Math.floor(fx);
        const k = r0 * n + c0;
        const top = heights[k]! + (heights[k + 1]! - heights[k]!) * (fx - c0);
        const bottom = heights[k + n]! + (heights[k + n + 1]! - heights[k + n]!) * (fx - c0);
        out[row * w + col] = top + (bottom - top) * (fz - r0);
      }
    }
    // no data far out to sea: carry the sea floor on from the row to the north
    for (let k = row * w; k < (row + 1) * w; k++) if (Number.isNaN(out[k])) out[k] = row > 0 ? out[k - w]! : -1;
  }
  return out;
}

/** Metres from the shoreline at every pixel, positive over water. Outside the shoreline data the height decides. */
function sampleShore(r: ReliefRequest, heights: Float32Array): Float32Array {
  const { shore, shoreBytes } = r;
  const out = new Float32Array(r.width * r.height);
  for (let row = 0, k = 0; row < r.height; row++) {
    const sr = Math.round((r.z0 + (row + 0.5) * r.step - shore.z0) / shore.step);
    for (let col = 0; col < r.width; col++, k++) {
      const sc = Math.round((r.x0 + (col + 0.5) * r.step - shore.x0) / shore.step);
      const known = sr >= 0 && sc >= 0 && sr < shore.h && sc < shore.w;
      const height = heights[(row + REACH) * (r.width + 2 * REACH) + col + REACH]!;
      out[k] = known ? shoreMetres(shoreBytes[sr * shore.w + sc]!) : height < 0 ? 1e4 : -1e4;
    }
  }
  return out;
}

/** Metres to the mainland, however far. Sweeps down and back up, passing distances on from pixel to pixel. */
function distanceToMainland(offshore: Float32Array, w: number, h: number, step: number): Float32Array {
  const d = Float32Array.from(offshore, (v) => (v > -MAINLAND ? 1e6 : 0));
  const pass = (k: number, from: number, metres: number) => {
    if (d[from]! + metres < d[k]!) d[k] = d[from]! + metres;
  };
  for (const way of [1, -1]) {
    for (let a = 1; a < h; a++) {
      const row = way > 0 ? a : h - 1 - a;
      for (let b = 1; b < w - 1; b++) {
        const k = row * w + (way > 0 ? b : w - 1 - b);
        pass(k, k - way, step);
        pass(k, k - way * w, step);
        pass(k, k - way * (w + 1), step * Math.SQRT2);
        pass(k, k - way * (w - 1), step * Math.SQRT2);
      }
    }
  }
  return d;
}

function paint(r: ReliefRequest): ImageData {
  const { width, height, step } = r;
  const heights = sampleHeights(r);
  const offshore = sampleShore(r, heights);
  const away = distanceToMainland(offshore, width, height, step);
  const w = width + 2 * REACH;
  const picture = new ImageData(width, height);
  for (let row = 0, p = 0; row < height; row++) {
    for (let col = 0; col < width; col++, p++) {
      const k = (row + REACH) * w + col + REACH;
      const gx = ((heights[k + REACH]! - heights[k - REACH]!) / (2 * REACH * step)) * RELIEF_STRETCH;
      const gz = ((heights[k + REACH * w]! - heights[k - REACH * w]!) / (2 * REACH * step)) * RELIEF_STRETCH;
      const light = (-gx * LIGHT[0] + LIGHT[1] - gz * LIGHT[2]) / Math.hypot(gx, 1, gz) / LIGHT[1];
      const land = lit(mix(LOW_LAND, HIGH_LAND, smoothstep(0, UPLAND, heights[k]!)), light, LAND_CONTRAST);
      const sea = lit(mix(SHALLOW, DEEP, smoothstep(0, OPEN_SEA, away[p]!)), light, SEA_CONTRAST);
      const water = smoothstep(-step * 0.6, step * 0.6, offshore[p]!);
      const line = 0.75 * (1 - smoothstep(COASTLINE_METRES * 0.4, COASTLINE_METRES, Math.abs(offshore[p]!)));
      const colour = mix(mix(land, sea, water), COASTLINE, line);
      for (let c = 0; c < 3; c++) picture.data[p * 4 + c] = colour[c]!;
      picture.data[p * 4 + 3] = 255 * Math.max(1 - water, smoothstep(0, EDGE_FADE, col * step));
    }
  }
  return picture;
}

self.onmessage = async (e: MessageEvent<ReliefRequest>) => {
  const image = await createImageBitmap(paint(e.data));
  (self as unknown as Worker).postMessage(image, [image]);
};
