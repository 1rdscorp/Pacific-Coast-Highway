/** Auto-drive gets round the easy trail by itself, in 4H, as the game offers it there: both ways through both creeks, in either 4x4. On the other trails it says that it does not know them (src/game/byways.ts). */
import { expect, it } from 'vitest';
import { createOpen4x4 } from '../../src/vehicles/Open4x4';
import { createSuv } from '../../src/vehicles/Suv';
import type { Vehicle } from '../../src/vehicles/Vehicle';
import { driveByway } from './bywaysDrive';
import { LONG_MS, report } from './physicsRig';

const MAKERS = { suv: createSuv, 'open 4x4': createOpen4x4 };

it.concurrent.each([['suv', 1], ['open 4x4', 1], ['open 4x4', -1]] as const)('%s, %i', async (what, way) => {
  const r = await driveByway('fog-meadow', way, async (physics, ctx): Promise<Vehicle> => {
    const vehicle = await MAKERS[what](physics, ctx);
    vehicle.setUp?.('4H');
    return vehicle;
  });
  report(`${what} on fog-meadow ${way}: ${r.minutes.toFixed(1)} min at ${r.mean.toFixed(0)} mph, aside ${r.aside.toFixed(2)} m at ${r.asideAt.toFixed(0)}, jolt ${r.jolt.toFixed(2)} g at ${r.joltAt.toFixed(0)}, ${r.wheels} wheels, left ${r.left.toFixed(0)}`);
  expect(r.arrived).toBe(true);
  expect(r.left).toBeLessThan(22); // it stops 19 m before the end
  expect(r.aside, `at ${r.asideAt.toFixed(0)}`).toBeLessThan(1.1);
  expect(r.jolt, `at ${r.joltAt.toFixed(0)}: nobody spills his coffee, in the creeks neither`).toBeLessThan(0.9);
}, LONG_MS);
