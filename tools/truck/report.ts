/** The truck's test sheet: what it does in each test, next to what real tractors with 53 ft trailers do. Used by `npm run measure -- truck` and the tests. */
import { print, type Sheet } from '../car/report';
import * as test from './measure';

export const SHEETS: Sheet[] = [
  {
    title: 'Weight on the road, full',
    run: () => test.weights('full'),
    rows: { steer: ['front axle', 'lb', 11000, 12500, 0], drive: ['rear axles of the tractor', 'lb', 33000, 34000, 0], trailer: ['axles of the trailer', 'lb', 33000, 34500, 0], gross: ['all together', 'lb', 79000, 80300, 0] },
  },
  {
    title: 'Speeding up, pedal on the floor, automatic shifting',
    run: async () => {
      const [full, empty] = [await test.launch('full'), await test.launch('empty')];
      return { full30: full.to30, full60: full.to60, empty30: empty.to30, empty60: empty.to60 };
    },
    rows: { full30: ['0 to 30 mph, full', 's', 16, 27, 0], full60: ['0 to 60 mph, full', 's', 60, 85, 0], empty30: ['0 to 30 mph, empty', 's', 10, 19, 0], empty60: ['0 to 60 mph, empty', 's', 28, 44, 0] },
  },
  {
    title: 'Hills, full',
    run: async () => {
      const start = await test.uphillStart(0.059, 'full', [100, 300]);
      return { three: await test.climb(0.03), six: await test.climb(0.06), at100: start[0]! / 1.609, at300: start[1]! / 1.609 };
    },
    rows: {
      three: ['speed it keeps up 3%', 'mph', 38, 48, 0], six: ['speed it keeps up 6%', 'mph', 24, 32, 0],
      at100: ['330 ft after starting on 5.9%', 'mph', 15, 20, 0], at300: ['980 ft after starting on 5.9%', 'mph', 22, 28, 0],
    },
  },
  {
    title: 'Rolling on from 70 mph, foot off, full',
    run: async () => {
      const [free, braked] = [await test.slowing(0), await test.slowing(3)];
      return { free60: free[0]!, free40: free[2]!, braked60: braked[0]!, braked40: braked[2]! };
    },
    rows: { free60: ['to 60 mph in neutral', 's', 28, 36, 0], free40: ['to 40 mph in neutral', 's', 95, 122, 0], braked60: ['to 60 mph with the engine brake', 's', 9, 13, 0], braked40: ['to 40 mph with the engine brake', 's', 37, 50, 0] },
  },
  {
    title: 'Engine brake, full',
    run: async () => ({
      seventh: await test.engineBrakeHolds(0.06, 7), eighth: await test.engineBrakeHolds(0.06, 8),
      two: await test.engineBrakeHolds(0.045, 7, 2), one: await test.engineBrakeHolds(0.03, 7, 1), rpm: await test.cruising(65),
    }),
    rows: {
      seventh: ['step 3 holds on 6% in 7th gear', 'mph', 18, 25, 0], eighth: ['step 3 holds on 6% in 8th gear', 'mph', 27, 38, 0],
      two: ['step 2 holds on 4.5% in 7th gear', 'mph', 18, 25, 0, true], one: ['step 1 holds on 3% in 7th gear', 'mph', 18, 25, 0, true],
      rpm: ['engine at 65 mph on the level', 'rpm', 1330, 1530, 0],
    },
  },
  {
    title: 'Air brakes',
    run: async () => {
      const { seconds: idle, use } = await test.air(700);
      return { ...await test.brakeTiming(), idle, use };
    },
    rows: {
      front: ['60 psi at the front brakes after', 's', 0.2, 0.32, 2], drive: ['at the rear brakes of the tractor', 's', 0.28, 0.44, 2], trailer: ['at the brakes of the trailer', 's', 0.38, 0.6, 2],
      idle: ['85 to 100 psi, engine idling', 's', 15, 59, 0], use: ['one full use of the brakes costs', 'psi', 7, 12, 0],
    },
  },
  {
    title: 'Stopping, brakes warm',
    run: async () => {
      const stop = async (mph: number, load: 'full' | 'empty', more: Parameters<typeof test.braking>[2] = {}) => test.braking(mph, load, { heat: 66, ...more });
      return {
        psi15: await stop(60, 'full', { psi: 15 }), psi35: await stop(60, 'full', { psi: 35 }), psi55: await stop(60, 'full', { psi: 55 }), full: await stop(60, 'full'), twenty: await stop(20, 'full'),
        empty: await stop(60, 'empty'), bobtail: await stop(60, 'empty', { bobtail: true }),
      };
    },
    rows: {
      psi15: ['60 to 0 mph at 15 psi, full', 'ft', 900, 1150, 0], psi35: ['60 to 0 mph at 35 psi, full', 'ft', 370, 440, 0], psi55: ['60 to 0 mph at 55 psi, full', 'ft', 260, 315, 0], full: ['60 to 0 mph, pedal down, full', 'ft', 205, 256, 0],
      twenty: ['20 to 0 mph, pedal down, full', 'ft', 26, 35, 0], empty: ['60 to 0 mph, pedal down, empty', 'ft', 186, 256, 0], bobtail: ['60 to 0 mph without a trailer', 'ft', 163, 230, 0],
    },
  },
  {
    title: 'Rolling over: constant speed, turning the wheel slowly further and further',
    run: async () => {
      const [full, empty] = [await test.ramp('full', 45, 0.5), await test.ramp('empty', 45, 0.5)];
      return { gentle: full.gentle, lifts: full.trailerLifts, lean: full.atLift[1]!, cab: full.atLift[0]!, over: full.most, empty: empty.most, upright: empty.over ? 1 : 0 };
    },
    rows: {
      gentle: ['full trailer leans at 0.2 g by', 'deg', 1.4, 2.0, 1], lifts: ['trailer wheels lift, full', 'g', 0.35, 0.45, 2], lean: ['the trailer leans by then', 'deg', 3.0, 4.2, 1], cab: ['and the tractor', 'deg', 2.5, 3.6, 1],
      over: ['goes over, full', 'g', 0.38, 0.5, 2], empty: ['most it holds, empty', 'g', 0.6, 0.85, 2], upright: ['goes over, empty, at 45 mph', '', 0, 0, 0],
    },
  },
  {
    title: 'Turning at walking pace',
    run: async () => {
      const [tight, wide] = [await test.offTracking(15), await test.offTracking(50)];
      return { tight: tight.metres / 0.3048, wide: wide.metres / 0.3048, fold: tight.fold, circle: await test.turningCircle() };
    },
    rows: {
      tight: ['trailer cuts in, circle of 98 ft', 'ft', 22, 26, 1], wide: ['trailer cuts in, circle of 330 ft', 'ft', 4.7, 5.9, 1], fold: ['angle to the tractor, circle of 98 ft', 'deg', 48, 62, 0],
      circle: ['turning circle without a trailer', 'ft', 54, 68, 0],
    },
  },
  {
    title: 'Bends at 50 mph',
    run: async () => ({ inside: (await test.offTracking(300, 22.35)).metres / 0.3048 }),
    rows: { inside: ['trailer runs inside, radius 980 ft, full', 'ft', -0.5, 0.5, 1] }, // less than nothing is outside
  },
  {
    title: 'Braking at 45 psi in a bend of 720 ft radius at 50 mph, empty',
    run: async () => ({ on: await test.brakeInBend('empty', 50, 220, 45), off: await test.brakeInBend('empty', 50, 220, 45, false) }),
    rows: { on: ['folds further by, anti-lock on', 'deg', 0, 5, 0], off: ['folds further by, anti-lock off', 'deg', 90, 125, 0] },
  },
  {
    title: 'Hot brakes, full, no engine brake',
    run: async () => {
      const hill = await test.descent({ mph: 45, grade: 0.055, miles: 1.8, gear: 8, start: 150 });
      const long = await test.descent({ mph: 45, grade: 0.06, miles: 6, gear: 8, start: 150 });
      return {
        hill: hill.mean, long: long.mean, uneven: (hill.hottest - 65) / (hill.mean - 65),
        hot: (await test.braking(60, 'full', { heat: 316 })) / (await test.braking(60, 'full', { heat: 93 })),
      };
    },
    rows: { // all begin with 150 F
      hill: ['average after 1.8 mi of 5.5%, 45 mph', 'F', 260, 345, 0], long: ['average after 6 mi of 6%, 45 mph', 'F', 570, 780, 0], uneven: ['hottest brake against the average', 'x', 1.15, 1.65, 2],
      hot: ['stop from 60 mph with 600 F, longer by', 'x', 1.15, 1.8, 2],
    },
  },
];

/** The same truck in the rain. */
export const WET_SHEETS: Sheet[] = [
  {
    title: 'Stopping on wet asphalt, pedal on the floor, brakes warm',
    run: async () => {
      const stop = async (mph: number, load: 'full' | 'empty', wet = 1) => test.braking(mph, load, { heat: 66, wet });
      const full = await stop(60, 'full');
      return { full, longer: full / await stop(60, 'full', 0), slow: await stop(37.3, 'full'), empty: await stop(60, 'empty') };
    },
    rows: {
      full: ['60 to 0 mph, full', 'ft', 245, 300, 0], longer: ['longer than on a dry road by', 'x', 1.08, 1.4, 2], slow: ['37 to 0 mph, full', 'ft', 96, 118, 0],
      empty: ['60 to 0 mph, empty', 'ft', 215, 300, 0, true],
    },
  },
  {
    title: 'Turning ever further at 45 mph on wet asphalt, full',
    run: async () => { const { most, over } = await test.ramp('full', 45, 0.5, { wet: 1 }); return { most, over: over ? 1 : 0 }; },
    rows: { most: ['most it holds', 'g', 0.38, 0.55, 2, true], over: ['tips over before it slides: 1 is yes', '', 1, 1, 0, true] },
  },
  {
    title: 'Braking in a wet bend of 720 ft radius at 50 mph, empty',
    run: async () => {
      const bend = (psi: number, aids: boolean, wet = 1, water = 0) => test.brakeInBend('empty', 50, 220, psi, aids, { wet, water });
      return { on: await bend(45, true), off: await bend(45, false), wet: await test.foldsFrom({ wet: 1 }), film: await test.foldsFrom({ wet: 1, water: 1 }), dry: await test.foldsFrom({}) };
    },
    rows: {
      on: ['45 psi, folds by, anti-lock on', 'deg', 0, 5, 0, true], off: ['45 psi, folds by, anti-lock off', 'deg', 80, 125, 0, true],
      wet: ['anti-lock off, folds from', 'psi', 26, 34, 0, true], film: ['the same with 1 mm of water', 'psi', 20, 30, 0, true], dry: ['the same on a dry road', 'psi', 34, 44, 0, true],
    },
  },
];

export const report = (): Promise<string> => print(SHEETS, WET_SHEETS, 'truck');
