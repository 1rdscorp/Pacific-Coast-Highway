// Writes a vehicle of traffic into its GLB file, in the three levels of detail that the game knows: lod0 near by, lod1 from about 130 ft and lod2 from 500 ft.
//
//   write(m, TRAFFIC_MODELS.suv, { half, whole, only: [{ half, whole, inside, people, kickstand }, { ... }, { ... }], wheels: { rim, style } })
//
//   half      the left half, stored once: the right one is its mirror image. Corners in the middle have x = 0.
//   whole     what is not alike on both sides, or lies across the middle
//   fine      { half, whole }: details that are left out from far away
//   only      what is in one of the levels alone, as it is: near, middle, far. `inside` is what one should see through windows only. `people` are left out by the game while
//             a vehicle is parked, and a `kickstand` is there only then
//   wheels    { rim, style } for wheel() in wheels.mjs; or { own: (dual, level) => list } for others that are alike on all axles; or a function (axle, dual, level) => list, if each axle
//             has its own. Where they stand comes from the settings, src/config/trafficModels.ts
// Each is a list of [shape or shapes, finish], with the finishes of finish.mjs, and may be left out.
//
// `half` and `whole` are in all three levels: the plainer ones are made by drawing corners together as long as the surface moves by less than `off` metres. It stays smooth
// where it bends by less than `crease` radians. Both are numbers for the middle and the far level, if those below will not do. Dull things lose all sharp edges, because corners
// that are shared take less room; `edges` [true, false] keeps those of the middle or the far level, which things made of large boxes need. Paint is plain there, but for zones of
// the color `tint`, if part of a vehicle has a darker shade of its paint.
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE } from '../lib.mjs';
import { inColor, isColored, LOOKS, NAMES } from './finish.mjs';
import { shapes, simpler, softened } from './simpler.mjs';
import { wheel } from './wheels.mjs';

const [OFF, CREASE] = [[0.012, 0.045], [0.5, 0.8]];
/** From further away these are nothing but colors, and from far away nobody looks into a window. Fewer materials make a shorter file. */
const PLAINER = [
  { chrome: 'dull', silver: 'dull', mirror: 'dull', satin: 'dull' },
  { chrome: 'dull', silver: 'dull', mirror: 'dull', satin: 'dull', gloss: 'dull', reflector: 'dull', tape: 'dull', reverselight: 'taillight', glass: 'window', tinted: 'window' },
];
/** Whoever drives behind it has to see that it brakes, and which way it turns. So these lamps keep their size in the middle level: they may move by so many metres only. From further away they are points of light. */
const LAMPS = { are: ['brakelight', 'indicator'], off: 0.005 };
const count = (g) => (g.index ?? g.attributes.position).count / 3;

/** Paint has only the shade in its joints to lose, and glass how clear it is. */
const colored = (tint) => (finish) => (finish === 'paint' && tint ? ([, green]) => (green < (1 + tint[1]) / 4 ? tint : [1, 1, 1]) : isColored(finish) && !['paint', 'glass'].includes(finish));
/** A list for the middle (0) or the far level (1). License plates stay as they are, and are left out from far away, where they are smaller than a pixel. */
function lesser(list, k, { off = OFF, crease = CREASE, edges = [false, false], tint }, middle) {
  const others = list.filter(([, finish]) => finish !== 'plate').map(([shape, finish]) => {
    const to = PLAINER[k][finish] ?? finish;
    return to === 'dull' && !isColored(finish) ? inColor(LOOKS[finish][0], ...shapes(shape).map((g) => g.clone())) : [shape, to];
  });
  const plainer = simpler(others, {
    off: off[k], crease: crease[k], middle, colored: colored(tint), soft: (finish) => !edges[k] && ['dull', 'gloss'].includes(finish),
    offOf: (finish) => (!k && LAMPS.are.includes(finish) ? LAMPS.off : off[k]),
  });
  return [...plainer, ...(k ? [] : list.filter(([, finish]) => finish === 'plate'))];
}

// ---------------------------------------------------------------- into the file
/** Shares corners, and gives everything the attributes that its material has. `plain` says that nothing in the mesh brings colors for this material along. */
function ready([list, finish], plain) {
  return shapes(list).map((shape) => {
    const g = shape.clone();
    g.deleteAttribute('uv');
    const long = g.attributes.position.count;
    const size = finish === 'glass' ? 4 : 3;
    if (plain || !isColored(finish)) g.deleteAttribute('color');
    else if (g.attributes.color?.itemSize !== size) {
      const own = g.attributes.color;
      g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: long * size }, (_, k) => (own && k % size < 3 ? own.array[Math.floor(k / size) * own.itemSize + (k % size)] : 1)), size));
    }
    return mergeVertices(g, 1e-5);
  });
}

export function write(m, size, { half = [], whole = [], fine = {}, only = [], wheels, ...limits }) {
  const parts = (list) => {
    const colors = new Set(list.filter(([shape]) => shapes(shape).some((g) => g.attributes.color)).map(([, finish]) => finish));
    return list.filter(([shape]) => shapes(shape).length).map((part) => [ready(part, !colors.has(part[1])), m.material(NAMES[part[1]] ?? part[1], ...LOOKS[part[1]])]);
  };
  const drawn = [0, 1, 2].map((k) => {
    const own = only[k] ?? {};
    /** What this level shows of a list and of the details that belong to it. */
    const seen = (list, details = [], middle) => (k === 0 ? [...list, ...details] : lesser(k === 1 ? [...list, ...details] : list, k - 1, limits, middle));
    const level = m.node(`lod${k}`);
    let sum = 0;
    const mesh = (name, list, times) => {
      const made = parts(list);
      if (!made.length) return null;
      sum += times * made.flatMap(([l]) => l).reduce((t, g) => t + count(g), 0);
      return m.mesh(name, made, { parent: level, packed: true });
    };
    const left = mesh('body_left', [...seen(half, fine.half, true), ...(own.half ?? [])], 2);
    if (left) {
      const [[x, y, z], [h]] = [left.getTranslation(), left.getScale()];
      m.node('body_right', { parent: level, position: [-x, y, z], scale: [-h, h, h] }).setMesh(left.getMesh());
    }
    mesh('body', [...seen(whole, fine.whole, false), ...(own.whole ?? [])], 1);
    for (const name of ['inside', 'people', 'kickstand']) mesh(name, k ? softened(own[name] ?? []) : own[name] ?? [], 1);
    for (const kind of wheelsOf(size, wheels, k)) sum += stand(m, level, kind, parts);
    return Math.round(sum);
  });
  console.log(`${' '.repeat(24)} drawn: ${drawn.join(', ')} triangles in lod0, lod1, lod2`);
  return m;
}

/** Which wheels a vehicle has: { list, places: [[name, x, z], ...], y }. Those that are alike are stored once. */
function wheelsOf({ axles, track, wheel: tire, duals = [] }, wheels, level) {
  const own = typeof wheels === 'function';
  const letters = axles.length > 2 ? ['f', 'm', 'r'] : ['f', 'r'];
  const kinds = new Map();
  axles.forEach((z, k) => {
    const dual = duals.includes(k);
    const kind = own ? k : dual;
    const list = () => (own ? wheels(k, dual, level) : wheels.own?.(dual, level) ?? wheel(tire, { ...wheels, dual }, level));
    if (!kinds.has(kind)) kinds.set(kind, { list: list(), places: [], y: tire.radius });
    const x = track[k === 0 ? 0 : 1] / 2;
    kinds.get(kind).places.push(...(x ? [[`wheel_${letters[k]}l`, x, z], [`wheel_${letters[k]}r`, -x, z]] : [[`wheel_${letters[k]}`, 0, z]]));
  });
  return [...kinds.values()];
}

/** Puts one kind of wheel in all of its places. Returns how many triangles are drawn for them. */
function stand(m, level, { list, places, y }, parts) {
  const made = parts(list);
  const [[name, x0, z0], ...others] = places;
  const first = m.mesh(name, made, { parent: level, packed: true, position: [x0, y, z0] });
  const [at, [h]] = [first.getTranslation().map((v, k) => v - [x0, y, z0][k]), first.getScale()];
  for (const [other, x, z] of others) {
    const side = x < 0 ? -1 : 1;
    m.node(other, { parent: level, position: [x + at[0] * side, y + at[1], z + at[2]], scale: [side * h, h, h] }).setMesh(first.getMesh());
  }
  return places.length * made.flatMap(([l]) => l).reduce((t, g) => t + count(g), 0);
}
