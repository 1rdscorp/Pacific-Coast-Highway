/** Puts the car through the tests that car magazines and engineers use, and says how real cars of its class do in them. */
import { PHYSICS } from '../../src/config/physics';
import { REAL, TestTrack, type TrackOptions } from './TestTrack';

const MPH = 0.44704;
const FT = 0.3048;
const G = PHYSICS.world.gravity;
const DEG = 180 / Math.PI;

/** Magazines start the clock after the first foot. */
const ROLLOUT = 0.3048;

/** Full throttle from rest: seconds to 30, 60 and 100 mph, and over a quarter of a mile. */
export async function launch(track?: TestTrack, road: TrackOptions = {}) {
  const t = track ?? await TestTrack.create(road);
  t.put();
  ready(t);
  Object.assign(t.input, { throttle: 1, brake: 0 });
  const r = { to30: NaN, to60: NaN, to100: NaN, quarter: NaN, quarterMph: NaN };
  t.until(() => t.z > ROLLOUT, 5);
  t.time = 0;
  t.until(() => {
    if (!(r.to30 > 0) && t.mph >= 30) r.to30 = t.time;
    if (!(r.to60 > 0) && t.mph >= 60) r.to60 = t.time;
    if (!(r.to100 > 0) && t.mph >= 100) r.to100 = t.time;
    if (!(r.quarter > 0) && t.z >= 402.3 + ROLLOUT) [r.quarter, r.quarterMph] = [t.time, t.mph];
    return r.to100 > 0 && r.quarter > 0;
  }, 60);
  return r;
}

/** In Drive, held on the brake, the engine idling. */
function ready(t: TestTrack): void {
  Object.assign(t.input, REAL);
  t.car.gearbox.reset('D', 0);
  t.input.brake = 0.25;
  t.run(1);
}

/** Cruises at one speed in Drive, then floors it: seconds to the other speed, waiting for the gearbox included. */
export async function passing(from: number, to: number, road: TrackOptions = {}) {
  const t = await TestTrack.create(road);
  t.put(from * MPH);
  Object.assign(t.input, REAL);
  t.run(4, () => { t.input.throttle = Math.max(0, Math.min(0.5, (from - t.mph) * 0.3 + 0.12)); });
  const gear = t.car.dash.gear;
  t.input.throttle = 1;
  const seconds = t.until(() => t.mph >= to, 30);
  return { seconds, from: gear, lowest: t.car.dash.gear };
}

export async function topSpeed(road: TrackOptions = {}) {
  const t = await TestTrack.create(road);
  t.put(45);
  Object.assign(t.input, { ...REAL, throttle: 1 });
  t.run(40);
  return { mph: t.mph, gear: t.car.dash.gear, rpm: t.car.dash.rpm };
}

/** Bumps push the car a little to one side or the other, so where it ends up beside a straight line is an average over several directions. */
export async function straightness(mph: number, road: TrackOptions = {}) {
  let sum = 0;
  const turns = [0, 0.7, 1.5, 2.4, 3.3, 4.1, 5, 5.7];
  for (const turn of turns) sum += Math.abs((await braking(mph, { ...road, turn })).aside);
  return sum / turns.length / FT;
}

/** Stops from a speed with the pedal on the floor. `locks`: without anti-lock control. */
export async function braking(mph: number, options: TrackOptions & { pedal?: number; handbrake?: boolean; turn?: number; locks?: boolean } = {}) {
  const t = await TestTrack.create(options);
  t.car.brakes.locks = !!options.locks;
  t.put(mph * MPH, options.turn);
  Object.assign(t.input, REAL);
  t.run(1.5, () => { t.input.throttle = Math.max(0, (mph - t.mph) * 0.5 + 0.1); });
  const [x, z, v, way] = [t.x, t.z, t.car.speed, t.heading];
  Object.assign(t.input, { throttle: 0, brake: options.handbrake ? 0 : options.pedal ?? 1, handbrake: !!options.handbrake });
  let dive = 0;
  let front = 0;
  let abs = 0;
  let best = 0;
  const seconds = t.until(() => t.car.speed < 0.05, 30, () => {
    const { chassis, dash } = t.car;
    if (t.car.speed > 5) {
      dive = Math.max(dive, t.dive);
      front = Math.max(front, (chassis.wheels[0]!.load + chassis.wheels[1]!.load) / (t.car.n.mass * G));
    }
    best = Math.max(best, -chassis.accelerating / G);
    if (dash.lamps.abs) abs++;
  });
  const [ahead, aside] = [(t.z - z) * Math.cos(way) + (t.x - x) * Math.sin(way), (t.x - x) * Math.cos(way) - (t.z - z) * Math.sin(way)];
  const feet = (ahead / FT) * ((mph * MPH) / v) ** 2;
  return { feet, seconds, g: v / seconds / G, best, dive: dive * DEG, front, abs: abs > 0, aside, turned: t.heading * DEG };
}

/** Steady cornering on a circle of 200 ft radius (about 61 m), a little faster all the time until the car runs wide. */
export async function skidpad(radius = 61, road?: TrackOptions) {
  const t = await TestTrack.create(road);
  t.put(6);
  Object.assign(t.input, REAL);
  const CAR = t.car.n;
  const seen: { g: number; angle: number; roll: number; inside: number; slipFront: number; slipRear: number; drift: number }[] = [];
  let integral = 0;
  let last = 0;
  t.car.stability.off = true;
  t.until(() => {
    const { chassis, steering } = t.car;
    const v = Math.max(chassis.forward, 1);
    if (t.time - last > 0.25 && t.time > 5) {
      last = t.time;
      const [fl, fr, rl, rr] = chassis.wheels as [typeof chassis.wheels[0], typeof chassis.wheels[0], typeof chassis.wheels[0], typeof chassis.wheels[0]];
      seen.push({
        g: (v * chassis.yawRate) / G, angle: steering.angle, roll: t.roll, inside: (fl!.load + rl!.load) / (CAR.mass * G),
        slipFront: Math.atan2(-fr!.vy, fr!.vx), slipRear: Math.atan2(-rr!.vy, rr!.vx), drift: Math.atan2(chassis.leftward, v),
      });
    }
    return t.time > 8 && v * chassis.yawRate < (v * v) / radius * 0.9;
  }, 90, () => {
    const { chassis } = t.car;
    const v = Math.max(chassis.forward, 1);
    const error = 1 / radius - chassis.yawRate / v;
    integral += error * t.physics.dt * 6;
    const angle = CAR.wheelbase / radius + integral + error * 2;
    t.input.steer = -Math.min(1, angle / CAR.steering.maxAngle);
    const goal = Math.min(6 + t.time * 0.35, 60);
    t.input.throttle = Math.max(0, Math.min(1, (goal - v) * 0.8 + 0.1));
  });
  const most = seen.reduce((a, b) => (b.g > a.g ? b : a));
  const fit = (key: 'angle' | 'roll', a: number, b: number) => {
    const part = seen.filter((q) => q.g > a && q.g < b);
    const [mx, my] = [part.reduce((s, q) => s + q.g, 0) / part.length, part.reduce((s, q) => s + q[key], 0) / part.length];
    return part.reduce((s, q) => s + (q.g - mx) * (q[key] - my), 0) / part.reduce((s, q) => s + (q.g - mx) ** 2, 0);
  };
  return { g: most.g, understeer: fit('angle', 0.1, 0.4) * DEG, understeerLate: fit('angle', 0.5, 0.7) * DEG, roll: fit('roll', 0.1, 0.5) * DEG, atLimit: most, seen };
}

/** How far the driver has to turn the steering wheel for a pull of 0.3 g at 80 km/h, turning it slowly. The US swerve test starts with this. */
export async function steeringEffort(road: TrackOptions = {}) {
  const t = await TestTrack.create(road);
  const CAR = t.car.n;
  const v = 80 / 3.6;
  t.put(v);
  Object.assign(t.input, REAL);
  const steady = () => { t.input.throttle = Math.max(0, Math.min(1, (v - t.car.speed) * 0.5 + 0.12)); };
  t.run(1.5, steady);
  let wheel = 0;
  t.until(() => t.car.chassis.cornering > 0.3 * G, 10, () => {
    steady();
    wheel += 13.5 * t.physics.dt; // degrees per second, as in the standard
    t.input.steer = -wheel / DEG / CAR.steering.ratio / CAR.steering.maxAngle;
  });
  return { degrees: wheel, gain: (t.car.chassis.yawRate * DEG) / wheel };
}

/** Straight at 80 km/h, then a sudden turn of the wheel to about 0.4 g. */
export async function stepSteer(kmh = 80, g = 0.4, road: TrackOptions = {}) {
  const t = await TestTrack.create(road);
  const CAR = t.car.n;
  const v = kmh / 3.6;
  t.put(v);
  Object.assign(t.input, REAL);
  const hold = () => { t.input.throttle = Math.max(0, Math.min(1, (v - t.car.speed) * 0.5 + 0.12)); };
  t.run(2, hold);
  const { steering } = t.car;
  let angle = 0.02;
  while (angle < CAR.steering.maxAngle && steering.curvature(angle, v) * v * v < g * G) angle += 0.0005;
  const start = t.time;
  t.input.steer = -angle / CAR.steering.maxAngle;
  const yaw: [number, number][] = [];
  const pull: [number, number][] = [];
  let lean = 0;
  t.run(4, () => {
    hold();
    yaw.push([t.time - start, t.yawRate]);
    pull.push([t.time - start, t.car.chassis.cornering]);
    lean = Math.max(lean, t.roll);
  });
  const settled = (q: [number, number][]) => q.slice(-120).reduce((s, p) => s + p[1], 0) / 120;
  const rise = (q: [number, number][]) => q.find((p) => p[1] > 0.9 * settled(q))![0];
  const peak = (q: [number, number][]) => Math.max(...q.map((p) => p[1]));
  return { g: settled(pull) / G, yawTo90: rise(yaw), pullTo90: rise(pull), overshoot: (peak(yaw) / settled(yaw) - 1) * 100, lean: (lean / t.roll - 1) * 100 };
}

/** What the US safety standard FMVSS 126 asks for: swerve left, right and hold, at 80 km/h with the throttle closed. */
export async function sineWithDwell(stability = true, road?: TrackOptions) {
  const t = await TestTrack.create(road);
  const v = 80 / 3.6;
  const { steering, chassis, n: CAR } = t.car;
  // the standard scales the steering by the angle that gives 0.3 g
  let unit = 0.01;
  while (unit < CAR.steering.maxAngle && steering.curvature(unit, v) * v * v < 0.3 * G) unit += 0.0005;
  const results: { factor: number; at1: number; at175: number; aside: number; drift: number }[] = [];
  for (const factor of [1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 270 / DEG / CAR.steering.ratio / unit]) { // the last run always turns the wheel by 270 degrees
    t.put(v + 0.3);
    t.car.stability.off = !stability;
    Object.assign(t.input, REAL);
    t.run(0.5);
    const start = t.time;
    const x0 = t.x;
    let peak = 0;
    let aside = 0;
    let drift = 0;
    const end = 1 / 0.7 + 0.5;
    const seen = { at1: 0, at175: 0 };
    t.run(end + 2, () => {
      const s = t.time - start;
      const quarter = 1 / 0.7 / 4;
      const phase = s < 3 * quarter ? s : s < 3 * quarter + 0.5 ? 3 * quarter : s - 0.5;
      const turn = s < end ? Math.sin(2 * Math.PI * 0.7 * phase) : 0;
      t.input.steer = -(turn * factor * unit) / CAR.steering.maxAngle;
      if (s > 2 * quarter && s < end) peak = Math.max(peak, Math.abs(t.yawRate));
      if (s <= 1.07) aside = Math.abs(t.x - x0);
      if (s <= end + 1) seen.at1 = Math.abs(t.yawRate);
      if (s <= end + 1.75) seen.at175 = Math.abs(t.yawRate);
      drift = Math.max(drift, Math.abs(Math.atan2(chassis.leftward, Math.max(chassis.forward, 1))));
    });
    results.push({ factor, at1: (seen.at1 / peak) * 100, at175: (seen.at175 / peak) * 100, aside, drift: drift * DEG });
  }
  return results;
}

/** Lets go of everything in Drive on the flat: how fast does it creep? */
export async function creep(road: TrackOptions = {}) {
  const t = await TestTrack.create(road);
  Object.assign(t.input, REAL);
  t.input.throttle = 0.1;
  t.run(0.5);
  t.input.throttle = 0;
  t.run(25);
  return { mph: t.mph, rpm: t.car.dash.rpm };
}

/** How hard the engine alone slows the car down in each gear, at a speed that suits the gear. */
export async function engineBraking(road: TrackOptions = {}) {
  const t = await TestTrack.create(road);
  const CAR = t.car.n;
  const { radius } = (CAR.drive === 'rear' && CAR.wheels.rear) || CAR.wheels;
  const out: { gear: number; mph: number; rpm: number; g: number }[] = [];
  CAR.gearbox.ratios.forEach((ratio, k) => {
    const v = ((3000 / 60) * 2 * Math.PI * radius) / (ratio * CAR.gearbox.finalDrive);
    if (v > 45) return;
    t.put(v);
    Object.assign(t.input, REAL);
    t.car.gearbox.byHand(true);
    t.car.gearbox.gear = k + 1;
    t.car.gearbox.reset('D', v);
    t.car.gearbox.byHand(true);
    t.car.gearbox.gear = k + 1;
    t.run(2.5);
    out.push({ gear: t.car.dash.gear, mph: t.mph, rpm: t.car.dash.rpm, g: -t.car.chassis.accelerating / G });
  });
  return out;
}

/** Road speeds at which the automatic shifts up, with the pedal held at one place. */
export async function shifts(pedal: number, road: TrackOptions = {}) {
  const t = await TestTrack.create(road);
  t.put();
  Object.assign(t.input, { ...REAL, throttle: pedal });
  const out: string[] = [];
  let gear = 1;
  t.until(() => {
    if (t.car.dash.gear > gear) out.push(`${gear}-${(gear = t.car.dash.gear)} at ${t.mph.toFixed(0)}`);
    return gear === t.car.n.gearbox.ratios.length;
  }, 70);
  return out;
}

/** Full lock at walking pace: diameter of the circle that the outer front tyre draws. */
export async function turningCircle(road: TrackOptions = {}) {
  const t = await TestTrack.create(road);
  t.put(2);
  Object.assign(t.input, REAL);
  t.input.steer = -1;
  t.run(4, () => { t.input.throttle = Math.max(0, (2 - t.car.speed) * 0.3); });
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  t.run(25, () => {
    t.input.throttle = Math.max(0, (2 - t.car.speed) * 0.3);
    const w = t.car.chassis.wheels[1]!;
    const [x, z] = [t.x + w.contact.x, t.z + w.contact.z];
    [x0, x1, z0, z1] = [Math.min(x0, x), Math.max(x1, x), Math.min(z0, z), Math.max(z1, z)];
  });
  return ((x1 - x0 + z1 - z0) / 2 + t.car.n.wheels.width) / FT;
}

export async function cruising(mph: number, road: TrackOptions = {}) {
  const t = await TestTrack.create(road);
  t.put(mph * MPH);
  Object.assign(t.input, REAL);
  t.run(12, () => { t.input.throttle = Math.max(0, Math.min(0.6, (mph - t.mph) * 0.2 + 0.1)); });
  return { gear: t.car.dash.gear, rpm: t.car.dash.rpm };
}
