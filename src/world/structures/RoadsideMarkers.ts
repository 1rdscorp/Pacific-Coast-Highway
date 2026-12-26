/** White marker posts along the outside of bends that have no guardrail. */
import * as THREE from 'three';
import { random } from '../../core/math';
import type { RoadPath } from '../../map/RoadPath';
import type { Features, Side } from '../../map/types';
import { besideRoad } from '../../map/vergeShape';
import type { Breakable } from '../../physics/Breakable';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { RoadsideBreakable } from './RoadsideBreakable';
import { RoadsidePools, type Placement } from './RoadsideInstances';

const MARKERS = {
  /** Radius up to which a bend counts as tight or gentle, and the gap between posts there. Metres. */
  tight: { radius: 250, gap: 24 },
  gentle: { radius: 700, gap: 48 },
  /** Distance behind the edge of the gravel. */
  setback: 0.45,
  /** Posts keep this far from the ends of rails, pullouts and bridges, and from signs. */
  clear: 5,
  /** Some have been knocked about: largest lean, in radians. */
  lean: 0.07,
  /** Drawing distance as a fraction of graphics.propDistance. */
  reach: 0.35,
  /** Size of the model, metres. */
  height: 1.2,
  width: 0.096,
};

/** The sheet of 3 by 9.5 inches on a post: its middle above the ground, candela for each lux, and from where on it is a point of light instead of a shape. Metres. */
const REFLECTOR = { up: 1, power: 5, from: 60 };

export interface Marker { side: Side; s: number }

export function markerSpots(road: RoadPath, features: Features): Marker[] {
  const { clear } = MARKERS;
  const blocked = (side: Side, s: number): boolean =>
    features.bridges.some((b) => s > b.s0 - clear && s < b.s1 + clear)
    || [...features.guardrails, ...features.pullouts].some((q) => q.side === side && s > q.s0 - clear && s < q.s1 + clear)
    || features.signs.some((q) => q.side === side && Math.abs(q.s - s) < clear);
  const out: Marker[] = [];
  let next = 0;
  for (let s = 40; s < road.length - 40; s += 2) {
    let bend = 0;
    for (let k = -12; k <= 12; k += 4) bend += road.at(s + k).curvature / 7;
    const radius = 1 / Math.max(Math.abs(bend), 1e-6);
    if (radius > MARKERS.gentle.radius) {
      next = s; // the next bend starts with a post
      continue;
    }
    const side = bend > 0 ? 'l' : 'r'; // the outside
    if (s < next || blocked(side, s)) continue;
    out.push({ side, s });
    next = s + (radius < MARKERS.tight.radius ? MARKERS.tight.gap : MARKERS.gentle.gap);
  }
  return out;
}

export class RoadsideMarkers implements WorldPart {
  private readonly pools: RoadsidePools;

  /** The posts are added to `breakables` once they can be seen. */
  constructor(ctx: WorldContext, breakables: Breakable[]) {
    this.pools = new RoadsidePools(ctx);
    const road = ctx.section.road;
    const rnd = random(101);
    const posts = markerSpots(road, ctx.section.features).map(({ side, s }): Placement => {
      const sign = side === 'l' ? -1 : 1;
      const p = road.offset(s, sign * (road.edge(s, sign) + MARKERS.setback));
      // faces the traffic on its own side of the road
      const facing = side === 'l' ? Math.PI - road.at(s).heading : -road.at(s).heading;
      const lean = () => (rnd() - 0.5) * 2 * MARKERS.lean * rnd();
      return {
        x: p.x, y: besideRoad(road, s, sign, MARKERS.setback), z: p.z,
        turn: new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(lean(), facing, lean(), 'YXZ')),
      };
    });
    const visible = ctx.graphics.propDistance * MARKERS.reach;
    ctx.lamps.glints.add(posts.map(({ x, y, z, turn }) => ({
      x, y: y + REFLECTOR.up, z, heading: Math.atan2(turn.elements[8]!, -turn.elements[10]!), power: REFLECTOR.power, colour: 'white', from: REFLECTOR.from,
    })));
    const post = { x: 0, z: 0, top: MARKERS.height, thick: MARKERS.width };
    const shape = { kind: 'marker', posts: [post], plates: [], visible } as const;
    void this.pools.add('marker posts', [{ model: 'delineator', upTo: visible, shadows: true }], posts).then((drawn) => {
      if (drawn) breakables.push(...posts.map((p) => new RoadsideBreakable(p, drawn, shape)));
    });
  }

  update(view: ViewInfo): void {
    this.pools.update(view);
  }

  dispose(): void {
    this.pools.dispose();
  }
}
