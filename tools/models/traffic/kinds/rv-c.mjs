// Lindenmoor Nuthatch, a class C motorhome of no real brand: a box to live in, with a bed that reaches over the cab, on the front of a Stavelock (pickup.mjs). One
// drives behind it for miles, so its back has most to look at.
import { box } from '../../lib.mjs';
import { sheet, towards } from '../../shared/solids.mjs';
import { lindenmoor, stavelock } from '../badges.mjs';
import { coach, FAR, PLAIN } from '../coach.mjs';
import { airConditioner, awning, backWall, band, curtains, entryDoor, flap, ladder, markers, roofVent, sideWall, spareWheel, wallWindow } from '../camping.mjs';
import { arches, cutAway, dress, joint, patch } from '../dress.mjs';
import { COLOR, inColor, rgb } from '../finish.mjs';
import { face, handle, mirror, plate } from '../fittings.mjs';
import { inside, steering } from '../inside.mjs';
import { onWheel, person, WEARS } from '../people.mjs';
import { moved, shell } from '../shell.mjs';
import { underside, wells } from '../under.mjs';
import { sideWindows, windshield } from '../windows.mjs';
import { front, lines } from './pickup.mjs';

const [HALF, BACK, ROOF, HEM] = [1.250, -4.185, 3.10, 0.44];
/** How much further ahead and up the cab is than that of the pickup, and where the box begins behind its doors. */
const [AHEAD, UP] = [0.16, -0.035];
const WALL = 0.40;

/** The cab is the front of the pickup; what lies behind the doors is left out. */
const cab = ({ axles }) => {
  const d = moved(lines, AHEAD, UP);
  return shell({
    ...d, axles: [axles[0]], arches: [d.arches[0]], corner: { ...d.corner, rear: [0.80, 0.18, 0.12, 0, 0.02] }, tail: [[0.4, 0.02], [1.5, 0.02]],
    back: [[1.1, 0.06], [2, 0.06]], house: [0.02, d.house[1]],
  });
};
/** The box, seen from the side: the bed above the cab ends in a round nose. */
const shape = ({ axles, wheel }) => ({
  half: HALF, hem: HEM, axles: [axles[1]], arches: [{ y: wheel.radius + 0.03, r: wheel.radius + 0.10 }],
  line: [[BACK, HEM], [BACK, ROOF, 0.07], [1.70, ROOF, 0.55], [2.36, 2.68, 0.45], [2.30, 2.07, 0.22], [1.10, 1.875, 0.30], [WALL, 1.86], [WALL, HEM]],
  edge: (z) => 0.040 + 0.080 * Math.min(1, Math.max(0, (z - 1.1) / 0.9)), bow: { front: [0.16, 1.4] },
});

const WINDOWS = { side: [[-3.78, -3.02, 1.76, 2.36], [-2.36, -1.14, 1.66, 2.36], [0.80, 1.58, 2.22, 2.68]], back: [-0.50, 0.50, 1.78, 2.38] };
const [RUST, GRAY, SKIRT] = [0x6e2a20, 0x6d7074, 0x4c4f52];

const onBox = (s) => [
  arches(s, { clad: 0.045 }),
  ...WINDOWS.side.map((at, k) => wallWindow(s, 'side', at, { bars: k === 1 ? [-1.75] : [] })), wallWindow(s, 'tail', WINDOWS.back, { bars: [0] }),
  // brake lamps that flash as turn signals, with the tail and the white lamp in one tall frame
  patch(s, 'tail', [[0.985, 1.270, 0.02], [1.150, 1.270, 0.02], [1.150, 0.840, 0.02], [0.985, 0.840, 0.02]],
    { material: 'brakelight', edge: { wide: 0.014, material: 'chrome' }, depth: 0.004, inner: [
    { in: [[0.9, 1.080], [1.2, 1.080], [1.2, 0.950], [0.9, 0.950]], material: 'taillight', depth: 0.004 },
    { in: [[0.9, 0.950], [1.2, 0.950], [1.2, 0.7], [0.9, 0.7]], material: 'reverselight', depth: 0.004 },
  ] }),
  // stripes that begin at the cab, rise to the back and go on round it, and a dark skirt
  band(s, 'side', RUST, [[-4.140, 1.640], [-2.4, 1.420], [-0.8, 1.210], [0.36, 1.120]], [[-4.140, 1.330], [-2.4, 1.190], [-0.8, 1.085], [0.36, 1.070]]),
  band(s, 'side', GRAY, [[-4.140, 1.290], [-2.4, 1.155], [-0.8, 1.055], [0.36, 1.045]], [[-4.140, 1.190], [-2.4, 1.085], [-0.8, 1.015], [0.36, 1.025]]),
  band(s, 'side', RUST, [[0.42, 2.080], [1.2, 2.115], [2.05, 2.330]], [[0.42, 2.030], [1.2, 2.045], [2.05, 2.150]], 6),
  patch(s, 'tail', [[0, 1.640], [1.225, 1.640], [1.225, 1.500], [0, 1.500]], { middle: true, material: 'stripe', tint: rgb(RUST) }),
  patch(s, 'tail', [[0, 1.475], [1.225, 1.475], [1.225, 1.430], [0, 1.430]], { middle: true, material: 'stripe', tint: rgb(GRAY) }),
  { zone: ([, y]) => (y < 0.735 ? 'skirt' : null), styles: { skirt: { material: 'stripe', tint: rgb(SKIRT) } }, cuts: [(skin) => skin.cut((p) => p[1] - 0.735)] },
  // doors of the lockers
  joint(s, 'side', [[-3.05, 0.76], [-3.05, 1.00], [-3.80, 1.00], [-3.80, 0.76]]), joint(s, 'side', [[0.34, 0.47], [0.34, 0.98], [-0.16, 0.98], [-0.16, 0.47]]),
];

const onCab = (s) => {
  const up = (points) => points.map(([z, y, r]) => [z + AHEAD, y + UP, r]);
  return [
    cutAway((x, y, z) => z - WALL + 0.02), arches(s, { clad: 0.045 }),
    sideWindows(s, { rear: [[WALL + 0.045, 1, 0.045], [WALL + 0.040, 0, 0.035]], posts: [], strip: 'gloss', high: 0.60 }), windshield(s), ...front(s, UP),
    joint(s, 'side', up([[1.160, 1.34], [1.235, 1.0], [1.250, 0.7], [1.235, 0.475, 0.05], [0.2, 0.475]])),
    joint(s, 'top', [[0.835, 1.44], [0.860, 1.8], [0.875, 2.2], [0.880, 2.62]].map(([x, z]) => [x, z + AHEAD])),
  ];
};

/** A dark wall behind the seats and a ceiling, because one can look up into the cab. */
const room = (s) => {
  const wide = (z) => s.wide(1.80, z) - 0.05;
  const at = [WALL + 0.02, 0.90]; // from the wall to the upper edge of the windshield
  return [
    inColor(0x2a2927, sheet([1.2, 1.88].map((y) => [-1, 1].map((side) => [side * 0.93, y, at[0]])), towards(0, 0, 1))),
    inColor(0x302f2c, sheet(at.map((z) => [-1, 1].map((side) => [side * wide(z), 1.845, z])), towards(0, -1, 0))),
  ];
};

export const rvC = (size) => {
  const [c, s] = [cab(size), coach(shape(size))];
  const seats = { rows: [{ z: 0.50 + AHEAD, y: 0.90 + UP, seats: [0.42, -0.42] }], ends: [WALL + 0.03, 1.42 + AHEAD - 0.06] };
  const driver = [seats.rows[0].seats[0], seats.rows[0].y, seats.rows[0].z];
  const crew = (far) => [
    ...person({ seat: driver, ...WEARS.driver, shirt: 0x7a4038, hair: 0x8d8a86, far, reach: onWheel(...steering(driver)) }),
    ...person({ seat: [-driver[0], driver[1], driver[2]], ...WEARS.passenger, far }),
  ];
  const cloth = (far) => ({
    half: curtains(sideWall(HALF - 0.004),
      WINDOWS.side.map(([from, to, low, high], k) => ({ from, to, low, high, drawn: [[0.26, 0.26], [0.18, 0.22], [0.5, 0.5]][k], color: 0x7d7466 })), { far }),
    whole: curtains(backWall(BACK + 0.004), [WINDOWS.back].map(([from, to, low, high]) => ({ from, to, low, high, drawn: [0.34, 0.28], color: 0x7d7466 })), { far }),
  });
  const [inner, between] = [size.track[0] / 2 - size.wheel.width / 2 - 0.09, size.track[1] / 2 - size.wheel.width * 1.2 - 0.10];
  const dark = (wide) => inColor(COLOR.frame, box(wide * 2, 0.30, 6.4, 0, 0.62, -0.6));
  const nose = (y, x) => s.end(y, 1, x);
  const [near, plain] = [cloth(false), cloth(true)];
  return {
    half: [
      ...dress(c, c.net({ across: 22, eye: 0.95 }), onCab(c)), ...dress(s, s.net(), onBox(s), { limits: PLAIN }),
      ...mirror(c, { at: [1.375 + UP, 1.045 + AHEAD], size: [0.225, 0.270, 0.14], out: 0.16, up: 0.09, turn: 0, finish: 'gloss' }),
      handle(c, [1.175 + UP, 0.330 + AHEAD]),
      ...markers([[1.05, 2.93, nose(2.93, 1.05)], [0.18, 2.96, nose(2.96, 0.18)]], 1), ...markers([[1.08, 2.96, BACK], [0.18, 2.96, BACK]], -1),
      // frame, a wall below the cab, axle
      inColor(COLOR.frame, box(0.08, 0.14, 4.4, 0.45, 0.46, -2.0), box(1.18, 0.24, 0.02, 0.59, 0.40, 0.415), box(0.90, 0.11, 0.11, 0.45, 0.375, -2.005),
        box(0.15, 0.30, 0.30, 0.075, 0.375, -2.005)),
      inColor(COLOR.trim, box(1.24, 0.13, 0.12, 0.62, 0.50, BACK - 0.135), box(0.09, 0.09, 0.14, 0.60, 0.50, BACK - 0.04)),
      ...flap({ x: 0.99, wide: 0.46, low: 0.19, high: 0.32, z: -2.62 }),
    ],
    whole: [
      ...markers([[0, 2.96, nose(2.96, 0)]], 1), ...markers([[0, 2.96, BACK]], -1),
      ...plate(0.900, BACK - 0.012, -1).map(([list, finish]) => [list.map((g) => g.translate(0.68, 0, 0)), finish]),
      ...plate(0.550 + UP, face(c, 0.550 + UP, 1) + 0.008, 1), stavelock(face(c, 1.041 + UP, 1) + 0.010, 1.041 + UP, 1, 0.95),
      ...ladder({ x: -0.72, low: 0.80, roof: ROOF, z: () => BACK }), ...spareWheel([0.06, 1.060, BACK - 0.105],
        { radius: 0.385, width: 0.19, cover: 0xa9a69c, ring: RUST, segments: 16 }), lindenmoor(BACK, 2.64, -1, 1.7), lindenmoor(nose(2.50, 0) + 0.006, 2.50, 1, 2.2),
      ...airConditioner([0, ROOF - 0.005, -1.30]), ...roofVent([0, ROOF - 0.01, -3.30]), ...awning({ x: -HALF, y: 2.90, from: -3.70, to: -0.02, arms: 1.25 }),
      ...entryDoor(-HALF - 0.004, [-0.92, -0.26, 0.64, 2.46], { pane: [1.68, 2.28], bar: -1.02, step: 0.36 }),
    ],
    only: [
      { half: [underside(c, { inner, ends: [0.45, 2.85] }), underside(s, { inner: between, ends: [BACK, WALL], low: -0.06 }), ...near.half], whole: near.whole,
        inside: [...inside(c, seats), ...room(c)], people: crew(false) },
      { half: plain.half, whole: [dark(inner), wells(c, inner), wells(s, between), ...plain.whole], inside: [...inside(c, { ...seats, far: true }), ...room(c)], people: crew(true) },
      { whole: [dark(inner)] },
    ],
    ...FAR, wheels: { rim: 0.215, style: { holes: 8, face: 0x9da1a4 } },
  };
};
