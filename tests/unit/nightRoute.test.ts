import { expect, it } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { LONG_MS, report } from './physicsRig';
import { describeRide, driveRoute, expectCalm } from './physicsRoute';

/** Minutes into the drive, and what comes then. */
const WEATHER = [[4, 'rain'], [12, 'fog'], [17, 'rain'], [22, 'clear']] as const;

it('auto-drives the entire route back at night, while rain and fog come and go', async () => {
  const r = await driveRoute(-1, {
    conditions: new Conditions('clear', 22),
    each: (seconds, conditions) => { for (const [minute, name] of WEATHER) if (Math.round(seconds) === minute * 60) conditions.setWeather(name); },
  });
  report(describeRide('south to north at night, in clear weather, rain and fog', r));
  expectCalm(r);
  expect(r.stopped).toBe(true);
  expect(r.leftOver).toBeLessThan(30);
  expect(r.meanMph).toBeGreaterThan(32);
  expect(r.meanMph).toBeLessThan(42); // 46 by day; in rain and fog low beams are good for 34, and most of this ride is in rain and fog, where they stay low
  expect(r.splashes).toBeGreaterThan(20);
}, LONG_MS);
