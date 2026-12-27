/** The player's truck meets somebody long in a tight bend, where the two need all of the road and some gravel: the real truck on the real road with auto-drive. */
import { describe, expect, it } from 'vitest';
import { freeDrive } from './freeDrive';
import { between, boxOf, type Box } from './onTheGround';
import { LONG_MS, type Rig } from './physicsRig';

/** Where the bodies of the player are, seen from above. */
const mine = ({ car, origin }: Rig): Box[] => car.bodies.map(({ object, middle, length, width }) => {
  const at = middle.clone().applyQuaternion(object.quaternion).add(object.position);
  const ahead = middle.clone().set(0, 0, 1).applyQuaternion(object.quaternion).setY(0).normalize();
  return { x: origin.toMapX(at.x), z: origin.toMapZ(at.z), ux: ahead.x, uz: ahead.z, a: length / 2, b: width / 2 };
});

/** The player comes to a bend at `s` and somebody comes the other way who starts `off` metres further back than he does. How close they get, metres. */
async function meet(model: 'semi' | 'bus', weather: 'clear' | 'rain', s: number, way: 1 | -1, off: number) {
  let near = Infinity;
  const r = await freeDrive({
    vehicle: 'full', way, from: s - way * 190, to: s + way * 150, level: 'none', weather, seed: 9, watch: (traffic, rig, seconds) => {
      if (!seconds) traffic.place(model, s + way * (180 + off), -way as 1 | -1);
      for (const v of traffic.vehicles) for (const box of mine(rig)) near = Math.min(near, between(box, boxOf(v)));
    },
  });
  return { ...r, near };
}

describe('the player\'s truck and somebody long pass each other with room to spare', () => {
  // the bends have a radius of 81 m and 53 m. Both touched in most of these places before, whoever drove the other one
  it.each([
    ['semi', 'rain', 20286, 1, 150], ['semi', 'rain', 20286, 1, 180], ['semi', 'rain', 20286, 1, 210], ['semi', 'rain', 20286, 1, 240],
    ['bus', 'clear', 15118, 1, 140], ['bus', 'clear', 15118, 1, 180], ['bus', 'clear', 15118, 1, 220],
  ] as const)('a %s, %s, at %i m, way %i, from %i m further back', async (model, weather, s, way, off) => {
    const r = await meet(model, weather, s, way, off);
    expect(r.blows).toEqual([]);
    expect(r.wrecks).toEqual([]);
    expect(r.near).toBeGreaterThan(0.3);
    expect(r.near).toBeLessThan(2.5); // they have met
  }, LONG_MS);
});
