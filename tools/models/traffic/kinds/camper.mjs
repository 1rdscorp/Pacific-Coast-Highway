// Merrowby Shearwater, a van with a high roof that somebody lives in on weekends, of no real brand, with the face of its maker: see suv.mjs. A ladder and the spare
// wheel hang on its rear doors.
import { box } from '../../lib.mjs';
import { curve, evenly } from '../../shared/curves.mjs';
import { sheet, towards } from '../../shared/solids.mjs';
import { merrowby } from '../badges.mjs';
import { airConditioner, awning, backWall, band, curtains, ladder, roofVent, shellWall, spareWheel, wallWindow } from '../camping.mjs';
import { car } from '../car.mjs';
import { above, arches, between, joint, LIMITS, patch, slats } from '../dress.mjs';
import { COLOR, inColor, rgb } from '../finish.mjs';
import { face, handle, highLamp, mirror, plate } from '../fittings.mjs';
import { windshield } from '../windows.mjs';

const lines = {
  height: 2.64,
  arches: [{ y: 0.385, r: 0.405 }, { y: 0.385, r: 0.405 }], flare: 0.016,
  barrel: 0.025, widest: 0.95, hollow: 0,
  deck: [[-3.2, 1.480], [0.6, 1.440], [1.3, 1.405], [1.7, 1.360], [2.0, 1.300], [2.3, 1.205], [2.55, 1.105], [2.8, 0.98]],
  crest: [[-3.1, 1.360], [0.6, 1.320], [1.4, 1.260], [2.0, 1.150], [2.5, 1.010], [2.8, 0.92]],
  belt: [[-3.1, 1.420], [0, 1.395], [0.8, 1.350], [1.3, 1.325], [1.85, 1.265]],
  rocker: [[-2, 0.43], [2, 0.41]],
  hem: [[-3.2, 0.36], [-2.5, 0.29], [-1.4, 0.245], [1.4, 0.235], [2.2, 0.225], [2.8, 0.25]],
  nose: [[0.20, 2.70], [0.32, 2.785], [0.46, 2.822], [0.60, 2.828], [0.72, 2.815], [0.82, 2.785], [0.95, 2.725], [1.05, 2.655], [1.15, 2.540]],
  tail: [[0.25, 3.00], [0.32, 3.080], [0.40, 3.108], [0.56, 3.108], [0.605, 3.080], [0.635, 2.970], [0.665, 2.918], [0.72, 2.912], [1.0, 2.910], [1.5, 2.906]],
  hip: [[-3.0, 0.975], [-1.8, 0.992], [0, 0.990], [1.4, 0.990], [1.85, 0.985], [2.3, 0.955], [2.7, 0.905]],
  lean: [[-3, 0.05], [0.6, 0.06], [1.4, 0.16], [2.0, 0.34], [2.7, 0.5]],
  crown: [[-3, 0], [1.4, 0], [1.9, 0.020], [2.3, 0.040], [2.8, 0.05]],
  edge: [[-3, 0.020], [0.8, 0.025], [1.5, 0.05], [2.0, 0.08], [2.8, 0.08]],
  corner: { front: [0.52, 2.18, 0.38, 0.15, 0.06], rear: [0.87, -2.80, 0.10, 0.008, 0.02] },
  house: [-2.86, 1.92],
  roof: [[-3.1, 2.600], [-2.0, 2.630], [-0.5, 2.640], [0.2, 2.625], [0.6, 2.575], [0.9, 2.490], [1.2, 2.360], [1.5, 2.18]],
  wind: [[1.15, 2.250], [1.27, 2.105], [1.45, 1.900], [1.7, 1.625], [1.95, 1.355], [2.15, 1.135], [2.3, 0.955], [2.5, 0.68]],
  back: [[1.3, 2.910], [2.0, 2.894], [2.5, 2.867], [2.75, 2.847]],
  tuck: [[-3, 0.004], [0.6, 0.002], [1.9, 0.004]],
  tumble: [0.045, 0.045], pillar: [0.105, 0.055], bow: { front: 0.17, rear: 0.008 }, camber: 0.045,
  creases: {
    side: [{ at: [[-2.4, 0.700], [2.2, 0.690]], high: 0.010, up: 0.12, down: 0.05, soft: 0.006, ends: [-2.3, 1.35, 0.3] }],
    hood: [{ at: [[1.5, 0.60], [2.6, 0.42]], high: 0.012, up: 0.05, down: 0.25, soft: 0.008, ends: [1.4, 2.7, 0.4] }],
  },
};

/** Upper and lower edge of the headlamps: w from the middle outwards, height. */
const brow = curve([[0.44, 0.985], [0.7, 1.012], [1.0, 1.055], [1.2, 1.090]]);
const sole = curve([[0.44, 0.850], [0.7, 0.860], [1.0, 0.930], [1.2, 1.010]]);
const light = (from, to) => [[from, sole(from) + 0.075, 0.010], [to, sole(to) + 0.075, 0.010], [to + 0.006, sole(to) + 0.018, 0.010],
  [from + 0.006, sole(from) + 0.018, 0.010]];

/** The windows of the part that one lives in, dark and flush: on the sides [from, to, low, high] along z, and in the rear doors along x. */
const PANES = { side: [[-0.74, 0.28, 1.560, 2.170], [-2.54, -1.40, 1.600, 2.170]], back: [0.105, 0.765, 1.560, 2.170] };

/** Bands of color along the sides, that rise towards the back. */
const bands = (s) => [
  band(s, 'side', 0x31565e, [[-2.85, 1.170], [-1.0, 0.985], [0.6, 0.890], [1.35, 0.865]], [[-2.85, 1.025], [-1.0, 0.890], [0.6, 0.845], [1.35, 0.840]]),
  band(s, 'side', 0xa8652c, [[-2.85, 1.000], [-1.0, 0.872], [0.6, 0.830], [1.35, 0.829]], [[-2.85, 0.955], [-1.0, 0.845], [0.6, 0.815], [1.35, 0.820]]),
];

/** The window in the front door: its front edge runs along the windshield. */
const frontWindow = (s) => {
  const front = (y) => s.pillar(y, 1)[1] - 0.075;
  const [low, high] = [1.405, 2.075];
  return patch(s, 'side', [[0.66, low, 0.05], ...evenly(0.66, front(low + 0.03), 3).slice(1, -1).map((z) => [z, low]), [front(low + 0.03), low, 0.02],
    ...evenly(low + 0.08, high - 0.08, 5).map((y) => [front(y), y]), [front(high), high, 0.04], [0.66, high, 0.05]], {
    material: 'glass', tint: [1, 1, 1, 1], edge: { wide: 0.016, material: 'gloss' },
  });
};
/** The bumper at the back is black, with a deep step on its upper side. */
const bumper = () => {
  const [top, from] = [0.668, -2.40];
  return { zone: ([, y, z]) => (y < top && z < from ? 'step' : null), styles: { step: { material: 'dull', tint: rgb(COLOR.trim) } },
    cuts: [(skin) => skin.cut((p) => (p[2] < from + 0.2 ? p[1] - top : null)), (skin) => skin.cut((p) => (p[1] < top + 0.05 ? p[2] - from : null))] };
};

const dressed = (s) => [
  arches(s, { clad: 0.050, skirt: [[-3.2, 0.42], [-1.4, 0.375], [1.4, 0.365], [2.9, 0.36]] }),
  patch(s, 'tail', [[0.62, 0.440], [0.84, 0.440], [0.84, 0.400], [0.62, 0.400]], { material: 'reflector' }),
  bumper(),
  frontWindow(s), windshield(s, { head: 0.33 }),
  ...PANES.side.map((at) => wallWindow(s, 'side', at)), wallWindow(s, 'back', PANES.back), ...bands(s),
  // the face
  patch(s, 'nose', [[0.455, brow(0.455), 0.015], ...[0.6, 0.8, 1.0].map((w) => [w, brow(w)]), [1.17, brow(1.17), 0.015], [1.13, sole(1.13), 0.03],
    ...[0.9, 0.7].map((w) => [w, sole(w)]), [0.455, sole(0.455), 0.02]], {
    depth: 0.014, inner: [
      { in: above((w) => brow(w) - 0.020), material: 'headlight', depth: 0.004 },
      { in: light(0.55, 0.640), material: 'headlight', depth: 0.020, wall: 'chrome' },
      { in: light(0.70, 0.790), material: 'headlight', depth: 0.020, wall: 'chrome' },
      { in: between([0.93, 1.05]), material: 'indicator', depth: 0.010 },
    ],
  }),
  patch(s, 'nose', [[0, 0.965], [0.415, 0.965, 0.015], [0.405, 0.780, 0.03], [0.33, 0.690, 0.04], [0, 0.680]], {
    middle: true, material: 'dull', depth: 0.03, edge: { wide: 0.012, material: 'chrome' },
    inner: [{ in: slats([0.750, 0.822, 0.894], 0.032), material: 'gloss', depth: 0.010 }],
  }),
  patch(s, 'nose', [[0, 0.625], [0.62, 0.625, 0.03], [0.88, 0.700, 0.03], [1.15, 0.700], [1.15, 0.15], [0, 0.15]], {
    middle: true, material: 'dull', inner: [
      { in: [[-0.6, 0.440], [0.55, 0.440, 0.03], [0.50, 0.335, 0.03], [-0.6, 0.335]], material: 'gloss', depth: 0.03, wall: 'dull' },
      { in: [[0.72, 0.560, 0.03], [0.82, 0.560, 0.03], [0.82, 0.480, 0.03], [0.72, 0.480, 0.03]], material: 'headlight', depth: 0.012, wall: 'chrome' },
    ],
  }),
  // the back: tall lamps, a black bumper with a step, reflectors
  patch(s, 'tail', [[0.845, 1.330, 0.02], [1.005, 1.330, 0.03], [1.005, 0.760, 0.03], [0.845, 0.760, 0.02]], {
    material: 'taillight', depth: 0.005, edge: { wide: 0.008, material: 'gloss' }, inner: [
      { in: [[0.8, 1.4], [1.1, 1.4], [1.1, 1.185], [0.8, 1.185]], material: 'indicator', depth: 0.008 },
      { in: [[0.8, 1.185], [1.1, 1.185], [1.1, 1.010], [0.8, 1.010]], material: 'brakelight', depth: 0.008 },
      { in: [[0.8, 0.850], [1.1, 0.850], [1.1, 0.7], [0.8, 0.7]], material: 'reverselight', depth: 0.008 },
    ],
  }),
  // joints: the front door, the sliding door, the two doors at the back
  joint(s, 'side', [[1.42, 1.32], [1.48, 1.1], [1.42, 0.80], [1.30, 0.55], [1.20, 0.415, 0.05], [0.42, 0.415, 0.05], [0.42, 2.30, 0.05], [0.98, 2.28]]),
  joint(s, 'side', [[-0.88, 0.38], [-0.88, 2.40, 0.05], [0.42, 2.40], [0.42, 2.29]]),
  joint(s, 'back', [[0.838, 1.42], [0.838, 2.475], [-0.1, 2.475]]),
  joint(s, 'nose', [[-0.1, 1.000], [0.3, 1.000], [0.46, 0.998]]),
  joint(s, 'top', [[0.785, 1.90], [0.76, 2.2], [0.70, 2.50]]),
];

/** The front of it is dark inside like a room: a wall behind the seats, and a ceiling. */
const room = (s) => {
  const [z, y] = [0.60, 2.17];
  const wide = (at) => s.wide(y, at) - 0.06;
  return [inColor(0x2b2a28, sheet([s.belt(z) - 0.1, y].map((h) => [-1, 1].map((side) => [side * wide(z), h, z])), towards(0, 0, 1))),
    inColor(0x34332f, sheet([[-wide(0.98), 0.98], [0, 1.15], [wide(0.98), 0.98]].map(([x, at]) => [[x, y, z], [x, y - 0.02, at]]), towards(0, -1, 0)))];
};
const cloth = (s, far) => {
  return [
    ...curtains(shellWall(s), PANES.side.map(([from, to, low, high], k) => ({ from, to, low, high, drawn: k ? [0.34, 0.30] : [0.26, 0.20], color: 0x8a8068 })),
      { far }),
    ...curtains(backWall(-s.back(1.9) + 0.02), [PANES.back].map(([from, to, low, high]) => ({ from, to, low, high, drawn: [0, 0.42], color: 0x8a8068 })), { far }),
  ];
};

export const camper = (size) => car({
  lines, dress: dressed, wheels: { rim: 0.215, style: { holes: 10, face: 0x8a8e92 } }, fine: { across: 46, eye: 0.95, cells: 24 },
  off: [0.014, 0.060], limits: { ...LIMITS, bend: { ...LIMITS.bend, paint: 0.11 } }, // its edges are so round that they would take too many triangles
  cabin: { rows: [{ z: 0.98, y: 1.02, seats: [0.46, -0.46] }], ends: [0.60, 1.80], dash: { deep: 0.62, drop: 0.05 } },
  own: (s, k) => (k < 2 ? { half: cloth(s, k > 0), inside: room(s) } : {}),
  half: (s) => [
    ...mirror(s, { at: [1.420, 1.42], size: [0.215, 0.315, 0.13], out: 0.08, up: 0.09, finish: 'gloss' }), handle(s, [1.075, 0.520], 'dull'),
  ],
  whole: (s) => [
    // the joint between the doors at the back
    inColor(0x0b0c0d, sheet([0.67, 1.38, 1.50, 2.47].map((y) => [-0.004, 0.004].map((x) => [x, y, face(s, y, -1) - 0.004])), towards(0, 0, -1))),
    ...plate(0.520, face(s, 0.520, -1) - 0.004, -1), ...plate(0.385, face(s, 0.385, 1) + 0.020, 1), highLamp(s, { y: 2.535, wide: 0.40 }),
    merrowby(face(s, 1.355, -1, 0), 1.355, -1, 1.2),
    ...ladder({ x: 0.42, low: 0.80, roof: 2.62, z: (y) => -s.back(Math.max(1.5, y)) }),
    ...spareWheel([-0.42, 1.115, -2.910 - 0.115], { radius: 0.350, width: 0.20, segments: 15 }),
    inColor(COLOR.trim, box(0.05, 0.62, 0.05, -0.42, 1.12, -2.93), box(0.62, 0.05, 0.04, -0.42, 1.12, -2.93), box(0.035, 0.16, 0.03, 0.055, 1.22, -2.925)),
    ...airConditioner([0, 2.632, -0.55], { high: 0.15, wide: 0.78, long: 0.92, color: 0xa9a9a5 }), ...roofVent([0, 2.625, -1.95], { high: 0.085 }),
    inColor(0x10131a, box(0.95, 0.03, 0.62, 0, 2.665, -1.30)), // a solar panel
    ...awning({ x: -s.wide(2.36, -1.2) - 0.005, y: 2.40, from: -2.45, to: 0.35, color: 0x35383a }),
  ],
}, size);
