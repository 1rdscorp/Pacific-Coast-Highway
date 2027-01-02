/** Auto-drive takes a 4x4 out of 4L, or out of 4H, before it sets out along the highway: it shall not crawl there in low gears. */
import { expect, it } from 'vitest';
import { shiftFor } from '../../src/game/byways';
import { createOpen4x4 } from '../../src/vehicles/Open4x4';
import { createSuv } from '../../src/vehicles/Suv';
import { idle, LANE, LONG_MS, MPH, report, Rig, TestSection } from './physicsRig';

const MAKERS = { suv: createSuv, 'open 4x4': createOpen4x4 };

it.each([['suv', '4L', 2.4], ['open 4x4', '4L', 8], ['suv', '4H', 20]] as const)('it gets a rolling %s out of %s and is soon as fast as the others', async (what, drive, speed) => {
  const section = await TestSection.read();
  const { x, z } = section.road.at(9000);
  section.stream(x, z);
  const rig = await Rig.create(section, MAKERS[what]);
  rig.put(9000, LANE, 0, speed);
  const { car, autopilot } = rig;
  const input = idle();
  car.setUp!(drive);
  autopilot.begin(1);
  car.command('automatic');
  expect(shiftFor(car, null, input), 'at once, or only when it is slower').toBe(drive !== '4L');
  let slowest = Infinity;
  for (let k = 0; k < 20 * 60; k++) {
    rig.plan(1 / 60, input);
    shiftFor(car, null, input);
    rig.frame(1 / 60, input);
    slowest = Math.min(slowest, car.speed);
  }
  report(`${what} from ${drive}: ${(slowest / MPH).toFixed(1)} mph at the least, ${(car.speed / MPH).toFixed(0)} after 20 s`);
  expect(car.dash.offroad!.drive).toBe('2H');
  expect(car.speed / MPH).toBeGreaterThan(25);
  if (drive === '4H') expect(slowest, 'for that it does not slow down').toBeGreaterThan(17);
}, LONG_MS);
