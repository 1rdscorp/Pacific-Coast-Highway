// Somebody at the wheel, for every view but the one from the seat: an open car without anybody in it looks abandoned.
import { driver as atTheWheel } from '../shared/driver.mjs';
import { LOOP, webbing } from './cabin/belts.mjs';
import { EYE, HEX, SEAT, WHEEL } from './cabin/plan.mjs';
import { fitted } from './plan.mjs';

const WEARS = { shirt: 0x7f95a8, trousers: 0x86765a, skin: 0xa47c68, hair: 0x2b211a, sleeve: 0.15, turn: 0.06, nod: 0.04, lean: 0.24 };
/** Where the hips rest on the cushion, and the heels on the floor below the pedals. */
const HIPS = [SEAT.x, EYE[1] - 0.722, SEAT.z + 0.005];
const FEET = [[0.545, 0.585, 0.560], [0.300, 0.590, 0.560]];

/** Geometries for the material that everything outside shares. */
export function driver() {
  const { person, legs, belt } = atTheWheel({ hips: HIPS, feet: FEET, wheel: WHEEL, loop: LOOP, webbing, wears: WEARS, shoes: 0x3a2e25 });
  return [...person.flatMap(([shapes, finish]) => fitted(finish, null, [shapes].flat())), ...fitted('dull', null, legs), ...fitted('dull', HEX.belt, belt)];
}
