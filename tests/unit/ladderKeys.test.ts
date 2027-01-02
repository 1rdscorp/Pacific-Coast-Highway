/**
 * The deep holes of Condor Ladder for somebody who has done what the start screen says: 4L, and the rear axle locked. With keys the gas is either down or up, so he goes in jerks, and seldom in the very middle. Hardly ever may
 * that hang him up there.
 */
import { beforeAll, expect, it } from 'vitest';
import { DEEP, VEHICLES } from './ladder';
import { LONG_MS, report, SETUP_MS, TestSection } from './physicsRig';
import { driveTrail } from './trailsDrive';

let section: TestSection;
beforeAll(async () => { section = await TestSection.read(); }, SETUP_MS);

/** Drives the SUV through the holes `of` DEEP at each of these paces, m/s, and on each of these lines, metres beside the middle. Returns where it has stuck. */
async function hangs(of: number, paces: readonly number[], lines: readonly number[]): Promise<string[]> {
  const [from, to] = DEEP[of]!;
  const stuck: string[] = [];
  for (const pace of paces) for (const line of lines) {
    const r = await driveTrail(section, 'condor-ladder', VEHICLES.suv, { drive: '4L', lockers: true, soft: true, keys: true, patience: 8, from, to, pace, line });
    if (!r.arrived) stuck.push(`at ${r.end.toFixed(0)} m, ${line} m beside the middle at ${pace} m/s`);
  }
  report(`The holes from ${from} m on with keys: stuck ${stuck.length} times out of ${paces.length * lines.length}${stuck.length ? `: ${stuck.join('; ')}` : ''}`);
  return stuck;
}

it('the SUV gets through the first ones on nearly every line and at every pace', async () => {
  expect((await hangs(0, [1.2, 1.5, 1.9, 2.3], [-0.4, -0.2, 0, 0.2, 0.4])).length).toBeLessThan(2);
}, LONG_MS);

it('and through the others further up', async () => {
  expect([...(await hangs(1, [1.2, 2.1], [-0.4, 0.4])), ...(await hangs(2, [1.2, 2.1], [-0.4, 0.4]))]).toEqual([]);
}, LONG_MS);
