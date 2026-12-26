import { expect, it } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { LONG_MS } from './physicsRig';
import { expectGood, haul } from './truckRoute';

it('auto-drives the empty truck south in the rain, second half: over Hurricane Point and down again to the end of the map', async () => {
  const r = await haul('empty', 1, 12000, 23588, { conditions: new Conditions('rain', 13) });
  expectGood(r);
  expect(r.stopped).toBe(true);
  expect(r.splashes).toBeGreaterThan(5);
}, LONG_MS);
