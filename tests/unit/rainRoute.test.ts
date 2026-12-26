import { expect, it } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { LONG_MS, report } from './physicsRig';
import { describeRide, driveRoute, expectCalm } from './physicsRoute';

it('auto-drives the entire route in the rain, puddles and all, without leaving its lane and without help from stability control', async () => {
  const r = await driveRoute(1, { conditions: new Conditions('rain', 13) });
  report(describeRide('north to south in the rain', r));
  expectCalm(r);
  expect(r.stopped).toBe(true);
  expect(r.leftOver).toBeLessThan(30);
  expect(r.pull).toBeLessThan(0.28); // on a dry road up to 0.35
  expect(r.slowestMph).toBeGreaterThan(20);
  expect(r.minutes).toBeGreaterThan(20);
  expect(r.minutes).toBeLessThan(24);
  expect(r.splashes).toBeGreaterThan(20);
  expect(r.afloat).toBeGreaterThan(0.4);
  expect(r.wiped[2], 'below 50 mph the wipers go all the time, but not fast').toBeGreaterThan(0.9 * r.minutes * 60);
  expect(r.paces, 'and do not change their speed with every bend').toBeLessThan(12);
}, LONG_MS);
