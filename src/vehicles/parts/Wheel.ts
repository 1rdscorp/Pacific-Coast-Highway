/** One wheel with its tyre, spring, damper and brake: what it is, and what it is doing right now. */
import { Vector3 } from 'three';
import { clamp } from '../../core/math';
import type { Surface } from '../../map/types';
import { Envelope, type EnvelopeNumbers } from './Envelope';
import { dry, type Tyre, type Wetted } from './Tyre';

export interface WheelSpec {
  /** Middle of the hub when the vehicle stands at rest, from the centre of mass: +x left, +y up, +z forward. */
  x: number; y: number; z: number;
  steered: boolean;
  driven: boolean;
  /** Only for Brakes.ts, the car's: its share of the braking of the whole vehicle, and whether the parking brake holds it. */
  brakeShare?: number;
  parkingBrake?: boolean;
  tyre: Tyre;
  radius: number;
  width: number;
  /** What moves up and down with the wheel, kilograms, and what turns with it, kg m^2. */
  mass: number;
  inertia: number;
  /** The tyre as a spring: N/m and N s/m. */
  tyreSpring: number;
  tyreDamping: number;
  /** How far the tread gives way before it pulls, lengthways and sideways, N/m. The force builds up over a short way because of it. */
  carcass: { along: number; across: number };
  /** While the tyre grips, its sideways force acts this far behind the middle of the contact patch. */
  trail: number;
  /** Taken off the drag of the ground, as a share of the load: truck tyres roll more easily than car tyres. */
  easier?: number;
  /** What it carries at rest, newtons on the road. */
  weight: number;
  spring: number;
  /**
   * Air springs: `level` is how many seconds they take to bring the body back to its height after its weight has changed, `share` how
   * many until the axle in front of or behind this one pushes just as hard. The more they carry, the stiffer they are, but the air
   * outside counts as well, like so many newtons on the road: `outside`. Steel springs have none of this.
   */
  air?: { level: number; share: number; outside: number };
  /** Two tyres side by side, their middles this far apart, metres. Everything else here is then for the pair. */
  dual?: number;
  /** N s/m while the wheel moves up and down, and the share of that above a speed of `knee` m/s. */
  damping: { bump: number; rebound: number; knee: number; above: number };
  /**
   * Metres the wheel can move up and down from rest before it meets the stops, and how stiff those are, N/m. At the top the rubber
   * gives `rubber` metres; then metal meets metal, `metal` times stiffer.
   */
  travel: { up: number; down: number; stop: number; rubber: number; metal: number };
  /** Newtons per metre of difference to the wheel on the other side, and N s/m for one that moves faster than the other. */
  antiRollBar: number;
  rollDamping?: number;
  /** An axle that is held by stiff arms gets harder to lean over: so many more N/m for what the difference is beyond `from` metres. */
  stiffens?: { from: number; more: number };
  /** Upward push of the suspension links on the body for every newton of sideways force and of braking. */
  jack: number;
  antiDive: number;
  /** Radians the wheel turns to the left for every metre it moves up. */
  toe: number;
  /** For tyres that climb over rocks: they feel the ground all round instead of straight below the hub. Without this a wheel is meant for roads. */
  envelope?: EnvelopeNumbers;
  /**
   * Both wheels of the axle are tied together by a beam. They lean with it, and the bump stops sit closer together than the wheels: this share of the way. So one wheel gets higher, and the
   * other one lower, than both could go together. The beam swings round the roll centre, and its hubs are so much nearer to that than the road is: `aside`, as a share.
   */
  beam?: { stops: number; aside: number };
}

/** Slip, as Tyre.ts counts it, at which the rubber starts to slide and at which all of it does. */
const SLIDES_FROM = 0.9;
const SLIDES_FULLY = 3;

export class Wheel {
  /** The wheel at the other end of the same axle, and, on air springs, the one next to it on the axle in front or behind. */
  twin: Wheel = this;
  mate: Wheel = this;

  /** Newtons on the road that its spring is set to carry without giving way, and how stiff it is then, N/m. Steel springs never change. */
  set: number;
  spring: number;
  /** What the driver of a 4x4 can change: how stiff the tyre is with the air that is in it, and what ties both wheels of the axle together, N/m. */
  stiff: number;
  bar: number;

  /** Asked of it: the angle it is turned to the left, radians, and the most its brake can hold against, N m. */
  steer = 0;
  brake = 0;

  /** The ground below: whether it is in reach, how far below the hub's place at rest, and what it is. */
  touching = false;
  gap = 0;
  /** Ticks since the ray last found it. */
  missed = 0;
  surface: Surface = 'asphalt';
  /** Metres from the middle of the road, if it is on one. */
  fromMiddle: number | null = null;
  /** Water that stands on it, millimetres, and what that and the wet road do to the tyre. */
  depth = 0;
  readonly water: Wetted = dry();
  /** World directions: the ground's normal, and along the ground the way the wheel rolls and to its left. */
  readonly normal = new Vector3(0, 1, 0);
  readonly ahead = new Vector3(0, 0, 1);
  readonly left = new Vector3(1, 0, 0);
  /** From the centre of mass, world directions: the hub's place at rest, and the contact patch. */
  readonly place = new Vector3();
  readonly contact = new Vector3();

  /** What a tyre feels that wraps itself round the ground, or null. */
  readonly envelope: Envelope | null;
  /** For that one: the hub's place at rest, moving on within the tick, the way its axle points, to the left, the way its spring does, and what the ground pushes it up with in all, N. */
  readonly base = new Vector3();
  readonly axle = new Vector3(1, 0, 0);
  readonly up = new Vector3(0, 1, 0);
  raised = 0;
  /** From its hub to the contact patch. Not the same as from `base`, which has moved on since the contact patch was found. */
  readonly arm = new Vector3();
  /** What lifts the axle besides its tyres: rock under its housing, N. */
  borne = 0;
  /** Small bumps under it, metres. */
  bump = 0;

  /** Metres the hub is above its place at rest, and how fast it moves up into the body. */
  lift = 0;
  climb = 0;
  /** Metres it has moved to the left under a leaning body: where it touches the road, or its hub if it leans with a beam. */
  aside = 0;
  /** Metres its tyre is squashed, less than 0 in the air; and how far to the left of its middle a dual pair carries its load. */
  squash = 0;
  shift = 0;
  /** Turning speed, rad/s, and the angle it has turned through. */
  spin = 0;
  angle = 0;

  /** Speed of the contact patch over the ground, forwards and to the left. */
  vx = 0;
  vy = 0;
  /** Metres by which the tread is dragged out of place, forwards and to the left. This is what makes the force. */
  along = 0;
  across = 0;
  /** 0 rolls freely, about 1 at the end of comfortable driving, 3 near the limit, beyond that it slides. */
  slip = 0;
  /** Force of the ground on the tyre: up, forwards and to the left. And of spring, damper and links on the body. */
  load = 0;
  fx = 0;
  fy = 0;
  strut = 0;

  /** For solving the spin: forward force if it does not change, how that grows with spin, its limit, and the resistance to being turned. */
  pull = 0;
  gain = 0;
  most = 0;
  heft = 1;
  /** Above 1 by the share of its lengthways deformation that the tread loses in one small step. */
  fresh = 1;
  /** Metres it is higher than its twin, at the start of a small step. */
  tilt = 0;

  constructor(readonly spec: WheelSpec) {
    this.set = spec.weight;
    this.spring = spec.spring;
    this.stiff = spec.tyreSpring;
    this.bar = spec.antiRollBar;
    this.envelope = spec.envelope ? new Envelope(spec.envelope, spec.radius, spec.width) : null;
  }

  /** Lets air in or out of its spring until it carries so much, newtons on the road. */
  carry(set: number): void {
    const { weight, spring, air } = this.spec;
    this.set = clamp(set, 0.05 * weight, 2 * weight);
    if (air) this.spring = (spring * (this.set + air.outside)) / (weight + air.outside);
  }

  /** Standing on the ground, or rolling at `speed`. */
  reset(speed: number): void {
    const { set, stiff } = this;
    const { radius } = this.spec;
    this.load = set;
    this.squash = set / stiff;
    this.gap = radius - this.squash;
    this.spin = speed / this.rolling;
    this.vx = speed;
    this.vy = this.lift = this.climb = this.aside = this.shift = this.along = this.across = this.slip = 0;
    this.missed = this.fx = this.fy = this.steer = this.brake = this.angle = this.depth = 0;
    Object.assign(this.water, dry());
  }

  /** Metres it rolls forward per radian: a little less than the radius, because the tread is squashed. */
  get rolling(): number {
    return this.spec.radius - this.load / this.stiff / 3;
  }

  /** How much faster it turns than it rolls: -1 is locked, 0 rolls freely, above 0 it spins. */
  get spinSlip(): number {
    return (this.spin * this.rolling - this.vx) / Math.max(Math.abs(this.vx), 1);
  }

  /** How fast rubber slides over the road, m/s. In ordinary driving it only creeps, and this is close to nothing. */
  get slide(): number {
    const share = (this.slip - SLIDES_FROM) / (SLIDES_FULLY - SLIDES_FROM);
    return this.touching && share > 0 ? Math.hypot(this.spin * this.rolling - this.vx, this.vy) * Math.min(1, share) : 0;
  }
}
