import { it, expect } from 'vitest';
import { LONG_MS } from './physicsRig';
import { expectGood, haul } from './truckRoute';

it('auto-drives the full truck south, second half: over Hurricane Point, and stops at the end of the road', async () => {
  const r = await haul('full', 1, 12000, Infinity);
  expectGood(r);
  expect(r.stopped).toBe(true);
}, LONG_MS);
