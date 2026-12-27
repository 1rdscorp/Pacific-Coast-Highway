/**
 * Keeps tractor and trailer from bouncing off what stands fast: a wall, a tree, the end of a guardrail.
 *
 * The physics engine works out the blow on the tractor and the pull of the hitch one after the other, in a few rounds. A blow that has to stop 28 tonnes of trailer through a tractor of 8 is not settled by
 * then: the wall pushes too hard, and both fly back at up to half the speed with which they came. Real ones crumple and hardly move any more. So whatever is too much of such a blow is taken back in the same
 * tick, from all that it has done to both of them alike. That keeps the hitch closed, and where they are not thrown back, along a rail for example, nothing changes.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import type { VehicleBody } from '../Vehicle';

/** They are thrown back at no more than this share of the speed with which they came, and never faster than `most`, m/s. */
export interface ReboundNumbers { share: number; most: number }

/** A tick that changes the speed of one of them by more than this is a blow, m/s. Brakes and hills make less than a tenth of it. */
const BLOW = 0.6;
/** Slower than this nobody is thrown back, m/s. */
const SLOW = 1;
/** So long after a blow the next one still belongs to it, seconds. */
const LASTS = 0.5;

export class Rebound {
  /** How each body moved and turned before the physics step. */
  private readonly before = [0, 1].map(() => ({ velocity: new Vector3(), spin: new Vector3() }));
  /** How the tractor came before the first blow, along the ground, m/s, and how long that still counts, seconds. */
  private readonly came = new Vector3();
  private left = 0;

  constructor(private readonly n: ReboundNumbers, private readonly world: RAPIER.World) {}

  /** Before the physics step. */
  beforeStep(bodies: readonly VehicleBody[]): void {
    for (let k = 0; k < bodies.length; k++) {
      const { rigid } = bodies[k]!;
      this.before[k]!.velocity.copy(rigid.linvel(moves) as Vector3);
      this.before[k]!.spin.copy(rigid.angvel(moves) as Vector3);
    }
  }

  /** After the physics step. `bodies` are those that hang together. */
  afterStep(bodies: readonly VehicleBody[], dt: number): void {
    const { before, came, n } = this;
    this.left -= dt;
    let blow = false;
    for (let k = 0; k < bodies.length; k++) blow ||= before[k]!.velocity.distanceTo(bodies[k]!.rigid.linvel(moves) as Vector3) > BLOW;
    if ((!blow && this.left <= 0) || !this.againstFixed(bodies)) return;
    const { x, z } = before[0]!.velocity;
    if (this.left <= 0 || x * x + z * z > came.lengthSq()) came.set(x, 0, z);
    if (blow) this.left = LASTS;
    const speed = came.length();
    if (speed < SLOW) return;
    way.copy(came).divideScalar(speed);
    const back = -Math.min(speed * n.share, n.most);
    /** The share of the blow that is left to them, and how much too fast they go back. */
    let keeps = 1;
    let over = 0;
    for (let k = 0; k < bodies.length; k++) {
      const first = before[k]!.velocity.dot(way);
      const last = way.dot(bodies[k]!.rigid.linvel(moves) as Vector3);
      if (last >= back) continue;
      over = Math.max(over, back - last);
      keeps = first > 0 ? Math.min(keeps, (first - back) / (first - last)) : 0;
    }
    if (over === 0) return;
    for (let k = 0; k < bodies.length; k++) {
      const { rigid } = bodies[k]!;
      const { velocity, spin } = before[k]!;
      if (keeps > 0) {
        rigid.setLinvel(part.copy(rigid.linvel(moves) as Vector3).sub(velocity).multiplyScalar(keeps).add(velocity), true);
        rigid.setAngvel(part.copy(rigid.angvel(moves) as Vector3).sub(spin).multiplyScalar(keeps).add(spin), true);
      } else rigid.setLinvel(part.copy(rigid.linvel(moves) as Vector3).addScaledVector(way, over), true); // on their way back already: only that is held up, or they would hang in the air
    }
  }

  /** They touch something that stands fast, and nobody who can be pushed away: of two that meet, the lighter one is thrown back rightly. */
  private againstFixed(bodies: readonly VehicleBody[]): boolean {
    const { world } = this;
    let fixed = false;
    let loose = false;
    for (const { rigid } of bodies) {
      for (let k = 0; k < rigid.numColliders(); k++) {
        const mine = rigid.collider(k);
        world.contactPairsWith(mine, (theirs) => {
          const body = theirs.parent();
          if (bodies.some((b) => b.rigid.handle === body?.handle)) return; // when the truck pitches, the trailer touches the back of the tractor
          world.contactPair(mine, theirs, (m) => {
            if (!m.numContacts()) return;
            if (body?.isDynamic()) loose = true;
            else fixed = true;
          });
        });
      }
    }
    return fixed && !loose;
  }

  /** They have been put down somewhere else. */
  jump(bodies: readonly VehicleBody[]): void {
    this.left = 0;
    this.beforeStep(bodies);
  }
}

const moves = { x: 0, y: 0, z: 0 };
const way = new Vector3();
const part = new Vector3();
