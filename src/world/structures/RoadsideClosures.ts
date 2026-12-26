/** Barricades across both ends of the road, so nobody drives off the end of the map. */
import * as THREE from 'three';
import type { RoadPath } from '../../map/RoadPath';
import type { Breakable } from '../../physics/Breakable';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { LAMP_COLOURS } from '../light/Lamps';
import { RoadsideBreakable } from './RoadsideBreakable';
import { RoadsidePools, type Placement, type RoadsideInstances } from './RoadsideInstances';

export const CLOSURE = {
  /** Distance from the end of the road to the barricades, metres. */
  setback: 14,
  /** The concrete barriers stand this much further back: below 0 in front of the barricades, so that a car stops before it touches them. */
  barrierBehind: -1.6,
  /** Advance warning signs stand at least this far before the barricades, and not behind a pullout. */
  warning: 150,
  widestShoulder: 6.2,
  /** Flashes per second, and the part of each during which the lamp is lit. */
  flash: 1.1,
  lit: 0.4,
};

/**
 * The two lamps of a barricade: how far they are from its middle and above the ground, half their width, candela, how far they light anything, and how far
 * away they are left out. From further away than `lens` their glass is so small that it takes a point of light to show it. Metres.
 */
const LAMP = { aside: [-0.92, 0.92], up: 1.72, half: 0.09, candela: 16, reach: 16, seen: 2500, lens: 45 };

/** Size of the warning sign, a diamond on two steel posts, and the height at which it breaks off when it is hit. Metres. */
const WARNING = {
  posts: [-0.32, 0.32].map((x) => ({ x, z: -0.05, top: 2.4, thick: 0.05 })),
  plates: [{ x: 0, y: 2.4, z: 0, width: 1.72, height: 1.72, diamond: true }],
  stump: 0.08,
};

/** Where the row of barriers stands at each end, and which way it faces: -1 towards the start of the route, 1 towards its end. */
export function roadClosures(road: RoadPath): { s: number; barrier: number; facing: 1 | -1 }[] {
  const end = road.length - CLOSURE.setback;
  return [
    { s: CLOSURE.setback, barrier: CLOSURE.setback - CLOSURE.barrierBehind, facing: 1 },
    { s: end, barrier: end + CLOSURE.barrierBehind, facing: -1 },
  ];
}

export class RoadsideClosures implements WorldPart {
  private readonly pools: RoadsidePools;
  private barricades: RoadsideInstances | null = null;
  /** The lamps of each row of barricades, on the map. */
  private readonly rows: THREE.Vector3[][] = [];

  /** The warning signs are added to `breakables` once they can be seen. */
  constructor(private readonly ctx: WorldContext, breakables: Breakable[]) {
    this.pools = new RoadsidePools(ctx);
    const road = ctx.section.road;
    const upTo = Math.min(ctx.graphics.propDistance, 700);
    const barricades: Placement[] = [];
    const barriers: Placement[] = [];
    const closed: Placement[] = [];
    const ahead: Placement[] = [];
    for (const { s, barrier, facing } of roadClosures(road)) {
      const stand = (at: number, d: number, twist = 0): Placement => {
        const p = road.offset(at, d);
        const heading = road.at(at).heading + (facing > 0 ? 0 : Math.PI);
        return { x: p.x, y: p.y, z: p.z, turn: new THREE.Matrix4().makeRotationY(Math.PI - heading + twist) };
      };
      // the drivable width differs from side to side, so centre the row on it
      const [left, right] = [-road.edge(s, -1), road.edge(s, 1)];
      const mid = (left + right) / 2;
      const space = (right - left) / 4;
      const row = [-1.5, -0.5, 0.5, 1.5].map((k, n) => stand(s + facing * 0.25 * (n % 2), mid + k * space, 0.05 * (n % 3 - 1)));
      barricades.push(...row);
      const lampsOf = ({ x, y, z, turn }: Placement) => LAMP.aside.map((aside) => new THREE.Vector3(aside, LAMP.up, 0).applyMatrix4(turn).add(new THREE.Vector3(x, y, z)));
      this.rows.push(row.flatMap(lampsOf));
      for (const k of [-1.5, -0.5, 0.5, 1.5]) barriers.push(stand(barrier, mid + k * 3.06));
      closed.push(stand(s - facing * 0.9, mid));
      const own = -facing; // the side of the road used by traffic heading for this end
      let warning = s + facing * CLOSURE.warning;
      while (road.edge(warning, own) > CLOSURE.widestShoulder) warning += facing * 5;
      ahead.push(stand(warning, own * (road.edge(warning, own) + 0.9)));
    }
    void this.pools.add('barricades', [{ model: 'barricade', upTo, shadows: true }], barricades).then((p) => (this.barricades = p));
    void this.pools.add('barriers', [{ model: 'concrete-barrier', upTo, shadows: true }], barriers);
    void this.pools.add('closed signs', [{ model: 'sign-road-closed', upTo, shadows: true }], closed);
    const { posts, plates, stump: height } = WARNING;
    const warning = { model: 'sign-road-closed-ahead', upTo, shadows: true };
    const stumps = ahead.map((p) => ({ ...p, turn: p.turn.clone() }));
    void this.pools.add('stumps of the warning signs', [{ ...warning, cut: { height, keep: 'below' } }], stumps);
    void this.pools.add('warning signs', [{ ...warning, cut: { height, keep: 'above' } }], ahead).then((drawn) => {
      const shape = { kind: 'sign', posts, plates, visible: upTo } as const;
      if (drawn) breakables.push(...ahead.map((p) => new RoadsideBreakable(p, drawn, shape)));
    });
  }

  update(view: ViewInfo): void {
    this.pools.update(view);
    const lit = (view.time * CLOSURE.flash) % 1 < CLOSURE.lit;
    const lamp = this.barricades?.made('lamp')?.material;
    if (lamp) lamp.emissiveIntensity = lit ? 6 : 0;
    if (lit && lamp && this.ctx.lamps.dark > 0) this.flash(view);
  }

  /** The flashing lamps, and their light on what stands around them. */
  private flash({ camera }: ViewInfo): void {
    const { lamps, root } = this.ctx;
    for (const row of this.rows) {
      const places = row.map((at) => at.clone().add(root.position));
      const [first, last] = [places[0]!, places.at(-1)!];
      const far = first.distanceTo(camera.position);
      if (far > LAMP.seen) continue;
      for (const at of places) lamps.see({ at, facing: UP, narrow: 0, candela: LAMP.candela, colour: LAMP_COLOURS.amber, half: LAMP.half }, far > LAMP.lens);
      lamps.addGlow({ from: first, to: last, facing: UP, narrow: 0, clear: 0, reach: LAMP.reach, candela: LAMP.candela * row.length * 0.5, colour: LAMP_COLOURS.amber });
    }
  }

  dispose(): void {
    this.pools.dispose();
  }
}

const UP = new THREE.Vector3(0, 1, 0);
