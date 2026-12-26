import { expect, it } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { LONG_MS } from './physicsRig';
import { expectGood, haul } from './truckRoute';

it('auto-drives the empty truck south in the rain, first half: to Bixby Bridge', async () => {
  const r = await haul('empty', 1, 60, 12000, { conditions: new Conditions('rain', 13) });
  expectGood(r);
  expect(r.stopped).toBe(false);
  expect(r.splashes).toBeGreaterThan(5);
}, LONG_MS);
