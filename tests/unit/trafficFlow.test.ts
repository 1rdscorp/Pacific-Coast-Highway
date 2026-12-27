import { beforeAll, describe, expect, it } from 'vitest';
import type { TrafficLevel } from '../../src/config/traffic';
import type { Ground } from '../../src/map/Ground';
import type { RoadPath } from '../../src/map/RoadPath';
import { loadRoad } from './helpers';
import { MPH } from './platoon';
import { landBeside, showAll, Watch } from './trafficWatch';

let road: RoadPath;
let ground: Ground;
beforeAll(async () => {
  road = await loadRoad();
  ground = await landBeside(road);
  showAll();
});

const FOG = { sight: 60, murky: true, lamps: true, wet: 0.15 };
const RAIN = { wet: 1, sight: 2500, murky: true, lamps: true };
const NIGHT = { hour: 22, dark: true, lamps: true };

describe('ten minutes of traffic on the real road', () => {
  // each at another place: the bends of Hurricane Point, the descent to Little Sur, the open land in the south...
  it.each<[TrafficLevel, string, number, object, slowest: number, fastest: number]>([
    ['light', 'dry', 3500, {}, 36, 52],
    ['normal', 'dry', 16200, {}, 28, 45],
    ['busy', 'dry', 12600, {}, 28, 48],
    ['full', 'dry', 8600, {}, 32, 48],
    ['busy', 'at night', 5600, NIGHT, 32, 50],
    ['busy', 'in the rain', 17800, RAIN, 24, 42],
    ['busy', 'in fog', 10400, FOG, 24, 39],
  ])('%s, %s: nobody touches anybody, leaves the road, or stands in the lane for long', (level, _, s, changes, slowest, fastest) => {
    const watch = new Watch(road, level, s, { seed: s, changes, ground });
    let [sum, count] = [0, 0];
    let longest = 0;
    for (let minute = 0; minute < 10; minute++) {
      watch.run(60, () => { for (const c of watch.drivers) if (c.task === 'drive' || c.task === 'round' || c.task === 'turnOff') longest = Math.max(longest, c.stuck); });
      for (const c of watch.drivers) if (c.task === 'drive') { sum += c.speed; count++; }
    }
    expect([...watch.contacts.values()]).toEqual([]);
    expect([...watch.astray.values()]).toEqual([]);
    expect(watch.hardest).toBeLessThan(6);
    expect(longest).toBeLessThan(60);
    const mean = sum / count / MPH;
    expect(mean).toBeGreaterThan(slowest);
    expect(mean).toBeLessThan(fastest);
  });
});
