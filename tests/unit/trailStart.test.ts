/** The beginning of a run with the real vehicles: whoever only gives gas, from where the game has put him, drives between the two signs of START, touches neither, and has the clock. */
import { beforeAll, expect, it } from 'vitest';
import { Whereabouts } from '../../src/game/Whereabouts';
import { MapSection } from '../../src/map/MapSection';
import { TrailRun } from '../../src/modes/TrailRun';
import type { Moment } from '../../src/modes/types';
import { outlinesOf } from '../../src/modes/outline';
import { createOpen4x4 } from '../../src/vehicles/Open4x4';
import { createSuv } from '../../src/vehicles/Suv';
import { signPlaces } from '../../src/world/trails/trailPlaces';
import { COURSE } from './helpers';
import { idle, report, Rig, SETUP_MS, TestSection } from './physicsRig';

let section: TestSection;
beforeAll(async () => { section = await TestSection.read(); }, SETUP_MS);

it.each(COURSE.trails!.flatMap((spec) => [['SUV', createSuv, spec] as const, ['open 4x4', createOpen4x4, spec] as const]))('straight ahead in the %s', async (name, make, spec) => {
  const trail = section.byways.find((b) => b.id === spec.id)!;
  const run = new TrailRun(spec, trail, 'suv', null);
  const { s, d, toward } = run.start;
  const [p, to] = [trail.offset(s, d!), trail.at(toward!)];
  section.stream(p.x, p.z);
  const rig = await Rig.create(section, make);
  rig.putAt(p.x, rig.ctx.ground.height(p.x, p.z) + 0.1, p.z, Math.atan2(to.x - p.x, p.z - to.z));
  rig.car.setUp?.('4H');
  rig.run(1, idle());
  expect([rig.car.wheelsDown, rig.car.upset], 'it stands well there').toEqual([4, false]);
  const signs = signPlaces({ ...section, course: COURSE } as never).filter((sign) => sign.trail === trail && (sign.kind === 'start' || sign.kind === 'board'));
  expect(signs.length).toBe(3);
  const where = new Whereabouts({ origin: rig.origin, section: { road: section.road, byways: section.byways, roadAt: MapSection.prototype.roadAt }, vehicle: rig.car } as never);
  const input = { ...idle(), throttle: 1 };
  let closest = Infinity, seconds = 0;
  for (; where.on(trail).s < spec.from + 4 && seconds < 8; seconds += 1 / 60) {
    rig.frame(1 / 60, input);
    const outlines = outlinesOf(rig.car.bodies, rig.origin);
    for (const sign of signs) for (const spots of outlines) spots.forEach((a, k) => {
      const b = spots[(k + 1) % spots.length]!; // from the post to this side of the vehicle
      const along = Math.min(1, Math.max(0, ((sign.x - a.x) * (b.x - a.x) + (sign.z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2)));
      closest = Math.min(closest, Math.hypot(a.x + (b.x - a.x) * along - sign.x, a.z + (b.z - a.z) * along - sign.z));
    });
    const on = where.on(trail);
    run.update({ dt: 1 / 60, s: on.s, d: on.d, direction: on.direction, speed: rig.car.speed, vehicle: rig.car, outlines: [], facing: { x: 0, z: 1 }, limitMph: 10, crashes: null, cones: 0, signs: 0 } satisfies Moment);
  }
  expect(run.live.trail.runs, `after ${seconds.toFixed(1)} s`).toBe(true);
  expect(run.news).toEqual(['Go!']);
  report(`${trail.name}, ${name}: past START after ${seconds.toFixed(1)} s, ${(100 * closest).toFixed(0)} cm from the nearest sign`);
  expect(closest).toBeGreaterThan(0.4);
});
