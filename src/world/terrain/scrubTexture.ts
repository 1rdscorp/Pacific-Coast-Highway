/**
 * A seamless pattern of bushes seen from above. From some way off a hillside of coastal scrub is a mosaic of low crowns, each with a colour of its own, ragged at the edge and
 * full of small light and dark tufts. Far beyond the last plant that is drawn as such, this pattern stands in for all of them.
 */
import * as THREE from 'three';
import { random } from '../../core/math';
import { cloud, CLOUD_SIZE } from './noise';

const SIZE = 512;
/** Bushes on one repeat of the pattern, and half their width in pixels: small ones are the most common. */
const COUNT = 420;
const RADIUS = [9, 34] as const;
/** How far twigs reach out of the outline of a bush and stay behind it, as a share of its radius; and how deep the dents between the tufts on it are, as a share of its height. */
const RAGGED = 0.9;
const TUFTS = 0.5;
/** How much one tuft of leaves differs in tone from the next, where 1 is the whole range between two bushes. */
const LEAVES = 0.55;
/** Stored slope = height change over two pixels times this. Steeper places are cut off. */
const SLOPE_SCALE = 5;
/** Turns a stored slope (after removing the 0.5) into height change per repeat of the texture. */
export const SCRUB_SLOPE = SIZE / 2 / SLOPE_SCALE;

/** Number of a pixel in a pattern that goes on at its edges. Works because both sizes are powers of two. */
const pixel = (x: number, y: number): number => (y & (SIZE - 1)) * SIZE + (x & (SIZE - 1));
const inCloud = (x: number, y: number): number => (y & (CLOUD_SIZE - 1)) * CLOUD_SIZE + (x & (CLOUD_SIZE - 1));

/** Red: height, 0 in the gaps, up to 1 on the largest bush. Green and blue: its slope along u and v (0.5 = level). Alpha: the tone of the leaves, 0..1, another one for each bush. */
export function makeScrub(): THREE.DataTexture {
  const { height, tone } = scrub();
  const data = new Uint8ClampedArray(SIZE * SIZE * 4); // which rounds, and cuts off what is too much
  for (let y = 0, k = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++, k += 4) {
      const at = y * SIZE + x;
      data[k] = 255 * height[at]!;
      data[k + 1] = 255 * (0.5 + (height[pixel(x + 1, y)]! - height[pixel(x - 1, y)]!) * SLOPE_SCALE);
      data[k + 2] = 255 * (0.5 + (height[pixel(x, y + 1)]! - height[pixel(x, y - 1)]!) * SLOPE_SCALE);
      data[k + 3] = 255 * tone[at]!;
    }
  }
  const t = new THREE.DataTexture(new Uint8Array(data.buffer), SIZE, SIZE, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Flat domes thrown at random on a square that goes on at its edges, with tufts on them; where two overlap, the higher one shows. */
export function scrub(): { height: Float32Array; tone: Float32Array } {
  const rnd = random(4711);
  const rough = cloud(31337);
  const height = new Float32Array(SIZE * SIZE);
  const tone = new Float32Array(SIZE * SIZE).fill(0.5);
  for (let n = 0; n < COUNT; n++) {
    const [cx, cy, own] = [rnd() * SIZE, rnd() * SIZE, rnd()];
    // every bush has its tufts from another place, or one would see how often that pattern repeats
    const [left, up] = [Math.floor(rnd() * CLOUD_SIZE), Math.floor(rnd() * CLOUD_SIZE)];
    const radius = RADIUS[0] + (RADIUS[1] - RADIUS[0]) * rnd() ** 2.2;
    const tall = (radius / RADIUS[1]) ** 0.7 * (0.7 + 0.3 * rnd());
    const [turn, flat] = [rnd() * Math.PI, 0.6 + 0.4 * rnd()];
    const [cos, sin] = [Math.cos(turn) / radius, Math.sin(turn) / radius];
    const reach = Math.ceil(radius * (1 + RAGGED / 2));
    const [x0, y0] = [Math.floor(cx), Math.floor(cy)];
    for (let y = y0 - reach; y <= y0 + reach; y++) {
      const dy = y + 0.5 - cy;
      for (let x = x0 - reach; x <= x0 + reach; x++) {
        const dx = x + 0.5 - cx;
        const along = dx * cos + dy * sin;
        const across = (dy * cos - dx * sin) / flat;
        const out = Math.sqrt(along * along + across * across) + RAGGED * (rough[inCloud(x + left, y + up)]! - 0.5);
        if (out >= 1) continue;
        const fine = rough[inCloud(2 * x + left, 2 * y + up)]! - 0.5;
        const h = tall * (out > 0 ? 1 - out * out * out : 1) * (1 - TUFTS * (0.5 - fine));
        const k = pixel(x, y);
        if (h <= height[k]!) continue;
        height[k] = h;
        tone[k] = 0.5 + (1 - LEAVES) * (own - 0.5) + LEAVES * fine;
      }
    }
  }
  return { height, tone };
}
