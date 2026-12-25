import { it, expect } from 'vitest';
import { LONG_MS } from './physicsRig';
import { expectGood, haul } from './truckRoute';

it('auto-drives the empty truck north, first half: over Hurricane Point', async () => {
  const r = await haul('empty', -1, 23540, 12000);
  expectGood(r);
  expect(r.stopped).toBe(false);
}, LONG_MS);
