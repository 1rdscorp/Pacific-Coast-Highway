/** The test sheets of the two 4x4s on the road, next to what real ones do. What they do off the road stands in tools/offroad/report.ts. docs/OFFROAD.md says where the numbers come from. */
import type { CarKind } from '../../src/vehicles/Car';
import { OPEN_4X4 } from '../../src/vehicles/Open4x4';
import { SUV } from '../../src/vehicles/Suv';
import { OPEN_4X4_OFFROAD, SUV_OFFROAD } from '../offroad/report';
import * as test from './measure';
import { page, type Sheet } from './report';
import type { TrackOptions } from './TestTrack';

/** The lowest and the highest of what real ones do in one test. Without the third number nobody has published it, and the range is our own. */
type Band = readonly [low: number, high: number, real?: 1];
type Bands = Record<'to30' | 'to60' | 'quarter' | 'quarterMph' | 'low' | 'high' | 'top' | 'sixty' | 'seventy' | 'wet' | 'dive' | 'g' | 'understeer' | 'roll' | 'left1' | 'left175' | 'aside' | 'circle' | 'creep' | 'rpm70', Band>;

const FAR_LINE = 9; // the yellow line is far to one side: then it is a road, but nobody drives on the paint

/** In two-wheel drive, as on the highway. */
function sheets(kind: CarKind, bands: Bands): Sheet[] {
  const road: TrackOptions = { kind, line: FAR_LINE };
  const row = (key: keyof Bands, what: string, unit: string, digits: number): Record<string, Sheet['rows'][string]> => {
    const [low, high, real] = bands[key];
    return { [key]: real ? [what, unit, low, high, digits] : [what, unit, low, high, digits, true] };
  };
  return [
    {
      title: 'Speeding up (clock starts after one foot, as in car magazines)', run: () => test.launch(undefined, road),
      rows: { ...row('to30', '0 to 30 mph', 's', 1), ...row('to60', '0 to 60 mph', 's', 1), ...row('quarter', 'quarter mile', 's', 1), ...row('quarterMph', 'quarter mile', 'mph', 0) },
    },
    {
      title: 'Overtaking, from a steady speed in Drive',
      run: async () => ({ low: (await test.passing(30, 50, road)).seconds, high: (await test.passing(50, 70, road)).seconds, top: (await test.topSpeed(road)).mph }),
      rows: { ...row('low', '30 to 50 mph', 's', 1), ...row('high', '50 to 70 mph', 's', 1), ...row('top', 'top speed', 'mph', 0) },
    },
    {
      title: 'Braking, pedal on the floor',
      run: async () => {
        const sixty = await test.braking(60, road);
        return { sixty: sixty.feet, seventy: (await test.braking(70, road)).feet, wet: (await test.braking(60, { ...road, wet: 1 })).feet, dive: sixty.dive };
      },
      rows: { ...row('sixty', '60 to 0 mph', 'ft', 0), ...row('seventy', '70 to 0 mph', 'ft', 0), ...row('wet', '60 to 0 mph on a wet road', 'ft', 0), ...row('dive', 'nose goes down by', 'deg', 1) },
    },
    {
      title: 'Cornering on a circle of 300 ft',
      run: async () => {
        const { g, understeer, roll } = await test.skidpad(45.7, road);
        return { g, understeer, roll };
      },
      rows: { ...row('g', 'most it can hold', 'g', 2), ...row('understeer', 'extra steering it needs', 'deg/g', 1), ...row('roll', 'lean', 'deg/g', 1) },
    },
    {
      title: 'Swerve test of the US safety rules (FMVSS 126), stability control on',
      run: async () => {
        const hard = (await test.sineWithDwell(true, road)).filter((r) => r.factor >= 5);
        return { left1: Math.max(...hard.map((r) => r.at1)), left175: Math.max(...hard.map((r) => r.at175)), aside: Math.min(...hard.map((r) => r.aside)) };
      },
      rows: { ...row('left1', 'still turning 1 s later', '%', 0), ...row('left175', 'and 1.75 s later', '%', 0), ...row('aside', 'sidestep in 1.07 s', 'm', 1) },
    },
    {
      title: 'Everyday driving',
      run: async () => ({ circle: await test.turningCircle(road), creep: (await test.creep(road)).mph, rpm70: (await test.cruising(70, road)).rpm }),
      rows: { ...row('circle', 'turning circle', 'ft', 1), ...row('creep', 'creeps in Drive at', 'mph', 1), ...row('rpm70', 'engine at 70 mph', 'rpm', 0) },
    },
  ];
}

export const SUV_SHEETS = sheets(SUV, {
  to30: [2.3, 3.0], to60: [7.3, 8.2, 1], quarter: [15.7, 16.4, 1], quarterMph: [84, 90, 1], low: [3.6, 4.6, 1], high: [4.8, 6.2, 1], top: [108, 116, 1],
  sixty: [124, 138, 1], seventy: [170, 190, 1], wet: [150, 195], dive: [1, 4.5], g: [0.7, 0.77, 1], understeer: [2.5, 5], roll: [5.5, 8.5], left1: [0, 35, 1], left175: [0, 20, 1], aside: [1.83, 4, 1],
  circle: [36, 39, 1], creep: [3, 7], rpm70: [1950, 2150, 1],
});

export const OPEN_4X4_SHEETS = sheets(OPEN_4X4, {
  to30: [2.1, 2.8], to60: [6.7, 7.6, 1], quarter: [15.1, 16.0, 1], quarterMph: [86, 91, 1], low: [3.0, 4.0, 1], high: [4.5, 5.8, 1], top: [96, 101, 1],
  sixty: [140, 160, 1], seventy: [190, 215, 1], wet: [165, 215], dive: [1, 4.5], g: [0.66, 0.72, 1], understeer: [2.5, 5], roll: [5, 8], left1: [0, 35, 1], left175: [0, 20, 1], aside: [1.83, 4, 1],
  circle: [32, 36, 1], creep: [2.5, 6], rpm70: [1950, 2150, 1],
});

const both = async (road: Sheet[], offroad: Sheet[], what: 'SUV' | '4x4'): Promise<string> => [await page(road, what), '', '', `${'='.repeat(20)} Off the road ${'='.repeat(20)}`, '', await page(offroad, what)].join('\n');
export const suvReport = (): Promise<string> => both(SUV_SHEETS, SUV_OFFROAD, 'SUV');
export const open4x4Report = (): Promise<string> => both(OPEN_4X4_SHEETS, OPEN_4X4_OFFROAD, '4x4');
