/** Wheels that spin at a crawl in 4H: those that do are held, and the engine with them. Those that only have a longer way to go in a tight turn are not. */
import { expect, it } from 'vitest';
import type { CarKind } from '../../src/vehicles/Car';
import { OPEN_4X4 } from '../../src/vehicles/Open4x4';
import { SUV } from '../../src/vehicles/Suv';
import type { Drive } from '../../src/vehicles/Vehicle';
import { KEYS, REAL, TestTrack, type TrackOptions } from '../../tools/car/TestTrack';

const BOTH = [SUV, OPEN_4X4];

async function track(kind: CarKind, drive: Drive, options: TrackOptions = {}): Promise<TestTrack> {
  const t = await TestTrack.create({ kind, surface: 'dirt', ...options });
  t.car.setUp(drive);
  return t;
}
/** Share of its torque that the engine may give. */
const engine = (t: TestTrack): number => t.car.offroad!.engine;
/** How fast the tread of the fastest wheel goes round, m/s. */
const fastest = (t: TestTrack): number => Math.max(...t.car.chassis.wheels.map((w) => Math.abs(w.spin) * w.spec.radius));

it('with the steering key and the gas held down in 4H it gets as fast on level ground as without any of this, and nobody is told to take 4L', async () => {
  for (const kind of BOTH) for (const surface of ['dirt', 'asphalt'] as const) {
    const t = await track(kind, '4H', { surface });
    Object.assign(t.input, KEYS, { throttle: 1, steer: 1 });
    // without it: 10 to 13 mph after 2 seconds, 17 to 21 after 4 and 28 to 39 after 8
    for (const [seconds, mph] of [[2, 9.5], [2, 16], [4, 27]] as const) {
      t.run(seconds);
      expect(t.mph, `${kind.id} on ${surface} after ${t.time.toFixed(0)} s`).toBeGreaterThan(mph);
    }
    expect(t.said).toEqual([]);
  }
});

it('with a real wheel at full lock it goes round in a small circle, forward faster than one can run and backward faster than one can walk, and nobody is told to take 4L', async () => {
  for (const kind of BOTH) for (const [way, mph] of [['D', 10], ['R', 5]] as const) {
    const t = await track(kind, '4H');
    Object.assign(t.input, REAL, { reverse: 'selector', throttle: 0.5, steer: 1 });
    t.car.gearbox.select(way);
    t.run(12);
    expect(Math.abs(t.mph), `${kind.id} in ${way}`).toBeGreaterThan(mph);
    expect(Math.abs(t.car.speed / t.yawRate), `${kind.id} in ${way}`).toBeLessThan(10);
    expect(t.said).toEqual([]);
  }
});

it('in 4L without lockers the throttle gives the same pace with the wheels turned far as straight ahead', async () => {
  for (const kind of BOTH) {
    const pace = async (steer: number): Promise<number> => {
      const t = await track(kind, '4L');
      Object.assign(t.input, REAL, { throttle: 0.6, steer });
      t.run(8);
      return t.mph;
    };
    const straight = await pace(0);
    expect(straight).toBeGreaterThan(5);
    expect(await pace(1)).toBeGreaterThan(0.8 * straight);
  }
});

it('a wheel in the air counts as if the ground passed below it, in a tight turn too', async () => {
  const t = await track(SUV, '4H');
  Object.assign(t.input, REAL, { throttle: 0.3, steer: 1 });
  t.run(3);
  const { chassis } = t.car;
  const ways = chassis.wheels.map((w) => {
    const down = chassis.passing(w);
    w.load = 0;
    expect(chassis.passing(w)).toBeCloseTo(down, 1);
    return down / chassis.forward;
  });
  expect(Math.max(...ways)).toBeGreaterThan(1.25);
  expect(Math.min(...ways)).toBeLessThan(0.85);
});

it('wheels that spin are held: all four in sand while it cannot move, and two on sand on a hill', async () => {
  for (const kind of BOTH) {
    const stuck = await track(kind, '4H', { surface: 'sand' });
    Object.assign(stuck.input, REAL, { throttle: 1 });
    stuck.body.setEnabledTranslations(false, true, false, true);
    stuck.run(3);
    expect(engine(stuck), kind.id).toBeLessThan(0.95);
    expect(fastest(stuck), kind.id).toBeLessThan(1);
    const split = await track(kind, '4H', { grade: 0.2, surface: (x) => (x > 0 ? 'sand' : 'dirt') });
    Object.assign(split.input, REAL, { throttle: 1 });
    split.run(4);
    expect(split.car.speed, kind.id).toBeGreaterThan(0.3);
    expect(fastest(split) - split.car.speed, kind.id).toBeLessThan(1);
  }
});

it('on a hill that is too steep they may turn forward as fast as it slides back, because that holds it better than wheels that roll back', async () => {
  for (const [kind, mph] of [[SUV, -6.5], [OPEN_4X4, -10]] as const) {
    const t = await track(kind, '4H', { grade: 0.8 });
    Object.assign(t.input, REAL, { throttle: 1 });
    t.run(3);
    expect(t.mph, kind.id).toBeLessThan(-3);
    expect(t.mph, kind.id).toBeGreaterThan(mph);
    expect(fastest(t), kind.id).toBeLessThan(1.2 * Math.abs(t.car.speed) + 1);
  }
});
