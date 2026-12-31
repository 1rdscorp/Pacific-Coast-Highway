/** A car drives itself along each of the smaller roads, both ways: whoever takes the bends as they are gets to the end. */
import { expect, it } from 'vitest';
import { driveByway } from './bywaysDrive';
import { LONG_MS, report } from './physicsRig';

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
