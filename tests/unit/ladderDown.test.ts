/** With lockers, in 4L and with less air in the tires, whoever has got up Condor Ladder gets down again: hill descent control keeps to a walk, and no foot is on the brake. */
import { beforeAll, expect, it } from 'vitest';
import { DEEP, sticks, STEEP } from './ladder';
import { LONG_MS, SETUP_MS, TestSection } from './physicsRig';

let section: TestSection;
beforeAll(async () => { section = await TestSection.read(); }, SETUP_MS);

it.each(['suv', 'open'] as const)('%s', async (vehicle) => {
  expect((await sticks(section, vehicle, { drive: '4L', lockers: true, soft: true, patience: 12, pace: 1.3, way: -1 }, [...DEEP, ...STEEP])).stuck).toEqual([]);
}, LONG_MS);
