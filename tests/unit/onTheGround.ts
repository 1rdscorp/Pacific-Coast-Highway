/** Vehicles as rectangles on the map: whether two of them touch, and whether one is where it belongs. */
import type { RoadPath } from '../../src/map/RoadPath';
import type { Driven } from '../../src/traffic/Traffic';

/** Its middle, the way it points, and half its length and width, metres. */
export interface Box { x: number; z: number; ux: number; uz: number; a: number; b: number }

export function boxOf({ position, quaternion: { x, y, z, w }, kind }: Driven): Box {
  const [ax, az] = [2 * (x * z + w * y), 1 - 2 * (x * x + y * y)];
  const long = Math.hypot(ax, az);
  const [ux, uz] = [ax / long, az / long];
  const middle = kind.ahead - kind.length / 2;
  return { x: position.x + ux * middle, z: position.z + uz * middle, ux, uz, a: kind.length / 2, b: kind.width / 2 };
}

/** Something that stands along the road. */
export function boxAt(road: RoadPath, s: number, d: number, length: number, width: number): Box {
  const p = road.at(s);
  return { x: p.x - p.tz * d, z: p.z + p.tx * d, ux: p.tx, uz: p.tz, a: length / 2, b: width / 2 };
}

/** Metres between two of them: below 0 they overlap. */
export function between(p: Box, q: Box): number {
  let most = -Infinity;
  const [dx, dz] = [q.x - p.x, q.z - p.z];
  for (const [one, other] of [[p, q], [q, p]] as const) {
    for (const [nx, nz, half] of [[one.ux, one.uz, one.a], [-one.uz, one.ux, one.b]] as const) {
      const reach = other.a * Math.abs(other.ux * nx + other.uz * nz) + other.b * Math.abs(-other.uz * nx + other.ux * nz);
      most = Math.max(most, Math.abs(dx * nx + dz * nz) - half - reach);
    }
  }
  return most;
}

/** How far its corners reach over the centreline, and beyond the outer edge of the road on its own side, as seen by its driver, metres. Below 0 they do not. */
export function reaches(road: RoadPath, { x, z, ux, uz, a, b }: Box, way: 1 | -1): { over: number; out: number } {
  let [over, out] = [-Infinity, -Infinity];
  for (const f of [1, -1]) for (const g of [1, -1]) {
    const at = road.locate(x + ux * a * f - uz * b * g, z + uz * a * f + ux * b * g, 40);
    if (!at) continue;
    over = Math.max(over, -at.d * way);
    out = Math.max(out, at.d * way - road.edge(at.s, at.d));
  }
  return { over, out };
}
