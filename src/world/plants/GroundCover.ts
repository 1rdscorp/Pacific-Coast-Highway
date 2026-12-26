/**
 * Reads what grows at a place from the aerial photo and the survey's land-cover weights.
 *
 * The photo shows single bushes and trees, so plants are put where dark leafy spots really are, and take
 * their colour from it. The rules were tuned against the photos of known places along the route:
 *   green and mottled                broadleaf trees along creeks
 *   dark, colourless and mottled     conifers
 *   dark or lush, and smooth         tall thickets
 *   green or grey, middling bright   coastal scrub, taller where the photo is mottled
 *   yellow or brown                  grass
 *   bright and colourless, or bare   nothing
 */
import { clamp, smoothstep } from '../../core/math';
import type { MapSection, TileData } from '../../map/MapSection';
import { LOOK } from '../terrain/groundLook';

/** What one spot is like. Weights run from 0 to 1. */
export interface Spot {
  /** Average photo colour of the nearest three metres, 0..255. */
  r: number; g: number; b: number;
  bare: number;
  scrub: number;
  grass: number;
  conifer: number;
  broadleaf: number;
  thicket: number;
  /** How green (positive) or brown (negative) the spot is, about -0.1 to 0.2. */
  greenness: number;
  /** How much darker than its surroundings, -1 to 1 or so: dark spots are the bushes themselves. */
  darkness: number;
  /** Tall plants throw shadows and make the photo mottled; a smooth photo means low plants. */
  tallness: number;
}

/** Metres of photo read beyond the square, for averages near its edge. */
const PAD = 7;
/** Coarser photos show less mottling; this evens it out. By tile level. */
const MOTTLE_BY_LEVEL = [1, 1, 1.1, 2.7, 6, 6, 6];

/** Returns RGBA pixels, one per metre, row by row from the north-west, and the level of the photo used. */
export type PhotoReader = (x0: number, z0: number, metres: number, tile: TileData) => { rgba: Uint8ClampedArray; level: number };

export class GroundCover {
  private rgba: Uint8ClampedArray = new Uint8ClampedArray(0);
  private side = 0;
  private x0 = 0;
  private z0 = 0;
  private scale = 1;
  private tile: TileData | null = null;
  /** Brightness per pixel, 0..255. */
  private light = new Float32Array(0);
  /** Running sums of brightness and of mottling: the average of any rectangle then takes four lookups. */
  private lightSum = new Float64Array(0);
  private mottleSum = new Float64Array(0);

  constructor(private readonly cells: number, private readonly readPhoto: PhotoReader) {}

  /** Loads the photo of a square, `metres` wide, that lies inside `tile`. */
  load(x0: number, z0: number, metres: number, tile: TileData): void {
    const n = (this.side = metres + 2 * PAD);
    this.x0 = x0 - PAD;
    this.z0 = z0 - PAD;
    this.tile = tile;
    const photo = this.readPhoto(this.x0, this.z0, n, tile);
    this.rgba = photo.rgba;
    this.scale = MOTTLE_BY_LEVEL[photo.level] ?? 1;
    if (this.light.length < n * n) {
      this.light = new Float32Array(n * n);
      this.lightSum = new Float64Array((n + 1) * (n + 1));
      this.mottleSum = new Float64Array((n + 1) * (n + 1));
    }
    fillGaps(this.rgba, n);
    for (let k = 0, o = 0; k < n * n; k++, o += 4) this.light[k] = this.rgba[o]! * 0.3 + this.rgba[o + 1]! * 0.59 + this.rgba[o + 2]! * 0.11;
    addUp(this.lightSum, n, (_, __, k) => this.light[k]!);
    addUp(this.mottleSum, n, (r, c, k) => (this.light[k]! - this.mean(this.lightSum, r, c, 2)) ** 2);
  }

  /** Average over the pixels up to `reach` away from (r, c), cut off at the edge of the picture. */
  private mean(sums: Float64Array, r: number, c: number, reach: number): number {
    const n = this.side;
    const r0 = Math.max(0, r - reach);
    const r1 = Math.min(n, r + reach + 1);
    const c0 = Math.max(0, c - reach);
    const c1 = Math.min(n, c + reach + 1);
    const top = r0 * (n + 1);
    const bottom = r1 * (n + 1);
    return (sums[bottom + c1]! - sums[top + c1]! - sums[bottom + c0]! + sums[top + c0]!) / ((r1 - r0) * (c1 - c0));
  }

  /** Describes the spot at a map position inside the loaded square. */
  at(x: number, z: number, slope: number, out: Spot): Spot {
    const n = this.side;
    const c = clamp(Math.floor(x - this.x0), 1, n - 2);
    const r = clamp(Math.floor(z - this.z0), 1, n - 2);
    let red = 0;
    let green = 0;
    let blue = 0;
    for (let j = r - 1; j <= r + 1; j++) {
      for (let i = c - 1; i <= c + 1; i++) {
        const k = (j * n + i) * 4;
        red += this.rgba[k]!;
        green += this.rgba[k + 1]!;
        blue += this.rgba[k + 2]!;
      }
    }
    out.r = red /= 9;
    out.g = green /= 9;
    out.b = blue /= 9;
    const light = red * 0.3 + green * 0.59 + blue * 0.11;
    const colourful = (Math.max(red, green, blue) - Math.min(red, green, blue)) / Math.max(red, green, blue, 1);
    const greenness = (green - red) / Math.max(light, 1);
    const around = this.mean(this.lightSum, r, c, 4);
    const mottled = Math.sqrt(Math.max(0, this.mean(this.mottleSum, r, c, 4))) * this.scale;

    const t = this.tile!;
    const row = clamp(Math.round((z - t.z0) / t.spacing), 0, this.cells);
    const col = clamp(Math.round((x - t.x0) / t.spacing), 0, this.cells);
    const k = (row * (this.cells + 1) + col) * 4;
    const ground = t.attributes.ground;
    const rock = ground[k]! / 255;
    const sand = ground[k + 1]! / 255;
    const earth = ground[k + 2]! / 255;
    const leaves = ground[k + 3]! / 255;

    const paved = smoothstep(0.15, 0.09, colourful) * smoothstep(120, 150, light);
    // the map marks dry pasture as bare too: on gentle ground it is grass, and the ground is painted so
    const soil = smoothstep(0.3, 0.9, earth) * smoothstep(135, 165, light) * smoothstep(...LOOK.bareSoilSlope, slope);
    out.bare = Math.max(smoothstep(0.35, 0.8, rock) * smoothstep(100, 150, light), sand, soil, paved);
    const dark = smoothstep(102, 86, around) * smoothstep(0.25, 0.5, leaves);
    const foothold = smoothstep(1.15, 0.8, slope);
    out.broadleaf = smoothstep(0.05, 0.09, greenness) * smoothstep(6.7, 8.2, mottled) * smoothstep(0.5, 0.75, leaves) * smoothstep(128, 116, around) * foothold;
    out.conifer = dark * Math.max(smoothstep(3.5, 5.5, mottled) * smoothstep(0.19, 0.15, colourful), smoothstep(7, 9, mottled)) * foothold * (1 - out.broadleaf * 0.6);
    out.thicket = Math.max(dark * (1 - out.conifer), out.broadleaf, smoothstep(0.13, 0.19, greenness) * smoothstep(0.7, 0.9, leaves) * smoothstep(125, 105, around) * 0.7);
    const scrub = smoothstep(-0.07, 0.02, greenness) * smoothstep(168, 122, light);
    out.scrub = scrub * (1 - out.bare);
    out.grass = (1 - scrub) * (1 - out.bare);
    out.greenness = greenness;
    out.darkness = clamp((around - this.light[r * n + c]!) / Math.max(mottled, 3), -2, 2);
    out.tallness = smoothstep(2, 8, mottled);
    return out;
  }
}

/** Fills a table where entry (r, c) is the sum of all values above and to the left of pixel (r, c). */
function addUp(sums: Float64Array, n: number, value: (r: number, c: number, k: number) => number): void {
  sums.fill(0, 0, n + 1);
  for (let r = 0, k = 0; r < n; r++) {
    const start = (r + 1) * (n + 1);
    sums[start] = 0;
    let row = 0;
    for (let c = 0; c < n; c++, k++) {
      row += value(r, c, k);
      sums[start + c + 1] = sums[start + c - n]! + row;
    }
  }
}

/** Where no photo has arrived yet the pixels are clear: repeat the nearest ones inside the square. */
function fillGaps(rgba: Uint8ClampedArray, n: number): void {
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const o = (r * n + c) * 4;
      if (rgba[o + 3] === 255) continue;
      const from = (clamp(r, PAD, n - PAD - 1) * n + clamp(c, PAD, n - PAD - 1)) * 4;
      for (let k = 0; k < 4; k++) rgba[o + k] = rgba[from + k]!;
    }
  }
}

/** Reads the ground photo of loaded terrain through a small canvas. */
export function canvasReader(section: MapSection): PhotoReader {
  const canvas = new OffscreenCanvas(1, 1);
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  return (x0, z0, metres, tile) => {
    if (canvas.width !== metres) canvas.width = canvas.height = metres;
    else pen.clearRect(0, 0, metres, metres);
    pen.imageSmoothingQuality = 'medium';
    const level = tile.photo ? tile.level : tile.level + 1; // the finest tiles share their parent's photo
    // the coarser photo first: it fills in where the sharper one ends
    for (let l = level + 1; l >= level; l--) {
      const size = section.manifest.terrain.cells << l;
      for (let j = Math.floor(z0 / size); j * size < z0 + metres; j++) {
        for (let i = Math.floor(x0 / size); i * size < x0 + metres; i++) {
          const photo = section.tile(l, i, j)?.photo;
          if (!photo) continue;
          const px = photo.width / size;
          const west = Math.max(x0, i * size);
          const north = Math.max(z0, j * size);
          const w = Math.min(x0 + metres, (i + 1) * size) - west;
          const h = Math.min(z0 + metres, (j + 1) * size) - north;
          pen.drawImage(photo, (west - i * size) * px, (north - j * size) * px, w * px, h * px, west - x0, north - z0, w, h);
        }
      }
    }
    return { rgba: pen.getImageData(0, 0, metres, metres).data, level };
  };
}
