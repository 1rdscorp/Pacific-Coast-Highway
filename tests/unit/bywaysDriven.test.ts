/** A car drives itself along each of the smaller roads, both ways: whoever takes the bends as they are gets to the end. */
import { expect, it } from 'vitest';
import { driveByway } from './bywaysDrive';
import { LONG_MS, report } from './physicsRig';
import { createSupercar } from '../../src/vehicles/Supercar';
import { VEHICLES } from '../../src/vehicles/catalog';

it.concurrent.each([
  ['point-sur', 1], ['point-sur', -1], ['point-sur-summit', 1], ['point-sur-summit', -1], ['palo-colorado', 1], ['palo-colorado', -1], ['old-coast-road', 1], ['old-coast-road', -1],
] as const)('along %s, %i', async (id, way) => {
  const r = await driveByway(id, way);
  report(`${id} ${way}: ${r.minutes.toFixed(1)} min at ${r.mean.toFixed(0)} mph, aside ${r.aside.toFixed(2)} m at ${r.asideAt.toFixed(0)}, height ${(100 * r.height).toFixed(0)} cm at ${r.heightAt.toFixed(0)}, jolt ${r.jolt.toFixed(2)} g at ${r.joltAt.toFixed(0)}, ${r.wheels} wheels`);
  expect(r.arrived).toBe(true);
  expect(r.left).toBeLessThan(12);
  expect(r.aside, `at ${r.asideAt.toFixed(0)}`).toBeLessThan(0.9);
  expect(r.height, `at ${r.heightAt.toFixed(0)}`).toBeLessThan(0.16);
  expect(r.over).toBeLessThan(2);
}, LONG_MS);

const empty = VEHICLES.find(({ id }) => id === 'truck-empty')!.create;
it.concurrent.each([
  ['supercar', 'point-sur', createSupercar, {}, 0.9], ['supercar', 'old-coast-road', createSupercar, { to: 4000 }, 0.9],
  ['empty truck', 'point-sur', empty, { from: 60 }, 1.8], ['empty truck', 'palo-colorado', empty, { from: 60, to: 2500 }, 1.8],
] as const)('the %s gets along %s as well', async (what, id, make, stretch, wide) => {
  const r = await driveByway(id, 1, make, stretch);
  report(`${what} on ${id}: ${r.minutes.toFixed(1)} min at ${r.mean.toFixed(0)} mph, aside ${r.aside.toFixed(2)} m at ${r.asideAt.toFixed(0)}, jolt ${r.jolt.toFixed(2)} g`);
  expect(r.arrived).toBe(true);
  expect(r.left).toBeLessThan(12);
  expect(r.aside, `at ${r.asideAt.toFixed(0)}`).toBeLessThan(wide);
  expect(r.jolt, `at ${r.joltAt.toFixed(0)}`).toBeLessThan(0.4);
}, LONG_MS);
