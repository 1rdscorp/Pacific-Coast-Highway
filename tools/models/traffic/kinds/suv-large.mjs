// Stavelock Merganser, a full-size SUV of no real brand. Stavelock has two rectangular lights on top of one another on each side, one bar between them, and square shoulders.
import { stavelock } from '../badges.mjs';
import { car } from '../car.mjs';
import { arches, between, doors, HOLLOW, joint, patch, slats } from '../dress.mjs';
import { face, fin, handle, highLamp, mirror, plate, roofRail, spoiler, wiper } from '../fittings.mjs';
import { WEARS } from '../people.mjs';
import { backWindow, sideWindows, windshield } from '../windows.mjs';

const lines = {
  height: 1.87,
  arches: [{ y: 0.422, r: 0.462 }, { y: 0.420, r: 0.462 }], flare: 0.022,
  barrel: 0.06, widest: 0.82, hollow: 0.020,
  deck: [[-3.1, 1.330], [-2.6, 1.318], [-1.5, 1.295], [-0.5, 1.275], [0.5, 1.258], [0.95, 1.250], [1.2, 1.240], [1.6, 1.222], [2.0, 1.198], [2.3, 1.168], [2.6, 1.12]],
  crest: [[-2.9, 1.200], [-1.5, 1.180], [0, 1.158], [1.1, 1.140], [2.0, 1.118], [2.5, 1.090]],
  belt: [[-2.8, 1.290], [-1.5, 1.272], [-0.5, 1.250], [0.5, 1.230], [0.95, 1.218], [1.2, 1.214]],
  rocker: [[-1.7, 0.47], [0, 0.45], [1.7, 0.44]],
  hem: [[-3.0, 0.42], [-2.5, 0.36], [-2.05, 0.28], [-1.2, 0.235], [1.2, 0.235], [1.95, 0.255], [2.5, 0.29]],
  nose: [[0.22, 2.38], [0.33, 2.465], [0.46, 2.505], [0.62, 2.520], [0.80, 2.522], [0.98, 2.516], [1.08, 2.500], [1.14, 2.470], [1.20, 2.39], [1.30, 2.22]],
  tail: [[0.28, 2.71], [0.38, 2.785], [0.50, 2.822], [0.64, 2.830], [0.74, 2.822], [0.79, 2.796], [0.84, 2.768], [0.95, 2.760], [1.10, 2.758], [1.25, 2.746], [1.40, 2.71]],
  hip: [[-2.8, 0.985], [-2.2, 0.998], [-1.535, 1.003], [-0.7, 1.000], [0.3, 0.998], [1.0, 1.000], [1.535, 1.003], [2.0, 0.992], [2.45, 0.965]],
  lean: [[-2.8, 0.40], [-1.5, 0.34], [-0.7, 0.32], [0.8, 0.32], [1.5, 0.34], [2.4, 0.40]],
  crown: [[-2.8, 0.01], [-1.0, 0], [0.8, 0], [1.2, 0.012], [1.7, 0.026], [2.5, 0.032]],
  edge: [[-2.8, 0.035], [-1.0, 0.035], [0.9, 0.04], [1.2, 0.05], [2.0, 0.055], [2.5, 0.05]],
  corner: { front: [0.67, 2.12, 0.26, 0.075, 0.035], rear: [0.74, -2.50, 0.18, 0.030, 0.03] },
  house: [-2.70, 1.14],
  roof: [[-2.8, 1.795], [-2.4, 1.826], [-1.8, 1.852], [-1.0, 1.866], [-0.3, 1.866], [0.1, 1.856], [0.4, 1.834], [0.7, 1.795]],
  wind: [[1.05, 1.350], [1.18, 1.190], [1.30, 1.040], [1.45, 0.850], [1.60, 0.655], [1.75, 0.455], [1.87, 0.270], [1.98, 0.05]],
  back: [[1.0, 2.752], [1.25, 2.742], [1.35, 2.722], [1.5, 2.680], [1.65, 2.632], [1.8, 2.580], [1.95, 2.52]],
  tuck: [[-2.8, 0.045], [-2.4, 0.018], [-1.8, 0], [0, 0], [0.9, 0], [1.3, 0.02]],
  tumble: [0.13, 0.17], pillar: [0.050, 0.075], bow: { front: 0.12, rear: 0.030 }, camber: 0.065,
  groove: (x, z) => 0.004 + 0.02 * Math.max(0, Math.min(1, (-2.25 - z) / 0.35)),
  creases: {
    side: [
      { at: [[-2.8, 1.080], [0, 1.062], [2.4, 1.030]], high: 0.012, up: 0.05, down: 0.09, soft: 0.006, ends: [-2.6, 2.15, 0.4] },
      { at: [[-1.1, 0.640], [1.1, 0.600]], high: 0.015, up: 0.06, down: 0.06, soft: 0.006, ends: [-1.05, 1.05, 0.25] },
    ],
    hood: [{ at: [[1.0, 0.66], [2.4, 0.56]], high: 0.018, up: 0.04, down: 0.30, soft: 0.008, ends: [0.9, 2.45, 0.35] }],
    tail: [{ at: [[0, 1.215], [0.95, 1.215]], high: 0.012, up: 0.03, down: 0.08, soft: 0.005 }],
  },
};

/** A rectangle with round corners: from and to are its left and right, low and high its lower and upper edge. */
const box = (from, to, low, high, r = 0.012) => [[from, high, r], [to, high, r], [to, low, r], [from, low, r]];

const dressed = (s) => [
  arches(s, { clad: 0.045, skirt: [[-2.8, 0.44], [-2.1, 0.40], [-1.1, 0.365], [1.1, 0.360], [1.9, 0.37], [2.5, 0.38]] }),
  sideWindows(s, { rear: [[-2.36, 1, 0.06], [-2.52, 0.25, 0.06], [-2.50, 0, 0.03]], posts: [[-0.14, 0.050, 0.06], [-1.20, 0.055, 0.04]], head: 0.045 }),
  windshield(s), backWindow(s, { foot: 1.350, head: 1.705, side: [0.030, 0.030], round: 0.04 }),
  // the face: a black panel from side to side with the lamps at its ends, slats and the bar between them
  patch(s, 'nose', box(0.665, 1.080, 0.855, 1.105, 0.02), {
    depth: 0.012, inner: [
      { in: box(0.690, 0.880, 1.000, 1.080, 0.010), material: 'headlight', depth: 0.026, wall: 'chrome' },
      { in: box(0.690, 0.880, 0.880, 0.960, 0.010), material: 'headlight', depth: 0.026, wall: 'chrome' },
      { in: box(0.920, 0.990, 0.880, 1.080, 0.010), material: 'indicator', depth: 0.018 },
    ],
  }),
  patch(s, 'nose', [[0, 1.022], [0.667, 1.022], [0.667, 0.938], [0, 0.938]], { middle: true, material: 'silver' }),
  patch(s, 'nose', [[0, 1.105], [0.667, 1.105], [0.667, 0.790, 0.03], [0.60, 0.750, 0.03], [0, 0.750]], {
    middle: true, material: 'dull', depth: 0.035, inner: [{ in: slats([0.800, 0.848, 0.896, 1.064], 0.020), material: 'gloss', depth: 0.014 }],
  }),
  patch(s, 'nose', [[0, 0.600], [0.60, 0.600, 0.03], [0.66, 0.470, 0.04], [0, 0.470]], {
    middle: true, material: 'dull', depth: 0.03, inner: [{ in: slats([0.535], 0.022), material: 'gloss', depth: 0.012 }],
  }),
  patch(s, 'nose', [[0.76, 0.660, 0.03], [1.02, 0.680, 0.03], [1.00, 0.480, 0.04], [0.74, 0.460, 0.04]], { material: 'dull', depth: 0.022, inner: [
    { in: box(0.80, 0.93, 0.555, 0.600, 0.008), material: 'headlight', depth: 0.012, wall: 'chrome' },
  ] }),
  patch(s, 'nose', [[0, 0.430], [0.62, 0.430, 0.02], [0.54, 0.330, 0.03], [0, 0.325]], { middle: true, material: 'silver' }),
  // the back: upright lamps at the corners
  patch(s, 'tail', [[0.735, 1.290, 0.02], [1.020, 1.290, 0.03], [1.020, 0.860, 0.03], [0.775, 0.860, 0.03], [0.740, 1.000, 0.05]], {
    material: 'taillight', depth: 0.006, inner: [
      { in: box(0.790, 0.985, 1.090, 1.250, 0.010), material: 'brakelight', depth: 0.012, wall: 'taillight' },
      { in: box(0.790, 0.985, 0.990, 1.065, 0.010), material: 'indicator', depth: 0.012, wall: 'taillight' },
      { in: box(0.805, 0.985, 0.890, 0.965, 0.010), material: 'reverselight', depth: 0.012, wall: 'taillight' },
    ],
  }),
  patch(s, 'tail', [[0, 1.090], [0.62, 1.090, 0.012], [0.62, 1.030, 0.012], [0, 1.030]], { middle: true, material: 'silver' }),
  patch(s, 'tail', [[0, 1.000], [0.26, 1.000, 0.03], [0.24, 0.820, 0.03], [0, 0.820]], { middle: true, material: 'paint', depth: 0.022, tint: HOLLOW }),
  patch(s, 'tail', [[0, 0.640], [0.80, 0.640, 0.03], [0.98, 0.700, 0.04], [1.5, 0.700], [1.5, 0.25], [0, 0.25]], { middle: true, material: 'dull', inner: [
    { in: box(0.68, 0.90, 0.565, 0.597, 0.008), material: 'reflector' },
    { in: [[-0.5, 0.505], [0.50, 0.505, 0.02], [0.46, 0.410, 0.02], [-0.5, 0.410]], material: 'silver' },
  ] }),
  // joints
  doors(s, { posts: [[[0.42, 0.960], [0.7, 0.985], [1.0, 0.980], [1.22, 0.950]], [[0.42, -0.135], [0.8, -0.138], [1.0, -0.140], [1.24, -0.148]], [[0.44, -0.960], [0.60, -1.010], [0.80, -1.105], [1.0, -1.180], [1.26, -1.225]]], low: 0.43 }),
  joint(s, 'top', [[0.840, 1.16], [0.860, 1.35], [0.872, 1.6], [0.878, 1.9], [0.880, 2.26]]),
  joint(s, 'nose', [[-0.1, 1.122], [0.5, 1.122], [0.95, 1.120], [1.15, 1.118]]),
  joint(s, 'tail', [[-0.1, 0.770], [0.66, 0.770, 0.04], [0.715, 0.88], [0.715, 1.1], [0.715, 1.29]]),
];

export const suvLarge = (size) => car({
  lines, dress: dressed, wheels: { rim: 0.282, style: { spokes: 6, wide: [0.066, 0.092] } }, fine: { across: 38, longest: 0.18 },
  cabin: { floor: 0.45, rows: [{ z: 0.10, y: 0.840, seats: [0.42, -0.42] }, { z: -0.86, y: 0.86, seats: [0.42, -0.42] }, { z: -1.78, y: 0.88, bench: 1.30 }] },
  people: [{ row: 0, seat: 0, wears: { ...WEARS.worker, shirt: 0x8d8a80, shades: true } }],
  half: (s) => [
    ...mirror(s, { at: [1.255, 0.82], size: [0.25, 0.20, 0.14], finish: 'gloss' }), handle(s, [1.105, -0.03]), handle(s, [1.115, -1.05]),
    roofRail(s, { from: -2.25, to: 0.05, x: 0.660, high: 0.040 }), spoiler(s, { z: -2.42, long: 0.20, wide: 0.68, bow: 0.035 }),
  ],
  whole: (s) => [
    ...plate(0.900, face(s, 0.900, -1) + 0.014, -1), ...plate(0.560, face(s, 0.560, 1) + 0.006, 1), fin(s, -1.75), wiper(s, -1, [0.02, 1.375], [0.40, 1.395]),
    highLamp(s, { y: 1.755, wide: 0.36 }), stavelock(face(s, 0.980, 1) + 0.004, 0.980, 1, 1.5, 'gloss'), stavelock(face(s, 1.060, -1) - 0.004, 1.060, -1, 1.1, 'gloss'),
  ],
}, size);
