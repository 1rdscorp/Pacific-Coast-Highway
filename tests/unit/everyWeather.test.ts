/**
 * Auto-drive over the whole route in every weather, by day and by night, in both directions, with the car, the empty truck and the full one. That takes the
 * better part of an hour, so it only runs when it is asked for:
 *
 *   npm run test:weather
 *   npm run test:weather -- -t "car, rain"     only the rides with these words in their names
 *
 * `npm test` drives the most difficult ones: rainRoute, nightRoute, truckRain1, truckRain2, and weatherDrive for what happens when the weather changes.
 */
import { describe, expect, it } from 'vitest';
import type { WeatherName } from '../../src/config/conditions';
import { Conditions } from '../../src/conditions/Conditions';
import type { LoadName } from '../../src/vehicles/truckSpec';
import { LONG_MS, report } from './physicsRig';
import { describeRide, driveRoute, expectCalm } from './physicsRoute';
import { expectGood, haul } from './truckRoute';

/** Clear days are what the other tests of the route are for. */
const SKIES: [WeatherName, string, number][] = [['rain', 'day', 13], ['rain', 'night', 23], ['fog', 'day', 13], ['fog', 'night', 23], ['clear', 'night', 23]];
/** Road stations at which the truck begins and ends: it needs room. */
const ENDS: Record<1 | -1, [from: number, to: number]> = { [1]: [60, 23588], [-1]: [23540, 0] };

describe.skipIf(import.meta.env.MODE !== 'weather')('auto-drive over the whole route', () => {
  for (const [weather, light, clock] of SKIES) {
    for (const way of [1, -1] as const) {
      const heading = way > 0 ? 'south' : 'north';
      for (const what of ['car', 'empty truck', 'full truck']) {
        const name = `${what}, ${weather}, ${light}, ${heading}`;
        it(name, async () => {
          const conditions = new Conditions(weather, clock);
          conditions.pace = 0;
          if (what === 'car') {
            const r = await driveRoute(way, { conditions });
            report(describeRide(name, r));
            expectCalm(r);
            expect(r.stopped).toBe(true);
            expect(r.leftOver).toBeLessThan(30);
          } else {
            const r = await haul(what.split(' ')[0] as LoadName, way, ...ENDS[way], { conditions });
            report(name);
            expectGood(r);
            expect(r.stopped).toBe(true);
          }
        }, 3 * LONG_MS);
      }
    }
  }
});
