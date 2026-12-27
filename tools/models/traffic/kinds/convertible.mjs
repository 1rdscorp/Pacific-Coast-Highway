// Dovemont Sanderling, an open two-door car of no real brand, from the maker of the car that the player drives: slim lamps with three lights in a row under a brow, a wide low grille. The top
// is folded, and two people on a day off sit in it. What makes up the cockpit is in open.mjs, the people are in traveler.mjs.
import { curve, evenly } from '../../shared/curves.mjs';
import { box, put, THREE } from '../../lib.mjs';
import { cushion } from '../../shared/solids.mjs';
import { dovemont } from '../badges.mjs';
import { car } from '../car.mjs';
import { above, arches, between, doors, HOLLOW, joint, patch, slats } from '../dress.mjs';
import { COLOR, inColor } from '../finish.mjs';
import { face, handle, mirror, plate } from '../fittings.mjs';
import { seat, steering, wheelAt } from '../inside.mjs';
import { board, folded, opening, standing } from '../open.mjs';
import { onWheel } from '../people.mjs';
import { shapes, simpler } from '../simpler.mjs';
import { traveler, TRAVELERS } from '../traveler.mjs';

const lines = {
  height: 1.10,
  arches: [{ y: 0.356, r: 0.386 }, { y: 0.356, r: 0.386 }], flare: 0.024,
  barrel: 0.13, widest: 0.58, hollow: 0.026,
  deck: [[-2.8, 0.975], [-2.4, 0.985], [-1.9, 0.992], [-1.36, 0.990], [-0.8, 0.968], [-0.2, 0.946], [0.4, 0.940], [0.85, 0.938], [1.2, 0.918], [1.6, 0.880], [1.95, 0.828], [2.25, 0.752], [2.45, 0.68]],
  crest: [[-2.6, 0.885], [-1.9, 0.905], [-1.36, 0.900], [-0.6, 0.852], [0.3, 0.828], [1.36, 0.822], [1.9, 0.780], [2.3, 0.725]],
  belt: [[-2.0, 0.965], [-0.8, 0.945], [0.4, 0.920], [0.9, 0.915]],
  rocker: [[-1.5, 0.315], [0, 0.300], [1.5, 0.292]],
  hem: [[-2.7, 0.30], [-2.2, 0.235], [-1.75, 0.17], [-1.0, 0.142], [1.0, 0.136], [1.7, 0.140], [2.4, 0.165]],
  nose: [[0.12, 2.14], [0.23, 2.215], [0.36, 2.255], [0.48, 2.268], [0.58, 2.270], [0.67, 2.262], [0.74, 2.236], [0.81, 2.17], [0.90, 2.03]],
  tail: [[0.18, 2.40], [0.30, 2.490], [0.42, 2.530], [0.53, 2.540], [0.62, 2.534], [0.69, 2.508], [0.74, 2.486], [0.84, 2.480], [0.92, 2.494], [0.965, 2.505], [1.0, 2.492], [1.06, 2.43]],
  hip: [[-2.45, 0.865], [-2.0, 0.912], [-1.36, 0.932], [-0.8, 0.908], [-0.2, 0.890], [0.5, 0.892], [1.0, 0.908], [1.36, 0.918], [1.8, 0.892], [2.2, 0.838]],
  lean: [[-2.4, 0.55], [-1.5, 0.55], [-0.7, 0.42], [0.8, 0.42], [1.4, 0.52], [2.2, 0.60]],
  crown: [[-2.5, 0.03], [-1.6, 0.02], [-1.0, 0.01], [0.7, 0.01], [1.1, 0.030], [1.5, 0.050], [2.4, 0.060]],
  edge: [[-2.4, 0.035], [-1.4, 0.050], [-0.8, 0.045], [0.7, 0.045], [1.2, 0.065], [1.9, 0.075], [2.3, 0.07]],
  corner: { front: [0.52, 1.76, 0.33, 0.14, 0.045], rear: [0.58, -2.06, 0.24, 0.080, 0.024] },
  house: [-1.4, 0.9],
  creases: {
    side: [
      { at: [[-2.4, 0.795], [-1.36, 0.808], [0, 0.735], [1.0, 0.705], [2.0, 0.690]], high: 0.015, up: 0.05, down: 0.10, soft: 0.005, ends: [-2.3, 1.85, 0.5] },
      { at: [[-1.0, 0.470], [1.0, 0.340]], high: 0.017, up: 0.09, down: 0.04, soft: 0.005, ends: [-0.95, 0.95, 0.3] },
    ],
    hood: [{ at: [[0.9, 0.46], [2.1, 0.32]], high: 0.016, up: 0.05, down: 0.22, soft: 0.008, ends: [0.95, 2.1, 0.4] }],
    tail: [{ at: [[0, 0.962], [0.85, 0.970]], high: 0.012, up: 0.03, down: 0.06, soft: 0.004 }],
  },
};

/** Where the front seats are, [x, y, z] on the left, and the bench behind them. */
const [SEAT, BENCH] = [[0.37, 0.470, -0.08], { y: 0.48, z: -0.76, wide: 1.16 }];
/** The steering wheel, close enough for bent elbows. */
const WHEEL = steering([SEAT[0], SEAT[1] - 0.015, SEAT[2] - 0.07]);
const [LEATHER, LINING] = [0x7d5c47, 0x26221f];
const cockpit = opening([[0, 0.845], [0.36, 0.800], [0.60, 0.735], [0.745, 0.665, 0.05], [0.755, -0.2], [0.735, -1.385, 0.16], [0, -1.405]]);
const screen = standing({
  foot: (u) => [0.735 * u, 0.930 - 0.008 * u * u, 0.915 - 0.205 * u * u],
  head: (u) => [0.590 * u, 1.352 - 0.034 * u ** 2.4, 0.265 - 0.145 * u * u],
});

/** Upper and lower edge of the headlamps: w from the middle outwards, height. */
const brow = curve([[0.44, 0.706], [0.7, 0.726], [0.95, 0.752], [1.15, 0.782]]);
const sole = curve([[0.44, 0.662], [0.7, 0.654], [0.95, 0.690], [1.15, 0.752]]);
const light = (from, to) => [[from, sole(from) + 0.044, 0.006], [to, sole(to) + 0.044, 0.006], [to - 0.006, sole(to) + 0.010, 0.006], [from - 0.006, sole(from) + 0.010, 0.006]];

/** The end of an exhaust pipe. */
const ring = (w, y, r) => evenly(0, 2 * Math.PI, 10).slice(1).map((a) => [w + r * Math.cos(a), y + r * Math.sin(a)]);

const dressed = (s) => [
  cockpit.cut,
  arches(s, { skirt: [[-2.5, 0.30], [-1.75, 0.225], [0, 0.205], [1.75, 0.190], [2.4, 0.200]] }),
  // the face
  patch(s, 'nose', [[0.45, brow(0.45), 0.008], ...[0.6, 0.8, 1.0].map((w) => [w, brow(w)]), [1.13, brow(1.13), 0.008], ...[1.0, 0.85, 0.65].map((w) => [w, sole(w)]), [0.45, sole(0.45), 0.014]], {
    depth: 0.014, inner: [
      { in: above((w) => brow(w) - 0.012), material: 'headlight', depth: 0.004 },
      { in: light(0.555, 0.620), material: 'headlight', depth: 0.020, wall: 'chrome' },
      { in: light(0.650, 0.715), material: 'headlight', depth: 0.020, wall: 'chrome' },
      { in: light(0.745, 0.810), material: 'headlight', depth: 0.020, wall: 'chrome' },
      { in: between([0.845, 1.02]), material: 'indicator', depth: 0.010 },
    ],
  }),
  patch(s, 'nose', [[0, 0.555], [0.50, 0.548, 0.03], [0.60, 0.400, 0.05], [0.52, 0.262, 0.04], [0, 0.255]], {
    middle: true, material: 'dull', depth: 0.03, edge: { wide: 0.009, material: 'chrome' }, inner: [{ in: slats([0.310, 0.358, 0.406, 0.454, 0.502], 0.014), material: 'gloss', depth: 0.012 }],
  }),
  patch(s, 'nose', [[0.74, 0.520, 0.03], [0.93, 0.550, 0.03], [0.89, 0.290, 0.04], [0.72, 0.250, 0.04]], { material: 'dull', depth: 0.026 }),
  patch(s, 'top', [[0.26, 1.42, 0.02], [0.40, 1.40, 0.02], [0.43, 1.16, 0.03], [0.31, 1.14, 0.03]], { material: 'dull', depth: 0.012 }),
  // the back: two long lamps with bright bars across, and the plate low down
  patch(s, 'tail', [[0.33, 0.922, 0.010], [0.80, 0.932], [1.03, 0.941, 0.015], [1.00, 0.792, 0.04], [0.80, 0.768, 0.03], [0.355, 0.790, 0.020]], {
    depth: 0.012, step: 0.03, inner: [
      { in: [[0.36, 0.900, 0.006], [0.80, 0.908], [1.3, 0.915], [1.3, 0.872], [0.80, 0.870], [0.36, 0.868, 0.006]], material: 'taillight', depth: 0.018, wall: 'taillight' },
      { in: [[0.50, 0.856, 0.006], [0.80, 0.858], [1.3, 0.860], [1.3, 0.826], [0.80, 0.822], [0.50, 0.824, 0.006]], material: 'brakelight', depth: 0.018, wall: 'taillight' },
      { in: [[0.56, 0.810, 0.006], [0.80, 0.808], [1.3, 0.812], [1.3, 0.70], [0.56, 0.794, 0.006]], material: 'indicator', depth: 0.018, wall: 'taillight' },
      { in: [[0.385, 0.856, 0.006], [0.475, 0.856, 0.006], [0.475, 0.812, 0.006], [0.385, 0.814, 0.006]], material: 'reverselight', depth: 0.018, wall: 'chrome' },
    ],
  }),
  patch(s, 'tail', [[0, 0.985], [0.19, 0.985, 0.004], [0.19, 0.972, 0.004], [0, 0.972]], { middle: true, material: 'brakelight', depth: 0.003 }),
  patch(s, 'tail', [[0, 0.660], [0.27, 0.660, 0.03], [0.23, 0.480, 0.03], [0, 0.480]], { middle: true, material: 'paint', depth: 0.020, tint: HOLLOW }),
  patch(s, 'tail', [[0, 0.430], [0.60, 0.430, 0.03], [0.70, 0.350, 0.03], [0.76, 0.10], [0, 0.10]], {
    middle: true, material: 'dull',
    inner: [0.565, 0.455].flatMap((w) => [{ in: ring(w, 0.340, 0.034), material: 'gloss', depth: 0.03 }, { in: ring(w, 0.340, 0.046), material: 'chrome' }]),
  }),
  patch(s, 'tail', [[0.76, 0.500, 0.008], [0.96, 0.510, 0.008], [0.96, 0.486, 0.008], [0.76, 0.476, 0.008]], { material: 'reflector' }),
  // joints
  doors(s, { posts: [[[0.29, 0.800], [0.5, 0.850], [0.72, 0.845], [0.94, 0.790]], [[0.31, -0.600], [0.48, -0.640], [0.70, -0.680], [0.95, -0.690]]], low: 0.312 }),
  joint(s, 'top', [[0.690, 0.99], [0.735, 1.2], [0.755, 1.45], [0.757, 1.65], [0.750, 1.85]]),
  joint(s, 'nose', [[-0.1, 0.728], [0.3, 0.726], [0.46, 0.720]]),
  joint(s, 'tail', [[-0.1, 0.720], [0.92, 0.728]]),
];

/** The edge of the opening and the inside of a door: ways into the car, [metres inwards, metres down], see opening(). */
const DOOR = [[LINING, [[-0.016, 0.008], [-0.010, -0.009], [0.006, -0.014], [0.030, -0.010], [0.052, 0.020]]], [LEATHER, [[0.052, 0.020], [0.060, 0.30]]], [LINING, [[0.060, 0.30], [0.060, 0.70]]]];
/** Seats, dashboard, folded top, floor, mirror and sun visors. */
const furniture = () => [
  ...board({ at: [0.905, 0.46], deep: 0.40, wide: 1.40, driver: SEAT[0], color: LINING }), folded([0.955, -1.23], [1.36, 0.13, 0.34]),
  ...[1, -1].map((side) => seat([side * SEAT[0], ...SEAT.slice(1)], { color: LEATHER, leather: true, wide: 0.52 })), seat([0, BENCH.y, BENCH.z], { color: LEATHER, leather: true, wide: BENCH.wide, back: 0.44, rests: [] }),
  inColor(LEATHER, ...[1, -1].map((side) => box(0.17, 0.56, 0.54, side * 0.645, 0.54, -1.16))), // beside the bench, over the rear wheels
  inColor(COLOR.trim, wheelAt(WHEEL)), inColor(LINING, put(new THREE.PlaneGeometry(1.46, 2.10).rotateX(-Math.PI / 2), 0, 0.262, -0.30)),
  inColor(LINING, put(cushion(0.235, 0.065, 0.03, 4, [2, 1, 1]), 0, 1.290, 0.215, 0.1), ...[1, -1].map((side) => put(cushion(0.34, 0.012, 0.13, 6, [1, 1, 1]), side * 0.30, 1.322, 0.150, 0.20))),
];
const travelers = () => [
  ...traveler({ seat: SEAT, reach: onWheel(...WHEEL), knees: [[0.51, 0.63, 0.36], [0.25, 0.63, 0.36]], turn: -0.06, nod: 0.04, lean: 0.20, ...TRAVELERS.driver }),
  // she has her arm on the door and looks across to the sea
  ...traveler({ seat: [-SEAT[0], ...SEAT.slice(1)], reach: [[-0.30, 0.640, 0.16], [-0.790, 0.995, 0.14]], knees: [[-0.27, 0.65, 0.36], [-0.47, 0.63, 0.36]], turn: 0.55, nod: -0.04, ...TRAVELERS.passenger }),
];
/** The same people from further away. */
const plainer = (list, off) => simpler(list.map(([shape, finish]) => (finish === 'gloss' ? inColor(0x0b0c0d, ...shapes(shape).map((g) => g.clone())) : [shape, finish])), { off, crease: 0.8, colored: () => true, soft: () => true });

export const convertible = (size) => {
  const people = travelers();
  return car({
    lines, dress: dressed, wheels: { rim: 0.252, style: { spokes: 5, twin: 0.44, wide: [0.036, 0.042], face: 0x9a9ea2 } }, fine: { eye: 0.62 },
    half: (s) => [...screen.half, ...cockpit.lining(s, DOOR), ...mirror(s, { at: [0.900, 0.60], size: [0.205, 0.125, 0.12], up: 0.075 }), handle(s, [0.795, -0.52])],
    whole: (s) => [
      ...screen.whole, ...furniture(), ...plate(0.570, face(s, 0.570, -1) + 0.014, -1), ...plate(0.385, face(s, 0.385, 1) + 0.006, 1),
      dovemont(face(s, 0.635, 1), 0.635, 1, 1.1), dovemont(face(s, 0.850, -1), 0.850, -1, 1.3),
    ],
    own: (s, level) => {
      const who = level ? plainer(people, [0.018, 0.06][level - 1]) : people;
      return level < 2 ? { whole: [screen.glass(level)], people: who } : { whole: [screen.glass(level), ...who] }; // from far away they are just two spots, and stay in a parked car
    },
    off: [0.0135, 0.06], // two people, seats and a dashboard in full view are much to draw, so the rest has to be a little plainer from further away
  }, size);
};
