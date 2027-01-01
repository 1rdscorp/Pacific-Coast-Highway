/** The car's test sheet: what it does in each test, next to what real mid-size sedans do. Used by `npm run measure` and the tests. */
import { SUPERCAR } from '../../src/vehicles/Supercar';
import * as test from './measure';
import { floats, puddle } from './wet';

export interface Row {
  what: string;
  unit: string;
  value: number;
  /** What real cars of this class do. docs/CAR.md says where the numbers come from. */
  real: readonly [low: number, high: number];
  digits: number;
  /** Nobody has published this for real cars: the range is only what this game asks of its car. */
  ours: boolean;
}

type Numbers = Record<string, number>;
export interface Sheet { title: string; run(): Promise<Numbers>; rows: Record<string, [what: string, unit: string, low: number, high: number, digits: number, ours?: true]> }

export const SHEETS: Sheet[] = [
  {
    title: 'Speeding up (clock starts after one foot, as in car magazines)', run: test.launch,
    rows: {
      to30: ['0 to 30 mph', 's', 2.8, 3.4, 1], to60: ['0 to 60 mph', 's', 7.0, 8.2, 1], to100: ['0 to 100 mph', 's', 18, 22.5, 1],
      quarter: ['quarter mile', 's', 15.4, 16.3, 1], quarterMph: ['quarter mile', 'mph', 87, 93, 0],
    },
  },
  {
    title: 'Overtaking, from a steady speed in Drive',
    run: async () => ({ low: (await test.passing(30, 50)).seconds, high: (await test.passing(50, 70)).seconds, top: (await test.topSpeed()).mph }),
    rows: { low: ['30 to 50 mph', 's', 3.6, 4.7, 1], high: ['50 to 70 mph', 's', 4.8, 6.3, 1], top: ['top speed', 'mph', 112, 134, 0] },
  },
  {
    title: 'Braking, pedal on the floor',
    run: async () => {
      const [sixty, seventy, shoulder] = [await test.braking(60), await test.braking(70), await test.braking(50, { surface: (x) => (x < 0 ? 'gravel' : 'asphalt') })];
      return { sixty: sixty.feet, seventy: seventy.feet, aside: await test.straightness(70), dive: sixty.dive, shoulder: Math.abs(shoulder.aside) / 0.3048 };
    },
    rows: {
      sixty: ['60 to 0 mph', 'ft', 116, 130, 0], seventy: ['70 to 0 mph', 'ft', 160, 185, 0], aside: ['wanders from a straight line', 'ft', 0, 1, 1],
      dive: ['nose goes down by', 'deg', 0.8, 3.5, 1, true],
      shoulder: ['swings aside with one side on gravel', 'ft', 0, 8, 1, true], // hands off, from 50 mph. It has to stay out of the other lane
    },
  },
  {
    title: 'Cornering',
    run: async () => {
      const { g, understeer, roll } = await test.skidpad();
      const { degrees, gain } = await test.steeringEffort();
      return { g, understeer, roll, degrees, gain };
    },
    rows: {
      g: ['most it can hold on a circle', 'g', 0.8, 0.89, 2], understeer: ['extra steering it needs', 'deg/g', 2.6, 4.5, 1], roll: ['lean', 'deg/g', 3.5, 6.6, 1],
      degrees: ['steering wheel for 0.3 g at 50 mph', 'deg', 24, 32, 0], gain: ['answer to the steering wheel', '1/s', 0.24, 0.31, 2],
    },
  },
  {
    title: 'Sudden turn of the wheel at 50 mph, to 0.4 g',
    run: async () => { const { yawTo90, pullTo90, overshoot } = await test.stepSteer(); return { yawTo90, pullTo90, overshoot }; },
    rows: { yawTo90: ['starts to turn', 's', 0.12, 0.25, 2], pullTo90: ['builds up side force', 's', 0.25, 0.5, 2], overshoot: ['swings too far by', '%', 3, 25, 0] },
  },
  {
    title: 'Swerve test of the US safety rules (FMVSS 126), stability control on',
    run: async () => {
      const hard = (await test.sineWithDwell()).filter((r) => r.factor >= 5);
      return { left1: Math.max(...hard.map((r) => r.at1)), left175: Math.max(...hard.map((r) => r.at175)), aside: Math.min(...hard.map((r) => r.aside)) };
    },
    rows: { left1: ['still turning 1 s later', '%', 0, 35, 0], left175: ['and 1.75 s later', '%', 0, 20, 0], aside: ['sidestep in 1.07 s', 'm', 1.83, 4, 1] },
  },
  {
    title: 'Everyday driving',
    run: async () => ({
      circle: await test.turningCircle(), creep: (await test.creep()).mph, rpm70: (await test.cruising(70)).rpm, rpm30: (await test.cruising(30)).rpm,
      third: (await test.engineBraking())[2]!.g,
    }),
    rows: {
      circle: ['turning circle', 'ft', 36, 39, 1], creep: ['creeps in Drive at', 'mph', 2.5, 7, 1],
      rpm70: ['engine at 70 mph', 'rpm', 1600, 2000, 0], rpm30: ['engine at 30 mph', 'rpm', 1000, 1500, 0],
      third: ['foot off in 3rd at 40 mph slows it by', 'g', 0.045, 0.065, 3],
    },
  },
];

/** The same car in the rain. */
export const WET_SHEETS: Sheet[] = [
  {
    title: 'Stopping on wet asphalt, pedal on the floor',
    run: async () => {
      const [dry, wet] = [await test.braking(60), await test.braking(60, { wet: 1 })];
      const [locked, slow, film] = [await test.braking(60, { wet: 1, locks: true }), await test.braking(30, { wet: 1 }), await test.braking(60, { wet: 1, water: 1 })];
      return { thirty: slow.feet, sixty: wet.feet, longer: wet.feet / dry.feet, film: film.feet, locked: locked.feet / wet.feet };
    },
    rows: {
      thirty: ['30 to 0 mph', 'ft', 36, 44, 0, true], sixty: ['60 to 0 mph', 'ft', 145, 175, 0], longer: ['longer than on a dry road by', 'x', 1.15, 1.4, 2],
      film: ['60 to 0 mph, 1 mm of water on it', 'ft', 185, 235, 0], locked: ['longer still if the wheels lock, by', 'x', 1.3, 1.6, 2],
    },
  },
  {
    title: 'Wet concrete, as on bridges',
    run: async () => ({ sixty: (await test.braking(60, { wet: 1, surface: 'concrete' })).feet, circle: (await test.skidpad(120, { wet: 1, water: 0.8, surface: 'concrete' })).g }),
    rows: { sixty: ['60 to 0 mph', 'ft', 155, 200, 0, true], circle: ['holds on a circle, 0.8 mm of water', 'g', 0.45, 0.58, 2] },
  },
  {
    title: 'Bends on wet asphalt',
    run: async () => {
      const hard = (await test.sineWithDwell(true, { wet: 1 })).filter((r) => r.factor >= 5);
      return { g: (await test.skidpad(61, { wet: 1 })).g, left1: Math.max(...hard.map((r) => r.at1)), left175: Math.max(...hard.map((r) => r.at175)), drift: Math.max(...hard.map((r) => r.drift)) };
    },
    rows: {
      g: ['most it can hold on a circle', 'g', 0.62, 0.76, 2, true], left1: ['swerve test: turning 1 s later', '%', 0, 35, 0, true], left175: ['and 1.75 s later', '%', 0, 20, 0, true],
      drift: ['the tail swings out by', 'deg', 0, 8, 0, true],
    },
  },
  {
    title: 'Hydroplaning in 1/4 inch of water',
    run: async () => {
      const [bend, left] = [await puddle(55, 6, { bend: 0.25 }), await puddle(55, 6, { left: true })];
      return { floats: await floats(6), pull: bend.leastPull, aside: left.aside / 0.3048, slows: left.slows };
    },
    rows: {
      floats: ['front tires float altogether at', 'mph', 50, 65, 0], pull: ['left of 0.25 g in a bend at 55 mph', 'g', 0, 0.1, 2, true],
      aside: ['left wheels in it: pulls aside by', 'ft', 0.7, 3.3, 1, true], slows: ['and slows the car by', 'g', 0.02, 0.05, 2, true], // hands off, a puddle of 66 ft, after 3 s
    },
  },
];

const FAST = { kind: SUPERCAR };
/**
 * The supercar. The times of 0 to 60 and 100 mph and of the quarter mile lie between those of the quickest car of the 1990s and those of others of that time (docs/CAR.md). For the rest we have found no
 * published measurements, so those ranges are our own.
 */
export const SUPERCAR_SHEETS: Sheet[] = [
  {
    title: 'Speeding up (clock starts after one foot, as in car magazines)', run: () => test.launch(undefined, FAST),
    rows: {
      to30: ['0 to 30 mph', 's', 1.4, 2.1, 1, true], to60: ['0 to 60 mph', 's', 2.9, 3.6, 1, true], to100: ['0 to 100 mph', 's', 6.3, 7.9, 1], quarter: ['quarter mile', 's', 10.6, 11.8, 1, true],
      quarterMph: ['quarter mile', 'mph', 123, 138, 0],
    },
  },
  {
    title: 'Overtaking, from a steady speed in Drive',
    run: async () => ({ low: (await test.passing(30, 50, FAST)).seconds, high: (await test.passing(50, 70, FAST)).seconds, top: (await test.topSpeed(FAST)).mph }),
    rows: { low: ['30 to 50 mph', 's', 1, 2.2, 1, true], high: ['50 to 70 mph', 's', 1, 2.4, 1, true], top: ['top speed', 'mph', 200, 240, 0] },
  },
  {
    title: 'Braking, pedal on the floor',
    run: async () => {
      const [sixty, seventy, wet] = [await test.braking(60, FAST), await test.braking(70, FAST), await test.braking(60, { ...FAST, wet: 1 })];
      return { sixty: sixty.feet, seventy: seventy.feet, wet: wet.feet, aside: await test.straightness(70, FAST), fast: await test.straightness(120, FAST), dive: sixty.dive };
    },
    rows: {
      sixty: ['60 to 0 mph', 'ft', 92, 110, 0, true], seventy: ['70 to 0 mph', 'ft', 122, 148, 0, true], wet: ['60 to 0 mph on a wet road', 'ft', 108, 140, 0, true],
      aside: ['wanders from a straight line', 'ft', 0, 1, 1, true], fast: ['and from 120 mph', 'ft', 0, 2.5, 1, true], dive: ['nose goes down by', 'deg', 0.5, 2, 1, true],
    },
  },
  {
    title: 'Cornering',
    run: async () => {
      const { g, understeer, roll } = await test.skidpad(61, FAST);
      const hard = (await test.sineWithDwell(true, FAST)).filter((r) => r.factor >= 5);
      return { g, understeer, roll, circle: await test.turningCircle(FAST), left1: Math.max(...hard.map((r) => r.at1)), drift: Math.max(...hard.map((r) => r.drift)) };
    },
    rows: {
      g: ['most it can hold on a circle', 'g', 1.1, 1.28, 2, true], understeer: ['extra steering it needs', 'deg/g', 0.3, 2.5, 1, true], roll: ['lean', 'deg/g', 1.5, 3.5, 1, true],
      circle: ['turning circle', 'ft', 36, 44, 1, true], left1: ['swerve test: still turning 1 s later', '%', 0, 35, 0, true], drift: ['the tail swings out by', 'deg', 0, 10, 0, true],
    },
  },
];

export async function fill(sheet: Sheet): Promise<Row[]> {
  const got = await sheet.run();
  return Object.entries(sheet.rows).map(([key, [what, unit, low, high, digits, ours = false]]) => ({ what, unit, value: got[key]!, real: [low, high] as const, digits, ours }));
}

/** The whole sheet as text. */
export const report = (): Promise<string> => print(SHEETS, WET_SHEETS, 'car');

export const supercarReport = (): Promise<string> => page(SUPERCAR_SHEETS, 'supercar');

/** The rain has a page of its own. */
export async function print(dry: Sheet[], wet: Sheet[], what: 'car' | 'truck'): Promise<string> {
  return [await page(dry, what), '', '', `${'='.repeat(20)} In the rain ${'='.repeat(20)}`, '', await page(wet, what)].join('\n');
}

export async function page(sheets: Sheet[], what: 'car' | 'supercar' | 'truck' | 'SUV' | '4x4'): Promise<string> {
  const lines = [`${`This ${what}`.padStart(46)}           ${`Real ${what}s`.padStart(13)}`];
  for (const sheet of sheets) {
    lines.push('', sheet.title);
    for (const { what: test, unit, value, real: [low, high], digits, ours } of await fill(sheet)) {
      const range = `${low.toFixed(digits)} to ${high.toFixed(digits)}`;
      const limit = ours ? 'our own limit' : `real ${what}s`;
      const note = value < low ? `  <- lower than ${limit}` : value > high ? `  <- higher than ${limit}` : !Number.isFinite(value) ? '  <- it never got there' : ours ? '  (our own limit)' : '';
      lines.push(`  ${test.padEnd(36)}${value.toFixed(digits).padStart(8)} ${unit.padEnd(6)}  ${range.padStart(13)}${note}`);
    }
  }
  return lines.join('\n');
}
