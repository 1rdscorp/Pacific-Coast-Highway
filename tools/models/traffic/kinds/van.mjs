// Tarnwick Gannet, a minivan of no real brand, with the face of its maker: see sedan2.mjs. A short hood runs on into the windshield, and the doors behind slide back on a rail.
import { curve } from '../../shared/curves.mjs';
import { tarnwick } from '../badges.mjs';
import { car } from '../car.mjs';
import { arches, between, doors, HOLLOW, joint, patch, slats } from '../dress.mjs';
import { face, fin, handle, highLamp, mirror, plate, roofRail, spoiler, wiper } from '../fittings.mjs';
import { WEARS } from '../people.mjs';
import { backWindow, sideWindows, windshield } from '../windows.mjs';

const lines = {
  height: 1.74,
  arches: [{ y: 0.368, r: 0.396 }, { y: 0.366, r: 0.396 }], flare: 0.016,
  barrel: 0.09, widest: 0.70, hollow: 0.018,
  deck: [[-2.9, 1.170], [-2.2, 1.160], [-1.0, 1.130], [0, 1.105], [0.8, 1.088], [1.3, 1.078], [1.6, 1.058], [1.85, 1.016], [2.1, 0.955], [2.35, 0.874], [2.6, 0.77]],
  crest: [[-2.7, 1.045], [-1.5, 1.010], [0, 0.965], [1.2, 0.940], [1.9, 0.890], [2.4, 0.815]],
  belt: [[-2.6, 1.135], [-1.0, 1.100], [0, 1.075], [0.8, 1.055], [1.3, 1.040], [1.62, 1.028]],
  rocker: [[-1.6, 0.385], [0, 0.365], [1.6, 0.355]],
  hem: [[-2.8, 0.34], [-2.3, 0.265], [-1.9, 0.20], [-1.1, 0.172], [1.1, 0.168], [1.9, 0.178], [2.5, 0.215]],
  nose: [[0.17, 2.34], [0.28, 2.430], [0.41, 2.480], [0.56, 2.500], [0.68, 2.498], [0.77, 2.480], [0.84, 2.440], [0.92, 2.35], [1.02, 2.17]],
  tail: [[0.22, 2.56], [0.34, 2.645], [0.46, 2.682], [0.60, 2.690], [0.69, 2.680], [0.75, 2.652], [0.80, 2.630], [0.92, 2.622], [1.06, 2.620], [1.18, 2.608], [1.32, 2.57]],
  hip: [[-2.6, 0.948], [-2.1, 0.968], [-1.515, 0.979], [-0.7, 0.975], [0.3, 0.972], [1.0, 0.974], [1.515, 0.977], [2.0, 0.950], [2.4, 0.905]],
  lean: [[-2.7, 0.36], [-1.5, 0.32], [0, 0.32], [1.2, 0.36], [1.8, 0.48], [2.4, 0.60]],
  crown: [[-2.7, 0.01], [-1.0, 0], [1.1, 0], [1.5, 0.03], [1.9, 0.055], [2.6, 0.065]],
  edge: [[-2.7, 0.04], [-1.0, 0.035], [1.2, 0.045], [1.6, 0.07], [2.2, 0.08], [2.5, 0.075]],
  corner: { front: [0.57, 1.98, 0.33, 0.15, 0.05], rear: [0.66, -2.32, 0.21, 0.050, 0.03] },
  house: [-2.55, 1.58],
  roof: [[-2.7, 1.650], [-2.3, 1.688], [-1.7, 1.720], [-0.9, 1.738], [-0.1, 1.738], [0.3, 1.724], [0.6, 1.698], [0.9, 1.655]],
  wind: [[0.86, 1.900], [1.02, 1.668], [1.14, 1.485], [1.28, 1.260], [1.42, 1.020], [1.55, 0.790], [1.66, 0.580], [1.76, 0.36]],
  back: [[0.95, 2.618], [1.15, 2.606], [1.28, 2.572], [1.42, 2.520], [1.56, 2.455], [1.70, 2.38], [1.80, 2.32]],
  tuck: [[-2.7, 0.060], [-2.3, 0.028], [-1.8, 0.006], [-1.3, 0], [0.9, 0], [1.4, 0.015], [1.8, 0.04]],
  tumble: [0.18, 0.22], pillar: [0.055, 0.095], bow: { front: 0.18, rear: 0.045 }, camber: 0.085,
  groove: (x, z) => 0.004 + 0.02 * Math.max(0, Math.min(1, (-2.1 - z) / 0.35)) + 0.05 * Math.max(0, Math.min(1, (z - 1.45) / 0.2)),
  creases: {
    side: [
      { at: [[-2.6, 0.960], [-1.0, 0.915], [1.0, 0.840], [2.2, 0.765]], high: 0.012, up: 0.05, down: 0.10, soft: 0.006, ends: [-2.45, 2.0, 0.5] },
      { at: [[-1.1, 0.530], [1.1, 0.450]], high: 0.013, up: 0.08, down: 0.05, soft: 0.006, ends: [-1.05, 1.05, 0.3] },
    ],
    nose: [{ at: [[0, 0.660], [0.9, 0.665]], high: 0.010, up: 0.10, down: 0.05, soft: 0.006 }],
    hood: [{ at: [[1.4, 0.62], [2.3, 0.44]], high: 0.012, up: 0.05, down: 0.25, soft: 0.008, ends: [1.45, 2.3, 0.35] }],
    tail: [{ at: [[0, 1.085], [0.9, 1.090]], high: 0.010, up: 0.03, down: 0.08, soft: 0.005 }],
  },
};

/** The line of light: its height at w. The lamps hang below it. */
const beam = curve([[0, 0.796], [0.5, 0.801], [0.9, 0.830], [1.2, 0.870]]);
const along = (off, ...ws) => ws.map((w) => [w, beam(w) + off]);
/** One of the two lights in a headlamp. */
const light = (from, to) => [[from, beam(from) - 0.036, 0.008], [to, beam(to) - 0.036, 0.008], [to - 0.008, beam(to) - 0.092, 0.008], [from + 0.004, beam(from) - 0.092, 0.008]];

const dressed = (s) => [
  arches(s, { clad: 0.012, skirt: [[-2.7, 0.35], [-1.95, 0.285], [0, 0.262], [1.95, 0.245], [2.5, 0.255]] }),
  sideWindows(s, { rear: [[-2.22, 1, 0.07], [-2.40, 0.30, 0.07], [-2.37, 0, 0.03]], posts: [[1.02, 0.020, 0.30], [0.36, 0.045, 0.10], [-0.98, 0.050, 0.03]] }),
  windshield(s), backWindow(s, { foot: 1.180, head: 1.600, side: [0.032, 0.035], round: 0.06 }),
  // the face
  patch(s, 'nose', [...along(0.020, 0, 0.3, 0.6, 0.9, 1.13), ...along(-0.020, 1.13, 0.9, 0.6, 0.3, 0)], {
    middle: true, material: 'gloss', depth: 0.004, inner: [{ in: (w, y) => Math.abs(y - beam(w)) - 0.008, material: 'headlight', depth: 0.008 }],
  }),
  patch(s, 'nose', [[0.56, beam(0.56) - 0.018], ...along(-0.018, 0.8, 1.0), [1.13, beam(1.13) - 0.018], [1.06, beam(1.06) - 0.085, 0.02], [0.88, beam(0.88) - 0.112, 0.03], [0.59, beam(0.59) - 0.108, 0.02]], {
    depth: 0.014, inner: [
      { in: light(0.61, 0.715), material: 'headlight', depth: 0.022, wall: 'chrome' },
      { in: light(0.75, 0.855), material: 'headlight', depth: 0.022, wall: 'chrome' },
      { in: between([0.91, 1.05]), material: 'indicator', depth: 0.010 },
    ],
  }),
  patch(s, 'nose', [[0, 0.590], [0.56, 0.590, 0.03], [0.70, 0.370, 0.05], [0.62, 0.290, 0.03], [0, 0.285]], {
    middle: true, material: 'dull', depth: 0.03, inner: [{ in: slats([0.350, 0.410, 0.470, 0.530], 0.018), material: 'gloss', depth: 0.012 }],
  }),
  patch(s, 'nose', [[0.90, 0.640, 0.02], [0.965, 0.650, 0.02], [0.955, 0.320, 0.02], [0.80, 0.290, 0.03]], { material: 'dull', depth: 0.024 }),
  // the back: the line runs below the window and ends in hooks at the corners
  patch(s, 'tail', [[0.44, 1.138], [0.80, 1.144], [1.070, 1.156, 0.015], [1.055, 0.880, 0.05], [0.95, 0.850, 0.04], [0.78, 0.872, 0.05], [0.740, 1.076, 0.03], [0.44, 1.086]], {
    material: 'taillight', depth: 0.006, inner: [
      { in: [[0.40, 1.17], [0.58, 1.17], [0.58, 1.05], [0.40, 1.05]], material: 'reverselight', depth: 0.008 },
      { in: [[0.785, 1.128, 0.01], [1.4, 1.140], [1.4, 1.000], [0.800, 1.000, 0.01]], material: 'brakelight', depth: 0.012, wall: 'taillight' },
      { in: [[0.70, 0.975], [1.4, 0.975], [1.4, 0.82], [0.70, 0.82]], material: 'indicator', depth: 0.010, wall: 'taillight' },
    ],
  }),
  patch(s, 'tail', [[0, 1.136], [0.45, 1.138], [0.45, 1.086], [0, 1.084]], { middle: true, material: 'gloss', depth: 0.006 }),
  patch(s, 'tail', [[0, 1.010], [0.26, 1.010, 0.03], [0.24, 0.835, 0.03], [0, 0.835]], { middle: true, material: 'paint', depth: 0.020, tint: HOLLOW }),
  patch(s, 'tail', [[0, 0.690], [0.56, 0.690], [0.56, 0.665, 0.01], [0, 0.665]], { middle: true, material: 'dull' }),
  patch(s, 'tail', [[0, 0.440], [0.72, 0.440, 0.03], [0.86, 0.350, 0.03], [0.90, 0.10], [0, 0.10]], { middle: true, material: 'dull' }),
  patch(s, 'tail', [[0.86, 0.560, 0.008], [1.06, 0.568, 0.008], [1.06, 0.542, 0.008], [0.86, 0.534, 0.008]], { material: 'reflector' }),
  // joints: the front door, the sliding door behind it, and the rail that this one runs on
  doors(s, { posts: [[[0.34, 0.965], [0.6, 1.010], [0.9, 1.005], [1.05, 0.975]], [[0.34, 0.345], [0.7, 0.340], [0.95, 0.332], [1.1, 0.315]], [[0.36, -0.985], [0.60, -1.000], [0.85, -1.005], [1.1, -1.010]]], low: 0.372 }),
  joint(s, 'side', [[-1.02, 0.985], [-1.6, 0.990], [-2.30, 1.002]]),
  joint(s, 'top', [[0.770, 1.62], [0.790, 1.75], [0.790, 1.9], [0.775, 2.05]]),
  joint(s, 'tail', [[-0.1, 0.742], [0.64, 0.742, 0.04], [0.695, 0.85], [0.690, 1.0], [0.680, 1.08]]),
];

export const van = (size) => car({
  lines, dress: dressed, wheels: { rim: 0.236, style: { spokes: 9, wide: [0.026, 0.050] } }, fine: { across: 38, longest: 0.18, eye: 0.66 },
  cabin: { rows: [{ z: 0.62, y: 0.70, seats: [0.42, -0.42] }, { z: -0.42, y: 0.72, seats: [0.42, -0.42] }, { z: -1.62, y: 0.72, bench: 1.24 }], dash: { deep: 0.72 } },
  people: [{ row: 0, seat: 0, wears: { ...WEARS.driver, shirt: 0x7a2f2a, hair: 0x4a3a2c } }, { row: 0, seat: 1, wears: { ...WEARS.passenger, turn: 0.3 } }],
  half: (s) => [
    ...mirror(s, { at: [1.075, 1.10], size: [0.22, 0.165, 0.13], finish: 'gloss' }), handle(s, [0.945, 0.44]), handle(s, [0.955, 0.20]),
    roofRail(s, { from: -2.05, to: 0.25, x: 0.610, high: 0.032 }), spoiler(s, { z: -2.24, long: 0.19, wide: 0.62, bow: 0.04 }),
  ],
  whole: (s) => [
    ...plate(0.920, face(s, 0.920, -1) + 0.012, -1), ...plate(0.440, face(s, 0.440, 1) + 0.004, 1), fin(s, -1.55), wiper(s, -1, [0.02, 1.195], [0.38, 1.215]),
    highLamp(s, { y: 1.632, wide: 0.34 }), tarnwick(face(s, 0.722, 1), 0.722, 1, 1.1), tarnwick(face(s, 1.110, -1) + 0.006, 1.103, -1),
  ],
}, size);
