// Lindenmoor Phalarope, a class A motorhome of no real brand: one long box with a wall of glass in front and the engine at the back. Lindenmoor has one dark band
// from lamp to lamp. One drives behind it for miles, so its back has most to look at.
import { box, put, THREE } from '../../lib.mjs';
import { ease } from '../../shared/curves.mjs';
import { cushion, sheet, towards } from '../../shared/solids.mjs';
import { lindenmoor } from '../badges.mjs';
import { coach, FAR, PLAIN } from '../coach.mjs';
import { airConditioner, awning, backWall, band, curtains, entryDoor, flap, ladder, markers, roofVent, sideWall, wallWindow } from '../camping.mjs';
import { arches, dress, joint, patch, slats } from '../dress.mjs';
import { COLOR, inColor, rgb } from '../finish.mjs';
import { mirror, plate } from '../fittings.mjs';
import { seat, steering } from '../inside.mjs';
import { onWheel, person, WEARS } from '../people.mjs';
import { underside, wells } from '../under.mjs';

const [HALF, BACK, ROOF, HEM] = [1.257, -6.02, 3.55, 0.40];
const shape = ({ axles, wheel }) => ({
  half: HALF, hem: HEM, axles, arches: axles.map(() => ({ y: wheel.radius + 0.03, r: wheel.radius + 0.095 })),
  line: [[BACK, HEM], [BACK, 1.9], [BACK + 0.05, ROOF, 0.12], [2.95, ROOF, 0.60], [3.62, 3.10, 0.70], [3.84, 1.95, 1.2], [3.94, 1.05, 0.60], [3.90, HEM]],
  edge: (z) => 0.050 + 0.130 * ease(2.5, 3.5, z), bow: { front: [0.20, 2.7] },
});

const WINDOWS = { side: [[-5.35, -4.55, 1.95, 2.60], [-3.60, -2.80, 2.05, 2.62], [-1.65, -0.15, 1.85, 2.66]], back: [-0.60, 0.60, 2.36, 2.86] };
/** The window beside the driver, and the windshield: how far it reaches to the side, and its height. */
const [DOOR, SHIELD] = [[2.42, 3.36, 1.62, 2.58], { half: 1.075, low: 1.53, high: 2.80 }];
const [BRONZE, SAND, SLATE] = [0x41322a, 0x9c835f, 0x565b60];

const dressed = (s) => [
  arches(s, { clad: 0.040 }),
  ...WINDOWS.side.map((at, k) => wallWindow(s, 'side', at, { bars: k === 2 ? [-0.90] : [] })), wallWindow(s, 'side', DOOR, { round: 0.10, glass: 'glass', bars: [2.86] }),
  wallWindow(s, 'tail', WINDOWS.back, { bars: [0] }),
  patch(s, 'nose', [[0, SHIELD.low], [SHIELD.half * 0.6, SHIELD.low + 0.005], [SHIELD.half, SHIELD.low + 0.03, 0.10], [SHIELD.half - 0.03, SHIELD.high - 0.03, 0.12],
    [SHIELD.half * 0.6, SHIELD.high], [0, SHIELD.high]], {
    middle: true, material: 'glass', tint: [1, 1, 1, 0.66], edge: { wide: 0.045, material: 'gloss' },
    inner: [{ in: [[-0.022, 0], [0.022, 0], [0.022, 4], [-0.022, 4]], material: 'gloss' }],
  }),
  // the face: a dark band from lamp to lamp, and below it air for the radiator of the air conditioner
  patch(s, 'nose', [[0, 0.975], [0.70, 0.985], [1.160, 1.050, 0.05], [1.175, 0.740, 0.05], [0.72, 0.740], [0, 0.755]],
    { middle: true, material: 'gloss', depth: 0.008, inner: [
    { in: [[0.74, 0.945, 0.02], [0.90, 0.960, 0.02], [0.90, 0.780, 0.02], [0.74, 0.780, 0.02]], material: 'headlight', depth: 0.020, wall: 'chrome' },
    { in: [[0.93, 0.965, 0.02], [1.06, 0.990, 0.02], [1.06, 0.780, 0.02], [0.93, 0.780, 0.02]], material: 'headlight', depth: 0.020, wall: 'chrome' },
    { in: [[1.085, 1.3], [1.3, 1.3], [1.3, 0.6], [1.085, 0.6]], material: 'indicator', depth: 0.012 },
  ] }),
  patch(s, 'nose', [[0, 0.650], [0.70, 0.650, 0.03], [0.64, 0.500, 0.03], [0, 0.500]],
    { middle: true, material: 'dull', depth: 0.03, inner: [{ in: slats([0.575], 0.022), material: 'gloss', depth: 0.012 }] }),
  // the back: tall lamps at the corners, the grille of the engine
  patch(s, 'tail', [[1.000, 1.560, 0.03], [1.165, 1.560, 0.03], [1.165, 0.830, 0.03], [1.000, 0.830, 0.03]],
    { material: 'brakelight', edge: { wide: 0.016, material: 'gloss' }, depth: 0.004, inner: [
    { in: [[0.9, 1.160], [1.2, 1.160], [1.2, 0.960], [0.9, 0.960]], material: 'taillight', depth: 0.004 },
    { in: [[0.9, 0.960], [1.2, 0.960], [1.2, 0.7], [0.9, 0.7]], material: 'reverselight', depth: 0.004 },
  ] }),
  patch(s, 'tail', [[0, 1.540], [0.80, 1.540, 0.04], [0.74, 1.030, 0.04], [0, 1.030]],
    { middle: true, material: 'dull', depth: 0.035, edge: { wide: 0.014, material: 'gloss' }, inner: [
    { in: slats([1.110, 1.225, 1.340, 1.455], 0.055), material: 'gloss', depth: 0.012, wall: 'dull' },
  ] }),
  // paint in long sweeps, from low at the front to high at the back, and on round it
  band(s, 'side', BRONZE, [[-5.965, 2.900], [-4.6, 2.250], [-2.2, 1.600], [0.4, 1.320], [2.4, 1.300]],
    [[-5.965, 1.750], [-4.6, 1.480], [-2.2, 1.180], [0.4, 1.095], [2.4, 1.165]], 12),
  band(s, 'side', SAND, [[-5.965, 1.700], [-4.6, 1.440], [-2.2, 1.145], [0.4, 1.025], [2.0, 1.080]],
    [[-5.965, 1.520], [-4.6, 1.300], [-2.2, 1.060], [0.4, 0.975], [2.0, 1.050]], 10),
  patch(s, 'tail', [[0, 2.900], [1.225, 2.900], [1.225, 1.740], [0, 1.740]], { middle: true, material: 'stripe', tint: rgb(BRONZE) }),
  patch(s, 'tail', [[0, 1.705], [1.225, 1.705], [1.225, 1.610], [0, 1.610]], { middle: true, material: 'stripe', tint: rgb(SAND) }),
  { // the band goes on round the front, level
    zone: ([, y, z]) => (z > 2.4 && y > 1.165 && y < 1.300 ? 'band' : null), styles: { band: { material: 'stripe', tint: rgb(BRONZE) } },
    cuts: [1.165, 1.300].map((y) => (skin) => skin.cut((p) => (p[2] > 2.3 ? p[1] - y : null))),
  },
  { zone: ([, y]) => (y < 0.705 ? 'skirt' : null), styles: { skirt: { material: 'stripe', tint: rgb(SLATE) } }, cuts: [(skin) => skin.cut((p) => p[1] - 0.705)] },
  // doors of the lockers along the sides, and of the engine
  joint(s, 'side', [[1.95, 0.935], [-1.98, 0.935]]), ...[1.25, 0.18, -0.90].map((z) => joint(s, 'side', [[z, 0.935], [z, 0.41]])),
  joint(s, 'side', [[-3.12, 0.935], [-5.90, 0.935]]), ...[-4.10, -5.05].map((z) => joint(s, 'side', [[z, 0.935], [z, 0.41]])),
  joint(s, 'tail', [[0.86, 0.72], [0.86, 1.575], [-0.1, 1.575]]),
];

/** The flange of a room that slides out, a frame on the wall `x` metres from the middle. */
const slideOut = (x, [from, to, low, high]) => {
  const upright = [from, to].map((z) => box(0.022, high - low + 0.060, 0.060, x, (low + high) / 2, z));
  return [[...upright, ...[low, high].map((y) => box(0.022, 0.060, to - from, x, y, (from + to) / 2))], 'paint'];
};

/** What one sees through the windshield: dashboard, two armchairs, the first cupboards of the living room behind them, floor and ceiling. */
const room = (far) => {
  const wall = 1.95;
  const wide = 1.17;
  const across = (y, z) => [-1, 1].map((side) => [side * wide, y, z]);
  const seats = [0.62, -0.62].map((x) => seat([x, 1.43, 2.72], { wide: 0.56, back: 0.70, far, color: 0x3b352d }));
  const wheel = steering([0.62, 1.43, 2.72], 0.21);
  const [back, ahead, foot, head] = DOOR;
  const lining = [[wall, back - 0.02, 0.98, 2.93], [back - 0.02, 3.62, 0.98, foot + 0.01], [back - 0.02, 3.38, head - 0.01, 2.93], [ahead + 0.01, 3.50, foot, head]];
  return [
    inColor(0x37332c, sheet([across(2.93, wall), across(2.93, 3.45)], towards(0, -1, 0))),
    inColor(0x25211d, sheet([across(0.98, wall), across(0.98, 3.70)], towards(0, 1, 0))),
    inColor(0x2c1d12, sheet([across(0.98, wall), across(2.93, wall)], towards(0, 0, 1)), box(0.80, 0.42, 0.34, 0.74, 2.70, wall + 0.17),
      box(0.80, 0.42, 0.34, -0.74, 2.70, wall + 0.17)),
    inColor(0x0c0d0e, box(0.62, 1.55, 0.02, 0, 1.78, wall + 0.012)), ...seats,
    inColor(COLOR.dash, put(cushion(2.24, 0.34, 0.72, 7, [4, 2, 2]), 0, 1.34, 3.44, 0.06),
      ...(far ? [] : [put(new THREE.TorusGeometry(wheel[1], 0.015, 5, 16), ...wheel[0], wheel[2])])),
    // the sides within, round the windows beside the driver
    ...[1, -1].map((side) => inColor(0x2f2b25, ...lining.map(([from, to, low, high]) => (
      sheet([from, to].map((z) => [low, high].map((y) => [side * wide, y, z])), towards(-side, 0, 0)))))),
  ];
};

export const rvA = (size) => {
  const s = coach(shape(size));
  const [ahead, behind] = [size.track[0] / 2 - size.wheel.width / 2 - 0.10, size.track[1] / 2 - size.wheel.width * 1.2 - 0.10];
  const cloth = (far) => ({
    half: curtains(sideWall(HALF - 0.004),
      WINDOWS.side.map(([from, to, low, high], k) => ({ from, to, low, high, drawn: [[0.32, 0.32], [0.5, 0.5], [0.16, 0.20]][k], color: 0x6f6657 })), { far }),
    whole: curtains(backWall(BACK + 0.004,
      { lean: 0.030, from: 1.9 }), [WINDOWS.back].map(([from, to, low, high]) => ({ from, to, low, high, drawn: [0.30, 0.30], color: 0x6f6657 })), { far }),
  });
  const driver = [0.62, 1.43, 2.72];
  const crew = (far) => [
    ...person({ seat: driver, ...WEARS.driver, shirt: 0x8a8f94, hair: 0x9a9894, far, reach: onWheel(...steering(driver, 0.21)) }),
    ...person({ seat: [-0.62, 1.43, 2.72], ...WEARS.passenger, shirt: 0x6e3b46, hair: 0xa8a49c, far }),
  ];
  const [nose, tail] = [(y, x) => s.end(y, 1, x), (y, x) => s.end(y, -1, x)];
  const [near, plain] = [cloth(false), cloth(true)];
  const dark = inColor(COLOR.frame, box(behind * 2, 0.30, 9.2, 0, 0.60, -1.1));
  return {
    half: [
      ...dress(s, s.net(), dressed(s), { limits: PLAIN }), ...mirror(s, { at: [2.10, 3.30], size: [0.21, 0.42, 0.14], out: 0.15, up: 0.04, finish: 'gloss' }),
      ...markers([[0.98, 3.24, nose(3.24, 0.98)], [0.17, 3.30, nose(3.30, 0.17)]], 1),
      ...markers([[1.10, 3.36, tail(3.36, 1.10)], [0.17, 3.36, tail(3.36, 0.17)]], -1),
      inColor(COLOR.frame, box(0.85, 0.12, 0.12, 0.425, 0.415, -2.55), box(0.16, 0.32, 0.32, 0.08, 0.415, -2.55)),
      ...flap({ x: 0.95, wide: 0.56, low: 0.21, high: 0.30, z: -3.16 }),
    ],
    whole: [
      ...markers([[0, 3.30, nose(3.30, 0)]], 1), ...markers([[0, 3.36, tail(3.36, 0)]], -1), ...plate(0.860, BACK - 0.012, -1),
      ...plate(0.575, nose(0.575, 0) - 0.004, 1),
      lindenmoor(nose(0.865, 0) + 0.004, 0.865, 1, 1.6), lindenmoor(tail(3.08, 0), 3.08, -1, 2.2), inColor(COLOR.frame, box(0.07, 0.07, 0.24, 0, 0.44, BACK + 0.02)),
      ...ladder({ x: -0.88, low: 1.62, roof: ROOF, z: (y) => tail(y, 0.88), steps: 0.30 }),
      ...airConditioner([0, ROOF - 0.005, 1.05]), ...airConditioner([0, ROOF - 0.005, -3.60]), ...roofVent([0.15, ROOF - 0.01, -1.30]),
      ...roofVent([0, ROOF - 0.01, -5.20]),
      ...awning({ x: -HALF, y: 3.32, from: -3.30, to: 1.00, color: 0x4a4640 }),
      ...entryDoor(-HALF - 0.006, [1.22, 1.92, 0.70, 2.72], { pane: [1.87, 2.53], bar: 1.10, step: 0.33 }),
      slideOut(HALF + 0.008, [-2.05, 0.75, 1.20, 2.98]), slideOut(HALF + 0.008, [-5.60, -4.25, 1.60, 2.90]),
    ],
    only: [
      { half: [underside(s, { inner: Math.min(ahead, behind), ends: [BACK, 3.60], low: 0.09 }), ...near.half], whole: near.whole, inside: room(false),
        people: crew(false) }, { half: plain.half, whole: [dark, wells(s, behind), ...plain.whole], inside: room(true), people: crew(true) }, { whole: [dark] },
    ],
    ...FAR, wheels: { rim: 0.258, style: { holes: 8, face: 0xa9adb0 } },
  };
};
