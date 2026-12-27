/**
 * The wheels of other vehicles, as far as spray on a wet road goes: that is what one sees most of a truck in the rain. Only the nearest ones count, and of each vehicle only what its last axle leaves behind,
 * on the left and on the right. The wheels ahead of that raise their water under the body.
 */
import { Vector3 } from 'three';
import { TRAFFIC_MODELS } from '../config/trafficModels';
import type { TrafficVehicle } from '../traffic/types';
import type { Rolling } from './Spray';

/** Further away than this from the player's vehicle nobody raises any, metres. */
const REACH = 110;
/** Two tyres side by side: how far apart their middles are, in widths of a tyre. */
const PAIR = 1.16;
/** Whoever has tipped over further than this throws up no water: how far its upper side points up. */
const STANDS = 0.9;

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
interface Side extends Mutable<Rolling> { of: TrafficVehicle | null }

const side = (side: 1 | -1): Side => ({
  of: null, side, wheel: { touched: false, x: 0, z: 0, owed: 0.5 }, ahead: new Vector3(), touching: true, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', width: 0, load: 0, speed: 0, slide: 0, wet: 0, water: 0,
});

export class TrafficWheels {
  /** Two for each of the vehicles that count. */
  private readonly sides: Side[];
  private readonly shown: Side[] = [];
  private readonly nearest: TrafficVehicle[] = [];
  private readonly away: number[] = [];

  /** `most` is how many vehicles count at the same time. */
  constructor(private readonly most: number) {
    this.sides = Array.from({ length: 2 * most }, (_, k) => side(k % 2 ? -1 : 1));
  }

  /** Those that are near this place, MAP coordinates, on a road that is so wet, 0 to 1. The list is used again in the next frame. */
  near(vehicles: readonly TrafficVehicle[], x: number, z: number, wet: number): readonly Rolling[] {
    const { sides, shown, nearest, away } = this;
    shown.length = nearest.length = 0;
    if (wet <= 0) return shown;
    for (const v of vehicles) {
      const far = Math.hypot(v.position.x - x, v.position.z - z);
      if (far > REACH || v.presence < 1) continue;
      let k = Math.min(nearest.length, this.most - 1);
      if (nearest[k] && away[k]! <= far) continue;
      for (; k > 0 && away[k - 1]! > far; k--) [nearest[k], away[k]] = [nearest[k - 1]!, away[k - 1]!];
      [nearest[k], away[k]] = [v, far];
    }
    // whoever counted in the last frame keeps what is remembered of its wheels
    for (let k = 0; k < sides.length; k += 2) if (sides[k]!.of && !nearest.includes(sides[k]!.of!)) sides[k]!.of = null;
    for (const v of nearest) {
      let k = 0;
      while (k < sides.length && sides[k]!.of !== v) k += 2;
      if (k === sides.length) for (k = 0; sides[k]!.of; ) k += 2;
      for (const s of [sides[k]!, sides[k + 1]!]) {
        if (s.of !== v) s.wheel.touched = false;
        s.of = v;
        follow(s, v, wet);
        shown.push(s);
      }
    }
    return shown;
  }
}

/** Where one side of its last axle touches the road now. */
function follow(s: Side, v: TrafficVehicle, wet: number): void {
  const { axles, track, wheel, duals } = TRAFFIC_MODELS[v.model];
  const last = axles.length - 1;
  at.set((s.side * track[1]) / 2, 0, axles[last]!).applyQuaternion(v.quaternion).add(v.position);
  s.x = at.x;
  s.y = at.y;
  s.z = at.z;
  s.ahead.set(0, 0, 1).applyQuaternion(v.quaternion);
  s.width = wheel.width;
  if (duals?.includes(last)) s.dual = PAIR * wheel.width;
  else delete s.dual;
  s.speed = Math.abs(v.speed);
  s.touching = up.set(0, 1, 0).applyQuaternion(v.quaternion).y > STANDS;
  s.wet = wet;
}

const at = new Vector3();
const up = new Vector3();
