/** Steel guardrail along the drops, and the smaller things that stand beside the road with it. */
import * as THREE from 'three';
import { random } from '../../core/math';
import type { Breakable } from '../../physics/Breakable';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { RoadsideClosures } from './RoadsideClosures';
import { RoadsidePools, type Placement } from './RoadsideInstances';
import { RoadsideMarkers } from './RoadsideMarkers';
import { RAIL, railLine, railSpans, reflectorSpots, type RailEnd, type RailPoint, type RailSpan } from './RoadsideRail';

/** Drawing distances as fractions of graphics.propDistance (1500 m on High, 500 m on Low). */
const DETAILED = 0.09;
const ENDS = 0.4;
/**
 * A reflector in the hollow of the rail: how far away its shape is drawn, from where on it is a point of light in headlights, metres, and its candela for
 * each lux on it.
 */
const REFLECTOR = { upTo: 60, from: 45, power: 2.5 };

const UP = new THREE.Vector3(0, 1, 0);

export class Guardrails implements WorldPart {
  private readonly pools: RoadsidePools;
  private readonly companions: WorldPart[];

  /** Marker posts and warning signs are added to `breakables`. */
  constructor(ctx: WorldContext, breakables: Breakable[]) {
    this.pools = new RoadsidePools(ctx);
    this.companions = [new RoadsideMarkers(ctx, breakables), new RoadsideClosures(ctx, breakables)];

    const steel: Placement[] = [];
    const reflectors: Placement[] = [];
    const ends: Record<RailEnd, { plain: Placement[]; mirrored: Placement[] }> = {
      terminal: { plain: [], mirrored: [] }, bridge: { plain: [], mirrored: [] },
    };
    const rnd = random(1932);
    for (const span of railSpans(ctx.section.features)) {
      // Models show the traffic their +Z side, so seen from above they run along the route on its left and against it
      // on its right.
      const run = railLine(ctx.section.road, span);
      if (span.side === 'r') run.reverse();
      for (let k = 0; k + 2 < run.length; k += 2) steel.push(panel(run, k, rnd));
      reflectors.push(...reflectorSpots(ctx.section.road, run).map((k) => reflector(run, k)));
      const [first, last] = endsOf(span);
      ends[first].mirrored.push(railEnd(run, 0));
      ends[last].plain.push(railEnd(run, run.length - 1));
    }

    const far = ctx.graphics.propDistance;
    void this.pools.add('guardrails', [
      { model: 'guardrail-panel', upTo: far * DETAILED, shadows: true, bend: true },
      { model: 'guardrail-panel-far', upTo: far },
    ], steel);
    void this.pools.add('reflectors on the guardrails', [{ model: 'rail-reflector', upTo: REFLECTOR.upTo }], reflectors);
    ctx.lamps.glints.add(reflectors.map(({ x, y, z, turn: { elements: [east, , south] } }) => ({
      x, y: y + RAIL.middle, z, heading: Math.atan2(east!, -south!), power: REFLECTOR.power, colour: 'white', from: REFLECTOR.from,
    })));
    for (const [kind, model] of [['terminal', 'guardrail-end'], ['bridge', 'guardrail-shoe']] as const) {
      void this.pools.add(`${model}s`, [{ model, upTo: far * ENDS, shadows: true }], ends[kind].plain);
      void this.pools.add(`${model}s mirrored`, [{ model, upTo: far * ENDS, shadows: true, mirror: true }], ends[kind].mirrored);
    }
  }

  update(view: ViewInfo): void {
    this.pools.update(view);
    for (const c of this.companions) c.update(view);
  }

  dispose(): void {
    this.pools.dispose();
    for (const c of this.companions) c.dispose();
  }
}

const endsOf = (span: RailSpan): [RailEnd, RailEnd] => (span.side === 'l' ? span.ends : [span.ends[1], span.ends[0]]);

/** Unit direction in which the rail runs through point `k`. */
function direction(run: RailPoint[], k: number): THREE.Vector3 {
  const a = run[Math.max(0, k - 1)]!;
  const b = run[Math.min(run.length - 1, k + 1)]!;
  return new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
}

/** The panel from point `k` to the joint two points further on. It leans with the grade but its posts stay upright. */
function panel(run: RailPoint[], k: number, rnd: () => number): Placement {
  const a = run[k]!;
  const b = run[k + 2]!;
  const along = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z).divideScalar(RAIL.panel);
  const toRoad = new THREE.Vector3(-along.z, 0, along.x).normalize();
  const level = along.x * along.x + along.z * along.z;
  // how steeply the rail leaves the straight line between the joints: towards the road, and upwards
  const slopes = (dir: THREE.Vector3): [number, number] => {
    const forward = (dir.x * along.x + dir.z * along.z) / level;
    return [dir.dot(toRoad) / forward, dir.y / forward - along.y];
  };
  const [side0, up0] = slopes(direction(run, k));
  const [side1, up1] = slopes(direction(run, k + 2));
  // every panel has weathered a little differently
  const age = rnd();
  const grey = 0.86 + 0.2 * rnd();
  return {
    x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2,
    turn: new THREE.Matrix4().makeBasis(along, UP, toRoad),
    tint: age > 0.93 ? new THREE.Color(grey, grey * 0.93, grey * 0.84) : new THREE.Color(grey, grey, grey),
    bend: new THREE.Vector4(side0, side1, up0, up1),
  };
}

/** On the post half way between point `k` and the next one. */
function reflector(run: RailPoint[], k: number): Placement {
  const [a, b] = [run[k]!, run[k + 1]!];
  const along = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
  return {
    x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2,
    turn: new THREE.Matrix4().makeBasis(along, UP, new THREE.Vector3(-along.z, 0, along.x).normalize()),
  };
}

/** Where a terminal or bridge shoe joins on to the rail's first or last point. */
function railEnd(run: RailPoint[], k: number): Placement {
  const p = run[k]!;
  const along = direction(run, k);
  along.divideScalar(Math.hypot(along.x, along.z));
  return { x: p.x, y: p.y, z: p.z, turn: new THREE.Matrix4().makeBasis(along, UP, new THREE.Vector3(-along.z, 0, along.x)) };
}
