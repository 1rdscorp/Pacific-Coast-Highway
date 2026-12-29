// The skin of the supercar with everything that is cut into it: windows, lamps, intakes, joints. Its lamps are leaves, two and two, like those on the badge of its maker.
import { closed, curve, outline, rounded } from '../shared/curves.mjs';
import { arches, dress, joint, patch, slats } from '../traffic/dress.mjs';
import { COLOR, rgb } from '../traffic/finish.mjs';
import { backWindow, windshield } from '../traffic/windows.mjs';
import { shape } from './shape.mjs';

/** How far the finished skin may be off, metres, and its normals, radians: finer than on the vehicles of the traffic, because one walks round this one. */
const LIMITS = { off: 0.0016, line: 0.0014, bend: { paint: 0.045, gap: 0.3, glass: 0.07, dull: 0.4, gloss: 0.4, chrome: 0.3, others: 0.3 } };
const FINE = { across: 52, fan: 10, inward: 5, cells: 30, angle: 0.09, shortest: 0.010, longest: 0.10, eye: 0.45, snap: 5e-4 };

/** A leaf on paper: from its foot to its tip, bulging by `wide` to both sides, and a little more on the upper one. */
function leaf([u0, v0], [u1, v1], wide, round = 0.012) {
  const [du, dv] = [u1 - u0, v1 - v0];
  const long = Math.hypot(du, dv);
  const at = (t, off) => [u0 + du * t - (dv / long) * off, v0 + dv * t + (du / long) * off];
  const bulge = (t) => Math.sin(Math.PI * t ** 0.85);
  const ts = [0.12, 0.28, 0.45, 0.62, 0.8];
  return [[...at(0, 0), round], ...ts.map((t) => at(t, wide * 1.1 * bulge(t))), [...at(1, 0), round / 2], ...[...ts].reverse().map((t) => at(t, -wide * 0.9 * bulge(t)))];
}

/** The doors: they are cut high into the roof, and their joint runs down behind the front wheel and up again ahead of the intake. */
const DOOR = {
  front: [[0.300, 0.905], [0.42, 0.938], [0.56, 0.940], [0.69, 0.915], [0.735, 0.890]],
  rear: [[0.300, -0.385], [0.42, -0.405], [0.60, -0.435], [0.75, -0.480], [0.80, -0.505]],
};
const low = 0.285;

const parts = (s) => {
  const [ahead, behind] = [curve(DOOR.front), curve(DOOR.rear)];
  const upTo = (line) => [0.36, 0.45, 0.55, 0.65, 0.73].map((y) => [line(y), y]);
  return [
    arches(s, {}),
    sideWindow(s),
    windshield(s, { head: 0.030, side: 0.016 }),
    backWindow(s, { foot: 0.905, head: 1.085, side: [0.115, 0.075], round: 0.05 }),
    // the nose: a leaf that points inwards and one above it that points out over the fender, both under clear covers; the mouth between them
    patch(s, 'nose', leaf([0.930, 0.560], [0.560, 0.520], 0.050), { depth: 0.012, material: 'gloss', inner: [{ in: leaf([0.900, 0.557], [0.625, 0.527], 0.032, 0.008), material: 'headlight', depth: 0.020, wall: 'chrome' }] }),
    patch(s, 'nose', leaf([0.885, 0.405], [0.655, 0.392], 0.017, 0.006), { depth: 0.008, material: 'gloss', inner: [{ in: leaf([0.870, 0.404], [0.690, 0.394], 0.010, 0.004), material: 'indicator', depth: 0.012 }] }),
    patch(s, 'nose', [[0, 0.275], [0.40, 0.272, 0.03], [0.50, 0.232, 0.03], [0.42, 0.178, 0.03], [0, 0.168]], {
      middle: true, material: 'dull', depth: 0.05, inner: [{ in: slats([0.196, 0.224, 0.252], 0.007), material: 'gloss', depth: 0.018 }],
    }),
    patch(s, 'nose', [[0.62, 0.270, 0.02], [0.80, 0.285, 0.02], [0.83, 0.200, 0.02], [0.66, 0.175, 0.03]], { material: 'dull', depth: 0.05 }),
    // hot air from the radiators leaves through two openings in the hood
    patch(s, 'top', [[0.150, 1.60, 0.02], [0.345, 1.565, 0.03], [0.375, 1.40, 0.03], [0.165, 1.44, 0.02]], { material: 'dull', depth: 0.045 }),
    // the intakes ahead of the rear wheels
    patch(s, 'side', [[-0.575, 0.690, 0.03], [-0.640, 0.430, 0.05], [-0.900, 0.400, 0.03], [-0.835, 0.560, 0.2], [-0.790, 0.715, 0.04]], { material: 'dull', depth: 0.075, wall: 'paint' }),
    // the tail: a black band from side to side with the leaves in it, a grille below and the plate between them
    patch(s, 'tail', [[0, 0.800], [0.60, 0.802], [0.86, 0.796, 0.03], [0.90, 0.700, 0.05], [0.82, 0.640, 0.05], [0.40, 0.610, 0.04], [0, 0.605]], {
      middle: true, material: 'gloss', depth: 0.020, inner: [
        { in: leaf([0.835, 0.712], [0.575, 0.752], 0.026, 0.008), material: 'taillight', depth: 0.022, wall: 'chrome' },
        { in: leaf([0.800, 0.664], [0.560, 0.690], 0.020, 0.008), material: 'brakelight', depth: 0.022, wall: 'chrome' },
        { in: leaf([0.520, 0.655], [0.400, 0.664], 0.013, 0.006), material: 'indicator', depth: 0.022, wall: 'chrome' },
        { in: leaf([0.525, 0.755], [0.420, 0.766], 0.011, 0.005), material: 'reverselight', depth: 0.022, wall: 'chrome' },
      ],
    }),
    patch(s, 'tail', [[0, 0.852], [0.13, 0.852, 0.004], [0.13, 0.836, 0.004], [0, 0.836]], { middle: true, material: 'brakelight', depth: 0.002 }),
    patch(s, 'tail', [[0, 0.470], [0.50, 0.465, 0.04], [0.60, 0.330, 0.04], [0.62, 0.10], [0, 0.10]], { middle: true, material: 'dull', depth: 0.030 }),
    patch(s, 'tail', [[0.72, 0.540, 0.006], [0.86, 0.548, 0.006], [0.86, 0.528, 0.006], [0.72, 0.520, 0.006]], { material: 'taillight' }),
    // slots behind the window over the engine, and the air for its twelve cylinders
    ...[-1.735, -1.805, -1.875].map((z) => vent(s, z)), scoop(s),
    // joints
    joint(s, 'side', [[ahead(0.70), 0.70], ...upTo(ahead).reverse(), [ahead(low) - 0.005, low, 0.05], [0.25, low - 0.012], [behind(low) + 0.02, low, 0.05], ...upTo(behind), [behind(0.79), 0.79]]),
    joint(s, 'top', [[0, 1.255], [0.30, 1.245], [0.545, 1.215, 0.04], [0.560, 1.40], [0.545, 1.62], [0.50, 1.80]]),
    joint(s, 'side', [[-1.02, 0.86], [-0.985, 0.76], [-0.97, 0.700]]),
  ];
};

/** The side window in its rubber seal, [z, height, radius]: a long teardrop that ends in a point behind the driver. */
const WINDOW = [[0.735, 0.770, 0.012], [0.560, 0.838], [0.380, 0.908], [0.215, 0.962, 0.10], [0.060, 0.996], [-0.120, 1.004], [-0.300, 0.990, 0.30], [-0.470, 0.940], [-0.640, 0.850, 0.02], [-0.600, 0.826, 0.02], [0, 0.798], [0.4, 0.781]];
const SEAL = 0.011;
function sideWindow(s) {
  const { side } = s.views;
  const line = outline(rounded(WINDOW));
  return {
    zone(p, n) {
      const q = side(p, n);
      const far = q ? line(...q) : 1;
      if (far >= 0) return null;
      return far > -SEAL ? 'seal' : 'pane';
    },
    styles: { pane: { material: 'glass', normals: s.cabin, tint: [1, 1, 1, 1] }, seal: { material: 'dull', normals: s.cabin, tint: rgb(COLOR.trim) } },
    cuts: [[side, line, [0, -SEAL]]],
  };
}

/** A slot in the long back, across the car at `z`. */
function vent(s, z) {
  const [half, wide] = [0.017, 0.50];
  const inside = ([x, y, at]) => (y > 0.7 ? Math.max(Math.abs(at - z) - half, x - wide) : 1);
  return {
    zone: (p, n) => (n[1] > 0.3 && inside(p) < 0 ? 'slot' : null),
    styles: { slot: { material: 'dull', depth: 0.03, wall: 'gloss', tint: [0.01, 0.01, 0.011] } },
    cuts: [
      (skin) => skin.cut((p, n) => (p[1] > 0.7 && p[0] < wide + 0.1 && Math.abs(p[2] - z) < 0.06 && n[1] > 0.3 ? Math.abs(p[2] - z) - half : null)),
      (skin) => skin.cut((p, n) => (p[1] > 0.7 && Math.abs(p[2] - z) < 0.03 && n[1] > 0.3 ? p[0] - wide : null)),
    ],
  };
}

/** The opening in the roof, a drop that widens to the back: air streams into it and down behind the seats. */
function scoop(s) {
  const look = (p, n) => (p[1] > 1.0 && n[1] > 0.5 ? [p[0], p[2]] : null);
  const line = outline(closed(rounded([[0, 0.020], [0.020, -0.010, 0.02], [0.052, -0.150, 0.2], [0.098, -0.300, 0.03], [0, -0.312]], { closed: false })));
  return {
    zone(p, n) {
      const q = look(p, n);
      return q && line(...q) < 0 ? 'mouth' : null;
    },
    styles: { mouth: { material: 'dull', depth: 0.035, wall: 'gloss', tint: [0.012, 0.012, 0.013] } },
    cuts: [[look, line, [0]]],
  };
}

/** [[geometry, finish], ...] of the left half. */
export const skin = () => dress(shape, shape.net(FINE), parts(shape), { limits: LIMITS });
