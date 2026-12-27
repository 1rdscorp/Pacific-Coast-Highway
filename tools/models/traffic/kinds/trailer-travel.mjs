// Lindenmoor Dowitcher, a travel trailer of no real brand: a white box with a round front on two axles, behind a pickup. One drives behind it for miles, so its back has
// most to look at.
import { box, cylinder, put } from '../../lib.mjs';
import { cushion } from '../../shared/solids.mjs';
import { lindenmoor } from '../badges.mjs';
import { coach, FAR, PLAIN } from '../coach.mjs';
import { airConditioner, awning, backWall, band, curtains, entryDoor, ladder, markers, roofVent, sideWall, spareWheel, wallWindow } from '../camping.mjs';
import { arches, dress, joint, patch } from '../dress.mjs';
import { COLOR, inColor, rgb } from '../finish.mjs';
import { plate } from '../fittings.mjs';
import { underside, wells } from '../under.mjs';

const HALF = 1.200;
const BACK = -2.80;
const [ROOF, HEM] = [2.70, 0.56];
const shape = ({ axles, wheel }) => ({
  half: HALF, hem: HEM, axles, arches: axles.map(() => ({ y: wheel.radius + 0.02, r: wheel.radius + 0.085 })),
  line: [[BACK, HEM], [BACK, ROOF, 0.07], [2.45, ROOF, 0.60], [3.12, 2.12, 0.90], [3.30, 1.25, 0.70], [3.12, HEM]],
  edge: (z) => 0.045 + 0.075 * Math.min(1, Math.max(0, (z - 1.6) / 1.2)), bow: { front: [0.10, 2.5] },
});

const WINDOWS = { side: [[-2.28, -1.62, 1.66, 2.16], [-0.98, 0.18, 1.56, 2.18], [1.88, 2.50, 1.60, 2.12]], back: [-0.46, 0.46, 1.62, 2.16] };
const [DARK, SAND, SKIRT] = [0x2f3f4c, 0x9a7a4e, 0x55595c];

const dressed = (s) => [
  arches(s, { clad: 0.050 }),
  ...WINDOWS.side.map((at, k) => wallWindow(s, 'side', at, { bars: k === 1 ? [-0.40] : [] })), wallWindow(s, 'tail', WINDOWS.back, { bars: [0] }),
  // the back: brake lamps that flash as turn signals, with the tail and the white lamp in one frame
  patch(s, 'tail', [[0.925, 1.130, 0.02], [1.080, 1.130, 0.02], [1.080, 0.800, 0.02], [0.925, 0.800, 0.02]],
    { material: 'brakelight', edge: { wide: 0.014, material: 'gloss' }, depth: 0.004, inner: [
    { in: [[0.9, 1.005], [1.1, 1.005], [1.1, 0.890], [0.9, 0.890]], material: 'taillight', depth: 0.004 },
    { in: [[0.9, 0.890], [1.1, 0.890], [1.1, 0.7], [0.9, 0.7]], material: 'reverselight', depth: 0.004 },
  ] }),
  // the skirt, and stripes that sweep up to the back and go on round it
  band(s, 'side', DARK, [[-2.752, 1.500], [-1.6, 1.340], [0.4, 1.120], [2.2, 1.060], [3.05, 1.080]],
    [[-2.752, 1.150], [-1.6, 1.060], [0.4, 0.985], [2.2, 1.010], [3.05, 1.060]]),
  band(s, 'side', SAND, [[-2.752, 1.110], [-1.6, 1.030], [0.4, 0.960], [2.2, 0.985]], [[-2.752, 1.030], [-1.6, 0.970], [0.4, 0.930], [2.2, 0.975]]),
  patch(s, 'tail', [[0, 1.500], [1.168, 1.500], [1.168, 1.365], [0, 1.365]], { middle: true, material: 'stripe', tint: rgb(DARK) }),
  { zone: ([, y]) => (y < 0.755 ? 'skirt' : null), styles: { skirt: { material: 'stripe', tint: rgb(SKIRT) } }, cuts: [(skin) => skin.cut((p) => p[1] - 0.755)] },
  // doors of the storage below the bed, and of the water and power connections
  joint(s, 'side', [[2.88, 0.80], [2.10, 0.80], [2.10, 1.36], [2.88, 1.36], [2.88, 0.79]]),
  joint(s, 'side', [[-1.85, 0.78], [-1.85, 0.99], [-1.50, 0.99], [-1.50, 0.78], [-1.86, 0.78]]),
];

/** In front of it: the drawbar in the shape of an A with its coupler on the ball, the jack, two gas bottles under a hood and the battery. */
const drawbar = ({ y, z }) => [
  inColor(COLOR.frame,
    ...[1, -1].map((side) => put(box(0.06, 0.11, 1.32), side * 0.33, y - 0.02, 3.68, 0, side * -0.50)), box(1.15, 0.09, 0.07, 0, y - 0.02, 3.22),
    box(0.10, 0.10, 0.34, 0, y + 0.02, z - 0.14), cylinder(0.035, 0.035, 0.78, 6, 0, y + 0.18, 3.98), box(0.10, 0.10, 0.12, 0, y + 0.60, 3.98)),
  inColor(0xb4b2aa, put(cushion(0.66, 0.56, 0.36, 6, [3, 2, 2]), 0, y + 0.36, 3.50)), inColor(COLOR.trim, box(0.30, 0.22, 0.20, 0, y + 0.18, 3.76)),
];

export const trailerTravel = (size) => {
  const s = coach(shape(size));
  const inner = size.track[0] / 2 - size.wheel.width / 2 - 0.09;
  const cloth = (far) => ({
    half: curtains(sideWall(HALF - 0.004),
      WINDOWS.side.map(([from, to, low, high], k) => ({ from, to, low, high, drawn: [[0.3, 0.3], [0.20, 0.24], [0.5, 0.5]][k], color: 0x867b64 })), { far }),
    whole: curtains(backWall(BACK + 0.004), [{ from: -0.46, to: 0.46, low: 1.62, high: 2.16, drawn: [0.30, 0.36], color: 0x867b64 }], { far }),
  });
  const [front, back] = [(y, x) => s.end(y, 1, x), (y, x) => s.end(y, -1, x)];
  const [near, plain] = [cloth(false), cloth(true)];
  const dark = inColor(COLOR.frame, box(inner * 2, 0.30, 5.2, 0, 0.62, 0));
  return {
    half: [
      ...dress(s, s.net(), dressed(s), { limits: PLAIN }), ...markers([[1.02, 2.40, front(2.40, 1.02)], [0.18, 2.44, front(2.44, 0.18)]], 1),
      ...markers([[1.02, 2.56, back(2.56, 1.02)], [0.18, 2.56, back(2.56, 0.18)]], -1),
      // two long beams, and the bumper at the back
      inColor(COLOR.frame, box(0.07, 0.12, 5.7, 0.55, 0.49, 0.1), box(1.20, 0.11, 0.10, 0.60, 0.46, BACK - 0.13), box(0.07, 0.09, 0.20, 0.55, 0.47, BACK - 0.04)),
    ],
    whole: [
      ...markers([[0, 2.44, front(2.44, 0)]], 1), ...markers([[0, 2.56, back(2.56, 0)]], -1),
      ...plate(0.900, BACK - 0.012, -1).map(([list, finish]) => [list.map((g) => g.translate(0.66, 0, 0)), finish]),
      ...ladder({ x: -0.71, low: 0.80, roof: ROOF, z: () => BACK }), ...spareWheel([-0.05, 0.965, BACK - 0.105],
        { radius: 0.350, width: 0.19, cover: 0xa9a69c, ring: DARK }),
      lindenmoor(BACK, 2.36, -1, 1.6), ...airConditioner([0, ROOF - 0.005, 0.10]), ...roofVent([0, ROOF - 0.01, -1.75]), ...roofVent([0, ROOF - 0.01, 1.75]),
      ...awning({ x: -HALF, y: 2.52, from: -2.10, to: 1.92, arms: 1.15 }), ...entryDoor(-HALF - 0.004, [0.96, 1.62, 0.66, 2.40],
        { pane: [1.55, 2.17], bar: 1.71, step: 0.47 }), ...drawbar(size.hitch),
    ],
    only: [{ half: [underside(s, { inner, ends: [BACK, 3.05], low: -0.40 }), ...near.half], whole: near.whole }, { half: plain.half, whole: [dark, wells(s, inner), ...plain.whole] },
      { whole: [dark] }],
    ...FAR, wheels: { rim: 0.205, style: { holes: 8, face: 0x9da1a4 } },
  };
};
