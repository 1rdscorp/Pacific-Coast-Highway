// Somebody at the wheel, for every view but the one from the seat: an open car without anybody in it looks abandoned. Belted in, with both hands on the steering wheel.
import { THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { evenly, lerp } from '../shared/curves.mjs';
import { block, placed } from '../shared/forms.mjs';
import { joint, limb, onWheel } from '../traffic/people.mjs';
import { traveler } from '../traffic/traveler.mjs';
import { LOOP, webbing } from './cabin/belts.mjs';
import { EYE, HEX, SEAT, WHEEL } from './cabin/plan.mjs';
import { fitted } from './plan.mjs';

const WEARS = { shirt: 0x7f95a8, trousers: 0x86765a, skin: 0xa47c68, hair: 0x2b211a, sleeve: 0.15, turn: 0.06, nod: 0.04, lean: 0.24 };
const SHOES = 0x3a2e25;
/** Where the hips rest on the cushion, and the heels on the floor below the pedals. */
const HIPS = [SEAT.x, EYE[1] - 0.722, SEAT.z + 0.005];
const FEET = [[0.545, 0.585, 0.560], [0.300, 0.590, 0.560]];

/** The belt: from its loop over the left shoulder across the chest to the buckle, and over the lap. It lies on the shirt, wherever that is. */
function belt(body) {
  const mesh = new THREE.Mesh(body, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const ray = new THREE.Raycaster();
  const on = (x, y) => {
    ray.set(new THREE.Vector3(x, y, 1), new THREE.Vector3(0, 0, -1));
    return [x, y, (ray.intersectObject(mesh).find(({ point }) => point.z < 0.12)?.point.z ?? -0.06) + 0.006]; // not on the arms, which reach ahead of the chest
  };
  const chest = evenly(0, 1, 7).map((t) => on(lerp(0.475, 0.215, t), lerp(1.330, 0.925, t)));
  const over = [LOOP, [0.560, 1.392, -0.330], [0.500, 1.392, chest[0][2] - 0.085]];
  const across = [...over, ...chest, [0.145, 0.875, -0.190]];
  const lap = evenly(0, 1, 6).map((t) => on(lerp(0.545, 0.190, t), 0.925 - 0.01 * Math.sin(Math.PI * t)));
  return [...webbing(across, across.map((_, k) => (k < 3 ? [1, 0, 0.15] : [0.85, 0.52, 0])), 0.0015),
    ...webbing([[0.600, 0.830, -0.230], ...lap, [0.145, 0.875, -0.190]], [0, ...lap, 0].map(() => [0, 1, 0.1]), 0.0015)];
}

/** Geometries for the material that everything outside shares. */
export function driver() {
  const hands = onWheel(WHEEL.at, WHEEL.radius, WHEEL.tilt);
  const hips = [1, -1].map((s) => [HIPS[0] + s * 0.092, HIPS[1] + 0.05, HIPS[2] + 0.05]);
  const knees = hips.map((hip, k) => joint(hip, [FEET[k][0], FEET[k][1] + 0.03, FEET[k][2] - 0.03], 0.43, 0.42, [k ? -0.1 : 0.25, 1, 0.4]));
  const person = traveler({ seat: HIPS, reach: hands, knees, ...WEARS });
  const shirt = [person[0][0]].flat().reduce((a, b) => (a.attributes.position.count > b.attributes.position.count ? a : b));
  const shins = knees.map((knee, k) => limb(knee, [FEET[k][0], FEET[k][1] + 0.02, FEET[k][2] - 0.03], 0.060, 0.044, 7));
  const shoes = FEET.flatMap(([x, y, z]) => placed(block(0.090, 0.075, 0.270, 0.028, { steps: 1 }), [x, y - 0.010, z + 0.050], [-0.42, 0, 0]));
  return [
    ...person.flatMap(([shapes, finish]) => fitted(finish, null, [shapes].flat())), ...fitted('dull', null, paint(WEARS.trousers, shins), paint(SHOES, shoes)),
    ...fitted('dull', HEX.belt, belt(shirt)),
  ];
}
