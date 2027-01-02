/**
 * A patient driver who takes a 4x4 along a trail, and what the ride was like: where it got stuck, how far it leaned, how long it took. He goes at a walk, gives more gas when nothing moves, and keeps to one line beside the
 * middle. With keys he can only press them and let them go again, and sees what comes of it a little late.
 */
import { clamp } from '../../src/core/math';
import type { MapSection } from '../../src/map/MapSection';
import type { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import type { Car } from '../../src/vehicles/Car';
import type { Drive, Vehicle } from '../../src/vehicles/Vehicle';
import type { WorldContext } from '../../src/world/context';
import { idle, Rig, TestSection } from './physicsRig';

export interface Plan {
  from?: number; to?: number;
  drive?: Drive;
  lockers?: boolean;
  /** Air let out for trails. */
  soft?: boolean;
  /** Metres to the right of the middle on which he drives, and m/s, which he has already where he begins. */
  line?: number;
  pace?: number;
  /** -1: he comes back down, from `to` to `from`, with hill descent control and his feet off the pedals. */
  way?: 1 | -1;
  /** He gives up after so many seconds without getting half a metre further. */
  patience?: number;
  /** He has only keys. */
  keys?: boolean;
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
  /** It lay on its side or roof. */
  upset: boolean;
}

const DEGREES = 180 / Math.PI;
/** He steers towards a place on his line so far ahead, metres. */
const AHEAD = { wheel: 3.6, keys: 6 };
/** With keys: he looks so many times a second, and what he sees is so old, seconds. He presses the gas when it is so much slower than he wants, lets it go when it is so much faster, m/s, and steers when it points so far past his line, radians. */
const KEYS = { looks: 10, late: 0.2, slower: 0.25, faster: 0.15, off: 0.07 };

export async function driveTrail(section: TestSection, id: string, make: (physics: PhysicsWorld, ctx: WorldContext) => Promise<Vehicle> | Vehicle, plan: Plan = {}): Promise<Ride> {
  const trail = section.byways.find((b) => b.id === id)!;
  const { drive = '4L', lockers = false, soft = false, patience = 12, line = 0, pace = 1.3, way = 1, keys = false } = plan;
  const ends = [Math.max(6, plan.from ?? 6), Math.min(trail.length - 4, plan.to ?? Infinity)] as const;
  const [from, to] = way > 0 ? ends : [ends[1], ends[0]];
  const begin = trail.offset(from, line);
  section.stream(begin.x, begin.z);
  const rig = await Rig.create(section, make);
  const { car } = rig;
  const put = (speed: number): unknown => rig.putAt(begin.x, rig.ctx.ground.height(begin.x, begin.z) + 0.25, begin.z, trail.at(from).heading + (way > 0 ? 0 : Math.PI), speed);
  put(0);
  car.setUp?.(drive);
  const input = { ...idle(), ...(keys ? { steering: 'keys', pedals: 'keys' } as const : {}) };
  input.brake = 0.5;
  rig.run(0.5, input);
  if (lockers) for (let k = 0; k < (car.dash.offroad!.frontLocked === null ? 1 : 2); k++) { car.command('lockers'); rig.run(1, input); }
  if (soft) (car as Car).offroad!.pressure.put('trail'); // at once: the air would take eight seconds
  if (way < 0) car.command('hillDescent');
  input.brake = 0;
  put(pace);
  const ride: Ride = { end: from, arrived: false, seconds: 0, roll: 0, rollAt: 0, pitch: 0, pitchAt: 0, hanging: 0, hard: 0, aside: 0, asideAt: 0, slow: [], upset: false };
  const dt = 1 / 60;
  let gas = 0, best = from, since = 0;
  const seen: { speed: number; turn: number }[] = [];
  for (let k = 0; ride.seconds < 3600; k++, ride.seconds += dt) {
    const at = trail.nearest(rig.x, rig.z);
    const { s } = at;
    const { heading } = rig;
    const ahead = trail.offset(clamp(s + way * (keys ? AHEAD.keys : AHEAD.wheel), 0, trail.length), line);
    const off = Math.atan2(ahead.x - rig.x, -(ahead.z - rig.z)) - heading;
    const turn = Math.atan2(Math.sin(off), Math.cos(off));
    if (!keys) input.steer = clamp(car.handling.steerFor((2 * Math.sin(turn)) / AHEAD.wheel, 0), -1, 1);
    const slower = pace - car.speed;
    if (keys) {
      if (k % (60 / KEYS.looks) === 0) {
        seen.push({ speed: car.speed, turn });
        const was = seen.length > KEYS.late * KEYS.looks ? seen.shift()! : seen[0]!;
        input.steer = Math.abs(was.turn) > KEYS.off ? Math.sign(was.turn) : 0;
        input.throttle = was.speed < pace + (input.throttle ? KEYS.faster : -KEYS.slower) ? 1 : 0;
      }
    } else if (way > 0) {
      gas = clamp(gas + slower * dt * 0.5, 0, 1);
      input.throttle = clamp(gas + 0.12 * slower, 0, 1);
      input.brake = car.speed > pace + 0.5 ? clamp((car.speed - pace - 0.5) * 0.4, 0, 0.6) : 0;
      if (input.brake) input.throttle = gas = 0;
    } else input.throttle = since > 5 ? 0.35 : 0; // a little gas where it hangs
    rig.frame(dt, input);
    if (k % 30 === 0) section.stream(rig.x, rig.z);
    const { pitch, roll } = car.dash.offroad!;
    if (Math.abs(roll) * DEGREES > ride.roll) [ride.roll, ride.rollAt] = [Math.abs(roll) * DEGREES, s];
    if (Math.abs(pitch) * DEGREES > ride.pitch) [ride.pitch, ride.pitchAt] = [Math.abs(pitch) * DEGREES, s];
    if (car.wheelsDown < 3) ride.hanging += dt;
    if (input.throttle > 0.6) ride.hard += dt;
    const aside = Math.abs(at.d - line);
    if (aside > ride.aside) [ride.aside, ride.asideAt] = [aside, s];
    if (k % 10 === 0) plan.look?.({ s, d: at.d, speed: car.speed, throttle: input.throttle, pitch: pitch * DEGREES, roll: roll * DEGREES, wheels: car.wheelsDown, rig });
    ride.end = s;
    since += dt;
    if ((s - best) * way > 0.5) {
      if (since > 3) ride.slow.push(Math.round(s));
      [best, since] = [s, 0];
    }
    if ((s - to) * way >= 0) { ride.arrived = true; break; }
    ride.upset = car.upset;
    if (since > patience || car.upset) break;
  }
  return ride;
}
/** The type of section that the world wants. */
export const asMap = (section: TestSection): MapSection => section as unknown as MapSection;
