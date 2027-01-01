/**
 * The steel under a 4x4, which is made to come down on rock and to slide over it: skid plates, the rails along the sills, and the housings of beam axles.
 *
 * For the physics engine every body is perfectly hard, so a vehicle that settles on a rock would stop within one tick, with a blow of ten times its weight. A real one gives: plates bend, brackets and
 * bushes yield. So the engine only tells where steel has met the ground and how deep it is in it, and the push comes from here: a stiff spring that swallows most of the blow, and friction that holds
 * a vehicle which has come to rest on its belly and lets it scrape along otherwise. What a housing meets lifts the axle, and the body only feels it through the springs.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { PHYSICS } from '../../config/physics';
import { clamp } from '../../core/math';
import type { Ground } from '../../map/Ground';
import type { Surface } from '../../map/types';
import { isStone, type PhysicsWorld } from '../../physics/PhysicsWorld';
import type { Chassis } from '../parts/Chassis';
import type { Wheel } from '../parts/Wheel';
import type { Noise } from '../Vehicle';

/** A piece of steel: its solid shape on the body, and the two wheels between which it hangs, and how far to the left of their middle, metres, if it is the housing of an axle. */
export interface Plate { readonly collider: RAPIER.Collider; readonly axle: readonly [left: Wheel, right: Wheel] | null; readonly aside: number }

/** One place where steel is in the ground: from the centre of mass, the way the ground pushes it, how deep it is, metres, and whether it has met a rock that lies there. */
interface Touch { readonly at: Vector3; readonly normal: Vector3; deep: number; axle: Plate['axle']; stone: boolean }
/** Where a plate is on the body: at rest, and now. */
interface Hung { readonly plate: Plate; readonly rest: Vector3; readonly now: Vector3 }

const { spring, hardens, dead, holds, calms, dirt } = PHYSICS.offroad.steel;
/** So many places are looked at, at most. Around one rock there are often a dozen, one for every face of it. */
const MOST = 48;
/** Ground that steel digs into. */
const SOIL = new Set<Surface>(['dirt', 'grass', 'gravel', 'sand', 'packed']);
/** Deeper than this it never is, metres: then the engine has got lost on a very large piece of ground, which happens now and then. */
const DEEPEST = 0.4;
/** A housing has moved if it is this far from where it was, metres. */
const STILL = 2e-4;
/** Steel that has been in the air for so many seconds and comes down faster than this is heard, m/s; at the second speed it is as loud as it gets. */
const HEARD = { after: 0.25, from: 0.12, full: 1.6 };

export class SkidPlates {
  /** How hard it all presses on the ground, N, and how fast it slides over it, m/s, in the last tick. */
  readonly scrapes = { force: 0, speed: 0 };
  private readonly touches: Touch[] = Array.from({ length: MOST }, () => ({ at: new Vector3(), normal: new Vector3(), deep: 0, axle: null, stone: false }));
  private n = 0;
  /** How far friction has dragged the steel out of its place, metres: that is what holds it. */
  private readonly dragged = new Vector3();
  /** It has just been put down somewhere: what the engine knows is from the place before, until it has taken a step. */
  private moved = true;
  /** Seconds since it was last on the ground. */
  private free = Infinity;
  /** It is on rock, and not on ground that gives way. */
  private hard = true;
  private readonly hung: readonly Hung[];
  /** What `look` is looking at. */
  private one: Hung | null = null;
  private other: RAPIER.Collider | null = null;

  constructor(
    private readonly physics: PhysicsWorld, private readonly body: RAPIER.RigidBody, private readonly chassis: Chassis, private readonly land: Pick<Ground, 'sample'>, plates: readonly Plate[],
    private readonly friction: number, private readonly noises: { what: Noise; strength: number }[],
  ) {
    this.hung = plates.map((plate) => {
      const rest = new Vector3().copy(plate.collider.translationWrtParent() as Vector3);
      return { plate, rest, now: rest.clone() };
    });
  }

  /** The vehicle has been put down somewhere. */
  lift(): void {
    this.n = 0;
    this.moved = true;
    this.free = Infinity;
    this.dragged.set(0, 0, 0);
    this.scrapes.force = this.scrapes.speed = 0;
  }

  /** Once per tick, after the wheels have felt the ground: where is steel in it? */
  feel(dt: number): void {
    const { physics: { world }, body, hung, scrapes } = this;
    middle.copy(body.translation(scratch) as Vector3);
    turn.copy(body.rotation() as Quaternion);
    const before = this.n;
    this.n = 0;
    for (const one of hung) {
      this.one = one;
      this.follow(one);
      if (!this.moved) world.contactPairsWith(one.plate.collider, this.meet);
    }
    this.moved = false;
    scrapes.force = 0;
    if (!this.n) {
      scrapes.speed = 0;
      this.free += dt;
      if (before) this.dragged.set(0, 0, 0);
      return;
    }
    let closing = 0;
    let deepest = this.touches[0]!;
    for (let k = 0; k < this.n; k++) {
      const touch = this.touches[k]!;
      closing = Math.max(closing, -this.pace(touch).dot(touch.normal));
      if (touch.deep > deepest.deep) deepest = touch;
    }
    this.hard = deepest.stone || !this.soil(deepest.at);
    if (this.free > HEARD.after && closing > HEARD.from) this.noises.push({ what: 'bellyHit', strength: clamp(closing / HEARD.full, 0.1, 1) });
    this.free = 0;
  }

  /** Whether the ground there gives way under steel. */
  private soil(at: Vector3): boolean {
    const { physics } = this;
    const under = this.land.sample(physics.toMapX(middle.x + at.x), physics.toMapZ(middle.z + at.z), middle.y + at.y + 0.5);
    return !!under && SOIL.has(under.surface);
  }

  /** A housing goes up and down with its axle. Whoever moves it wakes the vehicle, so it is left alone while it stands still. */
  private follow({ plate: { collider, axle, aside }, rest, now: at }: Hung): void {
    if (!axle) return;
    const [left, right] = axle;
    const x = rest.x + left.aside;
    const y = rest.y + right.lift + (left.lift - right.lift) * (0.5 + aside / (left.spec.x - right.spec.x));
    if (Math.abs(x - at.x) + Math.abs(y - at.y) < STILL) return;
    collider.setTranslationWrtParent(at.set(x, y, rest.z));
  }

  private readonly meet = (other: RAPIER.Collider): void => {
    this.other = other;
    this.physics.world.contactPair(this.one!.plate.collider, other, this.look);
  };

  /**
   * One face of the ground. The engine does not look at it again as long as the body has hardly moved, so how deep it says that the steel is in there may be old. But it also tells the place on the
   * steel and the one on the ground, each as its own shape sees it, and from those it follows for now.
   */
  private readonly look = (face: RAPIER.TempContactManifold, flipped: boolean): void => {
    const points = face.numContacts();
    if (!points) return;
    const { plate: { axle }, now } = this.one!;
    const other = this.other!;
    face.normal(normal);
    if (!flipped) normal.negate(); // it shall point out of the ground
    other.translation(place);
    other.rotation(lies);
    for (let i = 0; i < points && this.n < MOST; i++) {
      const touch = this.touches[this.n]!;
      if (!(flipped ? face.localContactPoint2(i, touch.at) && face.localContactPoint1(i, ground) : face.localContactPoint1(i, touch.at) && face.localContactPoint2(i, ground))) continue;
      touch.at.add(now).applyQuaternion(turn);
      touch.deep = ground.applyQuaternion(lies).add(place).sub(middle).sub(touch.at).dot(normal);
      if (touch.deep <= 0 || touch.deep > DEEPEST) continue;
      touch.normal.copy(normal);
      touch.axle = axle;
      touch.stone = isStone(other);
      this.n++;
    }
  };

  /** How fast a piece of steel moves there. */
  private pace({ at, axle }: Touch): Vector3 {
    pace.copy(this.chassis.speedAt(at));
    if (axle) pace.addScaledVector(this.chassis.up, axle[1].climb + (axle[0].climb - axle[1].climb) * share(at, axle, this.chassis.left));
    return pace;
  }

  /** In every small step, before the forces of the wheels go to the body. */
  press(h: number): void {
    const { touches, n, chassis, dragged, scrapes, hard } = this;
    for (const w of chassis.wheels) w.borne = 0;
    if (!n) return;
    let all = 0;
    for (let k = 0; k < n; k++) {
      const t = touches[k]!;
      const closing = -this.pace(t).dot(t.normal);
      t.deep = Math.max(0, t.deep + closing * h);
      all += t.deep;
    }
    if (all <= 0) return;
    const stiff = hard ? spring : spring * dirt.stiff;
    // All of the steel together is one spring, however many places there are; and the deeper ones carry more.
    let pressed = 0;
    centre.set(0, 0, 0);
    way.set(0, 0, 0);
    for (let k = 0; k < n; k++) {
      const t = touches[k]!;
      if (t.deep <= 0) continue;
      const closing = -this.pace(t).dot(t.normal);
      const push = ((stiff * t.deep * t.deep) / all) * (1 + t.deep / hardens) * clamp(1 + dead * closing, 0.2, 2);
      this.give(force.copy(t.normal).multiplyScalar(push), t.at, t.axle);
      centre.addScaledVector(t.at, push);
      way.addScaledVector(t.normal, push);
      pressed += push;
    }
    centre.divideScalar(pressed);
    way.normalize();
    // friction: the steel hangs on to the rock until it is dragged too hard, and slides then
    const over = slides.copy(chassis.speedAt(centre)).addScaledVector(way, -chassis.speedAt(centre).dot(way));
    dragged.addScaledVector(over, h).addScaledVector(way, -dragged.dot(way));
    force.copy(dragged).multiplyScalar(-holds).addScaledVector(over, -calms);
    const most = (hard ? this.friction : dirt.friction) * pressed;
    const size = force.length();
    if (size > most) {
      force.multiplyScalar(most / size);
      dragged.copy(force).multiplyScalar(-1 / holds);
    }
    chassis.pull(force, centre);
    scrapes.force = Math.max(scrapes.force, pressed);
    scrapes.speed = over.length();
  }

  /** Hands a push to the body, or, if it has met the housing of an axle, what lifts that to its two wheels. */
  private give(push: Vector3, at: Vector3, axle: Plate['axle']): void {
    const { chassis } = this;
    if (axle) {
      const lifts = push.dot(chassis.up);
      const left = share(at, axle, chassis.left);
      axle[0].borne += lifts * left;
      axle[1].borne += lifts * (1 - left);
      push.addScaledVector(chassis.up, -lifts);
    }
    chassis.pull(push, at);
  }
}

/** How much of a push on an axle goes to its left wheel: the nearer, the more. */
const share = (at: Vector3, [left, right]: readonly [Wheel, Wheel], side: Vector3): number => clamp((at.dot(side) - right.spec.x) / (left.spec.x - right.spec.x), 0, 1);

const scratch = { x: 0, y: 0, z: 0 };
const middle = new Vector3();
const turn = new Quaternion();
const place = new Vector3();
const lies = new Quaternion();
const normal = new Vector3();
const ground = new Vector3();
const pace = new Vector3();
const force = new Vector3();
const centre = new Vector3();
const way = new Vector3();
const slides = new Vector3();
