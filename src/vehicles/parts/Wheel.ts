/** One wheel with its tyre, spring, damper and brake: what it is, and what it is doing right now. */
import { Vector3 } from 'three';
import type { Surface } from '../../map/types';
import type { Tyre } from './Tyre';

export interface WheelSpec {
  /** Middle of the hub when the vehicle stands at rest, from the centre of mass: +x left, +y up, +z forward. */
  x: number; y: number; z: number;
  steered: boolean;
  driven: boolean;
  /** Its share of the braking of the whole vehicle, and whether the parking brake holds it. */
  brakeShare: number;
  parkingBrake: boolean;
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
  /** What it carries at rest, newtons on the road. */
  weight: number;
  spring: number;
  /** N s/m while the wheel moves up and down, and the share of that above a speed of `knee` m/s. */
  damping: { bump: number; rebound: number; knee: number; above: number };
  /**
   * Metres the wheel can move up and down from rest before it meets the stops, and how stiff those are, N/m. At the top the rubber
   * gives `rubber` metres; then metal meets metal, `metal` times stiffer.
   */
  travel: { up: number; down: number; stop: number; rubber: number; metal: number };
  /** Newtons per metre of difference to the wheel on the other side. */
  antiRollBar: number;
  /** Upward push of the suspension links on the body for every newton of sideways force and of braking. */
  jack: number;
  antiDive: number;
  /** Radians the wheel turns to the left for every metre it moves up. */
  toe: number;
}

/** Slip, as Tyre.ts counts it, at which the rubber starts to slide and at which all of it does. */
const SLIDES_FROM = 0.9;
const SLIDES_FULLY = 3;

export class Wheel {
  /** The wheel at the other end of the same axle. */
  twin: Wheel = this;

  /** Asked of it: the angle it is turned to the left, radians, and the most its brake can hold against, N m. */
  steer = 0;
  brake = 0;

  /** The ground below: whether it is in reach, how far below the hub's place at rest, and what it is. */
  touching = false;
  gap = 0;
  /** Ticks since the ray last found it. */
  missed = 0;
  surface: Surface = 'asphalt';
  /** World directions: the ground's normal, and along the ground the way the wheel rolls and to its left. */
  readonly normal = new Vector3(0, 1, 0);
  readonly ahead = new Vector3(0, 0, 1);
  readonly left = new Vector3(1, 0, 0);
  /** From the centre of mass, world directions: the hub's place at rest, and the contact patch. */
  readonly place = new Vector3();
  readonly contact = new Vector3();

  /** Metres the hub is above its place at rest, and how fast it moves up into the body. */
  lift = 0;
  climb = 0;
  /** Metres it has moved to the left under a leaning body. */
  aside = 0;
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

  constructor(readonly spec: WheelSpec) {}

  /** Standing on the ground, or rolling at `speed`. */
  reset(speed: number): void {
    const { weight, tyreSpring, radius } = this.spec;
    this.load = weight;
    this.gap = radius - weight / tyreSpring;
    this.spin = speed / this.rolling;
    this.vx = speed;
    this.vy = this.lift = this.climb = this.aside = this.along = this.across = this.slip = 0;
    this.missed = this.fx = this.fy = this.steer = this.brake = this.angle = 0;
  }

  /** Metres it rolls forward per radian: a little less than the radius, because the tread is squashed. */
  get rolling(): number {
    return this.spec.radius - this.load / this.spec.tyreSpring / 3;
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
