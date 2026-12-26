/**
 * Low boulders along the outer edge of pullouts, where the ground drops away behind them. Rocks.ts draws them together with the loose rocks of the land, and RockColliders.ts
 * makes them solid with those.
 */
import { random } from '../../core/math';
import type { RoadPath } from '../../map/RoadPath';
import type { Pullout } from '../../map/types';
import { besideRoad } from '../../map/vergeShape';
import type { ViewInfo, WorldContext } from '../context';
import { lying, SHAPES, type Rock } from '../rocks/scatter';
import { SiteQueue } from './RoadsideSites';

const BOULDERS = {
  /** Boulders go where the ground falls at least `drop` metres within `within` metres of the edge. */
  drop: 1.7,
  within: [3, 5, 8],
  /** Half the width of the smallest and largest, metres. Small ones are the most common. */
  size: [0.28, 0.66] as const,
  /** Height compared with width. */
  flatness: [0.6, 0.95] as const,
  /** Clear space between two of them; now and then a wider gap. */
  gap: [0.7, 2.2] as const,
  wideGap: [3, 5.5] as const,
  wideShare: 0.15,
  /** They stand just past the gravel, so the whole pullout stays free for cars. */
  setback: [0.35, 0.85] as const,
  /** The ends of a pullout stay open, metres. */
  ends: 7,
  /** Part of each boulder that is buried. */
  sunk: 0.42,
  /** They are put in place when the camera comes this close, as a share of graphics.propDistance. */
  reach: 0.4,
};

/**
 * The boulders of one pullout. The same pullout always gets the same ones. `terrain` returns the bare ground height, which must already be loaded there.
 */
export function pulloutBoulders(road: RoadPath, q: Pullout, terrain: (x: number, z: number) => number): Rock[] {
  const sign = q.side === 'l' ? -1 : 1;
  const rnd = random(Math.round(q.s0) * 2 + (sign > 0 ? 1 : 0));
  const between = ([a, b]: readonly [number, number]) => a + (b - a) * rnd();
  const lies = random(Math.round(q.s0) + 7);
  const out: Rock[] = [];
  for (let s = q.s0 + BOULDERS.ends; s < q.s1 - BOULDERS.ends;) {
    // all the dice are thrown before looking at the ground, so one boulder more or less does not move the others
    const size = between([BOULDERS.size[0], between(BOULDERS.size)]);
    const height = size * between(BOULDERS.flatness);
    const beyond = between(BOULDERS.setback);
    const gap = between(rnd() < BOULDERS.wideShare ? BOULDERS.wideGap : BOULDERS.gap);
    s += size;
    const edge = road.edge(s, sign);
    const top = road.height(s, sign * edge);
    const falls = BOULDERS.within.some((far) => {
      const p = road.offset(s, sign * (edge + far));
      return top - terrain(p.x, p.z) > BOULDERS.drop;
    });
    if (falls) {
      const p = road.offset(s, sign * (edge + beyond));
      // seated by the lower ground on the outer side, so none of them overhangs the slope
      const outer = road.offset(s, sign * (edge + beyond + size * 0.8));
      const ground = besideRoad(road, s, sign, beyond + size * 0.8, terrain(outer.x, outer.z));
      out.push({
        x: p.x, y: ground + height * (1 - 2 * BOULDERS.sunk), z: p.z, size, shape: Math.floor(lies() * SHAPES), turn: lying(lies() * 0.4, lies(), lies(), [0, 0]),
        ground, lean: [0, 0], from: { x: p.x, z: p.z },
      });
    }
    s += size + gap;
  }
  return out;
}

/** Places whose terrain must be there before pulloutBoulders() can be asked: x, z, x, z... */
function boulderGround(road: RoadPath, q: Pullout): number[] {
  const places: number[] = [];
  for (let s = q.s0; s < q.s1 + 50; s += 50) {
    const p = road.at(Math.min(s, q.s1));
    places.push(p.x, p.z);
  }
  return places;
}

/** Hands out the boulders of one pullout after the other, as soon as the camera is near and the ground under them has arrived. */
export class RoadsideBoulders {
  private readonly queue: SiteQueue<Pullout>;

  constructor(private readonly ctx: Pick<WorldContext, 'section' | 'ground' | 'graphics'>) {
    const { road, features } = ctx.section;
    this.queue = new SiteQueue(ctx.section, features.pullouts.map((item) => {
      const { x, z } = road.at((item.s0 + item.s1) / 2);
      return { item, x, z, reach: ctx.graphics.propDistance * BOULDERS.reach + (item.s1 - item.s0) / 2, ground: boulderGround(road, item) };
    }));
  }

  /** Ask once per frame. Null while there is nothing to put in place. */
  next(view: ViewInfo): Rock[] | null {
    const pullout = this.queue.next(view);
    if (!pullout) return null;
    const { section, ground } = this.ctx;
    return pulloutBoulders(section.road, pullout, (x, z) => ground.terrain(x, z)?.height ?? Infinity);
  }
}
