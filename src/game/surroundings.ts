/** Tells the drivers of the traffic once per frame what the world around them is like: the hour, the weather, the player's vehicle, and where the camera is. */
import type { Object3D } from 'three';
import type { Conditions } from '../conditions/Conditions';
import type { FloatingOrigin } from '../core/origin';
import type { RoadPath } from '../map/RoadPath';
import type { Surroundings } from '../traffic/Traffic';
import type { Vehicle } from '../vehicles/Vehicle';
import { DARK, DRIZZLE, FRESH, MIST } from './Outdoors';

/**
 * It is dark below so many lux: lamps are seen from afar, and somebody uses the high beams. That is later than when lamps have to be on. For those the drivers go by the same numbers as the lamps of the
 * player's own vehicle (Outdoors.ts), only without the patience of a computer.
 */
const NIGHT = 30;
/** Whoever sees further than this could as well see to the end of the world, metres. */
const FAR = 5000;

export class Around implements Surroundings {
  hour = 12;
  sight = FAR;
  wet = 0;
  dark = false;
  murky = false;
  lamps = false;
  fresh = true;
  /** The count of the jumps of hour and weather that this knows of, and the frames that are left of the last one. */
  private jumps = -1;
  private left = 0;
  readonly player: Surroundings['player'] = { s: 0, d: 0, way: 1, speed: 0, dazzles: false, signal: 'off' };
  readonly eye = { x: 0, y: 0, z: 0 };

  /** `vehicle` is the player's, `camera` whatever the picture is painted from. */
  look(road: RoadPath, origin: FloatingOrigin, conditions: Conditions, vehicle: Pick<Vehicle, 'object' | 'speed' | 'outside'>, camera: Object3D): this {
    const { player, eye } = this;
    const { position, quaternion } = vehicle.object;
    const [x, z] = [origin.toMapX(position.x), origin.toMapZ(position.z)];
    const at = road.nearest(x, z);
    const p = road.at(at.s);
    // its nose is the third column of its turning matrix
    const { x: qx, y: qy, z: qz, w: qw } = quaternion;
    const along = 2 * (qx * qz + qw * qy) * p.tx + (1 - 2 * (qx * qx + qy * qy)) * p.tz;
    player.s = at.s;
    player.d = at.d;
    player.way = along >= 0 ? 1 : -1;
    player.speed = vehicle.speed;
    player.dazzles = vehicle.outside.headlights === 'high';
    player.signal = vehicle.outside.signal;
    eye.x = origin.toMapX(camera.position.x);
    eye.y = camera.position.y;
    eye.z = origin.toMapZ(camera.position.z);
    const { rain } = conditions.now;
    const lux = conditions.lux(position.y);
    this.hour = conditions.clock;
    this.sight = Math.min(FAR, conditions.sight(position.y));
    this.wet = conditions.wet;
    this.dark = lux < NIGHT;
    this.murky = this.sight < MIST.on || rain > DRIZZLE;
    this.lamps = lux < DARK.on || this.murky;
    this.left = conditions.jumps !== this.jumps ? FRESH : Math.max(0, this.left - 1);
    this.jumps = conditions.jumps;
    this.fresh = this.left > 0;
    return this;
  }
}
