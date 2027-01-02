/** A 4x4 in a creek: what the water holds back, what it carries, and what stays wet. The numbers are those of docs/OFFROAD.md. */
import { describe, expect, it } from 'vitest';
import { WetRoad } from '../../src/conditions/Wetness';
import { PHYSICS } from '../../src/config/physics';
import { sheets, thrown } from '../../src/effects/sprayRules';
import { markStrength, wades } from '../../src/effects/tyreRules';
import type { WaterHere } from '../../src/map/trail/Creeks';
import type { CarKind } from '../../src/vehicles/Car';
import { OPEN_4X4 } from '../../src/vehicles/Open4x4';
import { SUV } from '../../src/vehicles/Suv';
import type { TyreContact } from '../../src/vehicles/Vehicle';
import { REAL, TestTrack } from '../../tools/car/TestTrack';
import { loadRoad } from './helpers';
import { MPH } from './physicsRig';

const creek = (level: number, speed = 0): WaterHere => ({ level, speed, tx: 1, tz: 0 });
async function inWater(kind: CarKind, water: WaterHere): Promise<TestTrack> {
  const t = await TestTrack.create({ kind, surface: 'rock', creek: water });
  Object.assign(t.input, REAL);
  t.run(1.5);
  return t;
}
const KINDS = [['SUV', SUV], ['open 4x4', OPEN_4X4]] as const;
/** Newtons that hold a vehicle back which rolls in neutral at about this speed through water so deep, and the speed itself. */
async function held(kind: CarKind, deep: number, speed: number): Promise<{ force: number; speed: number }> {
  const t = await inWater(kind, creek(deep));
  t.put(speed);
  let [n, a, v] = [0, 0, 0];
  t.run(0.4, () => {
    t.car.gearbox.select('N');
    if (t.time < 0.2) return;
    n++;
    a += t.car.chassis.accelerating;
    v += t.car.speed;
  });
  return { force: (-a / n) * kind.numbers.mass, speed: v / n };
}

describe('in a creek', () => {
  it.each(KINDS)('the water holds the %s back as much as it should', async (_, kind) => {
    const [dry, rolling] = [await held(kind, 0, 5 * MPH), await held(kind, 0, 3)];
    const half = await held(kind, 0.5, 5 * MPH);
    // 1,000 to 2,000 N at 5 mph in 20 inches: reckoned for a bluff body, docs/OFFROAD.md
    const force = (half.force - dry.force * 0.8) * ((5 * MPH) / half.speed) ** 2;
    expect(force).toBeGreaterThan(1000);
    expect(force).toBeLessThan(2000);
    const shallow = await held(kind, 0.15, 3);
    expect(shallow.force - rolling.force, 'the creeks of the easy trail').toBeLessThan(700);
    const deeper = await held(kind, 0.65, 3);
    expect(deeper.force).toBeGreaterThan((await held(kind, 0.5, 3)).force * 1.1);
  });

  it('carries a part of the weight, more of the closed one', async () => {
    const rear = (t: TestTrack): number => t.car.chassis.wheels.slice(2).reduce((sum, w) => sum + w.load, 0);
    for (const [kind, low, high] of [[SUV, 0.55, 0.7], [OPEN_4X4, 0.75, 0.9]] as const) {
      const all = rear(await inWater(kind, creek(0)));
      expect(rear(await inWater(kind, creek(0.25))) / all).toBeGreaterThan(0.97);
      const share = rear(await inWater(kind, creek(0.61))) / all;
      expect(share, kind.name).toBeGreaterThan(low);
      expect(share, kind.name).toBeLessThan(high);
    }
  });

  it('pushes it along where it runs, but not away in our fords', async () => {
    const t = await inWater(SUV, creek(0.5, 2.4));
    const pushes = t.car.chassis.wheels.reduce((sum, w) => sum + w.fy, 0);
    expect(pushes, 'the tyres hold against it').toBeLessThan(-1500);
    const { x } = t;
    t.run(5);
    expect(Math.abs(t.x - x)).toBeLessThan(0.03);
  });

  it('makes the brakes weak, and they dry on the way', async () => {
    const t = await inWater(SUV, creek(0.5));
    const { wading } = t.car.offroad!;
    t.run(1);
    expect(wading.brakes).toBe(PHYSICS.wading.brakes);
    expect(wading.depth).toBeCloseTo(0.5, 1);
    t.car.chassis.soaked = 1;
    const dry = await inWater(SUV, creek(0));
    dry.car.offroad!.wading.brakes = PHYSICS.wading.brakes;
    dry.put(5);
    dry.car.offroad!.wading.brakes = PHYSICS.wading.brakes;
    dry.car.chassis.soaked = 1;
    dry.input.throttle = 0.2;
    dry.run(2);
    expect(dry.car.chassis.soaked, 'the tyres still wet after a few metres').toBeGreaterThan(0.1);
    expect(dry.car.tyres[0]!.wet).toBeGreaterThan(0.1);
    dry.run(9);
    expect(dry.car.offroad!.wading.brakes).toBe(1);
    expect(dry.car.chassis.soaked).toBe(0);
  });

  it('says nothing about a shallow creek, however far the nose dives and the springs give', async () => {
    for (const [, kind] of KINDS) {
      const t = await TestTrack.create({ kind, creek: creek(0.3) });
      t.put(6);
      t.body.applyImpulse({ x: 0, y: -1.5 * kind.numbers.mass, z: 0 }, true);
      Object.assign(t.input, REAL, { brake: 1 });
      t.run(1.5);
      expect(t.car.offroad!.wading.depth).toBeCloseTo(0.3, 2);
      expect(t.said, kind.name).toEqual([]);
    }
  });

  it('warns once when it gets deep, and drowns the engine only where no ford of ours is', async () => {
    for (const [, kind] of KINDS) {
      const { wades: most } = kind.numbers.offroad!;
      const deep = await inWater(kind, creek(0.5));
      expect(deep.said).toHaveLength(1);
      expect(deep.said[0]).toMatch(/^Deep water: (28|30) in is the most/);
      expect(deep.car.engine.rpm).toBeGreaterThan(500);
      const shallow = await inWater(kind, creek(0.2));
      expect(shallow.said).toHaveLength(0);
      const under = await inWater(kind, creek(most + 0.08));
      expect(under.said, 'and nothing that would take its place on the screen').toEqual(['Water has got into the engine. {reset} gets you out.']);
      under.input.throttle = 1;
      under.run(2);
      expect(under.car.engine.rpm).toBe(0);
      expect(Math.abs(under.car.speed)).toBeLessThan(0.05);
      under.put();
      expect(under.car.engine.rpm).toBeGreaterThan(500);
    }
  });
});

describe('what a tyre tells of it', () => {
  it('hears of the creek, and not only of puddles', async () => {
    const wet = new WetRoad({ wet: 0, puddles: 0 } as never, await loadRoad());
    expect(wet.depth({ water: 0.15, onRoad: true, s: null, d: null } as never)).toBe(150);
    expect(wet.depth({ water: 0, onRoad: true, s: null, d: null } as never)).toBe(0);
  });

  it('throws water aside at walking pace, on loose ground too, but not out of rain on gravel', () => {
    const tyre = (speed: number, water: number, surface: TyreContact['surface'] = 'gravel'): TyreContact => ({
      touching: true, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, surface, width: 0.265, load: 5000, speed, slide: 0, wet: 1, water,
    });
    expect(sheets(tyre(3, 200))).toBeGreaterThan(0.7);
    expect(sheets(tyre(1, 200))).toBe(0);
    expect(thrown(tyre(3, 200))).toBeCloseTo(0.265 * 200.25 * 3, 0);
    expect(thrown(tyre(20, 12))).toBe(0);
    expect(sheets(tyre(3, 6, 'asphalt')), 'a puddle on the highway at walking pace').toBe(0);
    expect([wades(tyre(3, 200)), wades(tyre(3, 20))]).toEqual([true, false]);
  });

  it('leaves no ruts under water', () => {
    const digs = (water: number): number => markStrength({ touching: true, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, surface: 'gravel', width: 0.265, load: 5000, speed: 1, slide: 4, water });
    expect(digs(0)).toBeGreaterThan(0.3);
    expect(digs(300)).toBe(0);
  });
});
