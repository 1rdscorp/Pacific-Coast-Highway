// A 17 inch alloy wheel with its tyre and brake disc, and the brake caliper that stands still beside it. Origin in the middle
// of the hub, +x is the outside. The right-hand wheels are the same thing turned round.
import { put, THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { badge } from './badges.mjs';
import { ease, evenly, lerp } from '../shared/curves.mjs';
import { mirrored } from '../shared/skin.mjs';
import { outwards, sheet, towards, turned } from '../shared/solids.mjs';

const ROUND = 40; // segments round the tyre
const SPOKES = 5; // pairs
const RIM = 0.2295; // radius of its outer edge, metres
const COLOUR = { face: 0xffffff, dark: 0x25272a, disc: 0x8d8f92, hat: 0x55585b };

/** Half the tread of a 215/55 R 17 tyre, from the middle outwards: [x, radius], with two grooves on each side. */
const TREAD = [
  [0, 0.334], [0.0165, 0.334], [0.0175, 0.327], [0.0265, 0.327], [0.0275, 0.3338], [0.053, 0.333], [0.054, 0.326], [0.063, 0.3255],
  [0.064, 0.3322], [0.080, 0.3295], [0.091, 0.3235],
];
/** The side of the tyre from the shoulder down to the rim, with the ridge that keeps kerbs off the rim. */
const WALL = [
  [0.0985, 0.3165], [0.1045, 0.304], [0.1095, 0.286], [0.111, 0.268], [0.1090, 0.252], [0.1065, 0.244], [0.1030, 0.2425],
  [0.1015, 0.234], [0.098, 0.2265],
];

function tyre() {
  const inner = [...TREAD.slice(1), WALL[1], WALL[3], WALL.at(-1)]; // hardly anyone sees that side
  const profile = [...inner.reverse().map(([x, r]) => [r, -x]), ...[...TREAD, ...WALL].map(([x, r]) => [r, x])];
  return turned(profile, ROUND, { crease: 0.55 });
}

/** One spoke, from the hub outwards: a flat bright face with dark flanks. `side` is -1 or 1 within its pair. */
function spoke(side) {
  const [INNER, OUTER, EDGE] = [0.036, 0.2125, 0.003];
  const rows = evenly(0, 1, 5).map((t) => ({
    r: lerp(INNER, OUTER, t),
    angle: side * (lerp(0.21, 0.235, t) + 0.03 * ease(0.6, 1, t)),
    half: (lerp(0.034, 0.025, ease(0, 0.6, t)) + 0.012 * ease(0.8, 1, t)) / 2,
    face: lerp(0.066, 0.092, (ease(0, 1, t) + t) / 2),
    deep: lerp(0.038, 0.022, t),
  }));
  /** A strip along the spoke through points [aside, x] of its cross-section. */
  const strip = (facing, points) => sheet(rows.map((q) => points(q).map(([aside, x]) => {
    const [c, s] = [Math.cos(q.angle), Math.sin(q.angle)];
    return [x, q.r * c - aside * s, q.r * s + aside * c];
  })), facing, 0.3);
  const flank = (s) => strip(towards(0.2, 0, s), ({ half, face, deep }) => (
    [[s * (half - EDGE), face], [s * half, face - EDGE], [s * (half + 0.002), face - deep]]));
  return [
    ...paint(COLOUR.face, strip(towards(1, 0, 0), ({ half, face }) => [[EDGE - half, face], [half - EDGE, face]])),
    ...paint(COLOUR.dark, flank(1), flank(-1)),
  ];
}

function rim() {
  const turns = Array.from({ length: SPOKES }, (_, k) => (k * 2 * Math.PI) / SPOKES);
  const nut = () => put(new THREE.CylinderGeometry(0.0095, 0.0105, 0.012, 6, 1).rotateZ(-Math.PI / 2), 0.064, 0.047, 0);
  const lip = [[RIM, 0.096], [0.2275, 0.1025], [0.2215, 0.1035], [0.2145, 0.0985], [0.2085, 0.088]];
  const barrel = [[0.2085, 0.088], [0.2, 0.06], [0.198, -0.02], [0.206, -0.09]];
  return [
    ...turns.flatMap((a) => [...spoke(-1), ...spoke(1)].map((g) => g.rotateX(a))),
    ...paint(COLOUR.face, turned(lip, ROUND, { facing: towards(1, 0, 0), crease: 0.9 })),
    ...paint(COLOUR.dark, turned(barrel, 28, { facing: outwards(-1) })),
    ...paint(COLOUR.dark, turned([[0.070, 0.030], [0.066, 0.05], [0, 0.052]], 20)),
    ...paint(COLOUR.face, turned([[0.034, 0.055], [0.033, 0.072], [0.030, 0.0745], [0, 0.0755]], 20, { crease: 0.5 })),
    ...paint(COLOUR.dark, turns.map((a) => nut().rotateX(a + Math.PI / SPOKES))),
    ...paint(COLOUR.dark, badge(0.044, 0.001).map((g) => put(g, 0.0758, 0, 0, 0, Math.PI / 2))),
  ];
}

/** Ventilated steel disc with its hat. */
const disc = () => [
  ...paint(COLOUR.disc, turned([[0.155, 0.012], [0.157, 0.014], [0.157, 0.038], [0.155, 0.04], [0.088, 0.04]], 32,
    { crease: 0.3 })),
  ...paint(COLOUR.hat, turned([[0.088, 0.040], [0.082, 0.047], [0.076, 0.050], [0, 0.050]], 24)),
];

/** [geometries, material name] of a wheel on the left (side 1) or right (side -1) of the car. */
export function wheel(side) {
  const turn = (g) => (side > 0 ? g : g.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI)));
  return [[[turn(tyre())], 'tyre'], [[...rim(), ...disc()].map(turn), 'rim']];
}

/** The caliper grips the disc `where` radians round from the top, towards the front of the car. */
export function caliper(side, where) {
  const [from, to] = [where - 0.42, where + 0.42];
  const section = [[0.098, 0.058], [0.150, 0.060], [0.168, 0.050], [0.171, 0.026], [0.168, 0.0], [0.098, -0.006]];
  const end = (a, s) => {
    const [c, d] = [Math.cos(a), Math.sin(a)];
    return sheet([0.098, 0.168].map((r) => [0.056, 0.026, -0.004].map((x) => [x, r * c, r * d])), towards(0, -s * d, s * c));
  };
  const parts = [turned(section, 7, { from, to, crease: 0.5 }), end(from, -1), end(to, 1)];
  return side > 0 ? parts : parts.map(mirrored);
}
