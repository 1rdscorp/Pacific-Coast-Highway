// Merrowby Turnstone, a compact SUV of no real brand. Merrowby has a wide grille of plain slats in a thin bright frame, and slim lamps under a bright brow.
import { curve } from '../../shared/curves.mjs';
import { merrowby } from '../badges.mjs';
import { car } from '../car.mjs';
import { above, arches, between, doors, HOLLOW, joint, patch, slats } from '../dress.mjs';
import { face, fin, handle, highLamp, mirror, plate, roofRail, spoiler, wiper } from '../fittings.mjs';
import { backWindow, sideWindows, windshield } from '../windows.mjs';

const lines = {
  height: 1.66,
  arches: [{ y: 0.380, r: 0.405 }, { y: 0.377, r: 0.405 }], flare: 0.018,
  barrel: 0.10, widest: 0.72, hollow: 0.022,
  deck: [[-2.6, 1.262], [-2.2, 1.235], [-1.5, 1.188], [-0.7, 1.152], [0, 1.132], [0.6, 1.130], [0.9, 1.132], [1.2, 1.122], [1.6, 1.098], [1.9, 1.068], [2.1, 1.036], [2.4, 0.97]],
  crest: [[-2.4, 1.075], [-1.4, 1.035], [0, 0.995], [1.0, 0.985], [1.9, 0.975], [2.3, 0.955]],
  belt: [[-2.25, 1.225], [-1.5, 1.165], [-0.7, 1.122], [0, 1.098], [0.8, 1.084], [1.05, 1.082]],
  rocker: [[-1.5, 0.43], [0, 0.405], [1.5, 0.40]],
  hem: [[-2.5, 0.40], [-2.1, 0.34], [-1.7, 0.27], [-1.0, 0.235], [1.0, 0.235], [1.7, 0.25], [2.3, 0.285]],
  nose: [[0.22, 2.10], [0.32, 2.19], [0.42, 2.235], [0.55, 2.250], [0.70, 2.256], [0.86, 2.254], [0.95, 2.242], [1.02, 2.21], [1.1, 2.13], [1.2, 1.98]],
  tail: [[0.25, 2.22], [0.34, 2.290], [0.46, 2.332], [0.58, 2.344], [0.68, 2.340], [0.735, 2.315], [0.775, 2.278], [0.85, 2.266], [0.95, 2.266], [1.06, 2.268], [1.15, 2.250], [1.3, 2.20]],
  hip: [[-2.4, 0.885], [-1.9, 0.908], [-1.35, 0.914], [-0.7, 0.910], [0.2, 0.906], [0.9, 0.910], [1.35, 0.914], [1.9, 0.898], [2.3, 0.865]],
  lean: [[-2.4, 0.46], [-1.5, 0.38], [-0.7, 0.34], [0.8, 0.34], [1.4, 0.42], [2.2, 0.5]],
  crown: [[-2.4, 0.01], [-1.0, 0], [0.7, 0], [1.1, 0.03], [1.5, 0.05], [2.4, 0.055]],
  edge: [[-2.4, 0.04], [-1.0, 0.04], [0.9, 0.045], [1.2, 0.065], [1.9, 0.075], [2.3, 0.07]],
  corner: { front: [0.54, 1.78, 0.32, 0.12, 0.045], rear: [0.58, -1.94, 0.20, 0.050, 0.03] },
  house: [-2.2, 1.0],
  roof: [[-2.3, 1.560], [-2.0, 1.604], [-1.6, 1.634], [-1.0, 1.653], [-0.5, 1.655], [-0.1, 1.646], [0.2, 1.624], [0.5, 1.590]],
  wind: [[0.95, 1.255], [1.08, 1.068], [1.2, 0.895], [1.35, 0.675], [1.5, 0.450], [1.6, 0.295], [1.75, 0.05]],
  back: [[0.9, 2.265], [1.05, 2.255], [1.15, 2.232], [1.3, 2.160], [1.45, 2.075], [1.6, 1.985], [1.75, 1.89]],
  tuck: [[-2.3, 0.06], [-2.0, 0.032], [-1.6, 0.010], [-1.2, 0], [0, 0], [0.8, 0], [1.2, 0.02]],
  tumble: [0.22, 0.26], pillar: [0.060, 0.10], bow: { front: 0.15, rear: 0.045 }, camber: 0.11,
  groove: (x, z) => 0.004 + 0.02 * Math.max(0, Math.min(1, (-1.75 - z) / 0.35)),
  creases: {
    side: [
      { at: [[-2.3, 0.915], [-1.0, 0.890], [1.0, 0.868], [2.2, 0.865]], high: 0.011, up: 0.045, down: 0.12, soft: 0.006, ends: [-2.1, 1.95, 0.4] },
      { at: [[-1.0, 0.590], [1.0, 0.505]], high: 0.014, up: 0.08, down: 0.05, soft: 0.006, ends: [-0.95, 0.95, 0.3] },
    ],
    hood: [{ at: [[0.9, 0.50], [2.1, 0.40]], high: 0.012, up: 0.05, down: 0.25, soft: 0.008, ends: [0.7, 2.2, 0.4] }],
    tail: [{ at: [[0, 1.075], [0.8, 1.085]], high: 0.010, up: 0.03, down: 0.10, soft: 0.005 }],
  },
};

/** Upper and lower edge of the headlamps: w from the middle outwards, height. */
const brow = curve([[0.44, 0.948], [0.7, 0.958], [1.0, 0.974], [1.2, 0.986]]);
const sole = curve([[0.44, 0.862], [0.7, 0.862], [1.0, 0.895], [1.2, 0.93]]);
/** One of the two square lights in a headlamp. */
const light = (from, to) => [[from, sole(from) + 0.052, 0.008], [to, sole(to) + 0.052, 0.008], [to + 0.006, sole(to) + 0.012, 0.008], [from + 0.006, sole(from) + 0.012, 0.008]];

const dressed = (s) => [
  arches(s, { clad: 0.055, skirt: [[-2.4, 0.42], [-1.75, 0.385], [-0.95, 0.36], [0.95, 0.355], [1.75, 0.36], [2.3, 0.37]] }),
  sideWindows(s, { rear: [[-1.76, 1, 0.05], [-2.02, 0.28, 0.06], [-1.97, 0, 0.03]], posts: [[-0.13, 0.045, 0.10], [-1.03, 0.030, 0.10]] }),
  windshield(s), backWindow(s, { foot: 1.262, head: 1.515, side: [0.030, 0.030] }),
  // the face: lamps, grille, air for the radiator, fog lamps, a silver plate below
  patch(s, 'nose', [[0.455, brow(0.455), 0.015], ...[0.6, 0.8, 1.0].map((w) => [w, brow(w)]), [1.17, brow(1.17), 0.015], [1.10, sole(1.10), 0.03], ...[0.9, 0.7].map((w) => [w, sole(w)]), [0.455, sole(0.455), 0.02]], {
    depth: 0.014, inner: [
      { in: above((w) => brow(w) - 0.018), material: 'headlight', depth: 0.004 },
      { in: light(0.55, 0.635), material: 'headlight', depth: 0.020, wall: 'chrome' },
      { in: light(0.70, 0.785), material: 'headlight', depth: 0.020, wall: 'chrome' },
      { in: between([0.84, 1.05]), material: 'indicator', depth: 0.010 },
    ],
  }),
  patch(s, 'nose', [[0, 0.935], [0.425, 0.930, 0.015], [0.415, 0.760, 0.03], [0.34, 0.665, 0.04], [0, 0.655]], {
    middle: true, material: 'dull', depth: 0.03, edge: { wide: 0.011, material: 'chrome' }, inner: [{ in: slats([0.722, 0.792, 0.862], 0.030), material: 'gloss', depth: 0.010 }],
  }),
  patch(s, 'nose', [[0, 0.575], [0.50, 0.575, 0.03], [0.58, 0.47, 0.04], [0.52, 0.41, 0.03], [0, 0.405]], { middle: true, material: 'dull', depth: 0.03, inner: [{ in: slats([0.490], 0.016), material: 'gloss', depth: 0.012 }] }),
  patch(s, 'nose', [[0.68, 0.640, 0.03], [0.93, 0.680, 0.03], [0.90, 0.455, 0.04], [0.66, 0.430, 0.04]], { material: 'dull', depth: 0.022, inner: [
    { in: [[0.73, 0.580, 0.01], [0.86, 0.592, 0.01], [0.86, 0.560, 0.01], [0.73, 0.548, 0.01]], material: 'headlight', depth: 0.012, wall: 'chrome' },
  ] }),
  patch(s, 'nose', [[0, 0.372], [0.50, 0.372, 0.02], [0.44, 0.315, 0.02], [0, 0.31]], { middle: true, material: 'silver' }),
  // the back: lamps, the hollow for the license plate, a bumper of black plastic with reflectors and a silver plate
  // from w = 0.8 on the glass goes round the corner, where nobody behind the car sees it: brake lamp and turn signal begin well before that
  patch(s, 'tail', [[0.50, 1.052, 0.012], [0.98, 1.095], [1.16, 1.125, 0.02], [1.12, 0.910, 0.05], [0.93, 0.858, 0.04], [0.67, 0.868, 0.03], [0.62, 0.965, 0.03], [0.50, 0.985, 0.012]], {
    material: 'taillight', depth: 0.006, step: 0.03, inner: [
      { in: slats([1.022], 0.010), material: 'gloss' },
      { in: [[0.50, 1.022], [0.63, 1.022], [0.63, 0.94], [0.50, 0.94]], material: 'reverselight', depth: 0.006 },
      { in: [[0.60, 0.932], [1.2, 0.932], [1.2, 0.80], [0.60, 0.80]], material: 'indicator', depth: 0.006 },
      { in: [[0.64, 1.022], [1.2, 1.022], [1.2, 0.945], [0.64, 0.945]], material: 'brakelight', depth: 0.006 },
    ],
  }),
  patch(s, 'tail', [[0, 0.985], [0.25, 0.985, 0.03], [0.23, 0.805, 0.03], [0, 0.805]], { middle: true, material: 'paint', depth: 0.022, tint: HOLLOW }),
  patch(s, 'tail', [[0, 0.600], [0.74, 0.600, 0.03], [0.92, 0.66, 0.04], [1.3, 0.66], [1.3, 0.25], [0, 0.25]], { middle: true, material: 'dull', inner: [
    { in: [[0.60, 0.545, 0.008], [0.80, 0.545, 0.008], [0.80, 0.515, 0.008], [0.60, 0.515, 0.008]], material: 'reflector' },
    { in: [[-0.5, 0.465], [0.46, 0.465, 0.02], [0.42, 0.375, 0.02], [-0.5, 0.375]], material: 'silver' },
  ] }),
  // joints
  doors(s, { posts: [[[0.38, 0.845], [0.6, 0.868], [0.9, 0.86], [1.1, 0.82]], [[0.38, -0.115], [0.7, -0.120], [0.95, -0.127], [1.1, -0.14]], [[0.40, -0.835], [0.55, -0.880], [0.75, -0.965], [0.95, -1.02], [1.13, -1.045]]], low: 0.41 }),
  joint(s, 'top', [[0.735, 1.02], [0.757, 1.2], [0.777, 1.5], [0.787, 1.7], [0.80, 1.90]]),
  joint(s, 'nose', [[-0.1, 0.968], [0.3, 0.966], [0.47, 0.955]]),
  joint(s, 'tail', [[-0.1, 0.752], [0.70, 0.752, 0.04], [0.745, 0.85], [0.735, 1.0], [0.715, 1.17]]),
];

export const suv = (size) => car({
  lines, dress: dressed, wheels: { rim: 0.241, style: { spokes: 5, twin: 0.34, wide: [0.030, 0.034] } },
  cabin: { rows: [{ z: 0.10, y: 0.66, seats: [0.37, -0.37] }, { z: -0.80, y: 0.68, bench: 1.26 }] },
  half: (s) => [
    ...mirror(s, { at: [1.10, 0.70] }), handle(s, [0.945, -0.02]), handle(s, [0.955, -0.90]), roofRail(s, { from: -1.66, to: 0.05, x: 0.545 }), spoiler(s, { z: -1.84, long: 0.20, wide: 0.57 }),
  ],
  whole: (s) => [
    ...plate(0.885, face(s, 0.885, -1) + 0.014, -1), ...plate(0.49, face(s, 0.49, 1) - 0.002, 1), fin(s, -1.35), wiper(s, -1, [0.02, 1.275], [0.34, 1.295]),
    highLamp(s, { y: 1.565, wide: 0.34 }), merrowby(face(s, 1.040, -1), 1.040, -1, 1.1),
  ],
}, size);
