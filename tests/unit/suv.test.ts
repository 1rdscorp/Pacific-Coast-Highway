/** The SUV: does it do on the road and off it what real ones do, and can somebody with a keyboard drive it? What both 4x4s can switch is tested in fourByFour.test.ts. */
import { expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { SUV } from '../../src/vehicles/Suv';
import { SUV_SHEETS } from '../../tools/car/fourByFours';
import { TestTrack } from '../../tools/car/TestTrack';
import { SUV_OFFROAD } from '../../tools/offroad/report';
import { drivesOnTheRoad, onTheSheet } from './fourByFourOnRoad';

onTheSheet('on the road', SUV_SHEETS);
onTheSheet('off the road', SUV_OFFROAD);
drivesOnTheRoad(SUV);

it('only its rear axle is a beam: there both wheels lean with it, in front they stay as upright as the body', async () => {
  const { wheels } = (await TestTrack.create({ kind: SUV })).car.chassis;
  expect(wheels.map((w) => !!w.spec.beam)).toEqual([false, false, true, true]);
  // its springs sit closer together than its wheels, so that it holds the body upright less than the front one does
  expect(wheels[2]!.bar).toBeLessThan(0);
  expect(wheels[0]!.bar).toBe(PHYSICS.suv.suspension.front.antiRollBar);
});
