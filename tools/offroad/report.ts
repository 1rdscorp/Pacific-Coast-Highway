/** The test sheets of both 4x4s off the road, next to what real ones do. Used by `npm run measure -- suv`, `-- open4x4`, and by the tests. docs/OFFROAD.md says where the numbers come from. */
import type { CarKind } from '../../src/vehicles/Car';
import { OPEN_4X4 } from '../../src/vehicles/Open4x4';
import { SUV } from '../../src/vehicles/Suv';
import type { Sheet } from '../car/report';
import * as test from './measure';

type Band = readonly [low: number, high: number, real?: 1];
type Bands = Record<'level' | 'uphill' | 'downhill' | 'held' | 'rock' | 'twoWheel' | 'firm' | 'soft' | 'tips' | 'ramp' | 'connected' | 'square', Band>;

function sheets(kind: CarKind, bands: Bands): Sheet[] {
  const row = (key: keyof Bands, what: string, unit: string, digits: number): Record<string, Sheet['rows'][string]> => {
    const [low, high, real] = bands[key];
    return { [key]: real ? [what, unit, low, high, digits] : [what, unit, low, high, digits, true] };
  };
  return [
    {
      title: 'Crawling in first gear of 4L, feet off the pedals',
      run: async () => ({ level: await test.crawl(kind, 0), uphill: await test.crawl(kind, 0.1), downhill: await test.crawl(kind, -0.3), held: await test.crawl(kind, -0.3, { descent: true }) }),
      rows: { ...row('level', 'on the level', 'mph', 1), ...row('uphill', 'up 10%', 'mph', 1), ...row('downhill', 'down 30%', 'mph', 1), ...row('held', 'down 30% with hill descent control', 'mph', 1) },
    },
    {
      title: 'Steepest hill that it climbs from a standstill',
      run: async () => ({ rock: 100 * await test.steepest(kind, 'rock', { drive: '4L' }), twoWheel: 100 * await test.steepest(kind, 'dirt', { drive: '2H' }) }),
      rows: { ...row('rock', 'dry rock, 4L', '%', 0), ...row('twoWheel', 'dirt, 2H', '%', 0) },
    },
    {
      title: 'Dry sand: what holds it back',
      run: async () => ({ firm: 100 * await test.heldBack(kind, 'sand', 'road'), soft: 100 * await test.heldBack(kind, 'sand', 'sand') }),
      rows: { ...row('firm', 'tires as hard as on the road', '% of weight', 0), ...row('soft', 'tires at 15 psi', '% of weight', 0) },
    },
    {
      title: 'Leaning and twisting',
      run: async () => ({ tips: await test.sideSlope(kind), ramp: await test.rampTravel(kind, { drive: '4L' }), connected: await test.rampTravel(kind, { drive: '2H' }) }),
      rows: { ...row('tips', 'side slope at which a wheel lifts', 'deg', 0), ...row('ramp', 'ramp travel index, 4L', '', 0), ...row('connected', 'ramp travel index, 2H', '', 0) },
    },
    {
      title: 'Highest square ledge of rock at a walking pace, all axles locked that can be',
      run: async () => ({ square: await test.highestLedge(kind) }),
      rows: { ...row('square', 'all four wheels get up', 'm', 2) },
    },
  ];
}

export const SUV_OFFROAD = sheets(SUV, {
  level: [1.4, 2.2, 1], uphill: [0.3, 1.8], downhill: [4, 11], held: [0.9, 1.3], rock: [65, 95, 1], twoWheel: [30, 45, 1], firm: [26, 34, 1], soft: [13, 20, 1],
  tips: [40, 46, 1], ramp: [470, 560, 1], connected: [470, 560, 1], square: [0.3, 0.5],
});

export const OPEN_4X4_OFFROAD = sheets(OPEN_4X4, {
  level: [0.7, 1.1, 1], uphill: [0.3, 1.0], downhill: [0.9, 2], held: [0.9, 1.3], rock: [65, 95, 1], twoWheel: [30, 45, 1], firm: [21, 29, 1], soft: [10, 17, 1],
  tips: [39, 45, 1], ramp: [850, 950, 1], connected: [620, 740], square: [0.3, 0.5],
});
