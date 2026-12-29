/** The supercar on an endless flat track: is it as quick as real ones, and can somebody with a keyboard drive it? What it shares with the sedan is tested there: sedan.test.ts. */
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { SUPERCAR } from '../../src/vehicles/Supercar';
import { braking, sineWithDwell } from '../../tools/car/measure';
import { fill, SUPERCAR_SHEETS } from '../../tools/car/report';
import { REAL, TestTrack } from '../../tools/car/TestTrack';
import { MPH } from './physicsRig';

const CAR = PHYSICS.supercar;
const G = PHYSICS.world.gravity;
const WEIGHT = CAR.mass * G;
const create = () => TestTrack.create({ kind: SUPERCAR });
const drift = (t: Awaited<ReturnType<typeof create>>) => Math.abs(Math.atan2(t.car.chassis.leftward, Math.max(1, t.car.chassis.forward)));

describe('the test sheet', () => {
  for (const sheet of SUPERCAR_SHEETS) {
    it(`${sheet.title}: like the supercars of the 1990s`, async () => {
      for (const { what, unit, value, real: [low, high] } of await fill(sheet)) {
        expect(value, `${what}, ${unit}`).toBeGreaterThanOrEqual(low);
        expect(value, `${what}, ${unit}`).toBeLessThanOrEqual(high);
      }
    });
  }
});

describe('weight', () => {
  it('rests on the wheels as the settings say, more of it behind, and it stands still', async () => {
    const t = await create();
    t.run(10);
    const loads = t.car.chassis.wheels.map((w) => w.load);
    expect(loads.reduce((a, b) => a + b)).toBeCloseTo(WEIGHT, -1);
    expect((loads[0]! + loads[1]!) / WEIGHT).toBeCloseTo(CAR.weightOnFront, 3);
    expect(t.y).toBeCloseTo(CAR.centerOfMassHeight, 3);
    expect(Math.hypot(t.x, t.z)).toBeLessThan(0.001);
    expect(t.body.isSleeping()).toBe(true);
  });

  it('the wheels behind are larger, and the engine turns only them', async () => {
    const { wheels } = (await create()).car.chassis;
    expect(wheels.map((w) => w.spec.radius)).toEqual([0.322, 0.322, 0.357, 0.357]);
    expect(wheels.map((w) => w.spec.driven)).toEqual([false, false, true, true]);
  });

  it('moves to the front under braking by as much as physics demands', async () => {
    const t = await create();
    t.put(30);
    Object.assign(t.input, { ...REAL, brake: 0.35 });
    t.run(1.5);
    const { chassis } = t.car;
    const [fl, fr] = chassis.wheels;
    const tyres = -chassis.accelerating - (CAR.airDrag * chassis.forward ** 2) / CAR.mass;
    expect((fl!.load + fr!.load) / WEIGHT).toBeCloseTo(CAR.weightOnFront + (tyres / G) * (CAR.centerOfMassHeight / CAR.wheelbase), 2);
  });
});

describe('with keys', () => {
  it('W held down from a standstill goes straight ahead, also in the rain', async () => {
    for (const wet of [0, 1]) {
      const t = await TestTrack.create({ kind: SUPERCAR, wet });
      t.input.throttle = 1;
      t.run(8, () => expect(drift(t), `wet ${wet}`).toBeLessThan(0.05));
      expect(t.mph).toBeGreaterThan(wet ? 70 : 90);
      expect(Math.abs(t.x)).toBeLessThan(1.5);
    }
  });

  it('sudden full steering, either way and at any speed, never spins or tips it with stability control on', async () => {
    for (const mph of [25, 45, 65, 100, 140]) {
      const t = await create();
      t.put(mph * MPH);
      const start = t.heading;
      t.run(5, () => {
        t.input.steer = t.time < 1 ? 1 : t.time < 2.2 ? -1 : 0;
        expect(drift(t), `${mph} mph`).toBeLessThan(0.25);
        expect(Math.abs(t.roll), `${mph} mph`).toBeLessThan(0.1);
      });
      expect(Math.abs(t.heading - start), `${mph} mph`).toBeLessThan(0.6);
    }
  });

  it('full throttle in a bend does not spin it either, dry or wet', async () => {
    for (const wet of [0, 1]) {
      const t = await TestTrack.create({ kind: SUPERCAR, wet });
      t.put(35 * MPH);
      Object.assign(t.input, { steer: 0.6 });
      t.run(1);
      t.input.throttle = 1;
      t.run(5, () => expect(drift(t), `wet ${wet}`).toBeLessThan(0.3));
    }
  });

  it('backs up without swinging round, and the brake held at a standstill selects reverse', async () => {
    const t = await create();
    t.run(0.2);
    t.input.brake = 1;
    t.run(1);
    expect(t.car.dash.selector).toBe('R');
    t.input.steer = 1;
    t.run(5, () => {
      const [, , rear] = t.car.chassis.wheels;
      if (rear!.vx < -3) expect(Math.abs(rear!.vy / rear!.vx)).toBeLessThan(0.12);
    });
    expect(t.car.speed).toBeLessThan(-5);
  });
});

describe('the driver', () => {
  it('without stability control has to look after the tail himself', async () => {
    const most = (r: Awaited<ReturnType<typeof sineWithDwell>>) => Math.max(...r.map((q) => q.drift));
    const [caught, free] = [most(await sineWithDwell(true, { kind: SUPERCAR })), most(await sineWithDwell(false, { kind: SUPERCAR }))];
    expect(caught).toBeLessThan(10);
    expect(free).toBeGreaterThan(2 * caught);
  });

  it('spins when the pedal goes to the floor in a bend without it, and stays in line with it', async () => {
    for (const off of [false, true]) {
      const t = await create();
      t.put(35 * MPH);
      if (off) expect(t.car.command('stability')).toMatch(/off/);
      Object.assign(t.input, { ...REAL, steer: 0.1 });
      t.run(1);
      t.input.throttle = 1;
      let most = 0;
      t.run(4, () => { most = Math.max(most, drift(t)); });
      if (off) expect(most).toBeGreaterThan(0.6);
      else expect(most).toBeLessThan(0.15);
    }
  });

  it('shifts through all six gears by hand, and no gear is let in that would tear the engine apart', async () => {
    const t = await create();
    t.put(20 * MPH);
    Object.assign(t.input, { ...REAL, throttle: 1 });
    expect(t.car.command('gearbox')).toMatch(/Manual/);
    const seen = new Set<number>([t.car.dash.gear]);
    t.run(25, () => {
      if (t.car.dash.rpm > 7000 && t.car.dash.gear < 6 && !t.car.gearbox.shifting) t.car.command('shiftUp');
      seen.add(t.car.dash.gear);
    });
    expect(seen.has(6)).toBe(true);
    expect(t.car.command('shiftUp')).toMatch(/gear/i);
    for (let k = 0; k < 5; k++) t.car.command('shiftDown');
    expect(t.car.gearbox.rpmIn(t.car.gearbox.gear, t.car.speed)).toBeLessThanOrEqual(CAR.engine.redline);
  });

  it('braking hard with one side on loose ground does not swing it round', async () => {
    for (const loose of ['gravel', 'grass'] as const) {
      const { turned, aside } = await braking(50, { kind: SUPERCAR, surface: (x) => (x > 0 ? loose : 'asphalt') });
      expect(Math.abs(turned), loose).toBeLessThan(14);
      expect(Math.abs(aside), loose).toBeLessThan(3.5);
    }
  });
});
