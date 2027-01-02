/** The places of Condor Ladder that are there to hold whoever comes without lockers: deep holes that cross the axles, on grades of 30 to 44%. What the two 4x4s do there. */
import { createOpen4x4 } from '../../src/vehicles/Open4x4';
import { createSuv } from '../../src/vehicles/Suv';
import { report, type TestSection } from './physicsRig';
import { driveTrail, type Plan } from './trailsDrive';

export const VEHICLES = { suv: createSuv, open: createOpen4x4 };
export type Which = keyof typeof VEHICLES;
/** From a little before the first hole to a little behind the last one, metres along the trail: the deepest ones, and those on the two steepest climbs. */
export const DEEP = [[281, 318], [1104, 1134], [1149, 1182]] as const;
export const STEEP = [[780, 806], [1196, 1223]] as const;

/** Drives through some of them, each from a rolling start, and returns those where it has stuck, and what the driver was told there. */
export async function sticks(section: TestSection, vehicle: Which, plan: Plan, holes: readonly (readonly [from: number, to: number])[] = DEEP): Promise<{ stuck: number[]; said: string }> {
  const stuck: number[] = [];
  const said = new Set<string>();
  const ends: string[] = [];
  for (const [from, to] of holes) {
    const r = await driveTrail(section, 'condor-ladder', (physics, ctx) => VEHICLES[vehicle](physics, Object.assign(ctx, { say: (text: string) => said.add(text) })), { patience: 5, ...plan, from, to });
    if (!r.arrived) stuck.push(from);
    ends.push(r.arrived ? `${from} through${r.slow.length ? `, slow at ${r.slow.join(' and ')}` : ''}` : `${r.upset ? 'upset' : 'stuck'} at ${r.end.toFixed(0)}`);
  }
  report(`${vehicle} in ${plan.drive}${plan.lockers ? ' with lockers' : ''}${plan.soft ? ' and soft tires' : ''} at ${plan.pace} m/s${plan.way === -1 ? ' down' : ''}: ${ends.join('; ')}`);
  return { stuck, said: [...said].join(' ') };
}
