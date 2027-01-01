// What is below the open 4x4 and goes with its body: the frame, the housings of the wheels, plates of steel under everything that could hit a rock, and the plastic round the arches.
import { beam, both, drum } from '../shared/bars.mjs';
import { curve, evenly } from '../shared/curves.mjs';
import { block, contour, loft, outline, pipe, placed } from '../shared/forms.mjs';
import { onto } from '../shared/onto.mjs';
import { sheet, towards } from '../shared/solids.mjs';
import { AXLE, fitted, HEX } from './plan.mjs';
import { outside, shape } from './shape.mjs';

/** The rails of the frame, [z ahead, height of the middle]: they go up over both axles. */
const RAIL = [[1.80, 0.640], [1.55, 0.690], [1.23, 0.715], [0.95, 0.660], [0.70, 0.480], [0.50, 0.430], [-0.50, 0.430], [-0.72, 0.490], [-0.95, 0.655], [-1.23, 0.700], [-1.60, 0.660], [-1.90, 0.600]];
const HIGH = 0.100;
const WIDE = [0.318, 0.378];

function frame() {
  const line = curve(RAIL);
  const zs = [...evenly(1.80, 0.40, 14), ...evenly(0.40, -0.40, 1).slice(1), ...evenly(-0.40, -1.90, 14).slice(1)];
  const section = outline([[WIDE[0], -HIGH / 2, 0.008], [WIDE[1], -HIGH / 2, 0.008], [WIDE[1], HIGH / 2, 0.008], [WIDE[0], HIGH / 2, 0.008]], 1);
  const rail = loft(zs.map(() => section), (k, x, y) => [x, line(zs[k]) + y, zs[k]], { ring: true });
  const across = [[1.52, 0.700], [-0.60, 0.440], [-1.62, 0.655]].map(([z, y]) => drum([-0.34, y, z], [0.34, y, z], 0.030, { sides: 10 }));
  // where springs and shocks end at the top
  const towers = [1, -1].flatMap((end) => both([...placed(block(0.118, 0.022, 0.118, 0.006), [0.438, 0.772, AXLE.front * end]),
    ...beam([0.36, 0.700, AXLE.front * end], [0.440, 0.768, AXLE.front * end], 0.10, 0.05)]));
  return [...both([rail]), ...across, ...towers];
}

/** The plates below: one under the engine and the gears, with two ribs, and one behind the rear axle. */
function plates() {
  const bent = (line, half) => {
    const rows = contour(line, { steps: 2 });
    const xs = [[-half, 0.045], [-half + 0.05, 0], [half - 0.05, 0], [half, 0.045]];
    const side = ([x, up]) => rows.map(({ q: [z, y] }) => [0, 0.006].map((thick) => [x, y + up + thick, z]));
    return [
      sheet(rows.map(({ q: [z, y] }) => xs.map(([x, up]) => [x, y + up, z])), towards(0, -1, 0), 0.3), sheet(rows.map(({ q: [z, y] }) => xs.map(([x, up]) => [x, y + up + 0.006, z])), towards(0, 1, 0), 0.3),
      sheet(side(xs[0]), towards(-1, 0, 0)), sheet(side(xs.at(-1)), towards(1, 0, 0)),
    ];
  };
  const ribs = [-0.15, 0.15].flatMap((x) => pipe([[x, 0.394, 0.950], [x, 0.300, 0.700], [x, 0.292, 0.10], [x, 0.292, -0.42], [x, 0.370, -0.560]], 0.012, { sides: 6, steps: 12 }));
  return [
    ...fitted('steel', HEX.steel, bent([[1.00, 0.415], [0.720, 0.302, 0.08], [-0.420, 0.292, 0.08], [-0.640, 0.405]], 0.335), ribs),
    ...fitted('steel', HEX.steel, bent([[-1.600, 0.560], [-1.680, 0.505, 0.03], [-1.850, 0.515, 0.03], [-1.920, 0.560]], 0.34)),
  ];
}

/** So much higher than the edge of the arch is the housing behind it, metres: the top of a wheel leans in there when the other one of its axle hangs. */
const ROOM = 0.018;
/**
 * The housing of a wheel: over it and down at both ends, from so many radians to so many, and the wall beside it, `inner` metres from the middle of the car and down to `foot`.
 */
function housing({ z: axle, y, r }, [from, to], inner, foot) {
  const over = (radius) => evenly(from, to, 18).map((a) => [axle + radius * Math.cos(a), y + radius * Math.sin(a)]);
  const [edge, high] = [over(r + 0.002), over(r + ROOM)];
  const out = ([z, h]) => shape.wide(Math.max(shape.hem(z) + 0.01, h), z) - 0.022;
  return [
    sheet(edge.map((q, k) => [[out(q), q[1], q[0]], ...[out(q) - 0.008, inner].map((x) => [x, high[k][1], high[k][0]])]), (p, n) => n[1] * (y - p[1]) * (p[1] > y ? 1 : 0) + n[2] * (axle - p[2]), 0.7),
    sheet(high.filter(([, h]) => h > foot).map(([z, h]) => [[inner, foot, z], [inner, h, z]]), towards(1, 0, 0)),
  ];
}
/** What closes the bodywork below and between the wheels, so that nobody looks into it from the road. */
function underside() {
  const [front, rear] = shape.arches;
  const flat = (y, half, from, to) => sheet([from, to].map((z) => [[-half, y, z], [half, y, z]]), towards(0, -1, 0));
  const wide = (z) => shape.wide(0.50, z) - 0.02;
  /** A wall across the car, seen from the front (1), from behind (-1) or from both sides. */
  const wall = (z, [low, high], half, ...ways) => ways.map((way) => sheet([low, high].map((y) => [[-half, y, z], [half, y, z]]), towards(0, 0, way)));
  return [
    ...both([...housing(front, [0.20, Math.PI + 0.10], 0.400, 0.740), ...housing(rear, [-0.10, Math.PI - 0.10], 0.512, 0.738)]),
    // below the lower floor, up the step behind it, and below the upper one
    sheet(evenly(-0.72, 0.72, 6).map((z) => [[-wide(z), 0.492, z], [wide(z), 0.492, z]]), towards(0, -1, 0)), flat(0.492, 0.512, -0.885, -0.72), ...wall(-0.885, [0.492, 0.738], 0.512, -1),
    flat(0.738, 0.512, -1.75, -0.885), flat(0.742, 0.402, 0.70, 1.76),
    ...wall(0.738, [0.480, 0.745], 0.75, 1),
    // where the boxes over the rear wheels begin: ahead of each wheel, and beside it as far as the lower floor reaches
    ...both([
      sheet([0.480, 0.745].map((y) => [0.512, 0.75].map((x) => [x, y, -0.735])), towards(0, 0, -1)), sheet([0.480, 0.745].map((y) => [-0.735, -0.885].map((z) => [0.512, y, z])), towards(1, 0, 0)),
    ]),
    // the ends, behind the bumpers
    ...wall(-1.752, [0.535, 0.745], 0.80, 1, -1), flat(0.598, 0.80, -1.928, -1.752), ...wall(1.745, [0.548, 0.745], 0.72, 1, -1),
  ];
}
/** Engine, gearbox and transfer case between the rails, and the muffler behind the rear axle with its pipe. */
const machinery = () => [
  ...placed(block(0.420, 0.300, 0.560, 0.04), [0, 0.590, 0.760]), ...placed(block(0.280, 0.190, 0.720, 0.05), [0, 0.450, 0.130]), ...placed(block(0.340, 0.170, 0.250, 0.05), [0.100, 0.420, -0.030]),
  drum([-0.24, 0.610, -1.690], [0.24, 0.610, -1.690], 0.075, { sides: 14, bulge: 0.01 }),
];
const exhaust = () => pipe([[-0.24, 0.610, -1.690], [-0.42, 0.600, -1.700], [-0.600, 0.560, -1.780], [-0.640, 0.520, -1.960]], 0.026, { sides: 10, steps: 12 });

/** Steel tubes beside the sills, for whoever slides along a rock. */
const sliders = () => both([
  ...pipe([[0.640, 0.420, 0.690], [0.820, 0.420, 0.690], [0.882, 0.422, 0.600], [0.884, 0.422, 0.30], [0.884, 0.422, -0.30], [0.882, 0.422, -0.560], [0.820, 0.420, -0.660], [0.640, 0.420, -0.660]],
    0.030, { sides: 10, steps: 26 }),
  ...[0.46, 0, -0.46].flatMap((z) => beam([0.370, 0.425, z], [0.860, 0.422, z], 0.055, 0.045)),
]);

/** The lip of plastic round an arch, which stands out from the sheet metal and catches the mud. */
const FLARE = contour([[0.050, -0.004], [0.046, 0.012, 0.006], [0.018, 0.021, 0.012], [-0.001, 0.016, 0.006], [-0.003, -0.030]], { steps: 2, flip: true });
function flares() {
  return shape.arches.flatMap(({ z, y, r }, k) => {
    const turns = k ? evenly(-0.085, Math.PI + 0.02, 30) : evenly(0.16, Math.PI + 0.085, 30);
    const lay = (i, out, ahead) => {
      const [c, s] = [Math.cos(turns[i]), Math.sin(turns[i])];
      const [h, at] = [y + (r + out) * s, z + (r + out) * c];
      const { p, n } = onto(outside, [1.2, h, at], [0.3, h, at]);
      return p.map((v, q) => v + n[q] * ahead);
    };
    return both([loft(turns.map(() => FLARE), lay)]);
  });
}

export const below = () => [
  ...fitted('dull', HEX.frame, underside()), ...fitted('satin', HEX.frame, frame(), sliders()), ...fitted('dull', 0x222426, machinery()), ...fitted('steel', 0x6b6a66, exhaust()),
  ...plates(), ...fitted('dull', HEX.trim, flares()),
];
