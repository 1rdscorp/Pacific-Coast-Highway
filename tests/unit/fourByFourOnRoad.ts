/** What both 4x4s have to do on an ordinary road: suv.test.ts and open4x4.test.ts call it with theirs. */
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import type { CarKind } from '../../src/vehicles/Car';
import { braking, sineWithDwell } from '../../tools/car/measure';
import { fill, type Sheet } from '../../tools/car/report';
import { REAL, TestTrack, type TrackOptions } from '../../tools/car/TestTrack';
import { MPH } from './physicsRig';

const G = PHYSICS.world.gravity;

export function onTheSheet(name: string, sheets: readonly Sheet[]): void {
  describe(name, () => {
    for (const sheet of sheets) {
      it(`${sheet.title}: as it is meant to be`, async () => {
        for (const { what, unit, value, real: [low, high] } of await fill(sheet)) {
          expect(value, `${what}, ${unit}`).toBeGreaterThanOrEqual(low);
          expect(value, `${what}, ${unit}`).toBeLessThanOrEqual(high);
        }
      });
    }
  });
}

export function drivesOnTheRoad(kind: CarKind): void {
  const CAR = kind.numbers;
  const WEIGHT = CAR.mass * G;
  const create = (options: TrackOptions = {}) => TestTrack.create({ kind, line: 9, ...options });
  const drift = (t: TestTrack) => Math.abs(Math.atan2(t.car.chassis.leftward, Math.max(1, t.car.chassis.forward)));

  describe('at rest', () => {
    it('stands on its four wheels as the settings say, and falls asleep', async () => {
      const t = await create();
      t.run(10);
      const loads = t.car.chassis.wheels.map((w) => w.load);
      expect(loads.reduce((a, b) => a + b)).toBeCloseTo(WEIGHT, -1);
      expect((loads[0]! + loads[1]!) / WEIGHT).toBeCloseTo(CAR.weightOnFront, 3);
      expect(t.y).toBeCloseTo(CAR.centerOfMassHeight, 2);
      expect(Math.hypot(t.x, t.z)).toBeLessThan(0.001);
      expect(t.body.isSleeping()).toBe(true);
      expect(t.car.steel!.force).toBe(0);
    });

    it('fans of rays and a single one tell the same on a road: it stands, pulls and brakes alike on asphalt with a yellow line and without', async () => {
      const way = async (line?: number): Promise<number[]> => {
        const t = await TestTrack.create({ kind, ...(line === undefined ? {} : { line }) });
        Object.assign(t.input, REAL, { throttle: 0.7 });
        t.run(5);
        const pulled = [t.z, t.car.speed];
        Object.assign(t.input, { throttle: 0, brake: 0.5 });
        t.run(2);
        return [...pulled, t.z];
      };
      const [one, fans] = [await way(9), await way()];
      one.forEach((v, k) => expect(fans[k]! / v).toBeCloseTo(1, 2));
    });
  });

  describe('with keys', () => {
    it('W held down from a standstill goes straight ahead, dry and in the rain', async () => {
      for (const wet of [0, 1]) {
        const t = await create({ wet });
        t.input.throttle = 1;
        t.run(8, () => expect(drift(t), `wet ${wet}`).toBeLessThan(0.05));
        expect(t.mph).toBeGreaterThan(48);
        expect(Math.abs(t.x)).toBeLessThan(0.5);
      }
    });

    it('sudden full steering, either way and at any speed, never spins or tips it with stability control on, in 2H and in 4H', async () => {
      for (const drive of ['2H', '4H'] as const) for (const mph of [25, 45, 65, 85]) {
        const t = await create();
        t.car.setUp(drive);
        t.put(mph * MPH);
        t.run(5, () => {
          t.input.steer = t.time < 1 ? 1 : t.time < 2.2 ? -1 : 0;
          expect(drift(t), `${drive} ${mph} mph`).toBeLessThan(0.25);
          expect(Math.abs(t.roll), `${drive} ${mph} mph`).toBeLessThan(0.2);
        });
        expect(t.car.wheelsDown).toBe(4);
      }
    });

    it('backs up without swinging round, and the brake held at a standstill selects reverse', async () => {
      const t = await create();
      t.run(0.2);
      t.input.brake = 1;
      t.run(1);
      expect(t.car.dash.selector).toBe('R');
      t.input.steer = 1;
      t.run(5, () => { if (t.car.speed < -3) expect(drift(t)).toBeLessThan(3.2); });
      expect(t.car.speed).toBeLessThan(-4);
    });
  });

  it('without stability control it may slide, but it does not roll over on a level road', async () => {
    for (const r of await sineWithDwell(false, { kind, line: 9 })) expect(r.aside).toBeGreaterThan(0);
    const t = await create();
    t.put(50 * MPH);
    t.car.stability.off = true;
    Object.assign(t.input, REAL);
    let least = 1;
    t.run(6, () => {
      t.input.steer = t.time < 0.8 ? 1 : t.time < 2 ? -1 : 0;
      least = Math.min(least, Math.cos(t.roll));
    });
    expect(least).toBeGreaterThan(0.85);
    expect(t.car.upset).toBe(false);
  });

  it('braking hard with one side on loose ground does not swing it round, and a little steering keeps it in its lane', async () => {
    for (const loose of ['gravel', 'grass'] as const) {
      const place = { kind, line: 9, surface: (x: number) => (x > 0 ? loose : 'asphalt') } as const;
      expect(Math.abs((await braking(50, place)).turned), loose).toBeLessThan(CAR.wheelbase > 2.6 ? 14 : 22); // the shorter it is, the more it swings
      const t = await TestTrack.create(place);
      t.put(50 * MPH);
      Object.assign(t.input, REAL, { brake: 1 });
      let before = t.heading;
      t.until(() => t.car.speed < 0.3, 20, () => {
        const turns = (t.heading - before) / t.physics.dt;
        before = t.heading;
        t.input.steer = Math.min(0.2, Math.max(-0.2, 1.5 * (t.heading + 0.25 * turns + 0.05 * t.x)));
        expect(Math.abs(t.x), loose).toBeLessThan(0.8);
        expect(Math.abs(t.heading), loose).toBeLessThan(0.14);
      });
      expect(t.car.speed, loose).toBeLessThan(0.3);
    }
  });

  it('in 4H it binds in a tight turn on dry asphalt: the circle gets wider, and it needs more throttle', async () => {
    const turn = async (drive: '2H' | '4H'): Promise<{ radius: number; pedal: number }> => {
      const t = await create();
      t.car.setUp(drive);
      t.put(2);
      Object.assign(t.input, REAL, { steer: -1 });
      const hold = () => { t.input.throttle = Math.max(0, Math.min(1, t.input.throttle + (2 - t.car.speed) * 0.01)); };
      t.run(8, hold);
      let pedal = 0;
      let turned = 0;
      let way = 0;
      t.run(6, () => {
        hold();
        pedal += t.input.throttle / (6 * 120);
        turned += t.yawRate / 120;
        way += t.car.speed / 120;
      });
      return { radius: way / Math.abs(turned), pedal };
    };
    const [two, four] = [await turn('2H'), await turn('4H')];
    expect(four.radius / two.radius).toBeGreaterThan(1.02);
    expect(four.radius / two.radius).toBeLessThan(1.25);
    expect(four.pedal).toBeGreaterThan(two.pedal * 1.2);
  });
}
