/** Stones that lie in and along creeks, washed round and grey. rocks/Rocks.ts draws them with all the others, and wheels climb over them. Where a trail goes through, its ford has stones of its own. */
import { dice } from '../../core/dice';
import { lerp } from '../../core/math';
import type { Byway } from '../../map/Byway';
import type { Creek } from '../../map/trail/Creeks';
import type { ViewInfo, WorldContext } from '../context';
import { lying, SHAPES, type Rock } from '../rocks/scatter';
import { SiteQueue } from '../structures/RoadsideSites';
import { COLOURS } from './trailRocks';

const STONES = {
  /** So many for every metre of a creek, and for every square metre of its water. */
  many: 0.7, wide: 0.16,
  /** Half the width of the smallest, metres, and of the largest in a narrow creek and for every metre that it is wide. */
  least: 0.09, most: [0.24, 0.05],
  /** Most lie along the banks: so much further out than evenly, as a power; up to so far beyond the water, metres. */
  banks: 0.45, beyond: 0.5,
  /** Share of its height that lies in the bed. */
  buried: [0.3, 0.55],
  /** Nothing lies this close to the edge of a trail, metres, and up to the second number only what is no larger than `small`, half its width: the stones that one pushes out of the way. */
  clear: [0.2, 1.2], small: 0.18,
};
/** Handed out for so many points of the creek at a time, this close to the camera, metres. */
const LONG = 24, REACH = 190;

interface Part { creek: Creek; from: number; to: number }

/** Height of the bare ground at a place on the map, and its rise per metre to the east and to the south, or null where it is not there. */
export type Lies = (x: number, z: number) => { height: number; gx: number; gz: number } | null;

/** The stones along some points of a creek. */
export function creekRocks({ creek, from, to }: Part, land: Lies, byways: readonly Byway[]): Rock[] {
  const { points } = creek;
  const out: Rock[] = [];
  for (let k = from; k < to; k++) {
    const [x0, z0, , width] = points[k]!;
    const [a, b] = [points[Math.max(0, k - 1)]!, points[Math.min(points.length - 1, k + 1)]!];
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [tx, tz] = [(b[0] - a[0]) / far, (b[1] - a[1]) / far];
    const many = STONES.many + STONES.wide * width;
    const seed = Math.round(points[0]![0]);
    for (let n = 0; n < Math.floor(many + dice(k, 0, seed)); n++) {
      const roll = (q: number): number => dice(k, n * 16 + q + 1, seed);
      const side = roll(0) < 0.5 ? -1 : 1;
      const d = side * (width / 2 + STONES.beyond) * roll(1) ** STONES.banks;
      const along = roll(2) - 0.5;
      const [x, z] = [x0 + tx * along - tz * d, z0 + tz * along + tx * d];
      const ground = land(x, z);
      const beside = Math.min(...byways.map((byway) => beyond(byway, x, z)));
      const size = Math.min(lerp(STONES.least, STONES.most[0]! + STONES.most[1]! * width, roll(3) ** 2.4), beside < STONES.clear[1]! + STONES.small ? STONES.small : Infinity);
      if (!ground || beside < STONES.clear[0]! + size) continue;
      const lean: Rock['lean'] = [ground.gx, ground.gz];
      const y = ground.height + size * 0.66 * (1 - 2 * lerp(STONES.buried[0]!, STONES.buried[1]!, roll(4))) * Math.hypot(1, ...lean);
      out.push({
        x, y, z, size, shape: Math.floor(roll(5) * SHAPES), turn: lying(roll(6) * 0.5, roll(7), roll(8), lean), ground: ground.height, lean, from: { x, z }, climb: true, colour: COLOURS.washed,
      });
    }
  }
  return out;
}

/** Metres from the edge of a smaller road, if that is near. */
function beyond(byway: Byway, x: number, z: number): number {
  const at = byway.mayReach(x, z) ? byway.locate(x, z, 20) : null;
  return at ? at.distance - byway.edge(at.s, at.d) : Infinity;
}

/** Hands them out a stretch at a time, as soon as the camera is near and the ground under them has arrived. */
export class CreekRocks {
  private readonly queue: SiteQueue<Part>;

  constructor(private readonly ctx: Pick<WorldContext, 'section' | 'ground'>) {
    this.queue = new SiteQueue(ctx.section, ctx.section.creeks.flatMap((creek) => {
      const { points } = creek;
      return Array.from({ length: Math.ceil(points.length / LONG) }, (_, k) => {
        const item = { creek, from: k * LONG, to: Math.min((k + 1) * LONG, points.length) };
        const [x, z] = points[Math.min(item.from + LONG / 2, points.length - 1)]!;
        return { item, x, z, reach: REACH, ground: points.slice(item.from, item.to).flatMap(([px, pz]) => [px, pz]) };
      });
    }));
  }

  /** Ask once per frame. Null while there is nothing to put in place. */
  next(view: ViewInfo): Rock[] | null {
    const part = this.queue.next(view);
    if (!part) return null;
    const { section, ground } = this.ctx;
    return creekRocks(part, (x, z) => ground.terrain(x, z), section.byways);
  }
}
