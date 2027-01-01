// The skin of the open 4x4 with everything that is cut into it: the opening of the tub, arches, lamps, joints. No grille: a line of light runs across the whole nose, as on every
// car of its maker, and the lamps lie below its ends.
import { curve, outline, rounded } from '../shared/curves.mjs';
import { block, placed } from '../shared/forms.mjs';
import { arches, dress, joint, patch, slats } from '../traffic/dress.mjs';
import { opening } from '../traffic/open.mjs';
import { shape } from './shape.mjs';

/** How far the finished skin may be off, metres, and its normals, radians: finer than on the vehicles of the traffic, because one walks round this one. */
const LIMITS = { off: 0.0018, line: 0.0015, bend: { paint: 0.05, gap: 0.3, dull: 0.4, gloss: 0.4, chrome: 0.3, others: 0.3 } };
const FINE = { across: 52, fan: 9, inward: 5, cells: 26, angle: 0.10, shortest: 0.012, longest: 0.12, eye: 0.70, snap: 5e-4 };

/** The edge of the tub, from behind the windshield round the left side to the tailgate, [x, z, radius]. Beside the hoop the rail is wider, because its feet stand there. */
export const TUB = [[0, 0.600], [0.60, 0.592], [0.738, 0.545, 0.05], [0.744, 0.30], [0.738, -0.05], [0.728, -0.45], [0.716, -0.70], [0.735, -0.98], [0.770, -1.25], [0.768, -1.50],
  [0.755, -1.805, 0.08], [0, -1.805]];

const oblong = (from, to, low, high, r = 0.012) => [[from, high, r], [to, high, r], [to, low, r], [from, low, r]];
/** The height of the line of light at a distance from the middle, and lines beside it. */
const light = curve([[0, 1.028], [0.5, 1.028], [0.80, 1.024], [1.05, 1.016]]);
const along = (off, ...ws) => ws.map((w) => [w, light(w) + off]);

/** The light itself, for patch(): below 0 in it, with its edges one by one, because a skin can only be cut along one line at a time. */
const edges = [(w, y) => y - light(w) - 0.0078, (w, y) => light(w) - 0.0078 - y, (w) => w - 0.870];
const STRIP = Object.assign((w, y) => Math.max(...edges.map((f) => f(w, y))), { edges });

/** The doors, half as high as those of other cars and down to the sill, with their hinges inside. */
const DOOR = { low: 0.585, front: [[0.57, 0.598], [0.8, 0.606], [1.0, 0.600], [1.16, 0.590]], rear: [[0.57, -0.420], [0.8, -0.446], [1.06, -0.466]] };

const parts = (s) => {
  const [ahead, behind] = [curve(DOOR.front), curve(DOOR.rear)];
  const heights = (top) => [0.66, 0.74, 0.82, 0.90, 0.97, top];
  return [
    opening(TUB).cut,
    arches(s, { skirt: [[-2.0, 0.60], [-1.0, 0.540], [1.0, 0.540], [1.7, 0.60]] }),
    patch(s, 'nose', [...along(0.0165, 0, 0.3, 0.6, 0.8), [0.885, light(0.885) + 0.0165, 0.014], [0.885, light(0.885) - 0.0165, 0.014], ...along(-0.0165, 0.8, 0.6, 0.3, 0)], {
      middle: true, material: 'gloss', depth: 0.005, inner: [{ in: STRIP, material: 'headlight', depth: 0.009 }],
    }),
    patch(s, 'nose', oblong(0.470, 0.862, 0.874, 0.986, 0.030), { depth: 0.016, inner: [
      { in: oblong(0.492, 0.680, 0.893, 0.967, 0.016), material: 'chrome', depth: 0.040, wall: 'chrome' },
      { in: oblong(0.716, 0.840, 0.893, 0.967, 0.016), material: 'indicator', depth: 0.022, wall: 'chrome' },
    ] }),
    patch(s, 'nose', [[0, 0.818], [0.44, 0.818, 0.025], [0.44, 0.700, 0.02], [0, 0.700]],
      { middle: true, material: 'dull', depth: 0.050, inner: [{ in: slats([0.738, 0.778], 0.014), material: 'gloss', depth: 0.016 }] }),
    // the back: two hooks of light
    patch(s, 'tail', [[0.738, 1.032, 0.015], [0.842, 1.032, 0.015], [0.842, 0.743, 0.045], [0.598, 0.743, 0.015], [0.598, 0.817, 0.015], [0.738, 0.817, 0.015]], {
      material: 'gloss', depth: 0.006, inner: [
        { in: oblong(0.754, 0.826, 0.944, 1.016, 0.010), material: 'indicator', depth: 0.020, wall: 'chrome' },
        { in: oblong(0.754, 0.826, 0.846, 0.932, 0.010), material: 'brakelight', depth: 0.020, wall: 'taillight' },
        { in: oblong(0.706, 0.826, 0.759, 0.834, 0.010), material: 'taillight', depth: 0.012, wall: 'taillight' },
        { in: oblong(0.614, 0.694, 0.759, 0.801, 0.008), material: 'reverselight', depth: 0.020, wall: 'chrome' },
      ],
    }),
    // small lamps to the side, as the law wants them
    patch(s, 'side', [[1.700, 0.800, 0.006], [1.640, 0.800, 0.006], [1.640, 0.776, 0.006], [1.700, 0.776, 0.006]], { material: 'indicator', depth: 0.002 }),
    patch(s, 'side', [[-1.740, 0.690, 0.006], [-1.800, 0.690, 0.006], [-1.800, 0.666, 0.006], [-1.740, 0.666, 0.006]], { material: 'taillight', depth: 0.002 }),
    // the hollow behind the handle of the door
    patch(s, 'side', HANDLE, { material: 'dull', depth: 0.018, wall: 'dull' }),
    // the fuel door, and the slot in front of the windshield through which the cabin breathes
    { seams: [{ view: s.views.side, line: outline(rounded(FUEL)) }] },
    patch(s, 'top', [[0, 0.800], [0.50, 0.792, 0.012], [0.50, 0.764, 0.012], [0, 0.772]], { middle: true, material: 'dull', depth: 0.020 }),
    // joints: the hood goes from side to side and has no latches outside, the doors, and the tailgate that swings to the left
    joint(s, 'side', [...heights(1.15).reverse().map((y) => [ahead(y), y]), [ahead(DOOR.low) - 0.004, DOOR.low, 0.05], [0.10, DOOR.low - 0.012], [behind(DOOR.low) + 0.02, DOOR.low, 0.05],
      ...heights(1.08).map((y) => [behind(y), y])]),
    joint(s, 'top', [[-0.1, 0.840], [0.5, 0.832], [0.740, 0.812, 0.04], [0.800, 0.98], [0.812, 1.25], [0.800, 1.62], [0.785, 1.75]]),
    joint(s, 'nose', [[-0.1, 1.078], [0.5, 1.077], [0.78, 1.074]]),
    joint(s, 'tail', [[0.560, 1.20], [0.560, 0.640, 0.04], [-0.1, 0.640]]),
  ];
};
/** Where one reaches behind the handle of a door. */
const HANDLE = [[-0.235, 0.935, 0.012], [-0.235, 0.895, 0.012], [-0.385, 0.895, 0.012], [-0.385, 0.935, 0.012]];
const FUEL = [[-0.560, 0.925, 0.03], [-0.560, 0.800, 0.03], [-0.690, 0.800, 0.03], [-0.690, 0.950, 0.03]];

/** [[geometry, finish], ...] of the left half. */
export const skin = () => dress(shape, shape.net(FINE), parts(shape), { limits: LIMITS });
/** The lever in the hollow of each door, for the left side. */
export const handles = () => {
  const [z, y] = [-0.310, 0.916];
  return placed(block(0.010, 0.020, 0.118, 0.004, { steps: 2 }), [shape.wide(y, z) - 0.006, y, z]);
};
