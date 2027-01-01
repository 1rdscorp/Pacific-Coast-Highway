/** The open 4x4: does it do on the road and off it what real ones do, and can somebody with a keyboard drive it? What both 4x4s can switch is tested in fourByFour.test.ts. */
import { expect, it } from 'vitest';
import { OPEN_4X4 } from '../../src/vehicles/Open4x4';
import { OPEN_4X4_SHEETS } from '../../tools/car/fourByFours';
import { OPEN_4X4_OFFROAD } from '../../tools/offroad/report';
import { twist } from '../../tools/offroad/measure';
import { drivesOnTheRoad, onTheSheet } from './fourByFourOnRoad';

onTheSheet('on the road', OPEN_4X4_SHEETS);
onTheSheet('off the road', OPEN_4X4_OFFROAD);
drivesOnTheRoad(OPEN_4X4);

it('with two opposite wheels high up both axles tip over, more in front with the sway bar let go, and no wheel goes further up than there is room for it', async () => {
  const [open, connected] = [await twist(OPEN_4X4, [1, 0, 0, 1], { drive: '4L' }), await twist(OPEN_4X4, [1, 0, 0, 1], { drive: '2H' })];
  expect(open.front).toBeGreaterThan(connected.front + 3);
  expect(open.front).toBeLessThan(20);
  expect(open.up).toBeLessThan(0.18);
  expect(open.down).toBeGreaterThan(-0.25);
});
