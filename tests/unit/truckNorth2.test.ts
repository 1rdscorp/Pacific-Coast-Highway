import { it, expect } from 'vitest';
import { LONG_MS } from './physicsRig';
import { expectGood, haul } from './truckRoute';

it('auto-drives the empty truck north, second half, and stops at the end of the road', async () => {
  const r = await haul('empty', -1, 12000, -Infinity);
  expectGood(r);
  expect(r.stopped).toBe(true);
}, LONG_MS);
