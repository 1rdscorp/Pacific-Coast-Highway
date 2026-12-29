/** Auto-drive over the whole route, or along any line beside it, with measurements of the ride. */
import { expect } from 'vitest';
import type { Conditions } from '../../src/conditions/Conditions';
import { PHYSICS } from '../../src/config/physics';
import { CANCELS } from '../../src/config/signals';
import { createCar, type Car, type CarKind } from '../../src/vehicles/Car';
import { SEDAN } from '../../src/vehicles/Sedan';
import { wheelsOf } from '../../src/vehicles/carSpec';
import { idle, LANE, MPH, Rig, TestSection } from './physicsRig';

export interface Ride {
  minutes: number;
  meanMph: number;
  /** Where it ended up, metres from the end of the road. */
  leftOver: number;
  stopped: boolean;
  /** Furthest from the middle of the lane, metres, and where. */
  lateral: number; lateralAt: number;
  /** Least asphalt left outside the outer wheel, metres. */
  room: number; roomAt: number;
  /** Largest height error against the road surface, metres. */
  height: number; heightAt: number;
  /** Largest change of vertical speed in one tick, as acceleration in g. */
  jolt: number; joltAt: number;
  /** Largest sideways pull in g, and most speed over the posted limit in mph. */
  pull: number; over: number;
  slowestMph: number;
  fewestWheels: number;
  enabled: boolean;
  shifts: number;
  /** Furthest that the steering wheel was turned, degrees. */
  turned: number;
  /** Seconds with a wheel in more than 1 mm of water, and the most that lifted both front tyres, 0 to 1. */
  splashes: number; afloat: number;
  /** Seconds for which stability control had to help on the way, and the hardest braking, g. */
  helped: number; braking: number;
  /** Seconds for which the wipers had each of their speeds, and how often they have changed it. */
  wiped: number[]; paces: number;
}

/** What the drive is like. Without `conditions` the road is dry and the day is clear; `each` may change them once per second. */
export interface Outing { conditions?: Conditions; each?(seconds: number, conditions: Conditions): void; from?: number; to?: number; /** Which car, the sedan if it does not say. */ kind?: CarKind }

/** Drives from one end of the map to the other, or from one place to another, with map packs streaming in and out. */
export async function driveRoute(way: 1 | -1, { conditions, each, kind = SEDAN, ...places }: Outing = {}): Promise<Ride> {
  const section = await TestSection.read();
  const { road } = section;
  const from = places.from ?? (way > 0 ? 30 : road.length - 30);
  const p = road.at(from);
  section.stream(p.x, p.z);
  const rig = await Rig.create(section, (physics, ctx) => createCar(physics, ctx, kind), conditions);
  rig.put(from, LANE * way, way > 0 ? 0 : Math.PI);
  rig.autopilot.direction = way;

  const r: Ride = {
    minutes: 0, meanMph: 0, leftOver: 0, stopped: false, lateral: 0, lateralAt: 0, room: Infinity, roomAt: 0, height: 0, heightAt: 0,
    jolt: 0, joltAt: 0, pull: 0, over: 0, slowestMph: Infinity, fewestWheels: 4, enabled: true, shifts: 0, turned: 0, splashes: 0, afloat: 0, helped: 0, braking: 0, wiped: [0, 0, 0, 0], paces: 0,
  };
  const { chassis, stability } = rig.car as Car;
  rig.origin.events.on('shift', () => { r.shifts++; });
  const body = rig.body;
  const half = kind.numbers.track.rear / 2 + wheelsOf(kind.numbers, false).width / 2; // to the outer side of the tyre
  const end = places.to ?? (way > 0 ? road.length : 0);
  let s = from;
  let climb = 0;
  let ticks = 0;
  rig.onTick = () => {
    const v = body.linvel().y;
    const jolt = (Math.abs(v - climb) * PHYSICS.world.ticksPerSecond) / PHYSICS.world.gravity;
    climb = v;
    if (++ticks > 60 && jolt > r.jolt) { r.jolt = jolt; r.joltAt = s; }
    r.fewestWheels = Math.min(r.fewestWheels, rig.car.wheelsDown);
  };
  const input = idle();
  let seconds = 0;
  let pace = 0;
  for (let k = 0; seconds < 3000 && (s - end) * way < 0; k++, seconds += 1 / 60) {
    if (conditions && each && k % 60 === 0) each(seconds, conditions);
    rig.autodrive(1 / 60, input);
    if (k % 20 === 0) section.stream(rig.x, rig.z);
    const at = road.locate(rig.x, rig.z, 100);
    if (!at) throw new Error(`Lost the road after ${s.toFixed(0)} m`);
    s = at.s;
    const { speed } = rig.car;
    const lateral = Math.abs(at.d - LANE * way);
    if (lateral > r.lateral) { r.lateral = lateral; r.lateralAt = s; }
    const room = road.value(at.d < 0 ? 'paved_l' : 'paved_r', s) - Math.abs(at.d) - half;
    if (room < r.room) { r.room = room; r.roomAt = s; }
    const height = Math.abs(rig.y - kind.numbers.centerOfMassHeight - road.height(s, at.d));
    if (height > r.height) { r.height = height; r.heightAt = s; }
    r.pull = Math.max(r.pull, (speed ** 2 * Math.abs(road.at(s).curvature)) / PHYSICS.world.gravity);
    r.over = Math.max(r.over, speed / MPH - road.value('limit', s));
    if (seconds > 10 && Math.abs(end - s) > 200) r.slowestMph = Math.min(r.slowestMph, speed / MPH);
    if (chassis.wheels.some((w) => w.depth > 1)) r.splashes += 1 / 60;
    r.afloat = Math.max(r.afloat, Math.min(chassis.wheels[0]!.water.lifted, chassis.wheels[1]!.water.lifted));
    if (seconds > 10 && Math.abs(end - s) > 100) { // it stops at the end, and on a wet road the wheels spin a little while it pulls away
      if (stability.active) r.helped += 1 / 60;
      r.turned = Math.max(r.turned, Math.abs(rig.car.steeringWheel) * (180 / Math.PI));
      r.braking = Math.max(r.braking, -chassis.accelerating / PHYSICS.world.gravity);
    }
    const { wipers } = rig.car.outside;
    if (k && wipers !== pace) r.paces++;
    pace = wipers;
    r.wiped[wipers]! += 1 / 60;
    if (k % 60 === 0) r.enabled &&= body.isEnabled();
    if (seconds > 20 && Math.abs(speed) < 0.05) { r.stopped = true; break; }
  }
  r.leftOver = Math.abs(end - s);
  r.minutes = seconds / 60;
  r.meanMph = Math.abs(s - from) / seconds / MPH;
  return r;
}

export function describeRide(name: string, r: Ride): string {
  return `${name}: ${r.minutes.toFixed(1)} min, mean ${r.meanMph.toFixed(1)} mph, slowest bend ${r.slowestMph.toFixed(1)} mph, ${r.shifts} origin shifts\n`
    + `  furthest from lane centre ${r.lateral.toFixed(2)} m at s ${r.lateralAt.toFixed(0)}, asphalt left outside the wheels ${r.room.toFixed(2)} m at s ${r.roomAt.toFixed(0)}\n`
    + `  height error ${(r.height * 1000).toFixed(0)} mm at s ${r.heightAt.toFixed(0)}, vertical jolt ${r.jolt.toFixed(2)} g at s ${r.joltAt.toFixed(0)}, sideways ${r.pull.toFixed(2)} g, steering wheel turned by up to ${r.turned.toFixed(0)}°, over the limit ${r.over.toFixed(1)} mph\n`
    + `  in water for ${r.splashes.toFixed(0)} s, front tires lifted by up to ${(100 * r.afloat).toFixed(0)}%, stability control helped for ${r.helped.toFixed(1)} s, braked with up to ${r.braking.toFixed(2)} g`
    + (r.paces ? `\n  wipers off for ${r.wiped[0]!.toFixed(0)} s, now and then for ${r.wiped[1]!.toFixed(0)} s, all the time for ${r.wiped[2]!.toFixed(0)} s, fast for ${r.wiped[3]!.toFixed(0)} s: ${r.paces} changes` : '');
}

/** What a ride in any weather has to be like. */
export function expectCalm(r: Ride): void {
  expect(r.lateral, `at s ${r.lateralAt.toFixed(0)}`).toBeLessThan(0.35);
  expect(r.room, `at s ${r.roomAt.toFixed(0)}`).toBeGreaterThan(0.6);
  expect(r.height).toBeLessThan(0.1);
  expect(r.fewestWheels).toBe(4);
  expect(r.enabled).toBe(true);
  expect(r.over).toBeLessThan(1);
  expect(r.helped).toBeLessThan(0.5);
  expect(r.braking).toBeLessThan(0.3);
  expect(r.turned, 'no bend switches a turn signal off').toBeLessThan(CANCELS.car.arms);
}

/** Drives past s0..s1 with auto-drive following `line` (metres from the centreline) instead of its lane, at most at `top` m/s. */
export function followLine(rig: Rig, s0: number, s1: number, side: 1 | -1, line: (s: number) => number, top = 25 * MPH) {
  const { road } = rig;
  const from = side > 0 ? s0 - 30 : s1 + 30;
  const to = side > 0 ? s1 + 50 : s0 - 50;
  rig.put(from, LANE * side, side > 0 ? 0 : Math.PI, 9);
  rig.autopilot.direction = side;
  const r = { out: 0, jolt: 0, height: 0, wheels: 4, end: 0 };
  let climb = 0;
  let ticks = 0;
  rig.onTick = () => {
    const v = rig.body.linvel().y;
    if (++ticks > 30) r.jolt = Math.max(r.jolt, (Math.abs(v - climb) * PHYSICS.world.ticksPerSecond) / PHYSICS.world.gravity);
    climb = v;
    r.wheels = Math.min(r.wheels, rig.car.wheelsDown);
  };
  const input = idle();
  for (let k = 0; k < 3600; k++) {
    const at = road.locate(rig.x, rig.z, 100)!;
    PHYSICS.autopilot.laneCenter = at.s > s0 && at.s < s1 ? line(at.s) : LANE;
    rig.autopilot.drive(rig.x, rig.z, rig.heading, rig.car.speed, input);
    if (rig.car.speed > top) {
      input.throttle = 0;
      input.brake = Math.min(1, (rig.car.speed - top) * 0.2);
    }
    rig.frame(1 / 60, input);
    const ground = rig.ctx.ground.sample(rig.x, rig.z, rig.y)!;
    r.out = Math.max(r.out, at.d * side - road.edge(at.s, side));
    r.height = Math.max(r.height, Math.abs(rig.y - PHYSICS.sedan.centerOfMassHeight - ground.height));
    r.end = at.d * side;
    if ((at.s - to) * side > 0) break;
  }
  rig.onTick = null;
  PHYSICS.autopilot.laneCenter = LANE;
  return r;
}
