/** Back on the trail, with the real vehicles on the real trails: wherever somebody is put back, he stands there as he has stood before, on his wheels, between the rocks and not in them, and can drive on. */
import { Quaternion } from 'three';
import { beforeAll, expect, it } from 'vitest';
import type { Pose } from '../../src/game/LastGood';
import { Trailside } from '../../src/game/Trailside';
import { Whereabouts } from '../../src/game/Whereabouts';
import { MapSection } from '../../src/map/MapSection';
import { createOpen4x4 } from '../../src/vehicles/Open4x4';
import { createSuv } from '../../src/vehicles/Suv';
import { idle, LONG_MS, report, Rig, SETUP_MS, TestSection } from './physicsRig';
import { driveTrail } from './trailsDrive';

let section: TestSection;
beforeAll(async () => { section = await TestSection.read(); }, SETUP_MS);

it.each([
  ['the easy trail through its first creek', 'fog-meadow', createSuv, { from: 440, to: 520, pace: 4, drive: '4H' }],
  ['the medium trail through the river', 'steelhead-crossing', createSuv, { from: 455, to: 530, drive: '4L', soft: true }],
  ['the medium trail up the canyon', 'steelhead-crossing', createOpen4x4, { from: 640, to: 700, drive: '4L', soft: true }],
  ['the first ledges of the difficult trail', 'condor-ladder', createOpen4x4, { from: 340, to: 385, drive: '4L', lockers: true, soft: true }],
  ['the ravine of the difficult trail', 'condor-ladder', createSuv, { from: 674, to: 715, drive: '4L', lockers: true, soft: true }],
] as const)('on %s', async (what, id, make, plan) => {
  const side = new Trailside();
  const trail = section.byways.find((b) => b.id === id)!;
  const places: { at: number; pose?: Pose }[] = [];
  let rig!: Rig;
  let asked = plan.from + 10;
  await driveTrail(section, id, make, { ...plan, look: ({ s, d, throttle, rig: r }) => { // six times a second
    rig = r;
    side.look(1 / 6, r.car, r.origin, { byway: trail, s, way: 1, onRoad: Math.abs(d) < trail.edge(s, d) }, throttle, false);
    if (s < asked) return;
    asked = s + 13; // so far that it counts as another place
    const { pose } = side.back()!;
    places.push({ at: s, ...(pose ? { pose: { ...pose, turn: new Quaternion().copy(pose.turn) } } : {}) });
    side.again();
  } });
  expect(places.length).toBeGreaterThan(1);
  const input = idle();
  const moved: string[] = [];
  for (const { at, pose } of places) {
    expect(pose, `at ${at.toFixed(0)}`).toBeDefined();
    const { x, y, z, turn, s } = pose!;
    expect(at - s, 'before the place that has stopped him').toBeGreaterThan(5.9);
    section.stream(x, z);
    rig.origin.focus(x, z);
    rig.car.place(x, y, z, 0, 0, undefined, turn);
    expect(rig.car.dash.offroad!.drive, 'what he has switched stays').toBe(plan.drive);
    const deepest = Math.max(...rig.car.tyres.map((t) => t.water ?? 0));
    rig.run(4, input);
    const off = Math.hypot(rig.x - x, rig.z - z);
    moved.push(`${s.toFixed(0)}: ${(100 * off).toFixed(0)} cm`);
    expect(off, `put back at ${s.toFixed(1)}`).toBeLessThan(0.25);
    expect(rig.car.upset).toBe(false);
    expect(rig.car.wheelsDown, `put back at ${s.toFixed(1)}`).toBeGreaterThan(2);
    expect(rig.car.object.quaternion.angleTo(turn) * 57.3, `put back at ${s.toFixed(1)}`).toBeLessThan(4);
    expect(deepest, 'not in the water').toBeLessThan(60);
  }
  report(`back on ${what}: ${moved.join(', ')}`);
  // and from the last of them he can go on
  const { pose } = places.at(-1)!;
  const from = trail.nearest(pose!.x, pose!.z).s;
  let gas = 0;
  for (let k = 0; k < 60 * 25; k++) {
    const { s } = trail.nearest(rig.x, rig.z);
    const ahead = trail.offset(s + 3.6, 0);
    const off = Math.atan2(ahead.x - rig.x, -(ahead.z - rig.z)) - rig.heading;
    input.steer = Math.max(-1, Math.min(1, rig.car.handling.steerFor((2 * Math.sin(off)) / 3.6, 0)));
    const slower = 1.3 - rig.car.speed; // more gas as long as nothing moves, like the driver before him
    gas = Math.max(0, Math.min(1, gas + (slower * 0.5) / 60));
    input.throttle = Math.max(0, Math.min(1, gas + 0.12 * slower));
    rig.frame(1 / 60, input);
  }
  expect(trail.nearest(rig.x, rig.z).s - from, 'he drives on').toBeGreaterThan(3);
}, LONG_MS);

/** At so many metres, and at so many m/s, he turns the wheel to one side and keeps his foot down. Where the vehicle comes to rest may be far below, and close to another bend of the trail. */
it.each([
  ['condor-ladder', createOpen4x4, 435, -1, 7],
  ['condor-ladder', createSuv, 85, 1, 7],
  ['steelhead-crossing', createSuv, 1510, -1, 7],
  ['fog-meadow', createOpen4x4, 1370, 1, 11],
] as const)('off the side of %s', async (id, make, turns, side, pace) => {
  const trail = section.byways.find((b) => b.id === id)!;
  const begin = trail.offset(turns - 22, 0);
  section.stream(begin.x, begin.z);
  const rig = await Rig.create(section, make);
  rig.car.setUp?.('4H');
  rig.putAt(begin.x, rig.ctx.ground.height(begin.x, begin.z) + 0.2, begin.z, trail.at(turns - 22).heading, pace);
  const where = new Whereabouts({ origin: rig.origin, section: { road: section.road, byways: section.byways, roadAt: MapSection.prototype.roadAt }, vehicle: rig.car } as never);
  const mind = new Trailside();
  mind.begin(trail, turns - 22);
  const input = idle();
  let [since, left] = [0, NaN];
  for (let k = 0; since < 20; k++) {
    const { s, d, distance } = trail.nearest(rig.x, rig.z);
    if (since || s >= turns) {
      since += 1 / 60;
      Object.assign(input, { steer: since < 1 ? 0.6 * side : 0, throttle: since < 2.5 ? 0.6 : 0, brake: since < 5 ? 0 : 0.5 });
    } else {
      const ahead = trail.offset(s + 5, 0);
      input.steer = Math.max(-1, Math.min(1, rig.car.handling.steerFor((2 * Math.sin(Math.atan2(ahead.x - rig.x, -(ahead.z - rig.z)) - rig.heading)) / 5, 0)));
      input.throttle = rig.car.speed < pace ? 0.7 : 0.1;
    }
    rig.frame(1 / 60, input);
    if (k % 30 === 0) section.stream(rig.x, rig.z);
    if (k % 6 === 0) mind.look(0.1, rig.car, rig.origin, where.here, input.throttle, false, trail);
    if (Number.isNaN(left) && distance > trail.edge(s, d) + 0.5) left = s;
  }
  const rests = trail.nearest(rig.x, rig.z);
  const { s, way, pose } = mind.back()!;
  expect(way, 'however it has turned on its way down').toBe(1);
  report(`${id}: left at ${left.toFixed(0)} m, came to rest ${rests.distance.toFixed(0)} m beside ${rests.s.toFixed(0)} m, and is back at ${s.toFixed(0)} m`);
  expect(rests.distance, 'he has got far away').toBeGreaterThan(20);
  expect(left - s, 'before the place where he has left the trail').toBeGreaterThan(2);
  expect(left - s).toBeLessThan(20);
  section.stream(pose!.x, pose!.z);
  rig.origin.focus(pose!.x, pose!.z);
  for (let k = 0; k < 2000; k++) {
    const solid = rig.colliders.update(pose!.x, pose!.z);
    rig.physics.step();
    rig.car.place(pose!.x, pose!.y, pose!.z, 0, 0, undefined, pose!.turn);
    if (solid) break;
  }
  rig.run(3, idle());
  expect([rig.car.upset, rig.car.wheelsDown > 2]).toEqual([false, true]);
  expect(Math.hypot(rig.x - pose!.x, rig.z - pose!.z)).toBeLessThan(0.25);
  let last = s;
  for (let k = 0; k < 8; k++) { // and nothing is remembered any more in the end
    mind.again();
    const further = mind.back()!;
    expect(further.way).toBe(1);
    expect(further.s).toBeLessThan(last - 2);
    last = further.s;
  }
}, LONG_MS);
