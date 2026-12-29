// The wheels of the supercar: ten thin spokes in five pairs that lean into the turn, one big nut in the middle, and drilled discs. Origin in the middle of the hub, +x is the outside.
import { put, THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { ease, evenly, lerp } from '../shared/curves.mjs';
import { mirrored } from '../shared/skin.mjs';
import { outwards, sheet, towards, turned } from '../shared/solids.mjs';

const COLOUR = { face: 0xe9e4d6, dark: 0x25272a, disc: 0x8d8f92, hat: 0x55585b, nut: 0x9a9da0 };
const ROUND = 44;
/** Of the rim: 17 inches on all four. */
const RIM = 0.2295;

/** Half the width of a tire and its radius: a flat tread with grooves, round shoulders, and a side as low as they were then. */
function tyre(radius, half) {
  const tread = [[0, 0], [0.018, 0], [0.019, 0.006], [0.028, 0.006], [0.029, 0], [half * 0.55, 0.0006], [half * 0.55 + 0.001, 0.0065], [half * 0.55 + 0.010, 0.0065], [half * 0.55 + 0.011, 0.0012], [half * 0.86, 0.004]]
    .map(([x, down]) => [x, radius - down]);
  const wall = [[0.95, 0.90], [1.0, 0.74], [1.015, 0.52], [1.005, 0.30], [0.985, 0.12], [0.955, 0.07], [0.930, 0]].map(([w, t]) => [half * w, lerp(RIM - 0.002, radius, t)]);
  const side = [...tread, ...wall];
  return turned([...side.slice(1).reverse().map(([x, r]) => [r, -x]), ...side.map(([x, r]) => [r, x])], ROUND, { crease: 0.55 });
}

/** One spoke from the hub out to the rim, whose face lies `at` metres outside of the middle of the wheel. */
function spoke(side, at) {
  const rows = evenly(0, 1, 7).map((t) => ({
    r: lerp(0.040, 0.214, t), angle: side * lerp(0.23, 0.150, t) + 0.20 * ease(0, 1, t), half: lerp(0.0125, 0.0085, ease(0, 0.7, t)) + 0.007 * ease(0.8, 1, t),
    face: at - 0.030 * (1 - t) ** 1.6 - 0.004, deep: lerp(0.040, 0.018, t),
  }));
  const strip = (facing, points) => sheet(rows.map((q) => points(q).map(([aside, x]) => {
    const [c, s] = [Math.cos(q.angle), Math.sin(q.angle)];
    return [x, q.r * c - aside * s, q.r * s + aside * c];
  })), facing, 0.35);
  const flank = (s) => strip(towards(0.2, 0, s), ({ half, face, deep }) => [[s * (half - 0.003), face], [s * half, face - 0.003], [s * half, face - deep]]);
  return [strip(towards(1, 0, 0), ({ half, face }) => [[0.003 - half, face], [half - 0.003, face]]), flank(1), flank(-1)];
}

function rim(half) {
  const at = half - 0.012; // so far out lies its edge
  const lip = [[RIM, at - 0.004], [0.2275, at + 0.002], [0.2215, at + 0.003], [0.2145, at - 0.002], [0.2100, at - 0.012]];
  const barrel = [[0.2100, at - 0.012], [0.202, at - 0.045], [0.200, -half * 0.4], [0.208, -half * 0.92]];
  const nut = put(new THREE.CylinderGeometry(0.024, 0.027, 0.034, 6, 1).rotateZ(-Math.PI / 2), at - 0.018, 0, 0);
  const holes = evenly(0, 2 * Math.PI, 5).slice(1);
  return [
    ...paint(COLOUR.face, holes.flatMap((a) => [-1, 1].flatMap((side) => spoke(side, at).map((g) => g.rotateX(a))))),
    ...paint(COLOUR.face, turned(lip, ROUND, { facing: towards(1, 0, 0), crease: 0.9 }), turned([[0.050, at - 0.052], [0.049, at - 0.033], [0.044, at - 0.030], [0, at - 0.030]], 20, { crease: 0.5 })),
    ...paint(COLOUR.dark, turned(barrel, 30, { facing: outwards(-1) }), turned([[0.075, at - 0.09], [0.070, at - 0.062], [0, at - 0.060]], 20)),
    ...paint(COLOUR.nut, nut),
  ];
}

/** The disc, 332 mm in front and 305 behind, and its hat. `in` is how far its outer face lies from the middle of the wheel. */
const disc = (radius, face) => [
  ...paint(COLOUR.disc, turned([[radius - 0.002, face - 0.030], [radius, face - 0.028], [radius, face - 0.002], [radius - 0.002, face], [0.100, face]], 34, { crease: 0.3 })),
  ...paint(COLOUR.hat, turned([[0.100, face], [0.094, face + 0.008], [0.080, face + 0.010], [0, face + 0.010]], 24)),
];

/** Radius and half the width of the tires, the disc, and how far its face lies outside of the middle. */
const SIZES = { front: [0.322, 0.1175, 0.166, 0.030], rear: [0.357, 0.1575, 0.153, 0.050] };

/** [geometries, material name] of a wheel on the left (side 1) or right (side -1) of the car: a mirror image, so that the spokes lean the same way on both sides. */
export function wheel(side, end) {
  const [radius, half, brake, face] = SIZES[end];
  const turn = (list) => (side > 0 ? list : list.map(mirrored));
  return [[turn([tyre(radius, half)].flat()), 'tyre'], [turn([...rim(half), ...disc(brake, face)]), 'rim']];
}

/** The caliper grips the disc `where` radians round from the top, towards the front of the car. */
export function caliper(side, end, where) {
  const [, , brake, face] = SIZES[end];
  const [low, high] = [brake - 0.062, brake + 0.014];
  const [from, to] = [where - 0.46, where + 0.46];
  const section = [[low, face + 0.018], [brake - 0.008, face + 0.020], [high - 0.003, face + 0.008], [high, face - 0.014], [high - 0.003, face - 0.040], [low, face - 0.046]];
  const cap = (a, s) => {
    const [c, d] = [Math.cos(a), Math.sin(a)];
    return sheet([low, high - 0.003].map((r) => [face + 0.017, face - 0.014, face - 0.044].map((x) => [x, r * c, r * d])), towards(0, -s * d, s * c));
  };
  const parts = [turned(section, 8, { from, to, crease: 0.5 }), cap(from, -1), cap(to, 1)];
  return side > 0 ? parts : parts.map(mirrored);
}
