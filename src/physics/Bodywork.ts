/**
 * The outside of a vehicle, for the things it knocks over.
 *
 * It is made from nothing but the box around the bodywork: a low vehicle gets a bonnet, a cabin and a boot, a tall one stays a
 * box. Edges are round and faces bulge a little, so whatever lands on it slides off. Positions are MAP coordinates.
 */
import * as THREE from 'three';
import type { VehicleBody } from '../vehicles/Vehicle';
import type { PhysicsWorld } from './PhysicsWorld';

/** Boxes up to this height belong to cars, metres. */
const CAR_HEIGHT = 1.9;
/** Height of a car's bonnet and boot, as a share of the box. */
const WAIST = 0.62;
/** The cabin: its middle and half its length as shares of the box's length (forwards is +), and its width. */
const CABIN = { middle: -0.07, half: 0.29, width: 0.86 };
/** Bonnet edge, windscreen and boot lean back this much per metre, from the top of the bumper up. Metres above the underside. */
const RAKE = 0.45;
const BUMPER = 0.3;
/** How round the edges are, metres. */
const ROUND = { body: 0.28, cabin: 0.45, box: 0.3 };
/** The roof and bonnet are this much lower at the sides than in the middle, and the ends this much further back. Metres. */
const CROWN = 0.09;
const BOW = 0.12;
/** They also slope down to the side that `tilt` names, by this much from the middle to the edge, metres. */
const TILT = 0.15;
/** What `distance` answers for places that are nowhere near. */
const FAR = 9;

export class Bodywork {
  /** Middle of the box after the last tick, and which way round it is. */
  readonly middle = new THREE.Vector3();
  readonly turn = new THREE.Quaternion();
  /** No part of it is further from the middle than this. */
  readonly radius: number;
  /** How far it moved during the last tick, metres. */
  moved = 0;
  /** 1 or -1: whatever lies on it slides off to the left or to the right. */
  private tilt = 0;
  /** Its centre of mass, and how that moves and turns. */
  private readonly centre = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly spin = new THREE.Vector3();
  private readonly before = new THREE.Vector3();
  private readonly turnBefore = new THREE.Quaternion();
  /** The moment that `distance` answers for. */
  private readonly now = new THREE.Vector3();
  private readonly unturn = new THREE.Quaternion();
  /** Half the size of the box. */
  private readonly half: THREE.Vector3;

  constructor(readonly body: VehicleBody) {
    this.half = new THREE.Vector3(body.width / 2, body.height / 2, body.length / 2);
    this.radius = this.half.length();
  }

  get mass(): number {
    return this.body.rigid.mass();
  }

  /** Metres per second. */
  get speed(): number {
    return this.velocity.length();
  }

  /** Call after every physics step. */
  follow(physics: PhysicsWorld): void {
    const { rigid } = this.body;
    this.before.copy(this.middle);
    this.turnBefore.copy(this.turn);
    rigid.translation(this.centre);
    this.centre.x = physics.toMapX(this.centre.x);
    this.centre.z = physics.toMapZ(this.centre.z);
    rigid.rotation(this.turn);
    rigid.linvel(this.velocity);
    rigid.angvel(this.spin);
    this.middle.copy(this.body.middle).applyQuaternion(this.turn).add(this.centre);
    this.moved = this.middle.distanceTo(this.before);
    this.lookBack(1);
  }

  /** Until the next call, `distance` answers for the moment `share` (0 to 1) of the way through the last tick. */
  lookBack(share: number): void {
    this.now.lerpVectors(this.before, this.middle, share);
    this.unturn.slerpQuaternions(this.turnBefore, this.turn, share).invert();
    this.tilt = 0;
  }

  /** Until the next call, the roof slopes down to the side of this place. */
  tiltTowards(x: number, z: number): void {
    this.tilt = Math.sign(p.set(x, this.now.y, z).sub(this.now).applyQuaternion(this.unturn).x) || 1;
  }

  /** Metres from a point to the bodywork, less than 0 inside. `away` is given the shortest way out. */
  distance(x: number, y: number, z: number, away: THREE.Vector3): number {
    const { half } = this;
    p.set(x, y, z).sub(this.now).applyQuaternion(this.unturn);
    if (p.y < -half.y || p.y > half.y + FAR || Math.abs(p.x) > half.x + FAR || Math.abs(p.z) > half.z + FAR) return FAR;
    const car = half.y * 2 <= CAR_HEIGHT;
    // bulging and sloping faces: the same as if the point were a little higher, and further out at the ends
    const side = p.x / half.x;
    const end = Math.sign(p.z);
    const slope = car && p.y > BUMPER - half.y ? RAKE : 0;
    p.z += end * (BOW * side * side + slope * (p.y + half.y - BUMPER));
    p.y += CROWN * side * side + TILT * this.tilt * side;
    let d: number;
    if (!car) d = roundBox(0, 0, half.x, half.y, half.z, ROUND.box, away);
    else {
      const waist = WAIST * half.y;
      d = roundBox(waist - half.y, 0, half.x, waist, half.z, ROUND.body, away);
      const cabin = roundBox(0, 2 * CABIN.middle * half.z, CABIN.width * half.x, half.y, 2 * CABIN.half * half.z, ROUND.cabin, other);
      if (cabin < d) {
        d = cabin;
        away.copy(other);
      }
    }
    away.x += ((2 * CROWN * side + TILT * this.tilt) * away.y + 2 * BOW * side * end * away.z) / half.x;
    away.y += end * slope * away.z;
    const steep = away.length();
    away.divideScalar(steep).applyQuaternion(turned.copy(this.unturn).invert());
    return d / steep;
  }

  /**
   * The part of a level line that lies under the vehicle. The line starts at (x, z) and runs towards (dirX, dirZ); `from` and
   * `to` are metres along it, `belly` is the height of the underside there. Null if the line misses the vehicle.
   */
  above(x: number, z: number, dirX: number, dirZ: number): { from: number; to: number; belly: number } | null {
    const { half } = this;
    p.set(x, this.now.y, z).sub(this.now).applyQuaternion(this.unturn);
    other.set(dirX, 0, dirZ).applyQuaternion(this.unturn);
    const side = Math.min(1, Math.abs(p.x) / half.x);
    let from = -Infinity;
    let to = Infinity;
    for (const [at, way, end] of [[p.x, other.x, half.x], [p.z, other.z, half.z - BOW * side * side]] as const) {
      const a = (-end - at) / way;
      const b = (end - at) / way;
      if (Math.abs(way) < 1e-4) {
        if (Math.abs(at) > end) return null;
      } else {
        from = Math.max(from, Math.min(a, b));
        to = Math.min(to, Math.max(a, b));
      }
    }
    if (from > to) return null;
    const belly = this.now.y + p.set(p.x, -half.y, p.z).applyQuaternion(turned.copy(this.unturn).invert()).y;
    return { from, to, belly };
  }

  /** Velocity of the vehicle where it touches a point, m/s. */
  velocityAt(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.spin).cross(p.set(x, y, z).sub(this.centre)).add(this.velocity);
  }

  /** Hits the vehicle at a point, newton seconds. */
  strike(impulse: THREE.Vector3, x: number, y: number, z: number, physics: PhysicsWorld): void {
    this.body.rigid.applyImpulseAtPoint(impulse, p.set(physics.toLocalX(x), y, physics.toLocalZ(z)), true);
  }
}

/**
 * Distance from `p` to a box with round edges. (0, cy, cz) is its middle and hx, hy, hz are half its size. Its lower half counts
 * as going on downwards for ever: a sign in front of the bumper has to be pushed along, not down into the road.
 */
function roundBox(cy: number, cz: number, hx: number, hy: number, hz: number, round: number, away: THREE.Vector3): number {
  const y = p.y - cy;
  const z = p.z - cz;
  // beyond the flat part of each face: how far in x, y and z
  const qx = Math.abs(p.x) - (hx - round);
  const qy = y < 0 ? -FAR : y - (hy - round);
  const qz = Math.abs(z) - (hz - round);
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  const oz = Math.max(qz, 0);
  const outside = Math.hypot(ox, oy, oz);
  if (outside > 1e-6) away.set((ox / outside) * Math.sign(p.x), oy / outside, (oz / outside) * Math.sign(z));
  else if (qy > qx && qy > qz) away.set(0, 1, 0);
  else if (qx > qz) away.set(Math.sign(p.x), 0, 0);
  else away.set(0, 0, Math.sign(z));
  return outside + Math.min(Math.max(qx, qy, qz), 0) - round;
}

const p = new THREE.Vector3();
const other = new THREE.Vector3();
const turned = new THREE.Quaternion();
