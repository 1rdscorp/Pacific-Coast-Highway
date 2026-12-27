/**
 * Whom high beams would dazzle, for the automatic lamps of the player: somebody who comes towards them within 500 feet, or drives ahead of them within 300, as the law of California has it. In real cars a
 * small camera behind the windshield looks for the lamps of others: it does not notice a dark car that is parked beside the road, nor does it see around corners, and neither does this.
 */
import { Vector3 } from 'three';
import type { Ground } from '../map/Ground';
import type { TrafficVehicle } from '../traffic/types';

/** Metres. Once they are dimmed they stay so until everybody is this much further away. */
const ONCOMING = 152;
const AHEAD = 91;
const MARGIN = 1.15;
/** Only what is in front counts, as the cosine of 40 degrees. Right beside the hood the light goes past everybody. */
const FRONT = 0.766;
const BESIDE = 4;
/** After the last one has gone by they come on again so many seconds later, and not for every gap. */
const WAITS = 1.2;
/** Height of eyes and lamps above the road, metres. */
const UP = 1.2;

export class Dazzled {
  private free = Infinity;

  /** Once per frame. All places are MAP coordinates, and `(ax, az)` is where the player's vehicle points, one metre long. Tells whether nobody is there. */
  alone(dt: number, traffic: readonly TrafficVehicle[], x: number, y: number, z: number, ax: number, az: number, ground: Pick<Ground, 'sees'>): boolean {
    const more = this.free > WAITS ? 1 : MARGIN;
    this.free += dt;
    for (const { position, velocity, pulledBy, lights } of traffic) {
      if (pulledBy || lights === 'off') continue;
      const [dx, dz] = [position.x - x, position.z - z];
      const far = Math.hypot(dx, dz);
      if (far > ONCOMING * more || far < BESIDE || dx * ax + dz * az < far * FRONT) continue;
      const sameWay = velocity.x * ax + velocity.z * az > 0;
      if (sameWay && far > AHEAD * more) continue;
      eyes.set(x, y + UP, z);
      lamps.copy(position).y += UP;
      if (!ground.sees(eyes, lamps)) continue;
      this.free = 0;
      break;
    }
    return this.free > WAITS;
  }

  begin(): void {
    this.free = Infinity;
  }
}

const eyes = new Vector3();
const lamps = new Vector3();
