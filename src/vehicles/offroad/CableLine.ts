/**
 * Where the cable of a winch runs while it is taut: straight through the air, and over every crest, ledge and rock that stands higher than that line. So it pulls the bumper up and over a ledge, as a
 * real one does, and never goes through the ground.
 *
 * It looks at the ground below the line from metre to metre, a few places in every tick, and lays a tight string over what it finds there.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { clamp, lerp } from '../../core/math';
import type { Ground } from '../../map/Ground';
import { COLLIDES, type PhysicsWorld } from '../../physics/PhysicsWorld';
import { RayCaster } from '../../physics/RayCaster';

/** Places lie so far apart, counted from the anchor, metres; and so many of them are looked at in one tick. */
const APART = 0.75;
const EACH_TICK = 3;
const PLACES = 40;
/** The cable lies so far above the ground, metres. */
const LIES = 0.02;
/** What is known of the ground changes no faster than this, m/s: a stone that comes under the line lifts the cable, but must not tear at it. */
const SETTLES = 0.6;
/** The look down begins so far above the line, metres, and no closer to either end than this anything counts: there are the bumper and the strap. */
const FROM = 1.5;
const ENDS = 0.5;

export interface Point { x: number; y: number; z: number }

export class CableLine {
  /** The places that it touches from the vehicle to the anchor, both of them included. Map coordinates; only the first `count` are good. */
  readonly points: Point[] = Array.from({ length: PLACES + 2 }, () => ({ x: 0, y: 0, z: 0 }));
  count = 0;
  /** Its length along all of them, metres. */
  length = 0;
  /** Height of the ground at each place, from the anchor on, and at how many of them somebody has looked. */
  private readonly ground = new Float32Array(PLACES);
  private known = 0;
  private next = 0;

  /** `body` is the vehicle, which the looks at the ground do not see. */
  constructor(private readonly physics: PhysicsWorld, private readonly map: Pick<Ground, 'height'>, private readonly body: RAPIER.RigidBody) {
    caster ??= new RayCaster();
  }

  /** Lays it anew between two places on the map, for another anchor. */
  lay(from: Point, to: Point): void {
    this.known = this.next = 0;
    this.look(from, to, PLACES, 0);
    this.pull(from, to);
  }

  /** Once per tick: one end has moved. */
  follow(from: Point, to: Point, dt: number): void {
    this.look(from, to, EACH_TICK, dt);
    this.pull(from, to);
  }

  /** How high the ground is so many metres from the anchor, or far below if the two are closer together than one place to the next. */
  below(metres: number): number {
    const k = metres / APART - 1;
    if (!this.known) return -Infinity;
    const i = clamp(Math.floor(k), 0, this.known - 1);
    return lerp(this.ground[i]!, this.ground[Math.min(this.known - 1, i + 1)]!, clamp(k - i, 0, 1));
  }

  /** Looks at the ground in so many places, one after the other and then from the first one again. */
  private look(from: Point, to: Point, places: number, dt: number): void {
    const { ground } = this;
    const far = Math.hypot(from.x - to.x, from.z - to.z);
    const many = Math.min(PLACES, Math.floor(far / APART));
    this.known = Math.min(this.known, many);
    const most = SETTLES * dt * Math.ceil(many / places);
    for (let n = Math.min(places, many); n > 0; n--) {
      const grows = this.known < many; // the vehicle has gone further away, and there is a new place at its end
      const k = grows ? this.known++ : this.next++ % many;
      const found = this.height(from, to, ((k + 1) * APART) / far);
      ground[k] = grows ? found : ground[k]! + clamp(found - ground[k]!, -most, most);
    }
  }

  /** How high the ground is at a share of the way from the anchor to the vehicle. The map knows the ground, and the physics engine the rocks on it. */
  private height(from: Point, to: Point, t: number): number {
    const { physics } = this;
    const x = lerp(to.x, from.x, t), y = lerp(to.y, from.y, t) + FROM, z = lerp(to.z, from.z, t);
    const hit = caster!.cast(physics, eye.set(physics.toLocalX(x), y, physics.toLocalZ(z)), DOWN, FROM, COLLIDES.wheels, this.body);
    return Math.max(this.map.height(x, z, y), hit ? y - caster!.far : -Infinity);
  }

  /** The tight string: from each place to the one that stands highest as seen from there. */
  private pull(from: Point, to: Point): void {
    const { points, ground, known } = this;
    const far = Math.hypot(from.x - to.x, from.z - to.z);
    let at = put(points[0]!, from.x, from.y, from.z);
    let left = far; // metres to the anchor, as seen from above
    this.length = 0;
    this.count = 1;
    do {
      let steepest = (to.y + 1e-3 - at.y) / Math.max(left, 1e-3);
      let best = -1;
      for (let k = known - 1; k >= 0; k--) {
        const metres = (k + 1) * APART;
        if (metres < ENDS || metres > far - ENDS || metres > left - 1e-3) continue;
        const rise = (ground[k]! + LIES - at.y) / (left - metres);
        if (rise <= steepest) continue;
        steepest = rise;
        best = k;
      }
      left = (best + 1) * APART;
      const t = left / far;
      const next = points[this.count++]!;
      if (best < 0) put(next, to.x, to.y, to.z);
      else put(next, lerp(to.x, from.x, t), ground[best]! + LIES, lerp(to.z, from.z, t));
      this.length += Math.hypot(next.x - at.x, next.y - at.y, next.z - at.z);
      at = next;
    } while (left > 0);
  }
}

let caster: RayCaster | null = null;
const DOWN = new Vector3(0, -1, 0);
const eye = new Vector3();
const put = (p: Point, x: number, y: number, z: number): Point => {
  p.x = x;
  p.y = y;
  p.z = z;
  return p;
};
