/** What one sees and hears of somebody who drives: which way the body leans and the wheels are turned, the brake lamps, the work of the engine; and whether drivers mind fog and a wet road. */
import { beforeAll, describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import type { TrafficModelId } from '../../src/config/trafficModels';
import type { RoadPath } from '../../src/map/RoadPath';
import type { Driver } from '../../src/traffic/Driver';
import { Highway } from '../../src/traffic/Highway';
import type { Driven } from '../../src/traffic/Traffic';
import { loadRoad } from './helpers';
import { Watch, wreck } from './trafficWatch';

let road: RoadPath;
/** The middle of a bend to the right that somebody takes at some speed. */
let bend: number;
beforeAll(async () => {
  road = await loadRoad();
  const { south } = new Highway(road);
  const pulls = (x: number): number => south.bend(x) * south.pace(x) ** 2;
  bend = 3000;
  for (let x = bend; x < 20000; x += 5) if (pulls(x) > pulls(bend)) bend = x;
});

const NIGHT = { hour: 22, dark: true, lamps: true };

const mean = (values: number[]): number => values.reduce((a, b) => a + b, 0) / values.length;

/** From a standstill through a bend to the right, and then something stands across the whole road. A trailer belongs to whoever pulls it. */
describe.each<TrafficModelId>(['suv', 'motorcycle', 'semi'])('a vehicle that drives off at night, takes a bend to the right and stops before something: %s', (model) => {
  let c: Driver;
  let parts: Driven[];
  const seen = { rolls: [] as number[], steers: [] as number[], nods: 0, most: 0, least: 0 };
  /** Pictures in which it braked, and in which it stood with its hazard lights on and they were lit; and what was wrong in how many. */
  const pictures = { braked: 0, flashed: 0, noBrakeLamps: 0, brakeLampsForNothing: 0, trailerDiffers: 0 };

  beforeAll(() => {
    const watch = new Watch(road, 'none', bend, { changes: NIGHT });
    c = watch.traffic.place(model, bend - 220, 1);
    c.speed = 0;
    watch.wrecks.push(wreck(bend + 260, bend + 266, -3.4, 3.4));
    parts = watch.traffic.vehicles.filter((v) => v === c || v.pulledBy === c);
    watch.run(60, () => {
      if (Math.abs(c.s - bend) < 10) {
        seen.rolls.push(c.roll);
        seen.steers.push(c.steer);
      }
      if (c.accel < -1) seen.nods = Math.max(seen.nods, c.pitch);
      seen.most = Math.max(seen.most, c.load);
      seen.least = Math.min(seen.least, c.load);
      if (c.accel < -1.9) pictures.braked++;
      if (parts.every((v) => v.signal === 'both' && v.flash)) pictures.flashed++;
      if (c.accel < -1.9 && !parts.every((v) => v.brake)) pictures.noBrakeLamps++;
      if (c.accel > 0.2 && parts.some((v) => v.brake)) pictures.brakeLampsForNothing++;
      // the first tenth of a second is over before its driver has switched on the lamps
      if (watch.time > 0.2 && parts.some((v) => v.brake !== c.brake || v.signal !== c.signal || v.flash !== c.flash || v.lights !== c.lights || v.lights === 'off')) pictures.trailerDiffers++;
    });
  });

  it('leans to the outside of the bend on its springs, and a motorcycle to the inside', () => {
    if (model === 'motorcycle') expect(mean(seen.rolls)).toBeGreaterThan(0.1);
    else expect(mean(seen.rolls)).toBeLessThan(-0.01);
  });

  it('turns its front wheels into the bend', () => {
    expect(mean(seen.steers)).toBeLessThan(-0.01);
  });

  it('puts its nose down when it brakes', () => {
    expect(seen.nods).toBeGreaterThan(0.005);
  });

  it('shows brake lamps while it brakes, and only then, hazard lights while it stands there, and its trailer shows the same', () => {
    expect(c.speed).toBe(0);
    expect(c.brake).toBe(true);
    expect(parts).toHaveLength(model === 'semi' ? 2 : 1);
    expect(pictures.braked).toBeGreaterThan(30);
    expect(pictures.flashed).toBeGreaterThan(30);
    expect(pictures).toMatchObject({ noBrakeLamps: 0, brakeLampsForNothing: 0, trailerDiffers: 0 });
  });

  it('has an engine that works when it pulls away, and is only dragged along when it slows down', () => {
    expect(seen.most).toBeGreaterThan(0.2);
    expect(seen.least).toBeLessThan(-0.5);
  });
});

describe('on an open piece of road', () => {
  /** How fast somebody goes there after a while, m/s. */
  const pace = (changes: object): number => {
    const watch = new Watch(road, 'none', 4000, { changes });
    const c = watch.traffic.place('suv', 3600, 1);
    watch.run(25);
    return c.speed;
  };
  const FOG = { sight: 50, murky: true, lamps: true };

  it('they drive more slowly at night and in rain, and much more slowly in fog', () => {
    const clear = pace({});
    expect(pace({ dark: true, lamps: true })).toBeLessThan(clear - 0.5);
    expect(pace({ wet: 1 })).toBeLessThan(0.93 * clear);
    expect(pace(FOG)).toBeLessThan(0.85 * clear);
  });

  it('they trust a wet road the less in fog the more slippery the settings make it', () => {
    const { wet } = PHYSICS.surfaces.asphalt;
    const { grip } = wet;
    const [usual, dry] = [pace({ ...FOG, wet: 1 }), pace(FOG)];
    wet.grip = 0.5;
    const slippery = pace({ ...FOG, wet: 1 });
    wet.grip = grip;
    expect(usual).toBeLessThan(0.95 * dry);
    expect(slippery).toBeLessThan(0.9 * usual);
  });
});
