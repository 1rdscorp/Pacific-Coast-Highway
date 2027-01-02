// Somebody at the wheel of a 4x4, for every view but the one from the seat: belted in, with both hands on the steering wheel and both feet by the pedals. Modelled by ../traffic/traveler.mjs.
import { THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { joint, limb, onWheel } from '../traffic/people.mjs';
import { traveler } from '../traffic/traveler.mjs';
import { evenly, lerp } from './curves.mjs';
import { block, placed } from './forms.mjs';

/** The belt: from its loop over the left shoulder across the chest to the buckle, and over the lap. It lies on the shirt, wherever that is. Places are metres from the hips. */
function belt(shirt, hips, loop, webbing) {
  const mesh = new THREE.Mesh(shirt, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const ray = new THREE.Raycaster();
  const from = (u, up, ahead) => [hips[0] + u, hips[1] + up, hips[2] + ahead];
  const on = (u, up) => {
    const [x, y, z] = from(u, up, 0);
    ray.set(new THREE.Vector3(x, y, z + 1), new THREE.Vector3(0, 0, -1));
    return [x, y, (ray.intersectObject(mesh).find(({ point }) => point.z < z + 0.195)?.point.z ?? z + 0.015) + 0.006]; // not on the arms, which reach ahead of the chest
  };
  const chest = evenly(0, 1, 7).map((t) => on(lerp(0.115, -0.145, t), lerp(0.522, 0.117, t)));
  const buckle = from(-0.215, 0.067, -0.115);
  const across = [loop, from(0.200, 0.584, -0.255), [hips[0] + 0.140, hips[1] + 0.584, chest[0][2] - 0.085], ...chest, buckle];
  const lap = evenly(0, 1, 6).map((t) => on(lerp(0.185, -0.170, t), 0.117 - 0.01 * Math.sin(Math.PI * t)));
  return [...webbing(across, across.map((_, k) => (k < 3 ? [1, 0, 0.15] : [0.85, 0.52, 0])), 0.0015),
    ...webbing([from(0.240, 0.022, -0.155), ...lap, buckle], [0, ...lap, 0].map(() => [0, 1, 0.1]), 0.0015)];
}

/**
 * Gives { person, legs, belt }: lists of shapes in their colours, `belt` without one. `hips` is where they rest on the cushion, `feet` are the heels on the floor, left and right, `wheel` the steering
 * wheel, `loop` where the belt comes from behind the left shoulder, and `webbing` what draws a belt along points.
 */
export function driver({ hips, feet, wheel, loop, webbing, wears, shoes }) {
  const joints = [1, -1].map((s) => [hips[0] + s * 0.092, hips[1] + 0.05, hips[2] + 0.05]);
  const knees = joints.map((hip, k) => joint(hip, [feet[k][0], feet[k][1] + 0.03, feet[k][2] - 0.03], 0.43, 0.42, [k ? -0.1 : 0.25, 1, 0.4]));
  const person = traveler({ seat: hips, reach: onWheel(wheel.at, wheel.radius, wheel.tilt), knees, ...wears });
  const shirt = [person[0][0]].flat().reduce((a, b) => (a.attributes.position.count > b.attributes.position.count ? a : b));
  const shins = knees.map((knee, k) => limb(knee, [feet[k][0], feet[k][1] + 0.02, feet[k][2] - 0.03], 0.060, 0.044, 7));
  const soles = feet.flatMap(([x, y, z]) => placed(block(0.090, 0.075, 0.270, 0.028, { steps: 1 }), [x, y - 0.010, z + 0.050], [-0.42, 0, 0]));
  return { person, legs: [...paint(wears.trousers, shins), ...paint(shoes, soles)], belt: belt(shirt, hips, loop, webbing) };
}
