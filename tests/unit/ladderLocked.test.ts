/** With lockers, in 4L and with less air in the tires, a calm driver gets up through the worst places of Condor Ladder. */
import { beforeAll, expect, it } from 'vitest';
import { DEEP, sticks, STEEP } from './ladder';
import { LONG_MS, SETUP_MS, TestSection } from './physicsRig';

let section: TestSection;
beforeAll(async () => { section = await TestSection.read(); }, SETUP_MS);

it.each([['suv', 1.3], ['suv', 2], ['open', 1.3]] as const)('%s at %s m/s', async (vehicle, pace) => {
  expect((await sticks(section, vehicle, { drive: '4L', lockers: true, soft: true, patience: 12, pace }, [...DEEP, ...STEEP])).stuck).toEqual([]);
}, LONG_MS);
