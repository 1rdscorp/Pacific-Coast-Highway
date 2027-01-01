/** A patient driver who takes a 4x4 along a trail, and what the ride was like: where it got stuck, how far it leaned, how long it took. He goes at a walk, gives more gas when nothing moves, and keeps to one line beside the middle. */
import { clamp } from '../../src/core/math';
import type { MapSection } from '../../src/map/MapSection';
import type { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import type { Drive, Vehicle } from '../../src/vehicles/Vehicle';
import type { WorldContext } from '../../src/world/context';
import { idle, Rig, TestSection } from './physicsRig';

export interface Plan {
  from?: number; to?: number;
  drive?: Drive;
  lockers?: boolean;
  /** Air let out for trails. */
  soft?: boolean;
  /** Metres to the right of the middle on which he drives, and m/s. */
  line?: number | ((s: number) => number);
  pace?: number | ((s: number) => number);
  /** He gives up after so many seconds without getting half a metre further. */
  patience?: number;
  /** Told about every sixth of a second of it. */
  look?: (at: { s: number; d: number; speed: number; throttle: number; pitch: number; roll: number; wheels: number; rig: Rig }) => void;
}

export interface Ride {
  /** Metres along the trail where he ended, and whether that was where he wanted to go. */
  end: number; arrived: boolean;
  seconds: number;
  /** The most that it leaned, to either side and up or down, degrees; and where. */
  roll: number; rollAt: number; pitch: number; pitchAt: number;
  /** Seconds in which fewer than three wheels stood on the ground, and those with more than 60% of the gas. */
  hanging: number; hard: number;
  /** The most that it was away from his line, metres. */
  aside: number; asideAt: number;
  /** Places where it took more than three seconds for the next half metre, metres along the trail. */
  slow: number[];
}

const DEGREES = 180 / Math.PI;

export async function driveTrail(section: TestSection, id: string, make: (physics: PhysicsWorld, ctx: WorldContext) => Promise<Vehicle> | Vehicle, plan: Plan = {}): Promise<Ride> {
  const trail = section.byways.find((b) => b.id === id)!;
  const { drive = '4L', lockers = false, soft = false, patience = 12 } = plan;
  const line = typeof plan.line === 'function' ? plan.line : () => (plan.line as number | undefined) ?? 0;
  const pace = typeof plan.pace === 'function' ? plan.pace : () => (plan.pace as number | undefined) ?? 1.3;
  const from = Math.max(6, plan.from ?? 6), to = Math.min(trail.length - 4, plan.to ?? Infinity);
  const begin = trail.offset(from, line(from));
  section.stream(begin.x, begin.z);
  const rig = await Rig.create(section, make);
  const { car } = rig;
  rig.putAt(begin.x, rig.ctx.ground.height(begin.x, begin.z) + 0.25, begin.z, trail.at(from).heading);
  car.setUp?.(drive);
  const input = idle();
  input.brake = 0.5;
  rig.run(1, input);
  if (lockers) for (let k = 0; k < (car.dash.offroad!.frontLocked === null ? 1 : 2); k++) { car.command('lockers'); rig.run(1, input); }
  if (soft) { car.command('tirePressure'); rig.run(20, input); }
  const ride: Ride = { end: from, arrived: false, seconds: 0, roll: 0, rollAt: 0, pitch: 0, pitchAt: 0, hanging: 0, hard: 0, aside: 0, asideAt: 0, slow: [] };
  const dt = 1 / 60;
  let gas = 0, best = from, since = 0;
  for (let k = 0; ride.seconds < 3600; k++, ride.seconds += dt) {
    const at = trail.nearest(rig.x, rig.z);
    const { s } = at;
    const { heading } = rig;
    // towards a place on his line a little way ahead
    const ahead = trail.offset(Math.min(trail.length, s + 3.6), line(s + 3.6));
    const off = Math.atan2(ahead.x - rig.x, -(ahead.z - rig.z)) - heading;
    const turn = Math.atan2(Math.sin(off), Math.cos(off));
    input.steer = clamp(car.handling.steerFor((2 * Math.sin(turn)) / 3.6, 0), -1, 1);
    const wanted = pace(s), slower = wanted - car.speed;
    gas = clamp(gas + slower * dt * 0.5, 0, 1);
    input.throttle = clamp(gas + 0.12 * slower, 0, 1);
    input.brake = car.speed > wanted + 0.5 ? clamp((car.speed - wanted - 0.5) * 0.4, 0, 0.6) : 0;
    if (input.brake) input.throttle = gas = 0;
    rig.frame(dt, input);
    if (k % 30 === 0) section.stream(rig.x, rig.z);
    const { pitch, roll } = car.dash.offroad!;
    if (Math.abs(roll) * DEGREES > ride.roll) [ride.roll, ride.rollAt] = [Math.abs(roll) * DEGREES, s];
    if (Math.abs(pitch) * DEGREES > ride.pitch) [ride.pitch, ride.pitchAt] = [Math.abs(pitch) * DEGREES, s];
    if (car.wheelsDown < 3) ride.hanging += dt;
    if (input.throttle > 0.6) ride.hard += dt;
    const aside = Math.abs(at.d - line(s));
    if (aside > ride.aside) [ride.aside, ride.asideAt] = [aside, s];
    if (k % 10 === 0) plan.look?.({ s, d: at.d, speed: car.speed, throttle: input.throttle, pitch: pitch * DEGREES, roll: roll * DEGREES, wheels: car.wheelsDown, rig });
    ride.end = s;
    since += dt;
    if (s > best + 0.5) {
      if (since > 3) ride.slow.push(Math.round(s));
      [best, since] = [s, 0];
    }
    if (s >= to) { ride.arrived = true; break; }
    if (since > patience || car.upset) break;
  }
  return ride;
}
/** The type of section that the world wants. */
export const asMap = (section: TestSection): MapSection => section as unknown as MapSection;
