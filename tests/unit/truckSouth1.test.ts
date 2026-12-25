import { it, expect } from 'vitest';
import { LONG_MS } from './physicsRig';
import { expectGood, haul } from './truckRoute';

it('auto-drives the full truck south, first half: along the coast and over the bridges', async () => {
  const r = await haul('full', 1, 45, 12000);
  expectGood(r);
  expect(r.stopped).toBe(false);
}, LONG_MS);
