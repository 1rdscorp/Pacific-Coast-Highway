// Stavelock Gadwall, a pickup with four doors and a short open bed, of no real brand. Stavelock has square shoulders, two square lamps on top of one another on each
// side, and one bar between them. The motorhome of rv-c.mjs is built on the front of this one.
import { box, cylinder, put, THREE } from '../../lib.mjs';
import { sheet, towards } from '../../shared/solids.mjs';
import { stavelock } from '../badges.mjs';
import { car } from '../car.mjs';
import { arches, between, doors, joint, patch, slats } from '../dress.mjs';
import { COLOR, inColor, rgb } from '../finish.mjs';
import { face, fin, handle, highLamp, mirror, plate } from '../fittings.mjs';
import { backWindow, sideWindows, windshield } from '../windows.mjs';

export const lines = {
  height: 1.95,
  arches: [{ y: 0.440, r: 0.470 }, { y: 0.440, r: 0.470 }], flare: 0.020,
  barrel: 0.06, widest: 0.85, hollow: 0.016,
  deck: [[-3.2, 1.445], [-2.2, 1.442], [-1.2, 1.435], [0, 1.395], [1.0, 1.372], [1.35, 1.352], [1.9, 1.310], [2.4, 1.262], [2.8, 1.20]],
  crest: [[-3.1, 1.345], [-1.2, 1.330], [0, 1.290], [1.5, 1.245], [2.7, 1.190]],
  belt: [[-3.1, 1.375], [-1.2, 1.365], [0, 1.345], [1.3, 1.322]],
  rocker: [[-2, 0.50], [2, 0.48]],
  hem: [[-3.1, 0.52], [-2.5, 0.40], [-1.4, 0.34], [1.3, 0.335], [2.8, 0.36]],
  nose: [[0.30, 2.642], [0.40, 2.732], [0.52, 2.764], [0.66, 2.770], [0.735, 2.760], [0.785, 2.720], [0.88, 2.710], [1.05, 2.704], [1.15, 2.694], [1.23, 2.664],
    [1.32, 2.562]],
  tail: [[0.44, 3.02], [0.50, 3.080], [0.60, 3.098], [0.70, 3.092], [0.745, 3.060], [0.785, 2.995], [0.85, 2.982], [1.10, 2.985], [1.35, 2.992], [1.5, 2.985]],
  hip: [[-3.0, 0.985], [-1.85, 1.000], [0, 0.994], [1.85, 1.002], [2.4, 0.988], [2.7, 0.965]],
  lean: [[-3, 0.08], [-1.2, 0.09], [0, 0.14], [1.6, 0.22], [2.8, 0.30]],
  crown: [[-3, 0], [0.8, 0], [1.3, 0.020], [2.0, 0.035], [2.8, 0.035]],
  edge: [[-3, 0.030], [-1, 0.030], [1.0, 0.040], [1.5, 0.060], [2.3, 0.070], [2.8, 0.06]],
  corner: { front: [0.70, 2.44, 0.24, 0.075, 0.035], rear: [0.865, -2.865, 0.115, 0.010, 0.020] },
  house: [-1.00, 1.42],
  roof: [[-1.3, 1.900], [-0.9, 1.926], [-0.4, 1.942], [0, 1.944], [0.4, 1.930], [0.8, 1.885]],
  wind: [[1.2, 1.655], [1.32, 1.490], [1.5, 1.245], [1.65, 1.040], [1.8, 0.830], [1.9, 0.675], [2.05, 0.42]],
  back: [[1.1, 1.010], [1.4, 1.012], [1.6, 0.990], [1.8, 0.950], [2.0, 0.905]],
  tuck: [[-1.1, 0.020], [-0.7, 0.004], [-0.3, 0], [1.4, 0]],
  tumble: [0.17, 0.22], pillar: [0.060, 0.075], bow: { front: 0.115, rear: 0.018 }, camber: 0.075,
  creases: {
    side: [
      { at: [[-3.0, 1.185], [0, 1.140], [2.6, 1.100]], high: 0.012, up: 0.04, down: 0.14, soft: 0.006, ends: [-2.9, 2.35, 0.3] },
      { at: [[-1.2, 0.640], [1.2, 0.620]], high: 0.012, up: 0.09, down: 0.05, soft: 0.006, ends: [-1.15, 1.2, 0.3] },
    ],
    hood: [{ at: [[1.2, 0.62], [2.6, 0.54]], high: 0.026, up: 0.05, down: 0.30, soft: 0.010, ends: [1.0, 2.6, 0.4] }],
    tail: [{ at: [[0, 0.985], [0.9, 0.985]], high: 0.012, up: 0.05, down: 0.05, soft: 0.008 }],
  },
};

/** The bed: from and to along the vehicle, half its width, and how deep it is, metres. It lies above the housings of the rear wheels. */
const BED = { from: -2.925, to: -1.125, half: 0.835, deep: 0.50 };
const LINER = rgb(0x141516);
/** The bed is a hollow in the deck, lined with black plastic, and there are plastic caps on the rails round it. */
function bed() {
  const edges = [([x]) => Math.abs(x) - BED.half, ([, , z]) => BED.from - z, ([, , z]) => z - BED.to];
  const off = (p) => Math.max(...edges.map((f) => f(p)));
  const cap = (p) => Math.max(Math.abs(p[0]) - BED.half - 0.075, BED.from - 0.034 - p[2], p[2] - BED.to - 0.02);
  const above = (p, n) => n[1] > 0.75 && p[2] < BED.to + 0.1;
  return {
    zone: (p, n) => (!above(p, n) || cap(p) > 0 ? null : off(p) < 0 ? 'floor' : 'cap'),
    styles: { floor: { material: 'dull', depth: BED.deep, wall: 'dull', tint: LINER, wallTint: LINER }, cap: { material: 'dull', tint: rgb(COLOR.trim) } },
    cuts: [...edges, cap].map((f, k) => (skin) => skin.cut((p, n) => (above(p, n) && (k === 3 || off(p) < 0.1) ? f(p) : null))),
  };
}

/** The face, `up` metres higher than on the pickup: lamps, the bar between them on a black grille, a chrome bumper with fog lamps, and the joints of the hood. */
export function front(s, up = 0) {
  const onNose = (points, options) => patch(s, 'nose', points.map(([w, y, r]) => [w, y + up, r]), options);
  const inner = (points) => points.map(([w, y, r]) => [w, y + up, r]);
  /** One of the two square lamps on each side: a thin frame of chrome round a black hollow with the light in it. */
  const lamp = (low, high) => onNose([[0.665, high, 0.012], [0.985, high, 0.02], [0.985, low, 0.02], [0.665, low, 0.012]], {
    depth: 0.022, edge: { wide: 0.009, material: 'chrome' }, inner: [
      { in: inner([[0.71, high - 0.026, 0.012], [0.86, high - 0.026, 0.012], [0.86, low + 0.026, 0.012], [0.71, low + 0.026, 0.012]]), material: 'headlight',
        depth: 0.012, wall: 'chrome' },
      { in: between([0.905, 1.0]), material: 'indicator', depth: 0.014 },
    ],
  });
  return [
    lamp(1.052, 1.158), lamp(0.925, 1.031),
    onNose([[0, 1.158], [0.625, 1.158, 0.015], [0.625, 0.915, 0.03], [0, 0.915]], {
      middle: true, material: 'dull', depth: 0.040, edge: { wide: 0.012, material: 'chrome' }, inner: [
        { in: slats([1.041 + up], 0.062), material: 'chrome', depth: 0.004 }, { in: slats([0.963 + up, 1.120 + up], 0.014), material: 'gloss', depth: 0.022 },
      ],
    }),
    onNose([[0, 0.770], [1.05, 0.770, 0.02], [1.13, 0.52, 0.03], [1.0, 0.460, 0.03], [0, 0.460]], {
      middle: true, material: 'chrome', inner: [
        { in: inner([[-0.5, 0.600], [0.475, 0.600, 0.03], [0.44, 0.500, 0.03], [-0.5, 0.500]]), material: 'dull', depth: 0.03 },
        { in: inner([[0.70, 0.655, 0.015], [0.86, 0.655, 0.015], [0.86, 0.565, 0.015], [0.70, 0.565, 0.015]]), material: 'headlight', depth: 0.022, wall: 'gloss' },
      ],
    }),
    onNose([[0, 0.462], [1.2, 0.462], [1.2, 0.2], [0, 0.2]], { middle: true, material: 'dull' }),
    joint(s, 'nose', inner([[-0.1, 1.205], [0.6, 1.203], [0.90, 1.195]])),
  ];
}

const dressed = (s) => [
  arches(s, { clad: 0.045 }),
  sideWindows(s, { rear: [[-0.840, 1, 0.045], [-0.900, 0, 0.035]], posts: [[0.215, 0.050, 0.06], [-0.735, 0.012, 0.06]], strip: 'gloss' }),
  windshield(s), backWindow(s, { foot: 1.475, head: 1.835, side: [0.060, 0.050], round: 0.04 }),
  bed(),
  patch(s, 'side', [[-1.082, 1.6], [-1.064, 1.6], [-1.064, 0.2], [-1.082, 0.2]], { material: 'dull' }), // between cab and bed
  ...front(s),
  // the back: tall lamps round the corners, a chrome bumper with a black step, the handle of the tailgate
  patch(s, 'tail', [[0.795, 1.345, 0.012], [1.045, 1.345, 0.015], [1.045, 0.900, 0.015], [0.795, 0.900, 0.012]], {
    material: 'brakelight', depth: 0.004, edge: { wide: 0.007, material: 'gloss' }, inner: [
      { in: slats([1.205, 1.015], 0.012), material: 'gloss' },
      { in: [[0.7, 1.015], [1.1, 1.015], [1.1, 0.8], [0.7, 0.8]], material: 'reverselight', depth: 0.006 },
      { in: [[0.7, 1.5], [1.1, 1.5], [1.1, 1.205], [0.7, 1.205]], material: 'taillight', depth: 0.004 },
    ],
  }),
  patch(s, 'tail', [[0, 1.345], [0.17, 1.345, 0.02], [0.17, 1.255, 0.02], [0, 1.255]], { middle: true, material: 'gloss', depth: 0.018 }),
  patch(s, 'tail', [[0, 0.766], [1.10, 0.766], [1.10, 0.722], [0, 0.722]], { middle: true, material: 'dull' }),
  patch(s, 'tail', [[0, 0.73], [1.16, 0.73, 0.02], [1.18, 0.53, 0.03], [0, 0.49]], {
    middle: true, material: 'chrome', inner: [{ in: [[-0.5, 0.708], [0.215, 0.708, 0.03], [0.215, 0.535, 0.03], [-0.5, 0.535]], material: 'dull', depth: 0.022 }],
  }),
  patch(s, 'tail', [[0, 0.53], [1.2, 0.53], [1.2, 0.3], [0, 0.3]], { middle: true, material: 'dull' }),
  // joints
  doors(s, { posts: [[[0.44, 1.235], [0.7, 1.250], [1.0, 1.235], [1.33, 1.160]], [[0.44, 0.205], [0.8, 0.205], [1.34, 0.175]],
    [[0.46, -0.830], [0.8, -0.860], [1.1, -0.875], [1.36, -0.885]]], low: 0.475 }),
  joint(s, 'top', [[0.835, 1.44], [0.860, 1.8], [0.875, 2.2], [0.880, 2.62]]),
  joint(s, 'tail', [[-0.1, 0.800], [0.765, 0.800, 0.02], [0.765, 1.6]]),
];

/** The housing of the rear wheel, where it stands out of the floor of the bed. */
const hump = ({ axles }) => {
  const line = [[-0.44, 0.92], [-0.31, 1.13], [0.31, 1.13], [0.44, 0.92]];
  return sheet(line.map(([z, y]) => [0.60, BED.half].map((x) => [x, y, axles[1] + z])), towards(0, 1, 0), 0.3);
};

/** The ball for a trailer, on its bar below the bumper. */
const ball = ({ y, z }) => inColor(COLOR.frame, box(0.065, 0.065, 0.30, 0, y - 0.085, z + 0.13), cylinder(0.018, 0.016, 0.05, 6, 0, y - 0.035, z),
  put(new THREE.SphereGeometry(0.022, 8, 5).deleteAttribute('uv'), 0, y, z));

export const pickup = (size) => car({
  lines, dress: dressed, wheels: { rim: 0.250, style: { spokes: 6, wide: [0.060, 0.070] } }, fine: { across: 40, eye: 0.95 },
  cabin: { rows: [{ z: 0.50, y: 0.90, seats: [0.42, -0.42] }, { z: -0.48, y: 0.92, bench: 1.42 }] },
  half: (s) => [
    ...mirror(s, { at: [1.375, 1.045], size: [0.225, 0.235, 0.14], out: 0.07, up: 0.07, finish: 'gloss' }), handle(s, [1.175, 0.330]), handle(s, [1.190, -0.720]),
    inColor(COLOR.trim, box(0.13, 0.045, 1.98, 0.965, 0.372, 0.195)), // the step below the doors
    // behind the bumpers one does not look into the housings of the wheels
    inColor(0x1c1d1f, hump(size)), inColor(COLOR.frame, ...[1, -1].map((way) => box(0.42, 0.20, 0.012, 0.78, 0.38, way * 2.33))),
  ],
  whole: (s) => [
    ...plate(0.622, face(s, 0.622, -1) + 0.018, -1), ...plate(0.550, face(s, 0.550, 1) + 0.003, 1), fin(s, -0.55),
    highLamp(s, { y: 1.878, wide: 0.42, high: 0.026 }),
    stavelock(face(s, 1.041, 1) + 0.010, 1.041, 1, 0.95), stavelock(face(s, 1.115, -1), 1.115, -1, 1.5), ball(size.hitch),
  ],
}, size);
