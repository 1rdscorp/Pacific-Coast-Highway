// The wheels of the SUV: 17 inches, six broad spokes with a pocket in each, and a tall all-terrain tire whose blocks reach down over its shoulders. Origin in the middle of the hub, +x is the outside.
import { put, THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { ease, evenly, lerp } from '../shared/curves.mjs';
import { mirrored } from '../shared/skin.mjs';
import { outwards, sheet, towards, turned } from '../shared/solids.mjs';
import { WHEEL } from './shape.mjs';

const { radius: R } = WHEEL;
/** Radius of the outer edge of the rim, metres. */
const RIM = 0.2285;
const ROUND = 40;
const SPOKES = 6;
const COLOUR = { face: 0x565b60, pocket: 0x191b1d, flank: 0x2c2f32, lip: 0xb3b8bc, dark: 0x1d1f21, disc: 0x8d8f92, hat: 0x55585b, nut: 0xa4a8ab, cap: 0x111213 };

// ---------------------------------------------------------------- the tire
/** How deep the grooves between the blocks are, and how many blocks stand behind one another in a row. */
const [DEEP, PITCHES] = [0.0115, 30];
/** The ground between the blocks from the middle of the tire outwards, and its side down to the rim with the ridge that keeps stones off it: [x, radius]. */
const GROUND = [[0, R - DEEP], [0.060, R - DEEP], [0.100, R - DEEP - 0.004], [0.113, R - DEEP - 0.011]];
const WALL = [[0.1225, 0.362], [0.1290, 0.335], [0.1325, 0.305], [0.1310, 0.276], [0.1265, 0.2545], [0.1290, 0.2490], [0.1265, 0.2430], [0.1160, 0.2385], [0.1120, 0.2265]];

/**
 * The rows of blocks on one half of the tread. Each goes from one place across the tire to another, [x, x], is turned by `slant` against the axle, metres from its one end to the other, and stands
 * `off` of a pitch further round than the first row. `long` is its share of a pitch. Those at the outer shoulder go on down the side as far as `down`, a long one and a short one by turns.
 */
const ROWS = [
  { from: 0.004, to: 0.0400, slant: 0.010, off: 0, long: 0.66 },
  { from: 0.0480, to: 0.0800, slant: -0.012, off: 0.46, long: 0.64 },
  { from: 0.0870, to: 0.1120, slant: 0.006, off: 0.02, long: 0.60, down: [[0.1275, 0.366], [0.1225, 0.381]] },
];
/** The tread is a little round across: its radius at a place. */
const crownAt = (x) => R - 0.0045 * Math.max(0, (x - 0.06) / 0.05) ** 2;

function block({ from, to, slant, off, long, down }, k, side) {
  const pitch = (2 * Math.PI) / PITCHES;
  const middle = (k + off + (side < 0 ? 0.5 : 0)) * pitch;
  const half = (long * pitch) / 2;
  const place = (x, r, a) => [side * x, r * Math.cos(a), r * Math.sin(a)];
  const at = (x, way, r, inset = 0) => place(x, r, middle + side * ((x - (from + to) / 2) / (to - from)) * (slant / R) + way * (half - inset / R));
  const [low, edge] = [R - DEEP - 0.003, 0.0012];
  const over = (way) => [at(from, way, crownAt(from), edge), at(to, way, crownAt(to), edge)];
  const top = sheet([over(-1), over(1)], outwards(), 0.1);
  const end = (way) => sheet([[at(from, way, low), at(to, way, low)], over(way)], (p, n) => way * (n[2] * Math.cos(middle) - n[1] * Math.sin(middle)), 0.1);
  const inner = sheet([-1, 1].map((way) => [at(from, way, low), at(from, way, crownAt(from), edge)]), towards(-side, 0, 0), 0.1);
  if (!down || side < 0) return [top, end(-1), end(1), inner, sheet([-1, 1].map((way) => [at(to, way, low), at(to, way, crownAt(to), edge)]), towards(side, 0, 0), 0.1)];
  const [x, r] = down[k % 2];
  const [foot, under] = [(way) => at(x, way, r, edge), (way) => at(x - 0.010, way, r - 0.002)];
  const wall = sheet([-1, 1].map((way) => [at(to, way, crownAt(to), edge), foot(way)]), towards(side, 0.5, 0), 0.1);
  const flank = (way) => sheet([[at(to, way, crownAt(to), edge), foot(way)], [at(to - 0.006, way, low), under(way)]], (p, n) => way * (n[2] * Math.cos(middle) - n[1] * Math.sin(middle)), 0.1);
  return [top, end(-1), end(1), inner, wall, flank(-1), flank(1), sheet([-1, 1].map((way) => [foot(way), under(way)]), outwards(-1), 0.1)];
}

function tyre() {
  const inner = [...GROUND.slice(1), WALL[1], WALL[2], WALL[4], WALL.at(-1)]; // hardly anyone sees that side
  const shell = turned([...inner.reverse().map(([x, r]) => [r, -x]), ...[...GROUND, ...WALL].map(([x, r]) => [r, x])], ROUND, { crease: 0.5 });
  const blocks = [1, -1].flatMap((side) => ROWS.flatMap((row) => Array.from({ length: PITCHES }, (_, k) => block(row, k, side)).flat()));
  return [shell, ...blocks];
}

// ---------------------------------------------------------------- the rim
/** So far outside of the middle of the wheel lies the edge of the rim. */
const AT = 0.1135;

/** Half the width of the pocket in a spoke at shares of the way out. */
const POCKET = [[0, 0], [0.16, 0], [0.22, 0.0095], [0.5, 0.0125], [0.80, 0.0170], [0.86, 0.0120], [0.90, 0], [1, 0]];
/** One spoke, from the hub out to the rim: a broad arm with a bevelled edge and a pocket. */
function spoke() {
  const rows = POCKET.map(([t, pocket]) => ({ r: lerp(0.046, 0.2115, t), half: lerp(0.0255, 0.0405, ease(0.1, 1, t)), face: AT - 0.040 + 0.029 * ease(0, 0.9, t), deep: lerp(0.050, 0.030, t), pocket }));
  const strip = (facing, points) => sheet(rows.map((q) => points(q).map(([aside, x]) => [x, q.r, aside])), facing, 0.35);
  const out = towards(1, 0, 0);
  const halfOf = (s) => [
    [COLOUR.face, strip(out, ({ half, face, pocket }) => [[s * pocket, face], [s * (half - 0.005), face]])],
    [COLOUR.lip, strip(out, ({ half, face }) => [[s * (half - 0.005), face], [s * half, face - 0.006]])],
    [COLOUR.flank, strip(towards(0.2, 0, s), ({ half, face, deep }) => [[s * half, face - 0.006], [s * (half - 0.004), face - deep]])],
    [COLOUR.flank, strip(towards(0.3, 0, -s), ({ face, pocket }) => [[s * pocket, face], [s * pocket * 0.84, face - 0.011]])],
  ];
  return [...halfOf(1), ...halfOf(-1), [COLOUR.pocket, strip(out, ({ face, pocket }) => [[-pocket * 0.84, face - 0.011], [pocket * 0.84, face - 0.011]])]];
}

function rim() {
  const turns = evenly(0, 2 * Math.PI, SPOKES).slice(1);
  const lip = [[RIM, AT - 0.006], [RIM - 0.0015, AT + 0.0025], [RIM - 0.0075, AT + 0.0035], [RIM - 0.0135, AT - 0.002], [RIM - 0.0165, AT - 0.014]];
  const barrel = [[RIM - 0.0165, AT - 0.014], [0.203, AT - 0.050], [0.201, -0.02], [0.209, -0.115], [0.229, -0.117]];
  const nut = () => put(new THREE.CylinderGeometry(0.0092, 0.0102, 0.020, 6, 1).rotateZ(-Math.PI / 2), AT - 0.044, 0.0560, 0);
  return [
    ...turns.flatMap((a) => spoke().flatMap(([hex, g]) => paint(hex, g.rotateX(a)))),
    ...paint(COLOUR.lip, turned(lip, ROUND, { facing: towards(1, 0, 0), crease: 0.9 })),
    ...paint(COLOUR.dark, turned(barrel, 30, { facing: outwards(-1) })),
    ...paint(COLOUR.face, turned([[0.074, AT - 0.070], [0.073, AT - 0.050], [0.069, AT - 0.046], [0.040, AT - 0.046]], 24, { crease: 0.5 })),
    ...paint(COLOUR.cap, turned([[0.0385, AT - 0.046], [0.0375, AT - 0.016], [0.034, AT - 0.011], [0, AT - 0.009]], 20, { crease: 0.5 })),
    ...paint(COLOUR.nut, turns.map((a) => nut().rotateX(a + Math.PI / SPOKES))),
    // behind it the plate that keeps dirt off the brake: its edge beside the disc, and its back for whoever looks from below the car
    ...paint(COLOUR.dark, turned([[0.2015, 0.014], [0.160, 0.006]], 22, { facing: towards(1, 0, 0) })),
    ...paint(COLOUR.hat, turned([[0.198, 0.010], [0.190, -0.006], [0.110, -0.012], [0.095, -0.030], [0, -0.032]], 22, { facing: towards(-1, 0, 0), crease: 0.5 })),
  ];
}

/** The disc, 338 mm, and its hat. */
const DISC = { radius: 0.169, face: 0.036 };
const disc = ({ radius, face }) => [
  ...paint(COLOUR.disc, turned([[radius - 0.002, face - 0.028], [radius, face - 0.026], [radius, face - 0.002], [radius - 0.002, face], [0.100, face]], 32, { crease: 0.3 })),
  ...paint(COLOUR.hat, turned([[0.100, face], [0.094, face + 0.012], [0.084, face + 0.018], [0, face + 0.018]], 22)),
];

/** [geometries, material name] of a wheel on the left (side 1) or right (side -1) of the car. */
export function wheel(side) {
  const turn = (list) => (side > 0 ? list : list.map(mirrored));
  return [[turn(tyre()), 'tyre'], [turn([...rim(), ...disc(DISC)]), 'rim']];
}

/** The caliper grips the disc `where` radians round from the top, towards the front of the car. */
export function caliper(side, where) {
  const { radius, face } = DISC;
  const [low, high] = [radius - 0.066, radius + 0.014];
  const [from, to] = [where - 0.50, where + 0.50];
  const section = [[low, face + 0.018], [radius - 0.008, face + 0.021], [high - 0.003, face + 0.010], [high, face - 0.014], [high - 0.003, face - 0.044], [low, face - 0.052]];
  const cap = (a, s) => {
    const [c, d] = [Math.cos(a), Math.sin(a)];
    return sheet([low, high - 0.003].map((r) => [face + 0.018, face - 0.014, face - 0.048].map((x) => [x, r * c, r * d])), towards(0, -s * d, s * c));
  };
  const parts = [turned(section, 8, { from, to, crease: 0.5 }), cap(from, -1), cap(to, 1)];
  return side > 0 ? parts : parts.map(mirrored);
}
