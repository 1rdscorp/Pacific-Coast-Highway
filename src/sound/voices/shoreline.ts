/** Where the sea comes from and how loud it is: the shore is looked for in all directions around the ears. No Web Audio here, so tests can use it. */
import { SURF } from '../../config/sound';
import { SEA } from '../../config/voices';
import { TOWARDS } from '../../world/ocean/swellClock';

/** What this needs from the map. */
export interface Shore { shoreDistance(x: number, z: number): number }

export interface Coast {
  /** dBA of an ordinary day at the ears, in the open. */
  level: number;
  /** Where most of it comes from: towards the east and the south, together at most 1. The shorter, the more it comes from all around. */
  east: number;
  south: number;
  /** Metres to the nearest water that is heard, or as far as SEA.reach. */
  nearest: number;
}

/** The map has a value every 8 metres. No step is shorter than this, metres. */
const STEP = 8;
/** More directions than this, or a longer way, metres, would be no better, but the picture would have to wait for it. */
const RAYS = Math.min(SEA.rays, 180);
const REACH = Math.min(SEA.reach, 5000);

/**
 * Surf is a long line and no point. A piece of it is as loud as the angle that one sees of it is wide, divided by how far away the line runs past the ears. For a straight shore this comes to exactly
 * what `surf` in hearing.ts says.
 */
export function listenToShore(map: Shore, x: number, y: number, z: number, out: Coast): Coast {
  let [sum, east, south] = [0, 0, 0];
  out.nearest = REACH;
  const here = Math.sign(map.shoreDistance(x, z)) || 1;
  for (let k = 0; k < RAYS; k++) {
    const angle = (2 * Math.PI * (k + 0.5)) / RAYS;
    const [dx, dz] = [Math.sin(angle), -Math.cos(angle)];
    let far = 0;
    let hit = false;
    while (far < REACH) {
      // the map knows how far the shore is at the least, so nobody can miss it by going that far
      const d = map.shoreDistance(x + dx * far, z + dz * far);
      if (d * here <= 0) { hit = true; break; }
      far += Math.max(Math.abs(d) * 0.95, STEP);
    }
    if (!hit) continue;
    const [hx, hz] = [x + dx * far, z + dz * far];
    const [gx, gz] = [map.shoreDistance(hx + STEP, hz) - map.shoreDistance(hx - STEP, hz), map.shoreDistance(hx, hz + STEP) - map.shoreDistance(hx, hz - STEP)];
    const steep = Math.hypot(gx, gz) || 1;
    const past = Math.max(Math.abs(dx * gx + dz * gz) / steep, 0.15); // how squarely one looks at the shore
    const open = Math.max(0, -(gx * TOWARDS[0] + gz * TOWARDS[1]) / steep); // and how squarely the swell meets it
    const metres = Math.hypot(far, y);
    const power = ((2 / RAYS) * (SEA.sheltered + (1 - SEA.sheltered) * open) * 10 ** (-SURF.air * metres / 10)) / Math.max((past * metres) / SURF.near, 1);
    sum += power;
    east += power * dx;
    south += power * dz;
    out.nearest = Math.min(out.nearest, far);
  }
  out.level = SURF.at + SURF.perTen * Math.log10(SURF.swell) + 10 * Math.log10(Math.max(sum, 1e-9));
  out.east = sum ? east / sum : 0;
  out.south = sum ? south / sum : 0;
  return out;
}
