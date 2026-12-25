/**
 * The outside of a vehicle, for the things it knocks over.
 *
 * A car is made from nothing but the box around its bodywork: it gets a bonnet, a cabin and a boot. A truck says itself which boxes
 * it is made of. Edges are round and faces bulge a little, so whatever lands on it slides off. Positions are MAP coordinates.
 */
import * as THREE from 'three';
import type { Box, VehicleBody } from '../vehicles/Vehicle';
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
/** Below a floor this high above the road there is room for what the vehicle has run over, metres. It can get out that way too. */
const ROOMY = 1;
/** What `distance` answers for places that are nowhere near. */
const FAR = 9;

/** One box of the bodywork, or a whole car. */
interface Shape {
  /** Its middle, seen from the middle of the box around everything, and half its size. */
  middle: THREE.Vector3;
  half: THREE.Vector3;
  kind: 'car' | 'box' | 'raised box';
}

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
  private readonly shapes: Shape[];
  /** What can hold something down that bends. */
  private readonly undersides: { middle: THREE.Vector3; half: THREE.Vector3; bow: number }[];

  constructor(readonly body: VehicleBody) {
    const shape = ({ x, y, z, width, height, length }: Box, kind: Shape['kind']): Shape =>
      ({ middle: new THREE.Vector3(x, y, z).sub(body.middle), half: new THREE.Vector3(width / 2, height / 2, length / 2), kind });
    const { x, y, z } = body.middle;
    this.shapes = body.parts?.map((b) => shape(b, body.restHeight + b.y - b.height / 2 > ROOMY ? 'raised box' : 'box'))
      ?? [shape({ x, y, z, width: body.width, height: body.height, length: body.length }, body.height <= CAR_HEIGHT ? 'car' : 'box')];
    this.undersides = [...this.shapes.map((s) => ({ ...s, bow: BOW })), ...(body.wheels ?? []).map((b) => ({ ...shape(b, 'box'), bow: 0 }))];
    this.radius = Math.max(...this.shapes.map(({ middle, half }) => Math.hypot(Math.abs(middle.x) + half.x, Math.abs(middle.y) + half.y, Math.abs(middle.z) + half.z)));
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
    p.set(x, y, z).sub(this.now).applyQuaternion(this.unturn);
    let nearest = FAR;
    for (const s of this.shapes) {
      const d = this.toShape(s, out);
      if (d >= nearest) continue;
      nearest = d;
      away.copy(out);
    }
    if (nearest < FAR) away.applyQuaternion(turned.copy(this.unturn).invert());
    return nearest;
  }

  /** The same from `p` to one of the shapes, both in the vehicle's directions. */
  private toShape({ middle, half, kind }: Shape, away: THREE.Vector3): number {
    q.copy(p).sub(middle);
    const raised = kind === 'raised box';
    if (q.y < -half.y - (raised ? FAR : 0) || q.y > half.y + FAR || Math.abs(q.x) > half.x + FAR || Math.abs(q.z) > half.z + FAR) return FAR;
    // bulging and sloping faces: the same as if the point were a little higher, and further out at the ends
    const beyond = kind !== 'car' && Math.abs(q.x) > half.x; // beside a truck, only as far as its outer edge
    const side = beyond ? Math.sign(q.x) : q.x / half.x;
    const bulge = kind === 'car' ? 1 : Math.min(1, half.x); // narrow parts bulge less
    const end = Math.sign(q.z);
    const slope = kind === 'car' && q.y > BUMPER - half.y ? RAKE : 0;
    const roof = raised && q.y < 0 ? 0 : bulge;
    q.z += end * (BOW * bulge * side * side + slope * (q.y + half.y - BUMPER));
    q.y += roof * (CROWN * side * side + TILT * this.tilt * side);
    let d: number;
    if (kind !== 'car') d = roundBox(0, 0, half.x, half.y, half.z, Math.min(ROUND.box, half.x, half.y, half.z), raised, away);
    else {
      const waist = WAIST * half.y;
      d = roundBox(waist - half.y, 0, half.x, waist, half.z, ROUND.body, false, away);
      const cabin = roundBox(0, 2 * CABIN.middle * half.z, CABIN.width * half.x, half.y, 2 * CABIN.half * half.z, ROUND.cabin, false, other);
      if (cabin < d) {
        d = cabin;
        away.copy(other);
      }
    }
    if (!beyond) away.x += (roof * (2 * CROWN * side + TILT * this.tilt) * away.y + 2 * BOW * bulge * side * end * away.z) / half.x;
    away.y += end * slope * away.z;
    const steep = away.length();
    away.divideScalar(steep);
    return d / steep;
  }

  /**
   * The parts of a level line that lie under the vehicle. The line starts at (x, z) and runs towards (dirX, dirZ); `from` and
   * `to` are metres along it, `belly` is the height of the underside there.
   */
  above(x: number, z: number, dirX: number, dirZ: number): { from: number; to: number; belly: number }[] {
    p.set(x, this.now.y, z).sub(this.now).applyQuaternion(this.unturn);
    other.set(dirX, 0, dirZ).applyQuaternion(this.unturn);
    turned.copy(this.unturn).invert();
    const found: { from: number; to: number; belly: number }[] = [];
    for (const { middle, half, bow } of this.undersides) {
      q.copy(p).sub(middle);
      const side = Math.min(1, Math.abs(q.x) / half.x);
      const [a, b] = [within(q.x, other.x, half.x), within(q.z, other.z, half.z - bow * side * side)];
      const [from, to] = [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
      if (from <= to) found.push({ from, to, belly: this.now.y + q.set(p.x, middle.y - half.y, p.z).applyQuaternion(turned).y });
    }
    return found;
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

/** Where something at `at` that moves `way` per metre is no further than `end` from 0: from and to, metres. */
function within(at: number, way: number, end: number): [number, number] {
  if (Math.abs(way) < 1e-4) return Math.abs(at) > end ? [Infinity, -Infinity] : [-Infinity, Infinity];
  const [a, b] = [(-end - at) / way, (end - at) / way];
  return [Math.min(a, b), Math.max(a, b)];
}

/**
 * Distance from `q` to a box with round edges. (0, cy, cz) is its middle and hx, hy, hz are half its size. Unless it is `raised`, its
 * lower half counts as going on downwards for ever: a sign in front of the bumper has to be pushed along, not down into the road.
 */
function roundBox(cy: number, cz: number, hx: number, hy: number, hz: number, round: number, raised: boolean, away: THREE.Vector3): number {
  const y = q.y - cy;
  const z = q.z - cz;
  const below = raised && y < 0 ? -1 : 1;
  // beyond the flat part of each face: how far in x, y and z
  const qx = Math.abs(q.x) - (hx - round);
  const qy = y < 0 && !raised ? -FAR : Math.abs(y) - (hy - round);
  const qz = Math.abs(z) - (hz - round);
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  const oz = Math.max(qz, 0);
  const outside = Math.hypot(ox, oy, oz);
  if (outside > 1e-6) away.set((ox / outside) * Math.sign(q.x), (oy / outside) * below, (oz / outside) * Math.sign(z));
  else if (qy > qx && qy > qz) away.set(0, below, 0);
  else if (qx > qz) away.set(Math.sign(q.x), 0, 0);
  else away.set(0, 0, Math.sign(z));
  return outside + Math.min(Math.max(qx, qy, qz), 0) - round;
}

const p = new THREE.Vector3();
const q = new THREE.Vector3();
const out = new THREE.Vector3();
const other = new THREE.Vector3();
const turned = new THREE.Quaternion();
