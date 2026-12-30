/** The supercar on an endless flat track: is it as quick as it is meant to be, and can somebody with a keyboard drive it? What it shares with the sedan is tested there: sedan.test.ts. */
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { SEDAN } from '../../src/vehicles/Sedan';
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
    it(`${sheet.title}: as it is meant to be`, async () => {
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
    const air = (CAR.downforce.front * chassis.forward ** 2) / WEIGHT;
    expect((fl!.load + fr!.load) / WEIGHT).toBeCloseTo(CAR.weightOnFront + air + (tyres / G) * (CAR.centerOfMassHeight / CAR.wheelbase), 2);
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

describe('on the road', () => {
  it('the air presses it down the harder the faster it goes, more of that behind', async () => {
    const t = await create();
    const loads = (mph: number) => {
      t.put(mph * MPH);
      Object.assign(t.input, REAL);
      let [front, rear, n] = [0, 0, 0];
      t.run(3, () => {
        t.input.throttle = t.mph < mph ? 0.4 : 0.1;
        const [a, b, c, d] = t.car.chassis.wheels;
        if (t.time > 1) [front, rear, n] = [front + a!.load + b!.load, rear + c!.load + d!.load, n + 1];
      });
      return (front + rear) / n / WEIGHT;
    };
    expect(loads(20)).toBeCloseTo(1, 1);
    expect(loads(100)).toBeGreaterThan(1.13);
    expect(loads(150)).toBeGreaterThan(1.3);
  });

  it('answers a few degrees at the wheel no more nervously than the sedan does, at any speed', async () => {
    const pull = async (kind: typeof SUPERCAR, mph: number) => {
      const t = await TestTrack.create({ kind });
      t.put(mph * MPH);
      const steer = (8 / 180) * Math.PI / t.car.steeringLock;
      Object.assign(t.input, REAL);
      t.run(4, () => {
        t.input.throttle = t.mph < mph ? 0.4 : 0.1;
        if (t.time > 1) t.input.steer = steer;
      });
      return Math.abs(t.car.chassis.cornering) / G;
    };
    for (const mph of [40, 70, 100]) expect(await pull(SUPERCAR, mph), `${mph} mph`).toBeLessThan(1.3 * await pull(SEDAN, mph));
  });

  it('stays in line without stability control when one lifts or floors it in a bend on a dry road', async () => {
    for (const [mph, pedal] of [[60, 0], [90, 0], [40, 1], [70, 1]] as const) {
      const t = await create();
      t.put(mph * MPH);
      t.car.stability.off = true;
      Object.assign(t.input, REAL, { steer: t.car.steering.handsFor((0.65 * G) / (mph * MPH) ** 2, 0.65 * G) });
      t.run(1.5, () => { t.input.throttle = t.mph < mph ? 0.4 : 0; });
      t.run(2.5, () => { t.input.throttle = pedal; expect(drift(t), `${mph} mph, pedal ${pedal}`).toBeLessThan(0.12); });
    }
  });
});

describe('the driver', () => {
  it('without stability control has to look after the tail himself', async () => {
    const most = (r: Awaited<ReturnType<typeof sineWithDwell>>) => Math.max(...r.map((q) => q.drift));
    const [caught, free] = [most(await sineWithDwell(true, { kind: SUPERCAR })), most(await sineWithDwell(false, { kind: SUPERCAR }))];
    expect(caught).toBeLessThan(10);
    expect(free).toBeGreaterThan(2 * caught);
  });

  it('spins when the pedal goes to the floor in a wet bend without it, and stays in line with it', async () => {
    for (const off of [false, true]) {
      const t = await TestTrack.create({ kind: SUPERCAR, wet: 1 });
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
