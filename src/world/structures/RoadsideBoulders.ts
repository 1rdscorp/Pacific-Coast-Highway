/** Low boulders along the outer edge of pullouts, where the ground drops away behind them. */
import * as THREE from 'three';
import { random } from '../../core/math';
import type { RoadPath } from '../../map/RoadPath';
import type { Pullout } from '../../map/types';
import { besideRoad } from '../../map/vergeShape';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { RoadsidePools, type Placement, type RoadsideInstances } from './RoadsideInstances';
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
  /** Drawing distances as fractions of graphics.propDistance: detailed model, simple model. */
  reach: [0.05, 0.4] as const,
};

/** A boulder as a flattened ball: centre in map coordinates and half its width and height. */
export interface Boulder { x: number; y: number; z: number; radius: number; height: number }

/**
 * The boulders of one pullout. The same pullout always gets the same ones, so physics can ask for them too.
 * `terrain` returns the bare ground height, which must already be loaded there.
 */
export function pulloutBoulders(road: RoadPath, q: Pullout, terrain: (x: number, z: number) => number): Boulder[] {
  const sign = q.side === 'l' ? -1 : 1;
  const rnd = random(Math.round(q.s0) * 2 + (sign > 0 ? 1 : 0));
  const between = ([a, b]: readonly [number, number]) => a + (b - a) * rnd();
  const out: Boulder[] = [];
  for (let s = q.s0 + BOULDERS.ends; s < q.s1 - BOULDERS.ends;) {
    // all the dice are thrown before looking at the ground, so one boulder more or less does not move the others
    const radius = between([BOULDERS.size[0], between(BOULDERS.size)]);
    const height = radius * between(BOULDERS.flatness);
    const beyond = between(BOULDERS.setback);
    const gap = between(rnd() < BOULDERS.wideShare ? BOULDERS.wideGap : BOULDERS.gap);
    s += radius;
    const edge = road.edge(s, sign);
    const top = road.height(s, sign * edge);
    const falls = BOULDERS.within.some((far) => {
      const p = road.offset(s, sign * (edge + far));
      return top - terrain(p.x, p.z) > BOULDERS.drop;
    });
    if (falls) {
      const p = road.offset(s, sign * (edge + beyond));
      // seated by the lower ground on the outer side, so none of them overhangs the slope
      const outer = road.offset(s, sign * (edge + beyond + radius * 0.8));
      const ground = besideRoad(road, s, sign, beyond + radius * 0.8, terrain(outer.x, outer.z));
      out.push({ x: p.x, y: ground + height * (1 - 2 * BOULDERS.sunk), z: p.z, radius, height });
    }
    s += radius + gap;
  }
  return out;
}

/** Places whose terrain must be there before pulloutBoulders() can be asked: x, z, x, z... */
export function boulderGround(road: RoadPath, q: Pullout): number[] {
  const places: number[] = [];
  for (let s = q.s0; s < q.s1 + 50; s += 50) {
    const p = road.at(Math.min(s, q.s1));
    places.push(p.x, p.z);
  }
  return places;
}

export class RoadsideBoulders implements WorldPart {
  private readonly pools: RoadsidePools;
  private readonly queue: SiteQueue<Pullout>;
  private pool: RoadsideInstances | null = null;

  constructor(private readonly ctx: WorldContext) {
    this.pools = new RoadsidePools(ctx);
    const road = ctx.section.road;
    const { propDistance } = ctx.graphics;
    const { pullouts } = ctx.section.features;
    this.queue = new SiteQueue(ctx.section, pullouts.map((item) => {
      const { x, z } = road.at((item.s0 + item.s1) / 2);
      return { item, x, z, reach: propDistance * BOULDERS.reach[1] + (item.s1 - item.s0) / 2, ground: boulderGround(road, item) };
    }));
    const most = pullouts.reduce((n, q) => n + Math.ceil((q.s1 - q.s0) / (2 * BOULDERS.size[0] + BOULDERS.gap[0])), 0);
    void this.pools.add('boulders', [
      { model: 'boulder', upTo: propDistance * BOULDERS.reach[0], shadows: true, buried: true },
      { model: 'boulder-far', upTo: propDistance * BOULDERS.reach[1], shadows: true, buried: true },
    ], [], most).then((p) => (this.pool = p));
  }

  update(view: ViewInfo): void {
    const pullout = this.pool && this.queue.next(view);
    if (pullout) this.pool!.add(this.placements(pullout));
    this.pools.update(view);
  }

  private placements(pullout: Pullout): Placement[] {
    const { section, ground } = this.ctx;
    const rnd = random(Math.round(pullout.s0) + 7);
    return pulloutBoulders(section.road, pullout, (x, z) => ground.terrain(x, z)?.height ?? Infinity).map((b) => {
      const light = 1.15 + 0.4 * rnd(); // the cliff texture is dark for loose rock bleached by the sun
      return {
        x: b.x, y: b.y, z: b.z,
        turn: new THREE.Matrix4().compose(NOWHERE, new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 0.5, rnd() * 6.3, rnd() * 0.5)),
          new THREE.Vector3(b.radius, b.height / 0.82, b.radius * (0.8 + 0.3 * rnd()))),
        tint: new THREE.Color(light, light * 0.96, light * (0.84 + 0.1 * rnd())),
      };
    });
  }

  dispose(): void {
    this.pools.dispose();
  }
}

const NOWHERE = new THREE.Vector3();
