/** A 4x4 put down in the middle of a trail, as after a fall when no better place is remembered: it stands as the ground does, also where that very spot is the side of a rut or the face of a ledge. */
import { Vector3 } from 'three';
import { beforeAll, expect, it } from 'vitest';
import { createOpen4x4 } from '../../src/vehicles/Open4x4';
import { createSuv } from '../../src/vehicles/Suv';
import { idle, LONG_MS, Rig, SETUP_MS, TestSection } from './physicsRig';

/** Steeper than this the spot tells nothing about the slope on which a whole vehicle stands: 39 degrees. */
const STEEP = 0.8;
/** Further apart than this, metres: one spot for every rut and ledge. */
const APART = 9;

let section: TestSection;
beforeAll(async () => { section = await TestSection.read(); }, SETUP_MS);

it.each([['steelhead-crossing', createSuv], ['condor-ladder', createSuv], ['condor-ladder', createOpen4x4]] as const)('on %s', async (id, make) => {
  const trail = section.byways.find((b) => b.id === id)!;
  const rig = await Rig.create(section, make);
  const { ground } = rig.ctx;
  let tried = 0;
  for (let s = 20, last = 0; s < trail.length - 20 && tried < 12; s += 0.5) {
    const p = trail.offset(s, 0);
    if (s - last < APART) continue;
    section.stream(p.x, p.z);
    if (ground.sample(p.x, p.z)!.ny > STEEP) continue;
    last = s;
    tried++;
    const { heading } = trail.at(s);
    rig.putAt(p.x, p.y, p.z, heading);
    // what the ground is like between its four wheels
    const [ahead, left] = [new Vector3(Math.sin(heading), 0, -Math.cos(heading)), new Vector3(-Math.cos(heading), 0, -Math.sin(heading))];
    const at = (z: number, x: number) => ground.height(p.x + ahead.x * z + left.x * x, p.z + ahead.z * z + left.z * x);
    const [fl, fr, rl, rr] = [at(1.4, 0.8), at(1.4, -0.8), at(-1.4, 0.8), at(-1.4, -0.8)];
    const flat = new Vector3(0, 1, 0).addScaledVector(ahead, -(fl + fr - rl - rr) / 5.6).addScaledVector(left, -(fl + rl - fr - rr) / 3.2);
    const up = new Vector3(0, 1, 0).applyQuaternion(rig.car.object.quaternion);
    expect(up.angleTo(flat) * 57.3, `at ${s} m`).toBeLessThan(12);
    const { x, z } = rig;
    rig.run(1, idle());
    expect(rig.car.upset, `at ${s} m`).toBe(false);
    expect(Math.hypot(rig.x - x, rig.z - z), `at ${s} m it stays there`).toBeLessThan(0.3);
  }
  expect(tried).toBeGreaterThan(1);
}, LONG_MS);
