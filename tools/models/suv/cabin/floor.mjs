// What the feet see: carpet, rubber mats with deep bowls, pedals and footrest, the sills and the pillar between the doors; and behind the bench the cargo area: its floor, the boxes over the wheels, the
// trims beside them and the inside of the tailgate.
import { ease, evenly, lerp } from '../../shared/curves.mjs';
import { block, contour, facing, lid, loft, net, oblong, outline, placed, slab } from '../../shared/forms.mjs';
import { aheadTo, backTo, CARGO, FLOOR, made, SEAT, wallAt } from './plan.mjs';
import { shape } from '../shape.mjs';
import { FRONT, REAR } from './doors.mjs';

/** Carpet from the wall behind the engine down over the floor to the bench; under the middle of the car it rises for the gearbox. */
function carpet() {
  const path = [[0.955, 0.98], [0.930, 0.76], [0.850, 0.610], [0.740, FLOOR], [0.30, FLOOR], [-0.22, FLOOR], [-0.60, FLOOR], [-0.66, FLOOR]];
  const xs = [-0.84, -0.62, -0.38, -0.20, -0.14, 0.14, 0.20, 0.38, 0.62, 0.84];
  const hump = (x, z) => 0.16 * ease(0.21, 0.13, Math.abs(x)) * lerp(0.55, 1, ease(-0.3, 0.4, z));
  return made('carpet', 'carpet', net(path.map(([z, y]) => xs.map((x) => ({ p: [x, y + hump(x, z), z], n: [0, 1, z > 0.80 ? -1 : 0] })))));
}

/** A bowl of rubber in front of a seat, with ribs in it that hold mud and water. */
function mat(x, front, back, wide) {
  const middle = (front + back) / 2;
  const long = (front - back) / 2;
  const shape0 = outline([[-wide, -long, 0.04], [wide, -long, 0.04], [wide - 0.02, long, 0.05], [0.02 - wide, long, 0.05]], 3);
  const inner = shape0.map(({ q, n }) => ({ q: [q[0] - n[0] * 0.016, q[1] - n[1] * 0.016], n }));
  const ribs = evenly(-1, 1, 9).slice(1, -1).map((t) => slab(oblong((wide - 0.045) * 2, 0.014, 0.006, 2), { high: 0.0055, round: 0.002, steps: 1 }).map((g) => g.translate(0, t * (long - 0.02), 0.003)));
  return facing(made('rubber', 'rubber', slab(shape0, { high: 0.016, round: 0.003, steps: 1, holes: [inner], deep: 0.010 }), lid(inner.map(({ q }) => ({ p: [...q, 0.003] })), [0, 0, 1]), ribs),
    [x, FLOOR + 0.002, middle], { lean: Math.PI / 2 });
}

/** Brake and throttle with ribs of rubber on metal plates, and the rest for the left foot. */
function pedals() {
  const plate = (wide, high, ribs, at, lean) => facing([
    ...made('satin', 'metal', slab(oblong(wide, high, 0.010, 3), { high: 0.008, round: 0.002, steps: 1 })),
    ...made('rubber', 'rubber',
      evenly(-0.5, 0.5, ribs + 1).slice(1, -1).flatMap((t) => slab(oblong(wide - 0.016, (high / ribs) * 0.52, 0.0025, 1), { high: 0.004, round: 0.001, steps: 1 }).map((g) => g.translate(0, t * high, 0.0078)))),
  ], at, { lean });
  const arm = (x, y, z) => made('hard', 'plastic', block(0.020, 0.26, 0.022, 0.004, { without: ['+y', '-y'] }).map((g) => placed(g, [x, y + 0.13, z + 0.055], [0.30, 0, 0])[0]));
  return [
    ...plate(0.110, 0.062, 4, [SEAT - 0.050, 0.715, 0.800], 0.75), ...arm(SEAT - 0.050, 0.715, 0.800), ...plate(0.056, 0.170, 7, [SEAT - 0.160, 0.680, 0.835], 0.62),
    ...plate(0.084, 0.220, 6, [SEAT + 0.215, 0.675, 0.860], 0.70),
  ];
}

/** Between the doors: the lower part of the pillar, dark up to where the windows begin. */
function pillar() {
  const [from, to] = [FRONT[1] - 0.004, REAR[0] + 0.004];
  const ys = [0.580, 0.74, 0.92, 1.08, 1.13, 1.18, 1.215, 1.255];
  const x = (y) => lerp(0.806, 0.786, ease(0.58, 0.92, y)) + 0.030 * ease(1.13, 1.24, y);
  /** Above the doors it gets as narrow as the pillar between the windows, whose middle leans back a little. */
  const row = (y) => {
    const t = ease(1.20, 1.255, y);
    const [a, b] = [lerp(from, -0.104, t), lerp(to, -0.218, t)];
    return contour([[a + 0.007, 0.070], [a - 0.010, 0.004, 0.010], [(a + b) / 2, 0, 0.3], [b + 0.010, 0.004, 0.010], [b - 0.030, 0.012]], { steps: 2 });
  };
  return made('hard', 'plastic', loft(ys.map(row), (k, z, off) => [Math.min(x(ys[k]) + off, wallAt(ys[k], z)), ys[k], z]));
}

/** Plates over the sills, where one steps in. */
const sills = () => [FRONT, REAR].flatMap(([from, to]) => {
  const ends = [Math.min(from + 0.02, aheadTo(0.6) - 0.01), Math.max(to - 0.02, backTo(0.58))];
  return made('hard', 'plastic', loft(ends.map(() => contour([[0.865, 0.575], [0.862, 0.598, 0.006], [0.790, 0.592, 0.018], [0.765, FLOOR]], { steps: 3, flip: true })), (k, x, y) => [x, y, ends[k]]));
});

// ---------------------------------------------------------------- the cargo area
/** From the back of the bench to the tailgate, and half the width between the boxes over the wheels. */
const [BEHIND, GATE, BOX] = [-1.03, -2.36, 0.560];
/** z of the inner face of the tailgate at a height. */
const gateAt = (y) => Math.max(-2.40, -shape.back(Math.max(1.28, y)) + 0.055);

function cargo() {
  const level = (zs, half) => net(zs.map((z) => [-half, half].map((x) => ({ p: [x, CARGO, z], n: [0, 1, 0] }))));
  const mid = (BEHIND + GATE) / 2;
  const long = (BEHIND - GATE) / 2;
  const strips = evenly(-0.40, 0.40, 4).map((x) => placed(slab(oblong(0.022, 2 * long - 0.10, 0.008, 2), { high: 0.005, round: 0.002, steps: 1 }), [x, CARGO + 0.001, mid], [-Math.PI / 2, 0, 0]));
  return [...made('carpet', 'carpet', level(evenly(BEHIND + 0.02, GATE, 4), BOX + 0.01)), ...made('satin', 'arms', strips)];
}

/** Beside it on the left: the box over the wheel, and the trim above it from the rear door to the tailgate, up to the sill of the last window. */
function quarter() {
  const zs = [REAR[1] + 0.022, REAR[1] + 0.006, REAR[1] - 0.003, -1.04, -1.12, -1.30, -1.55, -1.80, -1.90, -2.05, -2.20, -2.27, -2.31];
  const box = (k) => (k ? ease(-2.02, -1.90, zs[k]) : 0); // 1 over the wheel, where the housing needs the room: it begins with a wall across, beside the bench
  const rows = zs.map((z, k) => {
    const b = lerp(shape.belt(z) + 0.034, 1.345, ease(-1.06, -1.24, z));
    const shelf = lerp(0.840, 1.010, box(k));
    const low = lerp(0.790, BOX, box(k));
    const wall = lerp(0.770, 0.815, ease(-0.99, -1.04, z)) - 0.030 * ease(-1.9, -2.3, z); // it begins with a flange over the edge of the door
    return contour([[0.880, b + 0.004], [wall + 0.018, b - 0.004, 0.016], [wall, b - 0.060, 0.08], [wall - 0.010, shelf + 0.030, 0.02], [wall - 0.050, shelf, 0.02],
      [low + 0.030, shelf - 0.006, 0.024], [low, shelf - 0.050, 0.03], [low - 0.004, CARGO - 0.01, 0.01], [low - 0.006, k < 3 ? 0.60 : CARGO - 0.02]], { steps: 2, flip: true });
  });
  return made('hard', 'plastic', loft(rows, (k, x, y) => [Math.min(x, wallAt(y, zs[k]) - (zs[k] < -2.1 ? 0.014 : 0.004)), y, k < 3 ? Math.max(zs[k], backTo(y) - 0.001 * k) : zs[k]]));
}

/** The inside of the tailgate, whole: a panel from the cargo floor up to its window, with a hollow to pull it shut by. */
function tailgate() {
  const ys = [CARGO - 0.02, 0.84, 1.00, 1.18, 1.27, 1.325];
  const xs = [-0.785, -0.70, -0.40, 0, 0.40, 0.70, 0.785];
  const panel = net(ys.map((y) => xs.map((x) => ({ p: [Math.sign(x) * Math.min(Math.abs(x), wallAt(y, gateAt(y)) - 0.012), y, gateAt(y) + 0.012 * (x / 0.8) ** 2], n: [0, 0, 1] }))));
  return [
    ...made('hard', 'plastic', panel), ...made('soft', 'lower', placed(slab(oblong(1.06, 0.26, 0.03, 3), { high: 0.010, round: 0.004 }), [0, 1.02, gateAt(1.0) + 0.006])),
    ...made('rubber', 'shade', placed(slab(oblong(0.16, 0.045, 0.018, 3), { high: 0.004, round: 0.001, steps: 1 }), [0.30, 1.235, gateAt(1.235) + 0.001])),
  ];
}

/** Walls that nobody should see through: under the dashboard to the engine, under the bench, and behind its back. */
function closing() {
  /** Half the outline as [to the left, up], from below to the top; the other half is the same. */
  const wall = (z, half, way) => lid([...half, ...half.map(([x, y]) => [-x, y]).reverse()].map(([x, y]) => ({ p: [x, y, z] })), [0, 0, way]);
  const side = [0.50, 0.70, 0.95].map((z) => [0.55, 0.72, 0.95, 1.14].map((y) => ({ p: [0.835, y, Math.min(z, aheadTo(y))], n: [-1, 0, 0] })));
  return {
    one: made('carpet', 'carpet', wall(0.95, [[0.44, 0.70], [0.44, 0.78], [0.84, 0.90], [0.84, 1.05], [0.72, 1.14], [0.45, 1.155]], -1), wall(-0.60, [[0.82, FLOOR - 0.01], [0.82, 0.84]], 1)),
    sided: made('carpet', 'carpet', net(side)),
  };
}

/** { interior, sided } */
export function floor() {
  const walls = closing();
  return { interior: [...carpet(), ...mat(SEAT, 0.72, 0.24, 0.205), ...mat(-SEAT, 0.72, 0.24, 0.205), ...pedals(), ...cargo(), ...tailgate(), ...walls.one],
    sided: [...pillar(), ...sills(), ...quarter(), ...walls.sided] };
}
