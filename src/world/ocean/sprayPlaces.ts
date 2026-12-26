/**
 * Where water is thrown up: places at the foot of rocks and cliffs that face the swell, on which waves break. They come from surf.bin alone. Whether a place is
 * rock or beach is not known here; Spray.ts asks the land about that. Plain numbers only: a worker does this, and tests can.
 */
import type { SurfMap } from '../../map/surf';

/** Metres between two places. */
const APART = 13;
/** The least chance of breaking waves, times the share of the swell that gets there, and how squarely the shore must face it (1 is straight on). */
const LEAST = { force: 0.16, facing: 0.12 };

/** Numbers of one place: map position, way out from the rock (east and south, one unit long), and how hard waves hit there, 0 to 1. */
export const PLACE_NUMBERS = 5;

export function findSprayPlaces({ bytes, x0, z0, step, w, h }: SurfMap, [east, south]: readonly [number, number]): Float32Array {
  const found: number[][] = [];
  const edge = step * 4 * 1.2; // the first cells outside of the water line, in the quarters of a metre that the map counts in
  for (let r = 1; r < h - 1; r++) {
    for (let c = 1; c < w - 1; c++) {
      const k = (r * w + c) * 4;
      const line = bytes[k]! - 128;
      if (line <= 0 || line > edge) continue;
      const force = (bytes[k + 1]! * bytes[k + 3]!) / 65_025;
      if (force < LEAST.force) continue;
      const [gx, gz] = [bytes[k + 4]! - bytes[k - 4]!, bytes[k + 4 * w]! - bytes[k - 4 * w]!];
      const length = Math.hypot(gx, gz);
      if (!length) continue;
      const [ox, oz] = [gx / length, gz / length];
      const facing = -(ox * east + oz * south);
      if (facing < LEAST.facing) continue;
      const away = line / 4;
      found.push([x0 + c * step - ox * away, z0 + r * step - oz * away, ox, oz, Math.min(1, force * (0.45 + 0.75 * facing))]);
    }
  }
  // the strongest first, and nothing too close to what is there already
  found.sort((a, b) => b[4]! - a[4]!);
  const taken = new Map<string, number[][]>();
  const out: number[] = [];
  for (const place of found) {
    const [i, j] = [Math.floor(place[0]! / APART), Math.floor(place[1]! / APART)];
    const near = [-1, 0, 1].flatMap((di) => [-1, 0, 1].flatMap((dj) => taken.get(`${i + di}/${j + dj}`) ?? []));
    if (near.some((p) => Math.hypot(p[0]! - place[0]!, p[1]! - place[1]!) < APART)) continue;
    const here = taken.get(`${i}/${j}`);
    if (here) here.push(place);
    else taken.set(`${i}/${j}`, [place]);
    out.push(...place);
  }
  return Float32Array.from(out);
}
