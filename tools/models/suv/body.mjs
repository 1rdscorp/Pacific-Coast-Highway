// The skin of the SUV with everything that is cut into it: windows, lamps, grille, the black bumpers, joints.
import { curve } from '../shared/curves.mjs';
import { arches, doors, dress, HOLLOW, joint, patch, slats } from '../traffic/dress.mjs';
import { COLOR, rgb } from '../traffic/finish.mjs';
import { backWindow, sideWindows, windshield } from '../traffic/windows.mjs';
import { shape } from './shape.mjs';

/** How far the finished skin may be off, metres, and its normals, radians: finer than on the vehicles of the traffic, because one walks round this one. */
const LIMITS = { off: 0.0018, line: 0.0016, bend: { paint: 0.05, gap: 0.3, glass: 0.07, dull: 0.35, gloss: 0.4, chrome: 0.3, others: 0.3 } };
const FINE = { across: 52, fan: 10, inward: 5, cells: 30, angle: 0.09, shortest: 0.010, longest: 0.11, eye: 0.75, snap: 5e-4 };

/** A rectangle with round corners: from and to are its left and right, low and high its lower and upper edge. */
const oblong = (from, to, low, high, r = 0.012) => [[from, high, r], [to, high, r], [to, low, r], [from, low, r]];
/** So many parts of a lamp beside one another, [from, to], with thin bars between them. */
const cells = (from, to, count, bar = 0.007) => Array.from({ length: count }, (_, k) => [0, 1].map((e) => from + ((to - from + bar) * (k + e)) / count - e * bar));

/** A strip so thin that an edge of the skin may cross all of it: each of its sides is a cut of its own. */
const strip = (from, to, low, high) => Object.assign((w, y) => Math.max(from - w, w - to, low - y, y - high), {
  edges: [(w, y) => y - low, (w, y) => y - high, ...[from, to].map((end) => (w, y) => (y > low - 0.02 && y < high + 0.02 ? w - end : null))],
});

/** The upright joints of the doors from front to back, [[height, z], ...]: they stay clear of the flares over the wheels. */
const DOORS = [
  [[0.50, 0.835], [0.7, 0.862], [1.0, 0.868], [1.215, 0.850]],
  [[0.50, -0.155], [0.8, -0.158], [1.0, -0.160], [1.235, -0.167]],
  [[0.52, -0.835], [0.66, -0.875], [0.84, -0.975], [1.0, -1.040], [1.245, -1.080]],
];

/** The blade: the pillar behind the rear door leans back, and the sill of the last window stands 12 cm higher than that of the doors. [z, height, radius]. */
export const BLADE = [[-1.065, 1.232], [-1.240, 1.90], [-1.400, 1.90], [-1.225, 1.370, 0.05], [-1.60, 1.373], [-2.60, 1.393], [-2.60, 1.240]];
/** The post between the doors: z of its middle at the foot of the windows, half its width, and how far it leans back for each metre up. */
export const POST = [-0.160, 0.048, 0.08];
/** The windows. The lining of the cabin follows the same lines. */
export const WINDOWS = {
  side: sideWindows(shape, { rear: [[-2.02, 1, 0.06], [-2.17, 0.30, 0.06], [-2.15, 0, 0.03]], posts: [POST], head: 0.045, strip: null }), front: windshield(shape),
  back: backWindow(shape, { foot: 1.330, head: 1.640, side: [0.050, 0.045], round: 0.05 }),
};

/** Black plastic between the hood and the windshield, where the wipers stand: from its edge on the hood back to the glass, and up to the foot of the pillar. */
function cowl(s) {
  const edge = curve([[0, 0.948], [0.35, 0.935], [0.60, 0.900], [0.72, 0.868]]); // z at a distance from the middle
  const [half, high] = [0.720, 0.022]; // how far it reaches to the side, and above the hood
  const near = (f) => (skin) => skin.cut((p) => (p[2] > 0.5 && p[2] < 1.05 && p[1] > 1.1 && p[1] < 1.34 && p[0] < half + 0.1 ? f(p) : null));
  const sides = [([x, , z]) => z - edge(x), ([x]) => x - half, ([, y, z]) => y - s.deck(z) - high];
  return { zone: (p) => (p[2] > 0.5 && p[1] > 1.1 && sides.every((f) => f(p) < 0) ? 'cowl' : null), styles: { cowl: { material: 'dull', tint: rgb(COLOR.trim) } }, cuts: sides.map(near) };
}

const parts = (s) => [
  patch(s, 'side', BLADE, { material: 'paint' }),
  arches(s, { clad: 0.050, skirt: [[-2.6, 0.60], [-2.0, 0.555], [-1.0, 0.520], [1.0, 0.515], [1.8, 0.54], [2.3, 0.58]] }),
  ...Object.values(WINDOWS),
  // the face: a dark panel from side to side. At each end two flat lamps on top of one another that pass each other: the upper one stands further in, the lower one further out. Between them two
  // thick slats and the bar with the plate of the maker
  patch(s, 'nose', oblong(0.560, 0.985, 0.872, 1.082, 0.022), {
    depth: 0.014, inner: [
      ...cells(0.580, 0.790, 3).map(([a, b]) => ({ in: oblong(a, b, 0.998, 1.064, 0.007), material: 'headlight', depth: 0.030, wall: 'chrome' })),
      ...cells(0.690, 0.930, 3).map(([a, b]) => ({ in: oblong(a, b, 0.890, 0.956, 0.007), material: 'headlight', depth: 0.030, wall: 'chrome' })),
      { in: strip(0.580, 0.930, 0.9725, 0.9815), material: 'headlight', depth: 0.016 }, // a thin line of light where they pass
      { in: oblong(0.812, 0.930, 0.998, 1.064, 0.008), material: 'indicator', depth: 0.018 },
    ],
  }),
  patch(s, 'nose', [[0, 0.994], [0.562, 0.994], [0.562, 0.960], [0, 0.960]], { middle: true, material: 'gloss' }),
  patch(s, 'nose', [[0, 1.082], [0.562, 1.082], [0.562, 0.872], [0, 0.872]], {
    middle: true, material: 'dull', depth: 0.040, inner: [{ in: slats([1.038, 0.916], 0.026), material: 'gloss', depth: 0.016 }],
  }),
  // the bumper: black, with a pocket for a fog lamp at each end. The steel between them is bolted on: see bolted.mjs
  patch(s, 'nose', [[0.620, 0.742, 0.016], [0.900, 0.742, 0.016], [0.880, 0.606, 0.016], [0.650, 0.606, 0.016]],
    { material: 'dull', depth: 0.022, wall: 'dull', tint: [0.006, 0.006, 0.007], inner: [{ in: oblong(0.700, 0.826, 0.652, 0.698, 0.008), material: 'headlight', depth: 0.030, wall: 'chrome' }] }),
  patch(s, 'nose', [[0, 0.822], [1.6, 0.822], [1.6, 0.20], [0, 0.20]], { middle: true, material: 'dull' }),
  // the back: upright lamps at the corners, the plate in the middle, a black bumper with a step
  patch(s, 'tail', [[0.700, 1.235, 0.02], [0.985, 1.235, 0.02], [0.985, 0.870, 0.02], [0.745, 0.870, 0.02], [0.745, 1.010, 0.02], [0.700, 1.055, 0.02]], {
    material: 'taillight', depth: 0.006, inner: [
      ...[1.168, 1.118].map((low) => ({ in: oblong(0.765, 0.935, low, low + 0.044, 0.006), material: 'brakelight', depth: 0.012, wall: 'taillight' })),
      { in: oblong(0.765, 0.935, 1.000, 1.092, 0.008), material: 'indicator', depth: 0.012, wall: 'taillight' },
      { in: oblong(0.765, 0.935, 0.890, 0.972, 0.008), material: 'reverselight', depth: 0.012, wall: 'taillight' },
    ],
  }),
  patch(s, 'tail', [[0, 1.050], [0.215, 1.050, 0.025], [0.200, 0.868, 0.025], [0, 0.868]], { middle: true, material: 'paint', depth: 0.022, tint: HOLLOW }),
  patch(s, 'tail', [[0, 0.800], [1.10, 0.800, 0.02], [1.06, 0.25], [0, 0.25]], { middle: true, material: 'dull', inner: [{ in: oblong(0.69, 0.87, 0.690, 0.722, 0.008), material: 'reflector' }] }),
  cowl(s),
  // joints
  doors(s, { posts: DOORS, low: 0.530 }),
  joint(s, 'top', [[0.738, 0.865], [0.790, 0.960, 0.1], [0.812, 1.25], [0.815, 1.5], [0.812, 1.75], [0.803, 1.98], [0.798, 2.079]]),
  joint(s, 'nose', [[-0.1, 1.104], [0.5, 1.103], [0.797, 1.101]]),
  // the tailgate is one piece with its window, which does not open by itself: the joint leads over the lamp, up beside the glass and across under the lip of the roof
  joint(s, 'tail', [[-0.1, 0.835], [0.63, 0.835, 0.04], [0.672, 0.92], [0.672, 1.1], [0.672, 1.252, 0.018], [0.748, 1.254, 0.012], [0.750, 1.34]]),
  joint(s, 'back', [[0.748, 1.20], [0.752, 1.36], [0.745, 1.50], [0.722, 1.62], [0.700, 1.70, 0.02], [0.655, 1.736, 0.02], [-0.1, 1.742]]),
  joint(s, 'side', [[-1.50, 1.055], [-1.50, 0.985], [-1.66, 0.985], [-1.66, 1.055], [-1.50, 1.055]].map(([z, y], k) => [z, y, k ? 0.02 : 0])),
];

/** The bodywork as one smooth skin with nothing cut into it yet, its left half. */
export const bare = () => shape.net(FINE);
/** The finished left half, [[geometry, finish], ...], out of that skin. */
export const dressed = (skin) => dress(shape, skin, parts(shape), { limits: LIMITS });
