/** Where the highway is closed auto-drive stops before the barrier, with every vehicle, from either side, on a dry road and in the rain. */
import { beforeAll, expect, it } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { PHYSICS } from '../../src/config/physics';
import { createSedan } from '../../src/vehicles/Sedan';
import { createTruck } from '../../src/vehicles/Truck';
import { roadClosures } from '../../src/world/structures/RoadsideClosures';
import { idle, LANE, LONG_MS, MPH, report, Rig, SETUP_MS, TestSection } from './physicsRig';

let section: TestSection;
beforeAll(async () => { section = await TestSection.read(); }, SETUP_MS);

it.each([['car', -1], ['car', 1], ['empty', -1], ['empty', 1], ['full', -1], ['full', 1]] as const)('%s, way %i, does not touch the barrier', async (kind, way) => {
  const { road } = section;
  const { barrier } = roadClosures(road)[way > 0 ? 1 : 0]!;
  for (const weather of ['clear', 'rain'] as const) {
    const from = way > 0 ? road.length - 600 : 600;
    section.stream(road.at(from).x, road.at(from).z);
    const rig = await Rig.create(section, kind === 'car' ? createSedan : (physics, ctx) => createTruck(physics, ctx, kind), new Conditions(weather, 12));
    rig.put(from, LANE * way, way > 0 ? 0 : Math.PI, 40 * MPH);
    rig.autopilot.begin(way);
    const input = idle();
    let [stood, hardest, last] = [0, 0, rig.car.speed];
    for (let k = 0; k < 120 * 60 && stood < 3; k++) {
      if (k % 20 === 0) section.stream(rig.x, rig.z);
      rig.autodrive(1 / 60, input);
      stood = rig.car.speed < 0.05 ? stood + 1 / 60 : 0;
      hardest = Math.max(hardest, last - rig.car.speed);
      last = rig.car.speed;
    }
    const left = (barrier - rig.road.nearest(rig.x, rig.z).s) * way - rig.car.handling.nose - PHYSICS.scenery.closure.thickness / 2;
    report(`${kind}, way ${way}, ${weather}: ${left.toFixed(1)} m before the barrier, slowed down by ${hardest.toFixed(2)} m/s at once at most`);
    expect(stood).toBeGreaterThan(2);
    expect(left).toBeGreaterThan(0.8);
    expect(left).toBeLessThan(6);
    expect(hardest).toBeLessThan(0.3);
  }
}, LONG_MS);
