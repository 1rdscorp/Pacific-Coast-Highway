// Harraven Curlew, a tour bus of no real brand: one smooth box with a band of dark glass, a black panel with the lamps across its face, and a rear in a darker shade
// of its paint.
import { box, put, THREE } from '../../lib.mjs';
import { beam } from '../../shared/bars.mjs';
import { curve, evenly } from '../../shared/curves.mjs';
import { cushion } from '../../shared/solids.mjs';
import { axle, face, flap, lettering } from '../boxes.mjs';
import { above, arches, between, dress, patch, slats } from '../dress.mjs';
import { COLOR, inColor, inSatin } from '../finish.mjs';
import { plate } from '../fittings.mjs';
import { across, hull, line, oblong, PLAINER } from '../hull.mjs';
import { steering, wheelAt } from '../inside.mjs';
import { onWheel, person, WEARS } from '../people.mjs';
import { softened } from '../simpler.mjs';
import { housings } from '../under.mjs';

const lines = {
  eye: 1.3, wide: [[-5.4, 1.262], [-4.7, 1.267], [-3.5, 1.268], [-1, 1.268], [2, 1.268], [4.6, 1.268], [5.8, 1.267], [6.6, 1.262]],
  lean: [[0.3, 0.035], [0.8, 0.004], [1.3, 0], [2.0, 0.006], [2.9, 0.042], [3.6, 0.10]],
  nose: [[0.25, 6.50], [0.5, 6.575], [0.9, 6.60], [1.3, 6.59], [1.6, 6.555], [2.4, 6.42], [3.0, 6.26], [3.5, 6.05]],
  tail: [[0.3, -5.31], [0.6, -5.385], [1.5, -5.40], [2.6, -5.365], [3.4, -5.27]],
  roof: [[-5.4, 3.47], [-4.6, 3.56], [0, 3.58], [5.2, 3.575], [6.2, 3.51]], hem: [[-5.4, 0.42], [-4.7, 0.335], [0, 0.30], [5, 0.28], [6.6, 0.32]],
  bow: { front: 0.095, rear: 0.035, roof: 0.035 }, round: { front: 0.30, rear: 0.17, roof: 0.15 }, belt: [[-5, 1.76], [6, 1.76]],
  creases: [{ at: [[-5.4, 1.62], [6.6, 1.62]], high: 0.010, up: 0.04, down: 0.22 }],
};
/** The windows on the side: foot, head, and where the posts between the panes are. */
const [FOOT, HEAD, POSTS] = [1.76, 2.98, evenly(-3.55, 4.15, 6)];
/** The darker rear begins at this line on the side: z at a height. */
const sweep = curve([[0.2, -0.60], [0.9, -1.35], [1.7, -2.70], [2.6, -3.85], [3.7, -4.50]]);
const DARK = [0.24, 0.255, 0.275];
const swept = (off) => evenly(0.2, 3.7, 12).map((y) => [sweep(y) + off, y]);

const dressed = (s) => [
  arches(s, { clad: 0.030 }),
  patch(
    s, 'side', [[5.02, HEAD, 0.06], [-4.95, HEAD, 0.08], [-4.70, FOOT, 0.10], [5.02, FOOT, 0.04]],
    {
      step: 0.06, material: 'tinted', edge: { wide: 0.03, material: 'gloss' },
      inner: [{ in: between(...POSTS.map((z) => [z - 0.028, z + 0.028])), material: 'gloss' }],
    },
  ),
  patch(
    s, 'side', [[6.02, 2.90, 0.12], [5.20, HEAD, 0.06], [5.20, 1.40, 0.06], [6.28, 1.40, 0.08]],
    { step: 0.05, material: 'glass', edge: { wide: 0.03, material: 'gloss' } },
  ),
  patch(
    s, 'nose', [[0, 3.36], [1.02, 3.32, 0.10], [1.16, 1.52, 0.12], [0, 1.44]],
    {
      step: 0.05, middle: true, material: 'glass', edge: { wide: 0.045, material: 'gloss' },
      inner: [{ in: above(3.02), material: 'gloss' }, { in: between([-0.020, 0.020]), material: 'gloss' }],
    },
  ),
  // one black panel across the face, with two lamps and the turn signal on each side
  patch(s, 'nose', [[0, 0.955], [1.30, 0.955, 0.06], [1.24, 0.665, 0.06], [0, 0.665]], { middle: true, material: 'gloss', depth: 0.010, inner: [
    { in: oblong([0.80, 0.955], [0.715, 0.905], 0.02), material: 'headlight', depth: 0.030, wall: 'chrome' },
    { in: oblong([0.985, 1.135], [0.715, 0.905], 0.02), material: 'headlight', depth: 0.030, wall: 'chrome' },
    { in: oblong([1.165, 1.245], [0.735, 0.895], 0.02), material: 'indicator', depth: 0.012 },
    { in: (w, y) => Math.max(Math.abs(y - 0.81) - 0.014, w - 0.62), material: 'chrome' },
  ] }),
  patch(s, 'nose', across(0.62, [0.560, 0.430], 0.03), { middle: true, material: 'dull', depth: 0.03 }),
  // the back: a black panel where a window would be, lamps on top of one another, the engine behind a door with air slots, a dull bumper
  patch(s, 'tail', across(0.98, [3.05, 2.12], 0.12), { step: 0.05, middle: true, material: 'gloss', depth: 0.006 }),
  patch(s, 'tail', oblong([1.045, 1.185], [0.90, 1.66], 0.04), { material: 'gloss', depth: 0.008, inner: [
    { in: oblong([1.063, 1.167], [1.43, 1.625], 0.02), material: 'brakelight', depth: 0.016 },
    { in: oblong([1.063, 1.167], [1.14, 1.405], 0.02), material: 'taillight', depth: 0.016 },
    { in: oblong([1.063, 1.167], [1.035, 1.115], 0.02), material: 'indicator', depth: 0.016 },
    { in: oblong([1.063, 1.167], [0.935, 1.010], 0.02), material: 'reverselight', depth: 0.016 },
  ] }),
  patch(
    s, 'tail', across(0.72, [1.90, 1.60], 0.03),
    {
      middle: true, material: 'dull', depth: 0.025,
      inner: [{ in: slats([1.66, 1.72, 1.78, 1.84], 0.028), material: 'dull', tint: [0.05, 0.053, 0.056], depth: 0.025 }],
    },
  ),
  patch(s, 'tail', [[0, 0.66], [1.6, 0.66], [1.6, 0.25], [0, 0.25]], { step: 0.06, middle: true, material: 'dull' }),
  patch(s, 'tail', [[0, 4], [1.45, 4], [1.45, 0], [0, 0]], { step: 0.08, middle: true, material: 'paint', tint: DARK }),
  patch(s, 'side', [[-6, 0.2], ...swept(0), [-6, 3.7]], { step: 0.07, material: 'paint', tint: DARK }),
  patch(s, 'side', [...swept(0.16), ...swept(0.30).reverse()], { step: 0.07, material: 'paint', tint: DARK }),
];

/** Joints: the engine door, the bumper, doors of the luggage room between the wheels, the door at the front. */
const joints = (s) => [
  line(s, 'tail', [[0, 1.965], [0.86, 1.965], [0.86, 0.72], [0, 0.72]]), line(s, 'nose', [[0, 0.61], [0.90, 0.61]]),
  line(s, 'side', [[3.32, 0.33], [3.32, 1.52], [-2.05, 1.52], [-2.05, 0.36]]),
  ...[1.99, 0.66, -0.67].map((z) => line(s, 'side', [[z, 0.32], [z, 1.52]])), line(s, 'side', [[4.72, 1.52], [5.12, 1.52], [5.12, 3.10], [5.98, 3.06]]),
  line(s, 'side', [[5.12, 1.52], [5.12, 0.32]]), line(s, 'side', [[6.28, 1.30], [6.24, 0.40]]),
];

/** Where it goes, in amber letters on the black band above the windshield. */
const sign = (s) => {
  const [text, finish] = lettering('BIG SUR', 0.15, 'ahead', 0, [0, 0], 0xd9942a);
  return [text.map((g) => put(g, 0, 3.185, s.end(3.185, 1) + 0.004, -Math.atan((s.nose(3.08) - s.nose(3.28)) / 0.2))), finish];
};

// ---------------------------------------------------------------- inside
const FLOOR = 1.42;
const DRIVER = [0.62, 1.62, 5.28];
const ROWS = evenly(3.75, -4.35, 9);
/** Who sits where: [row, x, clothes]. */
const TOURISTS = [
  [0, 0.86, {}], [0, 0.42, { shirt: 0x7a2f2c, hair: 0x9a9a94 }], [1, -0.86, { shirt: 0x3d5b7a, long: false, hair: 0x201812 }],
  [2, 0.86, { shirt: 0x8d8a6a, hair: 0x3a2818 }], [3, -0.86, { shirt: 0x9c9c98, long: false, cap: 0x28384a }],
  [5, 0.86, { shirt: 0x54704e, long: false }], [6, -0.86, { shirt: 0xb08a3a }], [7, 0.86, { shirt: 0x39414d, long: false, hair: 0x9a9a94 }],
];
/** Seats in pairs, dark, with two headrests each; floor, ceiling and the wall below the windows, which look inwards. */
function inside(far) {
  const [back, front] = [-4.95, 6.05];
  const pair = (x, z) => [
    box(0.88, 0.62, 0.11, x, FLOOR + 0.78, z - 0.26),
    ...(far ? [] : [box(0.86, 0.14, 0.46, x, FLOOR + 0.42, z), ...[0.22, -0.22].map((u) => box(0.27, 0.16, 0.10, x + u, FLOOR + 1.16, z - 0.29))]),
  ];
  const wall = (s) => new THREE.PlaneGeometry(front - back, FOOT - FLOOR + 0.02).rotateY((-s * Math.PI) / 2).translate(
    s * 1.18, (FOOT + FLOOR) / 2, (front + back) / 2,
  );
  return [
    inColor(0x26282b, face('up', FLOOR, [-1.2, 1.2], [back, front]), face('ahead', back, [-1.12, 1.12], [FLOOR, 3.25]), wall(1), wall(-1)),
    inColor(0x4a4c4e, face('down', 3.25, [-1.12, 1.12], [back, 5.85])),
    inColor(0x2a3646, ...ROWS.flatMap((z) => [...pair(0.68, z), ...pair(-0.68, z)])),
    inColor(COLOR.dash, box(2.3, 0.50, 0.42, 0, FLOOR - 0.02, 6.02), box(0.52, 0.76, 0.12, DRIVER[0], DRIVER[1] + 0.34, DRIVER[2] - 0.26)),
    ...(far ? [] : [inColor(COLOR.dash, wheelAt(steering(DRIVER, 0.23)))]),
  ];
}
/** A tourist as one sees him through dark glass: shoulders, a head and hair, leaning back. From further away (`far`) they are made of boxes. */
const tourist = (far) => ([row, x, { shirt = WEARS.passenger.shirt, skin = WEARS.passenger.skin, hair = WEARS.passenger.hair, long = true, cap }]) => {
  const at = (w, h, d, cells, up, ahead, u = 0) => put(far ? box(w * 0.9, h * 0.95, d * 0.9) : cushion(w, h, d, 2.8, cells), x + u, FLOOR + 0.50 + up, ROWS[row] + ahead, -0.2);
  const aside = x > 0 ? 0.02 : -0.02;
  return [
    inColor(shirt, at(0.43, 0.50, 0.24, [2, 1, 1], 0.36, -0.07)), inColor(skin, at(0.155, 0.25, 0.185, [1, 2, 2], 0.70, -0.09, aside)),
    inColor(cap ?? hair, at(0.175, 0.13, 0.20, [1, 1, 1], 0.79, -0.115, aside), at(0.175, long ? 0.29 : 0.17, 0.10, [1, 1, 1], long ? 0.70 : 0.75, -0.175, aside)),
  ];
};
const people = (far) => [
  ...person({ seat: DRIVER, ...WEARS.worker, shirt: 0x9fb0bd, reach: onWheel(...steering(DRIVER, 0.23)), lean: 0.12, far }),
  ...softened(TOURISTS.slice(0, far ? 5 : 8).flatMap(tourist(far))),
];

export const bus = (size) => {
  const [front, middle, rear] = size.axles;
  const { radius } = size.wheel;
  const s = hull({ ...lines, arches: size.axles.map((z) => ({ z, y: radius, r: 0.60 })) });
  const lamp = (x, y, way) => box(0.12, 0.034, 0.05, x, y, s.end(y, way, x) + way * 0.004);
  return {
    half: [
      ...dress(s, s.net({ across: 46, fan: 7, longest: 0.34, cells: 22 }), dressed(s), PLAINER), inColor(COLOR.frame, ...housings(s, { inner: 0.62 })),
      inColor(COLOR.frame, face('down', 0.33, [0, 1.18], [-5.25, 6.3])),
      inColor(
        COLOR.trim, box(0.17, 0.44, 0.09, 1.395, 2.36, 6.33), box(0.16, 0.18, 0.08, 1.39, 2.00, 6.33),
        ...beam([1.10, 2.78, 6.12], [1.395, 2.72, 6.34], 0.035, 0.035), box(0.035, 0.26, 0.035, 1.395, 2.62, 6.335),
      ),
      [[lamp(0.18, 3.41, 1), lamp(1.02, 3.39, 1), box(0.03, 0.04, 0.11, s.wideAt(1.58, 4.9) + 0.006, 1.58, 4.9)], 'markerlight'],
      [[lamp(0.18, 3.34, -1), lamp(1.02, 3.32, -1), box(0.03, 0.04, 0.11, s.wideAt(1.58, -4.9) + 0.006, 1.58, -4.9)], 'taillight'],
      axle(front, radius, 0.80, { hub: 0 }), axle(middle, radius, 0.60), axle(rear, radius, 0.75, { hub: 0 }),
    ],
    fine: {
      half: [
        ...joints(s), [[face('back', 6.283, [1.32, 1.47], [2.16, 2.56]), face('back', 6.288, [1.32, 1.46], [1.925, 2.075])], 'mirror'],
        flap([0.70, 1.22], [0.22, 0.62], rear - 0.64), flap([0.78, 1.22], [0.22, 0.55], front - 0.66),
        inColor(COLOR.trim, ...beam([0.80, 1.46, s.end(1.46, 1, 0.80) + 0.015], [0.10, 1.62, s.end(1.62, 1, 0.10) + 0.015], 0.03, 0.02)),
      ],
      whole: [sign(s), ...['left', 'right'].map((side) => lettering('COAST TOURS', 0.255, side, 1.287, [-3.64, 1.385], 0xd6d8d6, 'words'))],
    },
    whole: [
      [[lamp(0, 3.41, 1)], 'markerlight'], [[lamp(0, 3.34, -1)], 'taillight'], ...plate(1.20, s.end(1.20, -1) - 0.004, -1),
      ...plate(0.50, s.end(0.50, 1) - 0.010, 1),
      inSatin(0x8d9195, box(1.60, 0.12, 2.30, 0, s.roof(-2.4) + 0.02, -2.4), box(0.62, 0.10, 0.62, 0, s.roof(2.6), 2.6)),
    ],
    only: [false, true].map((far) => ({ inside: softened(inside(far)), people: people(far) })), wheels: { rim: 0.29, style: { holes: 10, face: 0xb9bcbc } },
    off: [0.022, 0.060], edges: [true, false], tint: DARK,
  };
};
