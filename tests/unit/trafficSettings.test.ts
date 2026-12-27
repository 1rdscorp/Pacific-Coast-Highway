/** Whoever tunes the traffic may write any number into src/config/traffic.ts: the game goes on, and everybody on the road has a place there and can be drawn. */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { GEARS, LEVELS, MANNERS, MIX, TRAFFIC } from '../../src/config/traffic';
import { CAR_PAINTS, TRAFFIC_MODELS, type TrafficModelId } from '../../src/config/trafficModels';
import type { Ground } from '../../src/map/Ground';
import type { RoadPath } from '../../src/map/RoadPath';
import { LONG } from '../../src/traffic/Driver';
import { MOST_VEHICLES } from '../../src/traffic/types';
import { loadRoad } from './helpers';
import { landBeside, Watch } from './trafficWatch';

let road: RoadPath;
let ground: Ground;
beforeAll(async () => {
  road = await loadRoad();
  ground = await landBeside(road);
});

/** The settings as something that one can change, and what they were. */
type Table = { [name: string]: Table | number | undefined };
const settings = { CAR_PAINTS, GEARS, LEVELS, MANNERS, MIX, TRAFFIC } as unknown as Table;
const usual = structuredClone(settings);
function put(into: Table, from: Table): void {
  for (const key of Object.keys(into)) if (!(key in from)) delete into[key];
  for (const [key, value] of Object.entries(from)) {
    if (typeof value === 'object' && typeof into[key] === 'object') put(into[key], value);
    else into[key] = structuredClone(value);
  }
}
afterEach(() => put(settings, usual));

const KINDS = Object.keys(MIX) as TrafficModelId[];
const LARGE = KINDS.filter((id) => TRAFFIC_MODELS[id].length > LONG);
const only = (...models: TrafficModelId[]): void => { for (const id of KINDS) MIX[id] = models.includes(id) ? 100 : 0; };

/** Traffic in the middle of the map, and at one end, where all who come have to come out of a side road. Gives which vehicles were there, and the most at a time. */
function traffic(): { models: string[]; most: number } {
  const models = new Set<string>();
  let most = 0;
  for (const s of [9500, 22800]) {
    const watch = new Watch(road, 'busy', s, { seed: 3, ground });
    watch.run(12, () => {
      const { vehicles } = watch.traffic;
      most = Math.max(most, vehicles.length);
      for (const v of vehicles) {
        models.add(v.model);
        const numbers = [...v.position.toArray(), v.quaternion.w, v.speed, v.roll, v.pitch, v.steer, v.spin, v.rpm, v.load];
        if (!numbers.every(Number.isFinite)) throw new Error(`${v.model} is nowhere: ${numbers.join(', ')}`);
      }
    });
  }
  return { models: [...models], most };
}

describe('the mix', () => {
  it('may be nothing but trucks, buses and motorhomes: they come, though none of them fits on a side road', () => {
    only(...LARGE);
    const { models, most } = traffic();
    expect(most).toBeGreaterThan(5);
    for (const id of models) expect([...LARGE, 'trailer-semi']).toContain(id);
  });

  it('may be one kind, or have large numbers', () => {
    only('motorcycle');
    expect(traffic().models).toEqual(['motorcycle']);
    for (const id of KINDS) MIX[id] = 1e9;
    expect(traffic().models.length).toBeGreaterThan(4);
  });

  it('may be empty: nobody comes', () => {
    only();
    expect(traffic().most).toBe(0);
    for (const id of KINDS) delete MIX[id];
    expect(traffic().most).toBe(0);
  });
});

describe('how much there is', () => {
  it('has a limit: nobody drives around who cannot be drawn', () => {
    Object.assign(LEVELS.busy, { perHour: 1e5, most: 1e5 });
    Object.assign(TRAFFIC.platoons, { most: 1, longest: 200 });
    const { most } = traffic();
    expect(most).toBeGreaterThan(MOST_VEHICLES - 10);
    expect(most).toBeLessThanOrEqual(MOST_VEHICLES);
  });

  it('may be nothing at all', () => {
    LEVELS.busy.perHour = 0;
    expect(traffic().most).toBe(0);
  });

  it('forms no queue without an end', () => {
    Object.assign(TRAFFIC.platoons, { least: 1, most: 1, longest: 1e9 });
    expect(traffic().most).toBeGreaterThan(5);
  });
});

describe('people', () => {
  it.each<[string, () => void]>([
    ['without brakes', () => { MANNERS.car.brake = 0; }],
    ['who hardly differ from each other, or very much', () => { Object.assign(MANNERS.car, { straight: [0.97, 80], bends: [1, 80], gap: 0, stands: 0 }); }],
    ['who are as different as can be, and change their mind all the time', () => {
      TRAFFIC.people.spread = 120;
      Object.assign(TRAFFIC.sway, { speedSeconds: 0, gapSeconds: 0, sideSeconds: 0 });
    }],
    ['whose vehicles have no color', () => { (CAR_PAINTS as unknown[]).length = 0; }],
    ['who ride motorcycles alone', () => { only('motorcycle'); (TRAFFIC.platoons.friends as unknown as unknown[]).length = 0; }],
    ['whose engines never change gears', () => { GEARS.car.up = GEARS.car.down = 0; }],
  ])('%s all have a place', (_, change) => {
    change();
    expect(traffic().most).toBeGreaterThan(5);
  });
});
