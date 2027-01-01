/**
 * What a 4x4 can do off the road: how slowly it crawls, how steep it climbs, how far its axles twist, which ledges it gets up, what less air in the tires does. tools/offroad/report.ts compares it
 * with real ones.
 */
import { PHYSICS } from '../../src/config/physics';
import { clamp } from '../../src/core/math';
import type { Surface } from '../../src/map/types';
import type { CarKind } from '../../src/vehicles/Car';
import type { Drive, TirePressure } from '../../src/vehicles/Vehicle';
import { REAL, TestTrack } from '../car/TestTrack';
import { Bench, lockAtOnce } from './Bench';
import { ledge, net, range } from './shapes';

const MPH = 0.44704;
const G = PHYSICS.world.gravity;
const DEG = 180 / Math.PI;

export interface Setup { drive?: Drive; lockers?: number; tires?: TirePressure }

/** On an endless slope of one kind of ground, switched as asked, in Drive with the brakes on. */
export async function slope(kind: CarKind, grade: number, surface: Surface, { drive = '4L', lockers = 0, tires = 'road' }: Setup = {}, bank = 0): Promise<TestTrack> {
  const t = await TestTrack.create({ kind, grade, bank, surface });
  const { offroad, gearbox } = t.car;
  offroad!.setUp(drive);
  offroad!.pressure.put(tires);
  lockAtOnce(t.car, lockers);
  Object.assign(t.input, REAL, { brake: 0.5 });
  t.run(1);
  gearbox.select('D');
  t.run(1);
  t.input.brake = 0;
  return t;
}

/** Feet off all pedals in first gear of 4L: where the speed settles, mph. Less than nothing is rolling back. With hill descent control switched on at a walking pace, that one holds it. */
export async function crawl(kind: CarKind, grade: number, { descent = false, surface = 'rock' as Surface } = {}): Promise<number> {
  const t = await slope(kind, grade, surface, { lockers: 1 });
  if (descent) t.car.command('hillDescent');
  t.run(12);
  let sum = 0;
  t.run(3, () => { sum += t.mph / (3 / t.physics.dt); });
  return sum;
}

/** The steepest grade that it climbs from a standstill, as a rise per meter: a driver who feeds in as much throttle as it takes to keep moving. */
export async function steepest(kind: CarKind, surface: Surface, setup: Setup = {}): Promise<number> {
  let [low, high] = [0, 1.3];
  for (let k = 0; k < 6; k++) {
    const grade = (low + high) / 2;
    if (await climbs(kind, grade, surface, setup)) low = grade;
    else high = grade;
  }
  return low;
}

export async function climbs(kind: CarKind, grade: number, surface: Surface, setup: Setup = {}): Promise<boolean> {
  const t = await slope(kind, grade, surface, setup);
  const start = t.z;
  const goal = 1;
  let foot = 0.1;
  t.run(12, () => {
    foot = clamp(foot + (goal - t.car.speed) * 0.006, 0, 1);
    t.input.throttle = clamp(foot + (goal - t.car.speed) * 0.25, 0, 1);
  });
  return t.z - start > 3 && t.car.speed > 0.2;
}

/**
 * Degrees of a side slope on which the first of its upper wheels leaves the ground. On a real one it would slide first, so it is done as on a tilt table: with tires that hold, and a pull to the side
 * that grows.
 */
export async function sideSlope(kind: CarKind): Promise<number> {
  const { numbers } = kind;
  const t = await TestTrack.create({ kind: { ...kind, numbers: { ...numbers, tires: { ...numbers.tires, grip: { across: 2.5, along: 2.5 } } } } });
  const { wheels } = t.car.chassis;
  t.input.handbrake = true;
  t.run(1);
  let pull = 0;
  t.until(() => wheels.some((w) => w.load <= 0), 60, () => {
    pull += 0.04 * t.physics.dt;
    t.body.applyImpulse({ x: -numbers.mass * G * pull * t.physics.dt, y: 0, z: 0 }, true);
  });
  return Math.atan(pull) * DEG;
}

/**
 * How high one wheel can stand, or two opposite ones, until another one leaves the ground: meters, and how far both axles are tipped against the body then, degrees. `corners`: front left, front
 * right, rear left, rear right, 1 for those that stand on blocks.
 */
export async function twist(kind: CarKind, corners: readonly [number, number, number, number], setup: Setup = {}): Promise<{ height: number; front: number; rear: number; up: number; down: number }> {
  const at = async (height: number): Promise<{ least: number; front: number; rear: number; up: number; down: number }> => {
    const under = (x: number, z: number): number => (Math.abs(x) < 0.58 || Math.abs(z) < 0.6 ? 0 : height * corners[(z < 0 ? 2 : 0) + (x < 0 ? 1 : 0)]!);
    const b = await Bench.create(kind, { build: (p) => net(p, [-2, -1.5, -1, -0.581, -0.579, 0, 0.579, 0.581, 1, 1.5, 2], [-3, -2.5, -2, -1.5, -1, -0.601, -0.599, 0, 0.599, 0.601, 1, 1.5, 2, 2.5, 3], under) });
    b.physics.step();
    b.put(0, 0, setup);
    b.input.brake = 0.02;
    b.run(4);
    const { wheels } = b.car.chassis;
    const tilt = (k: number): number => Math.atan2(wheels[k]!.lift - wheels[k + 1]!.lift, kind.numbers.track.front) * DEG;
    const r = { least: Math.min(...wheels.map((w) => w.load)), front: tilt(0), rear: tilt(2), up: Math.max(...wheels.map((w) => w.lift)), down: Math.min(...wheels.map((w) => w.lift)) };
    b.physics.dispose();
    return r;
  };
  let [low, high] = [0.1, 1];
  for (let k = 0; k < 7; k++) {
    const height = (low + high) / 2;
    if ((await at(height)).least > 100) low = height;
    else high = height;
  }
  const { least: _, ...rest } = await at(low);
  return { height: low, ...rest };
}

/** The ramp travel index: how far one front wheel gets up a ramp of 20 degrees until another wheel lifts, in thousandths of the wheelbase. */
export const rampTravel = async (kind: CarKind, setup?: Setup): Promise<number> => ((await twist(kind, [1, 0, 0, 0], setup)).height / Math.sin(20 / DEG) / kind.numbers.wheelbase) * 1000;

/** Creeps up a ledge. How far it got: 0 not at all, 1 the front wheels are up, 2 all are. With the hardest load on a wheel, N, and the hardest blow to the body, g. */
export async function overLedge(kind: CarKind, { height, degrees = 90, pace = 0.5, seconds = 20 }: { height: number; degrees?: number; pace?: number; seconds?: number }, setup: Setup = { lockers: 2, tires: 'trail' }) {
  let top = (_x: number, _z: number): number => 0;
  const b = await Bench.create(kind, { build: (p) => { top = ledge(p, { at: 2.4, height, degrees }); }, height: (x, z) => top(x, z) });
  b.put(0, 0, setup);
  b.run(0.5);
  b.car.gearbox.select('D');
  const { wheels } = b.car.chassis;
  const last = b.body.linvel();
  let [load, blow] = [0, 0];
  let up = 0;
  b.run(seconds, () => {
    b.creep(pace);
    const v = b.body.linvel();
    blow = Math.max(blow, Math.hypot(v.x - last.x, v.y - last.y, v.z - last.z) / b.physics.dt / G);
    Object.assign(last, { x: v.x, y: v.y, z: v.z });
    for (const w of wheels) load = Math.max(load, w.load);
    const hub = (k: number): number => b.z + b.axis(0, 0, 1).z * wheels[k]!.spec.z;
    up = Math.max(up, hub(2) > 2.9 ? 2 : hub(0) > 2.9 ? 1 : 0);
    return up === 2;
  });
  const r = { up, seconds: b.time, load, blow, pitch: b.pitch };
  b.physics.dispose();
  return r;
}

/** The highest square ledge that all four wheels get up, meters. */
export async function highestLedge(kind: CarKind): Promise<number> {
  let [low, high] = [0.1, 0.6];
  for (let k = 0; k < 5; k++) {
    const height = (low + high) / 2;
    if ((await overLedge(kind, { height, seconds: 14 })).up === 2) low = height;
    else high = height;
  }
  return low;
}

/** The left front wheel and the right rear one hang over long holes, and the way goes gently uphill: how far it gets in so many seconds, meters. 1.2 is as far as it has to go. */
export async function hanging(kind: CarKind, setup: Setup, { grade = 0.08, seconds = 10 } = {}): Promise<number> {
  const { track, wheelbase } = kind.numbers;
  const hole = (x: number, z: number, side: number, at: number): boolean => Math.abs(x * side - track.front / 2) < 0.4 && z > at - 0.7 && z < at + 1.9;
  const height = (x: number, z: number): number => z * grade - (hole(x, z, 1, wheelbase / 2) || hole(x, z, -1, -wheelbase / 2) ? 1 : 0);
  const b = await Bench.create(kind, { build: (p) => net(p, range(-3, 3, 0.1), range(-5, 8, 0.1), height), height: (_, z) => z * grade });
  b.put(0, 0, setup);
  b.input.brake = 0.5;
  b.run(1);
  b.car.gearbox.select('D');
  b.input.brake = 0;
  const start = b.z;
  b.run(seconds, () => { b.input.throttle = Math.min(0.5, b.input.throttle + 0.004); return b.z - start > 1.2; });
  const far = b.z - start;
  b.physics.dispose();
  return far;
}

/** What it takes to tow it over this ground with the gearbox in neutral, as a share of its weight: how fast it slows down from a walking pace. */
export async function heldBack(kind: CarKind, surface: Surface, tires: TirePressure): Promise<number> {
  const t = await TestTrack.create({ kind, surface });
  t.car.offroad!.pressure.put(tires);
  t.put(4);
  Object.assign(t.input, REAL);
  t.car.gearbox.select('N');
  t.run(0.3);
  const v = t.car.speed;
  t.run(0.4);
  return (v - t.car.speed) / 0.4 / G;
}

/** How far a tire is squashed under `load` newtons, and how long its footprint is then, in meters: on paper, from its stiffness. */
export async function tire(kind: CarKind, psi: number, load = 6000): Promise<{ stiff: number; footprint: number }> {
  const { pressure } = kind.numbers.offroad!;
  const { radius, spring } = kind.numbers.wheels;
  const stiff = spring - pressure.softens * (pressure.psi.road - psi);
  const squash = load / stiff;
  return { stiff, footprint: 2 * Math.sqrt(2 * radius * squash - squash ** 2) };
}

export const mph = (v: number): number => v / MPH;
