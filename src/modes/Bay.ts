/** A place to stop in, between cones: where it is on the map, whether a vehicle stands in it, and if not, what is missing. */
import { M_TO_FT } from '../core/math';
import type { RoadPath } from '../map/RoadPath';
import type { BaySpec, Spot } from './types';

/** Cones stand so far outside its edges, metres. */
const ASIDE = 0.3;
/** Somebody whose bumper is over the edge by less than this stands in it, metres. */
const NEARLY = 0.1;

export interface Fit {
  inside: boolean;
  /** How far the vehicle sticks out, as its driver sees it: ahead of him, behind him, and to either side, metres. 0 where it does not. */
  ahead: number; behind: number; left: number; right: number;
  /** Some of it is in the bay. */
  touches: boolean;
}

export class Bay {
  readonly x: number;
  readonly z: number;
  /** Along its long side, one metre long. */
  readonly along: Spot;
  readonly s: number;

  constructor(readonly spec: BaySpec, private readonly road: RoadPath) {
    const { s, d, turn = 0 } = spec;
    const { x, z } = road.offset(s, d);
    const heading = road.at(s).heading + turn;
    [this.x, this.z, this.s] = [x, z, s];
    this.along = { x: Math.sin(heading), z: -Math.cos(heading) };
  }

  /** Metres along the bay and to its right, from its middle. */
  private inside({ x, z }: Spot): [along: number, right: number] {
    const { along: a } = this;
    const [dx, dz] = [x - this.x, z - this.z];
    return [dx * a.x + dz * a.z, -dx * a.z + dz * a.x];
  }

  /** `facing`: the way the vehicle looks. */
  fit(outlines: readonly (readonly Spot[])[], facing: Spot): Fit {
    const { length, width } = this.spec;
    const way = facing.x * this.along.x + facing.z * this.along.z >= 0 ? 1 : -1;
    let [front, back, left, right] = [0, 0, 0, 0];
    let touches = false;
    for (const outline of outlines) {
      for (const spot of outline) {
        const [along, across] = this.inside(spot);
        front = Math.max(front, along * way - length / 2);
        back = Math.max(back, -along * way - length / 2);
        left = Math.max(left, -across * way - width / 2);
        right = Math.max(right, across * way - width / 2);
        touches ||= Math.abs(along) < length / 2 && Math.abs(across) < width / 2;
      }
    }
    return { inside: Math.max(front, back, left, right) < NEARLY, ahead: front, behind: back, left, right, touches };
  }

  /** One at every corner, and rows of them along some sides. */
  get cones(): Spot[] {
    const { length, width, rows = [], gap = 4 } = this.spec;
    const [l, w] = [length / 2 + ASIDE, width / 2 + ASIDE];
    const spots: [number, number][] = [[l, w], [l, -w], [-l, w], [-l, -w]];
    for (const side of rows) {
      const long = side === 'left' || side === 'right';
      const half = long ? l : w;
      const n = Math.max(1, Math.round((2 * half) / gap));
      for (let k = 1; k < n; k++) {
        const at = -half + (2 * half * k) / n;
        spots.push(long ? [at, side === 'right' ? w : -w] : [side === 'front' ? l : -l, at]);
      }
    }
    const { along: a } = this;
    return spots.map(([along, right]) => ({ x: this.x + along * a.x - right * a.z, z: this.z + along * a.z + right * a.x }));
  }

  /** Metres that somebody at `s` still has to go along the route to get to its middle: below 0 when it is behind him. */
  ahead(s: number, direction: 1 | -1): number {
    return (this.s - s) * direction;
  }

  /** On the right or on the left of somebody who drives that way. */
  side(direction: 1 | -1): 'right' | 'left' {
    return this.spec.d * direction > 0 ? 'right' : 'left';
  }

  /** Height of the ground under a cone. */
  height({ x, z }: Spot): number {
    const at = this.road.locate(x, z);
    return at ? this.road.height(at.s, at.d) : 0;
  }
}

/** What somebody has to do who has stopped, but not quite in the right place. */
export function advice({ ahead, behind, left, right }: Fit): string {
  const feet = (metres: number): string => `${Math.max(1, Math.ceil(metres * M_TO_FT))} ft`;
  if (Math.max(left, right) > Math.max(ahead, behind, 0.4)) return `Too far to the ${left > right ? 'left' : 'right'}. Pull out and try again.`;
  if (ahead > behind && ahead > 0) return `Back up ${feet(ahead)}.`;
  if (behind > 0) return `Go ${feet(behind)} further.`;
  return `A little more to the ${left > right ? 'right' : 'left'}.`;
}
