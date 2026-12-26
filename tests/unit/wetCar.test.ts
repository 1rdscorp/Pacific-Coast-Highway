/** The car on wet roads and in puddles. Where real cars have been measured, tools/car/report.ts says what they did. */
import { describe, expect, it, vi } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { markStrength, smokeAmount } from '../../src/effects/tyreRules';
import type { Surface } from '../../src/map/types';
import { dry, Tyre, type Wetted } from '../../src/vehicles/parts/Tyre';
import { braking, sineWithDwell } from '../../tools/car/measure';
import { fill, WET_SHEETS } from '../../tools/car/report';
import { KEYS, REAL, TestTrack, type TrackOptions } from '../../tools/car/TestTrack';
import { puddle } from '../../tools/car/wet';
import { MPH, report } from './physicsRig';

vi.mock('../../src/config/physics', async (original) => (await import('./deliveredCar')).withDeliveredCar(original));

const CAR = PHYSICS.sedan;
const G = PHYSICS.world.gravity;
const DEG = 180 / Math.PI;
const SURFACES = Object.keys(PHYSICS.surfaces) as Surface[];

describe('the test sheet for the rain', () => {
  for (const sheet of WET_SHEETS) {
    it(`${sheet.title}: like a real mid-size sedan`, async () => {
      for (const { what, unit, value, real: [low, high] } of await fill(sheet)) {
        expect(value, `${what}, ${unit}`).toBeGreaterThanOrEqual(low);
        expect(value, `${what}, ${unit}`).toBeLessThanOrEqual(high);
      }
    });
  }
});

describe('a tyre in the wet', () => {
  const tyre = new Tyre(CAR.tires);
  const wetted = (mph: number, wet: number, depth: number, on: Surface = 'asphalt', load = CAR.tires.nominalLoad): Wetted => {
    const out = dry();
    tyre.wetted(load, on, mph * MPH, wet, depth, out);
    return out;
  };

  it('notices nothing at all of the rain on a dry road', () => {
    const [plain, same] = [{ force: 0, slope: 0 }, { force: 0, slope: 0 }];
    for (const on of SURFACES) {
      expect(wetted(60, 0, 0, on)).toEqual({ wet: 0, damp: 1, grip: 1, stiffness: 1, best: 1, lifted: 0 });
      for (const slip of [0.2, 1, 2, 3, 8]) {
        tyre.curve(slip, on, plain);
        tyre.curve(slip, on, same, wetted(60, 0, 0, on).wet);
        expect(same).toEqual(plain);
      }
    }
  });

  it('holds less the faster it goes, and as little on a road that has just got wet as on one that has long been', () => {
    const [slow, fast] = [wetted(20, 1, 0), wetted(70, 1, 0)];
    expect(slow.grip).toBeLessThan(0.87);
    expect(fast.grip).toBeLessThan(slow.grip - 0.05);
    expect(fast.grip).toBeGreaterThan(0.7);
    expect(wetted(50, PHYSICS.water.soon, 0)).toEqual(wetted(50, 1, 0));
    const half = wetted(50, PHYSICS.water.soon / 2, 0).grip;
    expect(half).toBeCloseTo((1 + wetted(50, 1, 0).grip) / 2, 6);
  });

  it('loses much more when it slides than when it rolls', () => {
    const locked = { force: 0, slope: 0 };
    const share = (wet: number) => {
      const { stiffness, grip } = wetted(40, wet, 0);
      tyre.curve((tyre.stiffAlong(4000, 'asphalt') * stiffness) / (tyre.mostAlong(4000, 'asphalt') * grip), 'asphalt', locked, wet);
      return locked.force;
    };
    expect(share(0)).toBeCloseTo(PHYSICS.surfaces.asphalt.slide, 1);
    expect(share(1)).toBeLessThan(0.68);
    expect(share(1)).toBeGreaterThan(0.55);
  });

  it('is lifted by standing water with the square of the speed, until it floats: a worn or lightly loaded one sooner', () => {
    const lifted = (mph: number, depth: number, load?: number) => wetted(mph, 1, depth, 'asphalt', load).lifted;
    const beyondFilm = (mph: number) => lifted(mph, 3) - (PHYSICS.water.film * 3) / (3 + PHYSICS.water.from);
    expect(beyondFilm(50) / beyondFilm(25)).toBeCloseTo(4, 5);
    expect(lifted(30, 1)).toBeLessThan(0.25);
    expect(lifted(55, 3)).toBeGreaterThan(0.45);
    expect(lifted(65, 6)).toBe(1);
    expect(wetted(65, 1, 6).grip).toBe(PHYSICS.water.least);
    expect(lifted(45, 3, 1500)).toBeGreaterThan(lifted(45, 3, 4000) + 0.05);
    const worn = new Tyre({ ...CAR.tires, tread: 1.6 });
    const out = dry();
    worn.wetted(CAR.tires.nominalLoad, 'asphalt', 45 * MPH, 1, 3, out);
    expect(out.lifted).toBeGreaterThan(lifted(45, 3) + 0.15);
  });

  it('does not float on loose ground, which hardly gets worse at all in the rain, and grass gets slippery', () => {
    for (const on of ['gravel', 'dirt', 'grass', 'sand', 'rock', 'water'] as const) expect(wetted(60, 1, 20, on).lifted, on).toBe(0);
    expect(wetted(40, 1, 0, 'gravel').grip).toBeGreaterThan(0.9);
    expect(wetted(40, 1, 0, 'grass').grip).toBeLessThan(0.7);
  });
});

describe('a car in the rain', () => {
  it('needs longer to stop everywhere but on sand, and little longer on gravel', async () => {
    const feet = async (surface: Surface, wet: number) => (await braking(40, { surface, wet })).feet;
    const longer: Partial<Record<Surface, number>> = {};
    for (const on of ['asphalt', 'concrete', 'gravel', 'dirt', 'grass', 'sand'] as const) longer[on] = await feet(on, 1) / await feet(on, 0);
    report(`40 to 0 mph in the rain, times as far as dry: ${Object.entries(longer).map(([on, x]) => `${on} ${x.toFixed(2)}`).join(', ')}`);
    expect(longer.asphalt).toBeGreaterThan(1.12);
    expect(longer.concrete).toBeGreaterThan(longer.asphalt!);
    expect(longer.gravel).toBeLessThan(1.12);
    expect(longer.dirt).toBeGreaterThan(1.2);
    expect(longer.grass).toBeGreaterThan(1.2);
    expect(longer.sand).toBeLessThan(1);
  });

  it('has anti-lock control that lets go sooner than on a dry road, where the tyres hold best', async () => {
    const slip = async (wet: number) => {
      const t = await TestTrack.create({ wet });
      t.put(60 * MPH);
      Object.assign(t.input, REAL, { brake: 1 });
      let [sum, ticks] = [0, 0];
      t.until(() => t.mph < 20, 10, () => {
        if (t.time < 0.4) return;
        ticks += 2;
        sum -= t.car.chassis.wheels[0]!.spinSlip + t.car.chassis.wheels[1]!.spinSlip;
      });
      return sum / ticks;
    };
    const [onDry, onWet] = [await slip(0), await slip(1)];
    expect(onDry).toBeGreaterThan(0.09);
    expect(onWet).toBeLessThan(onDry - 0.012);
    expect(onWet).toBeGreaterThan(0.07);
  });

  it('gets slippery while it drives on, when it begins to rain, and grips again once the road has dried', async () => {
    const road: TrackOptions = { wet: 0 };
    const t = await TestTrack.create(road);
    const stop = () => {
      t.put(40 * MPH);
      Object.assign(t.input, REAL, { brake: 1 });
      const z = t.z;
      t.until(() => t.car.speed < 0.05, 20);
      return t.z - z;
    };
    const before = stop();
    road.wet = 1;
    expect(stop()).toBeGreaterThan(before * 1.1);
    road.wet = 0;
    expect(stop()).toBeCloseTo(before, 1);
  });

  it('spins its wheels when it pulls away hard, and traction control catches them', async () => {
    const seconds = async (wet: number) => {
      const t = await TestTrack.create({ wet });
      Object.assign(t.input, REAL, { throttle: 1 });
      let worked = false;
      const to60 = t.until(() => t.mph >= 60, 30, () => { worked ||= t.car.dash.lamps.stability; });
      return { to60, worked };
    };
    const [onDry, onWet] = [await seconds(0), await seconds(1)];
    expect(onWet.worked).toBe(true);
    expect(onWet.to60).toBeGreaterThan(onDry.to60);
    expect(onWet.to60).toBeLessThan(onDry.to60 + 1.2);
  });

  it('is kept in line by stability control, which knows how little the road holds; without it the car spins', async () => {
    const drift = async (stability: boolean, road: TrackOptions) => Math.max(...(await sineWithDwell(stability, road)).map((r) => r.drift));
    expect(await drift(true, { wet: 1 })).toBeLessThan(7);
    expect(await drift(true, { wet: 1, water: 0.5 })).toBeLessThan(7);
    expect(await drift(false, { wet: 1 })).toBeGreaterThan(30);
  });

  it('leaves no dark marks and no smoke, however long its wheels slide', async () => {
    const slides = async (wet: number) => {
      const t = await TestTrack.create({ wet });
      t.put(55 * MPH);
      Object.assign(t.input, REAL, { handbrake: true });
      let marks = 0;
      t.run(2, () => { for (const tyre of t.car.tyres) marks = Math.max(marks, markStrength(tyre), smokeAmount(tyre)); });
      return marks;
    };
    expect(await slides(0)).toBeGreaterThan(0.7);
    expect(await slides(1)).toBe(0);
  });

  it('brakes in a straight line with one side in a puddle', async () => {
    for (const side of [1, -1]) {
      const { aside, turned } = await braking(50, { wet: 1, water: (x) => (x * side > 0 ? 6 : 0) });
      expect(Math.abs(aside)).toBeLessThan(3.2); // it has to stay out of the other lane
      expect(Math.abs(turned)).toBeLessThan(12);
    }
  });
});

describe('a key that is held down', () => {
  /** Holds the key for full steering, and the speed with careful feet. */
  async function held(mph: number, road: TrackOptions) {
    const t = await TestTrack.create(road);
    t.put(mph * MPH);
    Object.assign(t.input, KEYS);
    const feet = () => { t.input.throttle = Math.max(0, Math.min(0.5, (mph * MPH - t.car.speed) * 0.3 + 0.1)); };
    t.run(1, feet);
    const r = { pull: 0, slip: 0, drift: 0, helped: false };
    let ticks = 0;
    t.input.steer = 1;
    t.run(5, () => {
      feet();
      const { chassis, stability } = t.car;
      r.drift = Math.max(r.drift, Math.abs(Math.atan2(chassis.leftward, chassis.forward)) * DEG);
      if (t.time < 3) return;
      ticks++;
      r.pull += Math.abs(chassis.cornering) / G;
      const front = chassis.wheels[0]!;
      r.slip = Math.max(r.slip, Math.abs(Math.atan2(front.vy, front.vx)) * DEG);
      r.helped ||= stability.active;
    });
    r.pull /= ticks;
    return r;
  }

  it('asks a wet road for no more than it can hold: the car takes the bend a little wider, and nothing slides', async () => {
    for (const mph of [35, 50, 65]) {
      const [onDry, onWet] = [await held(mph, {}), await held(mph, { wet: 1 })];
      expect(onWet.pull, `${mph} mph`).toBeLessThan(onDry.pull * 0.9);
      expect(onWet.pull, `${mph} mph`).toBeGreaterThan(onDry.pull * 0.72);
      expect(onWet.slip, `${mph} mph`).toBeLessThan(onDry.slip); // the front tyres have as much in reserve as on a dry road
      expect(onWet.helped, `${mph} mph`).toBe(false);
      expect(onWet.drift, `${mph} mph`).toBeLessThan(4);
    }
  });

  it('and even on a road under water it does not spin the car', async () => {
    for (const mph of [50, 65]) for (const water of [1, 3, 6]) expect((await held(mph, { wet: 1, water })).drift, `${mph} mph, ${water} mm`).toBeLessThan(12);
  });
});

describe('a puddle', () => {
  it('takes the front tyres off the road when one is too fast, and stability control sets to work', async () => {
    const [slow, fast] = [await puddle(45, 3, { bend: 0.25 }), await puddle(55, 6, { bend: 0.25 })];
    expect(slow.leastPull).toBeGreaterThan(0.15);
    expect(slow.controlled).toBe(false);
    expect(fast.lifted).toBeGreaterThan(0.7);
    expect(fast.leastPull).toBeLessThan(0.1);
    expect(fast.controlled).toBe(true);
    expect(fast.drift * DEG).toBeLessThan(6);
  });

  it('under the wheels of one side tugs that way', async () => {
    const [left, all] = [await puddle(55, 6, { left: true }), await puddle(55, 6)];
    expect(left.aside).toBeGreaterThan(0.2);
    expect(left.aside).toBeLessThan(1);
    expect(left.turned).toBeGreaterThan(0);
    expect(Math.abs(all.aside)).toBeLessThan(0.05);
    expect(all.slows).toBeGreaterThan(0.03);
  });
});

describe('the driver is told what helps', () => {
  const told = async (mph: number, long: number, steering: 'keys' | 'auto' = 'keys') => {
    const t = await TestTrack.create({ wet: 1, water: (_, z) => (z % 200 > 100 && z % 200 < 100 + long ? 6 : 0) });
    t.put(mph * MPH);
    Object.assign(t.input, { steering, pedals: 'real' });
    t.run(20, () => { t.input.throttle = Math.max(0, Math.min(1, (mph * MPH - t.car.speed) * 0.5 + 0.15)); });
    return t.said;
  };

  it('once, when the tyres float for longer than a moment', async () => {
    const said = await told(60, 25);
    expect(said).toHaveLength(1);
    expect(said[0]).toContain('{throttle}');
    expect(said[0]).toContain('steer straight');
  });

  it('but not for a splash, nor when it is slow enough, nor while auto-drive is at the wheel', async () => {
    expect(await told(60, 4)).toEqual([]);
    expect(await told(35, 25)).toEqual([]);
    expect(await told(60, 25, 'auto')).toEqual([]);
  });
});
