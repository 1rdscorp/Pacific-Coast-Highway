/** Nobody gets up Condor Ladder in 4H, neither slowly nor with a run at it, and not with less air in the tires either: it sticks at several places. */
import { beforeAll, expect, it } from 'vitest';
import { sticks } from './ladder';
import { LONG_MS, SETUP_MS, TestSection } from './physicsRig';

let section: TestSection;
beforeAll(async () => { section = await TestSection.read(); }, SETUP_MS);

it.each([
  ['suv', 1.3, false], ['suv', 2.5, true], ['suv', 4, false], ['suv', 6, true], ['open', 1.3, true], ['open', 2.5, false], ['open', 4, true], ['open', 6, false],
] as const)('%s at %s m/s', async (vehicle, pace, soft) => {
  const { stuck, said } = await sticks(section, vehicle, { drive: '4H', pace, soft });
  expect(stuck.length).toBeGreaterThan(1);
  expect(said).toContain('{driveMode} switches to 4L');
}, LONG_MS);
