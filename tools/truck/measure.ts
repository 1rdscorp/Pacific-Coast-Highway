/** Puts the truck through the tests that engineers and accident researchers use, so that it can be compared with real ones. */
import { PHYSICS } from '../../src/config/physics';
import { table } from '../../src/vehicles/parts/Engine';
import type { Truck } from '../../src/vehicles/Truck';
import type { LoadName } from '../../src/vehicles/truckSpec';
import { REAL, TestTrack, type TrackOptions } from '../car/TestTrack';

const MPH = 0.44704;
const FT = 0.3048;
const MILE = 1609.344;
const G = PHYSICS.world.gravity;
const DEG = 180 / Math.PI;
const { truck: TRUCK, trailer: VAN } = PHYSICS;
const FRONT = TRUCK.wheelbase * (1 - TRUCK.weightOnFront);

type Track = TestTrack<Truck>;
const fahrenheit = (celsius: number): number => celsius * 1.8 + 32;

/** Keeps a speed on the level or uphill, with a real pedal. */
const hold = (t: Track, speed: number, gain = 1.5): void => {
  t.input.throttle = Math.max(0, Math.min(1, (speed - t.car.speed) * gain + 0.2));
};

/** Full throttle from rest: seconds to several speeds. */
export async function launch(load: LoadName) {
  const t = await TestTrack.truck(load);
  Object.assign(t.input, { ...REAL, throttle: 1 });
  const at: Record<number, number> = {};
  t.until(() => {
    for (const mph of [30, 60]) if (!at[mph] && t.mph >= mph) at[mph] = t.time;
    return !!at[60];
  }, 150);
  return { to30: at[30] ?? Infinity, to60: at[60] ?? Infinity };
}

/** The speed it keeps on a long hill with the pedal on the floor, having come to it at 55 mph. */
export async function climb(grade: number, load: LoadName = 'full') {
  const t = await TestTrack.truck(load, { grade });
  t.put(55 * MPH);
  Object.assign(t.input, { ...REAL, throttle: 1 });
  t.run(150);
  let mean = 0;
  t.run(40, () => { mean += (t.mph * t.physics.dt) / 40; });
  return mean;
}

interface Stop extends TrackOptions { bobtail?: boolean; psi?: number; heat?: number }

/**
 * Stops from a speed with the pedal on the floor, or at a constant pressure: how many feet does it take? `heat` is the temperature of all
 * drums before that, degrees Celsius.
 */
export async function braking(mph: number, load: LoadName, { bobtail = false, psi, heat, ...road }: Stop = {}) {
  const t = await TestTrack.truck(load, road);
  if (bobtail) leaveTrailer(t);
  if (!bobtail) t.put(mph * MPH);
  Object.assign(t.input, REAL);
  if (bobtail) t.until(() => t.mph >= mph, 60, () => { t.input.throttle = 1; });
  else t.run(1.5, () => hold(t, mph * MPH));
  if (heat) t.car.brakes.warm(heat);
  const [z, v] = [t.z, t.car.speed];
  Object.assign(t.input, { throttle: 0, brake: psi ? pedalFor(psi) : 1 });
  t.until(() => t.car.speed < 0.05, 60);
  return ((t.z - z) / FT) * ((mph * MPH) / v) ** 2;
}

/** How far the pedal has to be down for a pressure, 0 to 1. */
function pedalFor(psi: number): number {
  let pedal = 1;
  while (pedal > 0 && table(TRUCK.brakes.pedal, pedal) > psi) pedal -= 0.001;
  return pedal;
}

/** Uncouples and pulls well clear of the trailer. */
export function leaveTrailer(t: Track): void {
  t.run(0.5);
  t.car.command('trailer');
  t.run(3.5);
  Object.assign(t.input, REAL);
  t.until(() => t.car.dash.truck.trailer === 'off' && t.z > 25, 60, () => hold(t, 4));
}

/** Seconds from the foot going down until the brakes of each axle group have 60 psi, as the US brake rule FMVSS 121 asks. */
export async function brakeTiming() {
  const t = await TestTrack.truck('full');
  Object.assign(t.input, { ...REAL });
  t.put(0.01);
  t.input.brake = 1;
  const at = { front: NaN, drive: NaN, trailer: NaN };
  t.until(() => {
    const p = t.car.brakes.pressures;
    if (!(at.front > 0) && p[0]! >= 60) at.front = t.time;
    if (!(at.drive > 0) && p[2]! >= 60) at.drive = t.time;
    if (!(at.trailer > 0) && p[6]! >= 60) at.trailer = t.time;
    return at.front > 0 && at.drive > 0 && at.trailer > 0;
  }, 5);
  return at;
}

/** Constant speed, and the wheel turned ever further very slowly: lean at 0.2 g and when wheels lift off, and the most sideways pull. */
export async function ramp(load: LoadName, mph: number, degreesPerSecond = 0.4, road: TrackOptions = {}) {
  const t = await TestTrack.truck(load, road);
  const { car } = t;
  t.put(mph * MPH);
  Object.assign(t.input, REAL);
  let angle = 0;
  let g = 0;
  const seen = { most: 0, gentle: NaN, trailerLifts: NaN, atLift: [0, 0] };
  /** Loads on the inner wheels of the trailer, without the jitter of the road. */
  const inner = car.trailer.chassis.wheels.filter((_, i) => i % 2 === 0).map((wheel) => ({ wheel, load: wheel.load }));
  t.until(() => car.upset, 70, () => {
    if (t.time > 2) angle += (degreesPerSecond / DEG) * t.physics.dt;
    t.input.steer = -Math.min(1, angle / TRUCK.steering.maxAngle);
    hold(t, mph * MPH);
    g += ((car.chassis.yawRate * car.chassis.forward) / G - g) * 0.02;
    for (const w of inner) w.load += (w.wheel.load - w.load) * 0.03;
    const lean = leanOf(car.trailer.rigid.rotation());
    if (!(seen.trailerLifts > 0) && inner.some((w) => w.load < 300)) [seen.trailerLifts, seen.atLift] = [g, [leanOf(t.body.rotation()), lean]];
    if (g < 0.2) seen.gentle = lean;
    seen.most = Math.max(seen.most, g);
  });
  return { ...seen, over: car.upset };
}

/** Lean to the right, degrees. */
const leanOf = (q: { x: number; y: number; z: number; w: number }): number => Math.asin(2 * (q.x * q.y + q.w * q.z)) * DEG;

/** Follows a circle with the middle of its front axle, at walking pace or faster: how far inside of that does the trailer run, metres? */
export async function offTracking(radius: number, speed = 2) {
  const t = await TestTrack.truck('full');
  const { car } = t;
  t.put(speed);
  Object.assign(t.input, REAL);
  /** Radius of the path of a place `z` metres ahead of a centre of mass. */
  const path = (z: number, { forward, leftward, yawRate }: Truck['chassis']) => Math.hypot(forward, leftward + yawRate * z) / Math.max(Math.abs(yawRate), 1e-4);
  let angle = Math.asin(Math.min(0.9, TRUCK.wheelbase / radius));
  // the trailer needs about three times its own length to settle, whatever the circle
  const settle = speed > 2 ? 30 : 60 + radius / 2;
  const span = 15;
  let front = 0;
  let trailer = 0;
  t.run(settle + span, () => {
    if (t.time > 5) angle += (1 / radius - 1 / path(FRONT, car.chassis)) * t.physics.dt * 2;
    t.input.steer = -Math.min(1, (angle * Math.min(1, t.time / 3)) / TRUCK.steering.maxAngle);
    hold(t, speed);
    if (t.time < settle) return;
    front += (path(FRONT, car.chassis) * t.physics.dt) / span;
    trailer += (path(-VAN.wheelbase * VAN.loads.full.onKingpin, car.trailer.chassis) * t.physics.dt) / span;
  });
  return { metres: front - trailer, fold: Math.abs(car.hitch.angle) * DEG };
}

/** Full lock at walking pace without a trailer: diameter of the circle that the outer front tyre draws, feet. */
export async function turningCircle() {
  const t = await TestTrack.truck('empty');
  leaveTrailer(t);
  t.input.steer = -1;
  t.run(5, () => hold(t, 1.5));
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  t.run(45, () => {
    hold(t, 1.5);
    const w = t.car.chassis.wheels[1]!;
    const [x, z] = [t.x + w.contact.x, t.z + w.contact.z];
    [x0, x1, z0, z1] = [Math.min(x0, x), Math.max(x1, x), Math.min(z0, z), Math.max(z1, z)];
  });
  return ((x1 - x0 + z1 - z0) / 2 + TRUCK.wheels.width) / FT;
}

/**
 * Holds a speed down a long hill with the brakes alone. `start` is the temperature of the drums at the top, degrees Fahrenheit. Returns
 * what they have at the bottom.
 */
export async function descent({ mph, grade, miles, gear, start }: { mph: number; grade: number; miles: number; gear: number; start: number }) {
  const t = await TestTrack.truck('full', { grade: -grade });
  const { car } = t;
  t.put(mph * MPH);
  Object.assign(t.input, REAL);
  car.gearbox.engage(gear, mph * MPH);
  car.brakes.warm((start - 32) / 1.8);
  const z = t.z;
  let pedal = 0;
  t.until(() => t.z - z > miles * MILE || t.mph > 100, 1500, () => {
    const over = t.mph - mph;
    pedal = Math.max(0, Math.min(1, pedal + (over * 0.3 - pedal * 0.1) * t.physics.dt));
    if (over < -1) pedal = 0;
    Object.assign(t.input, { brake: pedal, throttle: over < -2 ? 0.3 : 0 });
  });
  const heats = car.brakes.heats.map(fahrenheit);
  return { mean: heats.reduce((a, b) => a + b, 0) / heats.length, hottest: Math.max(...heats) };
}

/** The speed that the engine brake alone holds on a hill in one gear. Infinity if it runs away. */
export async function engineBrakeHolds(grade: number, gear: number, step = TRUCK.engine.steps.length, load: LoadName = 'full') {
  const t = await TestTrack.truck(load, { grade: -grade });
  const { car } = t;
  const v = ((TRUCK.engine.redline * 0.75) / 60) * 2 * Math.PI * TRUCK.wheels.radius * 0.985 / (TRUCK.gearbox.ratios[gear - 1]! * TRUCK.gearbox.finalDrive);
  t.put(v);
  Object.assign(t.input, REAL);
  car.engineBrake = step;
  car.gearbox.engage(gear, v);
  t.until(() => car.dash.gear !== gear, 90);
  return car.dash.gear === gear ? t.mph : Infinity;
}

/** Seconds the compressor takes from 85 to 100 psi at an engine speed, and what one full use of the brakes costs, psi. */
export async function air(rpm: number) {
  const t = await TestTrack.truck('full');
  const { brakes, engine } = t.car;
  brakes.vent(80);
  let from = 0;
  let to = 0;
  t.until(() => {
    if (!from && brakes.least >= 85) from = t.time;
    if (!to && brakes.least >= 100) to = t.time;
    return to > 0;
  }, 200, () => { engine.spin = (rpm / 60) * 2 * Math.PI; });
  t.put();
  const before = brakes.drive;
  Object.assign(t.input, { ...REAL, brake: 1 });
  t.run(1.2);
  return { seconds: to - from, use: before - brakes.drive };
}

/** Brakes in a bend at a pressure: how much further does it fold, degrees? */
export async function brakeInBend(load: LoadName, mph: number, radius: number, psi: number, aids = true, road: TrackOptions = {}) {
  const t = await TestTrack.truck(load, road);
  const { car } = t;
  t.put(mph * MPH);
  Object.assign(t.input, REAL);
  car.aidsOff = !aids;
  let sum = 0;
  const follow = (): void => {
    const v = Math.max(car.chassis.forward, 0.5);
    const share = Math.min(1, t.time / 3);
    const error = share / radius - car.chassis.yawRate / v;
    sum += error * t.physics.dt * 3;
    t.input.steer = -Math.max(-1, Math.min(1, ((TRUCK.wheelbase / radius) * share + sum + error) / TRUCK.steering.maxAngle));
  };
  t.run(6, () => { follow(); hold(t, mph * MPH); });
  const steady = Math.abs(car.hitch.angle);
  const steer = t.input.steer;
  Object.assign(t.input, { throttle: 0, brake: pedalFor(psi) });
  let fold = 0;
  t.until(() => Math.hypot(car.chassis.forward, car.chassis.leftward) < 0.1, 25, () => {
    t.input.steer = steer;
    fold = Math.max(fold, Math.abs(car.hitch.angle) - steady);
  });
  return fold * DEG;
}

/** The pressure from which on the empty truck folds up in a bend of 720 ft radius at 50 mph without its anti-lock control, psi. */
export async function foldsFrom(road: TrackOptions): Promise<number> {
  for (let psi = 18; psi < 60; psi += 2) if ((await brakeInBend('empty', 50, 220, psi, false, road)) > 45) return psi;
  return Infinity;
}

/** Engine speed at a steady speed on the level, rpm. */
export async function cruising(mph: number, load: LoadName = 'full') {
  const t = await TestTrack.truck(load);
  t.put(mph * MPH);
  Object.assign(t.input, REAL);
  t.run(25, () => hold(t, mph * MPH, 0.6));
  return t.car.dash.rpm;
}

/** Weight on the road under each axle at rest, pounds: front, the two rear ones, the two of the trailer. */
export async function weights(load: LoadName) {
  const t = await TestTrack.truck(load);
  t.run(1);
  const wheels = [...t.car.chassis.wheels, ...t.car.trailer.chassis.wheels];
  const pounds = (from: number, to: number) => wheels.slice(from, to).reduce((sum, w) => sum + w.load, 0) / 4.448;
  const [steer, drive, trailer] = [pounds(0, 2), pounds(2, 6), pounds(6, 10)];
  return { steer, drive, trailer, gross: steer + drive + trailer };
}

/** Rolls on from 70 mph with the foot off: seconds to 60, 50, 40 and 30 mph, in neutral or with the engine brake at its highest step. */
export async function slowing(step: number) {
  const t = await TestTrack.truck('full');
  const { car } = t;
  t.put(71 * MPH);
  Object.assign(t.input, REAL);
  car.engineBrake = step;
  if (step === 0) car.gearbox.select('N');
  const at: number[] = [];
  let start = 0;
  t.until(() => {
    if (!start && t.mph <= 70) start = t.time;
    for (const [i, mph] of [60, 50, 40, 30].entries()) if (at[i] === undefined && t.mph <= mph) at[i] = t.time - start;
    return at.length === 4;
  }, 220);
  return at;
}

/** Full throttle from rest up a hill: speeds after so many metres, km/h. */
export async function uphillStart(grade: number, load: LoadName, metres: number[]) {
  const t = await TestTrack.truck(load, { grade });
  Object.assign(t.input, { ...REAL, throttle: 1 });
  const at: number[] = [];
  const z = t.z;
  t.until(() => {
    if (at.length < metres.length && t.z - z >= metres[at.length]!) at.push(t.car.speed * 3.6);
    return at.length === metres.length;
  }, 200);
  return at;
}
