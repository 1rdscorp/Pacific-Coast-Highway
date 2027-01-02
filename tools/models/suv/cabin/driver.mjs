// Somebody at the wheel, for every view but the one from the seat: through clear windows an empty car at speed looks haunted. Painted like the plain cabin, because both are seen from outside.
import { paint } from '../../parts/roadside.mjs';
import { driver as atTheWheel } from '../../shared/driver.mjs';
import { LOOP, webbing } from './belts.mjs';
import { HEX, SEAT, WHEEL } from './plan.mjs';

const WEARS = { shirt: 0xb0705a, trousers: 0x59636f, skin: 0xbc9078, hair: 0x6b4a35, sleeve: 0.47, turn: 0.05, nod: 0.03, lean: 0.28, slim: true };
/** Where the hips rest on the cushion, and the heels on the mat in front of the pedals. */
const HIPS = [SEAT, 0.795, 0.055];
const FEET = [[SEAT + 0.200, 0.652, 0.720], [SEAT - 0.140, 0.652, 0.710]];

/** Shapes in their colours, for the material of the plain cabin. What comes without one are the sunglasses. */
export function driver() {
  const { person, legs, belt } = atTheWheel({ hips: HIPS, feet: FEET, wheel: WHEEL, loop: LOOP, webbing, wears: WEARS, shoes: 0x4a3b30 });
  const all = [...person.flatMap(([shapes]) => shapes), ...legs, ...paint(HEX.belt, belt)];
  for (const g of all) for (const name of ['uv', 'uv1']) g.deleteAttribute(name);
  return all.flatMap((g) => (g.attributes.color ? g : paint(HEX.gloss, g)));
}
