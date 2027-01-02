/** Low gears alone do not get anybody up Condor Ladder: with open axles it sticks in 4L as well, at a crawl and with a run at it. */
import { beforeAll, expect, it } from 'vitest';
import { sticks } from './ladder';
import { LONG_MS, SETUP_MS, TestSection } from './physicsRig';

let section: TestSection;
beforeAll(async () => { section = await TestSection.read(); }, SETUP_MS);

it.each([['suv', 1.3], ['suv', 2.5], ['suv', 4], ['suv', 6], ['open', 1.3], ['open', 2.5], ['open', 4], ['open', 6]] as const)('%s at %s m/s', async (vehicle, pace) => {
  const { stuck, said } = await sticks(section, vehicle, { drive: '4L', soft: true, pace });
  expect(stuck.length).toBeGreaterThan(1);
  expect(said).toContain('{lockers} locks the rear axle');
}, LONG_MS);
