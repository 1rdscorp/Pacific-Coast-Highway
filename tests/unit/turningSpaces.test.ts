/** At the end of a road that goes no further a car can turn round in one go: at walking pace, without backing up and without a wheel beside the asphalt. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { Autopilot } from '../../src/vehicles/Autopilot';
import { createSedan } from '../../src/vehicles/Sedan';
import { createSupercar } from '../../src/vehicles/Supercar';
import type { Byway } from '../../src/map/Byway';
import { loadByways } from './helpers';
import { idle, LONG_MS, report, Rig, TestSection } from './physicsRig';

/** Half the distance between the wheels of an axle, and between the axles, with the tyres. */
const [WIDE, LONG] = [0.95, 1.6];
const PACE = 2.2;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Where it is widest. */
const middleOf = (b: Byway) => {
  const all = Array.from({ length: 28 }, (_, k) => b.length - k).filter((s) => b.edge(s, 1) + b.edge(s, -1) > 14);
  return (all[0]! + all.at(-1)!) / 2;
};

describe('the turning space', () => {
  it('is wide enough and nearly level at the end of each road that does not come back', async () => {
    for (const b of (await loadByways()).filter(({ returns }) => !returns)) {
      const middle = middleOf(b);
      const wide = (s: number) => b.edge(s, -1) + b.edge(s, 1);
      expect(wide(middle), b.id).toBeGreaterThan(16);
      for (const along of [-7, 7]) expect(wide(middle + along), `${b.id} ${along}`).toBeGreaterThan(12.5);
      for (const along of [-7, 0, 7]) expect(Math.abs(b.at(middle + along).grade), `${b.id} ${along}`).toBeLessThan(0.05);
    }
  });

  it.each([
    ['sedan', 'point-sur', createSedan], ['sedan', 'point-sur-summit', createSedan], ['sedan', 'palo-colorado', createSedan],
    ['supercar', 'point-sur', createSupercar], ['supercar', 'point-sur-summit', createSupercar], ['supercar', 'palo-colorado', createSupercar],
  ] as const)('lets the %s turn at the end of %s, and drive back', async (what, id, make) => {
    const section = await TestSection.read();
    const b = section.byways.find((q) => q.id === id)!;
    const middle = middleOf(b);
    const start = middle - 24;
    const p = b.at(start);
    section.stream(p.x, p.z);
    const rig = await Rig.create(section, make);
    rig.putAt(p.x, b.height(start, 0), p.z, p.heading, PACE, (m) => b.offset(start - m, 0));
    const input = idle();
    // over to the right side first, as everybody does who wants to turn left in a narrow place
    const aims = [b.offset(middle - 8.5, 0.5), b.offset(middle - 2.5, b.edge(middle - 2.5, 1) - 2.4)];
    const before = p.heading;
    const pilot = new Autopilot(b, { ...rig.car.handling, manner: { ...rig.car.handling.manner, ...PHYSICS.byways.autopilot } });
    let [turning, back, over, down, seconds, slowest] = [false, false, -Infinity, 4, 0, Infinity];
    for (; seconds < 90; seconds += 1 / 60) {
      if (back) pilot.drive(rig.x, rig.z, rig.heading, rig.car.speed, input);
      else {
        const aim = aims[0];
        if (aim) {
          const [dx, dz] = [aim.x - rig.x, aim.z - rig.z];
          const off = wrap(Math.atan2(dx, -dz) - rig.heading);
          if (Math.hypot(dx, dz) < 1.6 || Math.abs(off) > 1.4) aims.shift();
          input.steer = Math.max(-1, Math.min(1, off * 2.4));
        } else [turning, input.steer] = [true, -1];
        const faster = PACE - rig.car.speed;
        input.throttle = Math.max(0, Math.min(0.5, faster * 0.5));
        input.brake = Math.max(0, Math.min(0.5, -faster * 0.5));
        if (turning && Math.abs(wrap(rig.heading - before)) > 2.6) { back = true; pilot.begin(-1); }
      }
      rig.frame(1 / 60, input);
      if (seconds > 1) down = Math.min(down, rig.car.wheelsDown); // it has just been set down on a slope before
      if (seconds > 2) slowest = Math.min(slowest, rig.car.speed);
      const [forward, right] = [new THREE.Vector3(0, 0, LONG), new THREE.Vector3(WIDE, 0, 0)].map((v) => v.applyQuaternion(rig.car.object.quaternion)) as [THREE.Vector3, THREE.Vector3];
      for (const u of [-1, 1]) for (const v of [-1, 1]) {
        const at = b.locate(rig.x + forward.x * u + right.x * v, rig.z + forward.z * u + right.z * v, 40);
        over = Math.max(over, at ? Math.max(at.distance - b.edge(at.s, at.d), Math.abs(at.d) - b.edge(at.s, at.d)) : 99);
      }
      const at = b.locate(rig.x, rig.z, 40);
      if (back && at && at.s < start - 20) break;
    }
    report(`${what} at the end of ${id}: turned round in ${seconds.toFixed(0)} s, ${(-over).toFixed(2)} m to spare at the wheels, ${down} wheels, slowest ${slowest.toFixed(1)} m/s`);
    expect(back).toBe(true);
    expect(seconds).toBeLessThan(60);
    expect(slowest).toBeGreaterThan(0.5); // it has neither stopped nor backed up
    expect(over).toBeLessThan(0);
    expect(down).toBe(4);
  }, LONG_MS);
});
