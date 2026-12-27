/** How far drivers see along the road: up to the next hill or bank that hides somebody who comes towards them. */
import type { Ground, Place } from '../map/Ground';
import type { RoadPoint } from '../map/RoadPath';
import { MIDDLE, type Lane } from './Lane';

/** Eyes of a driver, and what is to be seen of somebody who comes towards him, metres above the road. */
const EYES = 1.2;
const ROOF = 1.2;
/** Along the road a driver looks at places so far apart, metres. */
const APART = 20;

export class Sight {
  /** Without the ground nothing is hidden. */
  constructor(private readonly ground: Pick<Ground, 'sees'> | null) {}

  /** How far a driver at `x` of a lane sees somebody who comes towards him, up to `most` metres. */
  along(lane: Lane, x: number, most: number): number {
    this.over(lane, x, MIDDLE, EYES, eye);
    for (let far = APART; far < most; far += APART) {
      if (x + far > lane.length) return far;
      this.over(lane, x + far, -MIDDLE, ROOF, target);
      if (this.ground && !this.ground.sees(eye, target)) return far - APART;
    }
    return most;
  }

  private over(lane: Lane, x: number, y: number, up: number, out: Place): void {
    const s = lane.s(x);
    const p = lane.road.at(s, here);
    const d = y * lane.way;
    out.x = p.x - p.tz * d;
    out.z = p.z + p.tx * d;
    out.y = lane.road.height(s, d) + up;
  }
}

const here = {} as RoadPoint;
const eye: Place = { x: 0, y: 0, z: 0 };
const target: Place = { x: 0, y: 0, z: 0 };
