/**
 * What the front tyres do to the driver's hands, for steering wheels that can push back (src/input/WheelForce.ts).
 *
 * The side force of a tyre acts a little behind the point around which the wheel is turned, because of the way it is hung (`caster`) and because the tread is dragged further aside the
 * longer it is on the road (the tyre's own trail). So a wheel in a bend wants to come back straight, the harder the harder it is worked. When a tyre begins to slide its own trail goes to nothing,
 * though its force does not: the steering goes light just before the car stops following it. That is what a driver feels first.
 *
 * On top come what the ground does, and the weight that turned wheels lift. The power steering does its share, and what is left goes through the column to the rim.
 */
import { PHYSICS } from '../../config/physics';
import { clamp, lerp, smoothstep } from '../../core/math';
import { type Machine, RoadFeel, type RoadNumbers } from './RoadFeel';
import type { Wheel } from './Wheel';

export interface RimNumbers extends RoadNumbers {
  /** The side force acts so much further behind the point around which the wheel turns, metres, only because of how it is hung. */
  caster: number;
  /** A tyre that is braked, or runs into something soft, pulls the wheel to its side with a lever of so many metres. */
  scrub: number;
  /** Turning the wheels lifts the front: so many N m for each newton on them and each radian, back to the middle. */
  lifts: number;
  /** What the power steering leaves to the hands, 0 to 1. */
  hands: number;
  /** What it takes to turn the rim against its own friction, rolling, N m; and with the tyres standing still. */
  friction: number;
  parking: number;
  /** N m for each turn per second, slow and fast (`rim.calms`): what calms the wheel when nobody holds it. */
  damper: readonly number[];
  /** What brings it back to the middle after a slow bend, N m: `rim.home`. */
  returns: number;
}

/** What the rim is told. The vehicle adds to it in every tick, and the game empties it once per frame. */
export interface Rim {
  /** N m at the rim, to the right, one for every tick since the last frame, the oldest first. */
  readonly torques: number[];
  /** The same for what only shakes it: the road, sliding tyres, the engine. As many of them. */
  readonly shakes: number[];
  /** N m against any movement, and for each turn per second. */
  friction: number;
  damper: number;
  /** How much more the rim pushes back for each radian that it is turned further, N m, at this moment. The program that drives the motor bridges the delay with it. */
  stiffness: number;
}

/** Nobody has asked for so long: then the oldest are forgotten. */
const KEEPS = 12;
/** The tyre's own trail is gone at this slip: a little beyond the one at which it holds best, which is 1. */
const LIGHT = 1.7;
const { rim: RIM } = PHYSICS;

export class SteeringFeel implements Rim {
  readonly torques: number[] = [];
  readonly shakes: number[] = [];
  private readonly road: RoadFeel;
  friction = 0;
  damper = 0;
  stiffness = 0;

  /** `ratio`: turns of the rim for one of the wheels. */
  constructor(private readonly n: RimNumbers, private readonly wheels: readonly Wheel[], private readonly ratio: number, machine: Machine, random = Math.random) {
    this.road = new RoadFeel(n, wheels, machine, random);
  }

  tick(): void {
    const { n, wheels, ratio, torques, shakes } = this;
    let [torque, load] = [0, 0]; // to the left, at the wheels
    let [slowest, stiff, turned] = [Infinity, 0, 0];
    for (const w of wheels) {
      const v = Math.abs(w.vx);
      slowest = Math.min(slowest, v);
      turned += (w.steer * ratio) / wheels.length; // of the rim, to the left
      if (!w.touching || w.load <= 0) continue;
      const rolls = smoothstep(...RIM.rolls, v); // standing still the tread is only wound up, and the friction below stands for that
      const own = w.spec.trail * Math.max(0, 1 - w.slip / LIGHT) * clamp(w.vx, -1, 1);
      torque -= (n.caster + own) * w.fy * rolls;
      torque -= n.scrub * Math.sign(w.spec.x) * w.fx * rolls; // the left one, braked, pulls to the left
      torque -= n.lifts * w.load * w.steer * rolls; // nor does it push while it stands
      const { tyre } = w.spec;
      stiff += (n.caster + own) * rolls * tyre.stiffAcross(w.load, w.surface) * w.water.stiffness * Math.max(0, 1 - w.slip / LIGHT) + n.lifts * w.load * rolls;
      load += w.load;
    }
    const { from, rolls: moves, share, fast } = RIM.home;
    const home = n.returns * smoothstep(...moves, slowest) * lerp(1, share, smoothstep(...fast, slowest)), whole = (from / 180) * Math.PI;
    torques.push((-torque * n.hands) / ratio + home * Math.tanh(turned / whole));
    shakes.push(this.road.tick());
    for (const list of [torques, shakes]) if (list.length > KEEPS) list.shift();
    this.stiffness = (Math.max(0, stiff) * n.hands) / ratio ** 2 + (home / whole) * (1 - Math.tanh(turned / whole) ** 2);
    const parked = 1 - smoothstep(...RIM.parked, slowest);
    this.friction = n.friction + (load > 0 ? n.parking * parked : 0);
    this.damper = lerp(n.damper[0]!, n.damper[1]!, smoothstep(...RIM.calms, slowest)) * Math.max(1, slowest / RIM.calms[1]) ** 1.6 + (load > 0 ? RIM.oil * parked : 0);
  }

  /** It has been put down somewhere else, or sleeps. */
  rest(): void {
    this.torques.length = this.shakes.length = 0;
  }
}
