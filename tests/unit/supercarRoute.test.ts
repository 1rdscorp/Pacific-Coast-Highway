/** Auto-drive takes the supercar over the entire route, both ways, as it does the sedan. */
import { expect, it } from 'vitest';
import { CANCELS } from '../../src/config/signals';
import { SUPERCAR } from '../../src/vehicles/Supercar';
import { LONG_MS, report } from './physicsRig';
import { describeRide, driveRoute } from './physicsRoute';

it.concurrent.each([['north to south', 1], ['south to north', -1]] as const)('auto-drives the supercar from %s without leaving its lane or the ground', async (name, way) => {
  const r = await driveRoute(way, { kind: SUPERCAR });
  report(describeRide(`supercar, ${name}`, r));
  expect(r.stopped).toBe(true);
  expect(r.leftOver).toBeLessThan(30);
  expect(r.lateral).toBeLessThan(0.35);
  expect(r.room).toBeGreaterThan(0.6);
  expect(r.height).toBeLessThan(0.1);
  expect(r.jolt).toBeLessThan(0.3);
  expect(r.fewestWheels).toBe(4);
  expect(r.enabled).toBe(true);
  expect(r.pull).toBeLessThan(0.35);
  expect(r.over).toBeLessThan(1);
  expect(r.slowestMph).toBeGreaterThan(20);
  expect(r.turned, 'no bend switches a turn signal off').toBeLessThan(CANCELS.car.arms);
  expect(r.minutes).toBeGreaterThan(15);
  expect(r.minutes).toBeLessThan(22);
}, LONG_MS);
