/** The trails are as hard as their signs say: a 4x4 gets through the worst places of each with what its class asks for, and not with less. The driver is patient but not clever: trailsDrive.ts. */
import { beforeAll, describe, expect, it } from 'vitest';
import { VEHICLES, type Which } from './ladder';
import { LONG_MS, report, SETUP_MS, TestSection } from './physicsRig';
import { driveTrail, type Plan, type Ride } from './trailsDrive';

let section: TestSection;
beforeAll(async () => { section = await TestSection.read(); }, SETUP_MS);

async function ride(id: string, vehicle: Which, plan: Plan): Promise<Ride> {
  const r = await driveTrail(section, id, VEHICLES[vehicle], plan);
  report(`${id}, ${vehicle} in ${plan.drive}${plan.lockers ? ' with lockers' : ''}${plan.soft ? ' and soft tires' : ''}, from ${plan.from} m: ${r.arrived ? 'through' : 'stuck'} at ${r.end.toFixed(0)} m after ${r.seconds.toFixed(0)} s, `
    + `roll ${r.roll.toFixed(0)}, pitch ${r.pitch.toFixed(0)} degrees, ${r.hard.toFixed(0)} s of much gas${r.slow.length ? `, slow at ${r.slow.join(', ')}` : ''}`);
  return r;
}

describe('the easy trail', () => {
  it('needs no more than 4H, and both creeks can be driven through', async () => {
    for (const [from, to] of [[400, 520], [1880, 2030]] as const) {
      const r = await ride('fog-meadow', 'suv', { drive: '4H', pace: 4, from, to });
      expect(r.arrived).toBe(true);
      expect(r.slow).toEqual([]);
      expect(r.roll).toBeLessThan(12);
      expect(r.hard).toBeLessThan(3);
    }
  }, LONG_MS);
});

describe('the medium trail', () => {
  it('goes in 4L without lockers: through the river, up the canyon, and up the long climb', async () => {
    for (const [from, to] of [[455, 760], [1215, 1345]] as const) {
      const r = await ride('steelhead-crossing', 'suv', { drive: '4L', soft: true, pace: 1.8, from, to });
      expect(r.arrived).toBe(true);
      expect(r.roll).toBeLessThan(25);
    }
  }, LONG_MS);
});

describe('the difficult trail (its holes, and what happens there without lockers: ladder*.test.ts)', () => {
  it('can be done with lockers where it is steepest, over ledges before and behind a hairpin: in the open 4x4 with ease', async () => {
    for (const vehicle of ['open', 'suv'] as const) {
      const r = await ride('condor-ladder', vehicle, { drive: '4L', lockers: true, soft: true, from: 674, to: 742 });
      expect(r.arrived, vehicle).toBe(true);
      if (vehicle === 'open') expect(r.slow).toEqual([]);
    }
  }, LONG_MS);
});
