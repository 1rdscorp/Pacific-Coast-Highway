/** The truck standing on the real road, and stopping on its hills. */
import * as THREE from 'three';
import { beforeAll, expect, it } from 'vitest';
import { Truck } from '../../src/vehicles/Truck';
import { idle, LANE, LONG_MS, MPH, report, Rig, SETUP_MS, TestSection } from './physicsRig';

let rig: Rig;
let truck: Truck;
beforeAll(async () => {
  rig = await Rig.create((await TestSection.read()).loadAll(), (physics, ctx) => new Truck(physics, ctx, 'full', { tractor: new THREE.Group(), trailer: new THREE.Group() }));
  truck = rig.car as Truck;
}, SETUP_MS);

/** The place where `steepness` is greatest. */
function most(steepness: (s: number) => number): number {
  let best = 100;
  for (let s = 100; s < rig.road.length - 100; s += 2) if (steepness(s) > steepness(best)) best = s;
  return best;
}

const where = () => truck.bodies.map(({ rigid }) => {
  const at = rigid.translation();
  return new THREE.Vector3(rig.physics.toMapX(at.x), at.y, rig.physics.toMapZ(at.z));
});

it('stays put for a minute, full, in the steepest and most banked places, facing either way', () => {
  const { road } = rig;
  const places = [most((s) => Math.abs(road.at(s).grade)), most((s) => Math.hypot(road.at(s).grade, road.value('slope_r', s))), most((s) => Math.abs(road.at(s).curvature))];
  let worst = 0;
  for (const s of places) {
    for (const way of [1, -1] as const) {
      rig.put(s, LANE * way, way > 0 ? 0 : Math.PI);
      const from = where();
      rig.run(60, idle(), 1 / 30);
      where().forEach((at, i) => { worst = Math.max(worst, at.distanceTo(from[i]!)); });
      expect(worst, `s ${s} facing ${way > 0 ? 'south' : 'north'}`).toBeLessThan(0.06);
      expect(truck.upset).toBe(false);
      expect(truck.wheelsDown, `s ${s}: wheels on the road`).toBe(10);
    }
  }
  report(`parked for 60 s at s ${places.join(', ')}: nothing moved by more than ${(worst * 1000).toFixed(0)} mm`);
}, LONG_MS);

it('stops on the steepest downhill with the S key, stands there without a key, and pulls away uphill again', () => {
  const steep = most((s) => -rig.road.at(s).grade);
  rig.put(steep - 40, LANE, 0, 20 * MPH);
  rig.run(0.5, idle());
  const input = idle();
  input.brake = 1;
  let seconds = 0;
  for (; seconds < 15 && truck.speed > 0.1; seconds += 1 / 60) rig.frame(1 / 60, input);
  rig.run(1.5, input);
  const from = where()[0]!;
  rig.run(20, idle());
  expect(where()[0]!.distanceTo(from)).toBeLessThan(0.03);
  expect(truck.dash.selector).toBe('D');

  const up = most((s) => rig.road.at(s).grade);
  rig.put(up - 20, LANE);
  rig.run(2, idle());
  const s0 = rig.road.locate(rig.x, rig.z, 100)!.s;
  let back = 0;
  input.brake = 0;
  input.throttle = 1;
  for (let t = 0; t < 12; t += 1 / 60) {
    rig.frame(1 / 60, input);
    back = Math.max(back, s0 - rig.road.locate(rig.x, rig.z, 100)!.s);
  }
  report(`stopped from 20 mph on ${(rig.road.at(steep).grade * 100).toFixed(1)}% in ${seconds.toFixed(1)} s; pulled away on ${(rig.road.at(up).grade * 100).toFixed(1)}%: rolled back ${(back * 100).toFixed(0)} cm, ${(truck.speed / MPH).toFixed(0)} mph after 12 s`);
  expect(back).toBeLessThan(0.3);
  expect(truck.speed / MPH).toBeGreaterThan(5);
}, LONG_MS);
