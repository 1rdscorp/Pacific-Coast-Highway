// What the feet see: carpet, mats, pedals and footrest; the sills, the pillar between the doors, the sides of the rear seat and the shelf behind it.
import { ease, evenly, lerp } from '../../shared/curves.mjs';
import { block, contour, facing, lid, loft, net, oblong, outline, placed, slab } from '../../shared/forms.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { rearFoot } from '../lines.mjs';
import { onTop } from '../fittings.mjs';
import { belt } from '../shape.mjs';
import { FRONT, REAR } from './doors.mjs';
import { FLOOR, HEX, SEAT, surfaces } from './plan.mjs';

/** Carpet from the wall behind the engine down over the floor to the rear seat; under the middle of the car it rises for the exhaust. */
function carpet() {
  const path = [[1.03, 0.62], [1.01, 0.44], [0.90, 0.290], [0.76, FLOOR], [0.30, FLOOR], [-0.22, FLOOR], [-0.62, FLOOR + 0.01]];
  const xs = [-0.80, -0.62, -0.38, -0.16, -0.115, 0.115, 0.16, 0.38, 0.62, 0.80];
  const hump = (x) => 0.10 * ease(0.20, 0.11, Math.abs(x));
  const rows = path.map(([z, y]) => xs.map((x) => ({ p: [x, y + hump(x), z], n: [0, 1, z > 0.80 ? -1 : 0] })));
  return surfaces.of('carpet', HEX.carpet, net(rows));
}

/** A mat in front of a seat, with a sewn edge; the driver's has a pad under his heels. */
function mat(x, front, back, wide, heel) {
  const middle = (front + back) / 2;
  const long = (front - back) / 2;
  const shape = outline([[-wide, -long, 0.05], [wide, -long, 0.05], [wide - 0.02, long, 0.07], [0.02 - wide, long, 0.07]], 4);
  const lying = (parts, up = 0) => facing(parts, [x, FLOOR + 0.002 + up, middle], { lean: Math.PI / 2 });
  const hem = [...shape, shape[0]].map(({ q, n }) => [q[0] - n[0] * 0.012, q[1] - n[1] * 0.012, 0.009]);
  return [
    ...lying([
      ...surfaces.of('carpet', HEX.carpet, slab(shape, { high: 0.009, round: 0.004 })),
      surfaces.seam('mat', ribbon(hem, [0, 0, 1], surfaces.width('mat'), { closed: true })),
    ]),
    ...(
      heel ? lying(
        surfaces.of('rubber', HEX.rubber, slab(oblong(0.24, 0.16, 0.02), { high: 0.003, round: 0.001 }).map((g) => g.translate(0.03, 0.06, 0))), 0.009,
      ) : []
    ),
  ];
}

/** Brake and throttle with ribs of rubber on metal plates, and the rest for the left foot. */
function pedals() {
  const plate = (wide, high, ribs, at, lean) => facing([
    ...surfaces.of('satin', HEX.metal, slab(oblong(wide, high, 0.012, 3), { high: 0.008, round: 0.002, steps: 1 })),
    ...surfaces.of(
      'rubber', HEX.rubber,
      evenly(-0.5, 0.5, ribs + 1).slice(1, -1).flatMap(
        (t) => slab(oblong(wide - 0.016, (high / ribs) * 0.52, 0.0025, 1), { high: 0.004, round: 0.001, steps: 1 }).map((g) => g.translate(0, t * high, 0.0078)),
      ),
    ),
  ], at, { lean });
  const arm = (x, y, z) => surfaces.of(
    'hard', HEX.plastic, block(0.020, 0.24, 0.022, 0.004, { without: ['+y', '-y'] }).map((g) => placed(g, [x, y + 0.12, z + 0.055], [0.30, 0, 0])[0]),
  );
  return [
    ...plate(0.105, 0.058, 4, [SEAT - 0.050, 0.420, 0.845], 0.75), ...arm(SEAT - 0.050, 0.420, 0.845),
    ...plate(0.054, 0.165, 7, [SEAT - 0.155, 0.380, 0.880], 0.62),
    ...plate(0.080, 0.215, 6, [SEAT + 0.215, 0.385, 0.910], 0.70),
  ];
}

/** Between the doors: the lower part of the pillar, dark up to where the windows begin. */
function pillar() {
  const [from, to] = [FRONT[1] - 0.004, REAR[0] + 0.004];
  const ys = [0.292, 0.45, 0.62, 0.80, 0.86, 0.94, 0.985, 1.030];
  const x = (y) => lerp(0.776, 0.752, ease(0.30, 0.62, y)) + 0.026 * ease(0.86, 1.01, y);
  /** Above the doors it gets as narrow as the pillar between the windows, whose middle leans back a little. */
  const row = (y) => {
    const t = ease(0.985, 1.030, y);
    const [a, b] = [lerp(from, -0.140, t), lerp(to, -0.196, t)];
    return contour([[a + 0.007, 0.070], [a - 0.010, 0.004, 0.010], [(a + b) / 2, 0, 0.3], [b + 0.010, 0.004, 0.010], [b - 0.030, 0.012]], { steps: 2 });
  };
  return surfaces.of('hard', HEX.plastic, loft(ys.map(row), (k, z, off) => [x(ys[k]) + off, ys[k], z]));
}

/** Plates over the sills, where one steps in. */
const sills = () => [FRONT, REAR].flatMap(([from, to]) => surfaces.of('hard', HEX.plastic, loft([from + 0.02, to - 0.02].map(() => (
  contour(
    [[0.835, 0.30], [0.832, 0.318, 0.006], [0.760, 0.312, 0.018], [0.735, FLOOR]], { steps: 3, flip: true },
  ))), (k, x, y) => [x, y, [from + 0.02, to - 0.02][k]])));

/** Beside the rear seat, over the wheels, up to the shelf. */
function quarter() {
  const zs = [REAR[1] + 0.004, REAR[1] + 0.003, -1.16, -1.27, -1.38, -1.46]; // the first one is the flange behind the edge of the door
  const rows = zs.map((z, k) => {
    const b = belt(z) + 0.02;
    const x = lerp(0.708, 0.695, ease(-1.06, -1.4, z)) + (k ? 0 : 0.07);
    return contour(
      [[0.815, b - 0.002], [x + 0.035, b - 0.004, 0.022], [x, b - 0.09, 0.06], [x - 0.006, 0.70, 0.1], [x - 0.020, 0.30]], { steps: 3, flip: true },
    );
  });
  return surfaces.of('soft', HEX.dash, loft(rows, (k, x, y) => [x, y, zs[k]]));
}

/** The shelf between the rear seat and the rear window, which it rises to, with two loudspeakers under grilles. */
function shelf() {
  const heightAt = (z) => lerp(0.990, 1.066, ease(-1.40, -1.74, z));
  const end = (x) => rearFoot(Math.min(0.6, Math.abs(x))) + 0.010 + 0.45 * Math.max(0, Math.abs(x) - 0.6);
  const rows = evenly(-0.73, 0.73, 14).map((x) => [0, 0.17, 0.42, 0.72, 1, 1.04].map((t) => { // its far edge rises to the foot of the window
    const back = lerp(-1.365, end(x), t);
    const under = onTop(Math.abs(x), back).p[1] - 0.0045;
    return { p: [x, t > 1 ? under : Math.min(heightAt(back), under), back], n: [0, 1, 0.2] };
  }));
  const at = -1.555;
  const grille = [0.42, -0.42].flatMap(
    (x) => facing(
      surfaces.of('hard', HEX.plastic, slab(oblong(0.25, 0.13, 0.05, 4), { high: 0.006, round: 0.002, steps: 1 })), [x, heightAt(at) + 0.001, at],
      { lean: Math.PI / 2 + 0.24 },
    ),
  );
  return [...surfaces.of('cloth', HEX.plastic, net(rows)), ...grille];
}

/** Walls that nobody should see through: under the dashboard to the engine, and under the rear seat. */
function closing() {
  const wall = (z, y0, y1, half, way) => lid([[half, y0], [half, y1], [-half, y1], [-half, y0]].map(([x, y]) => ({ p: [x, y, z] })), [0, 0, way]);
  const side = [0.60, 0.80, 1.03].map((z) => [0.26, 0.45, 0.70, 0.90].map((y) => ({ p: [0.80, y, z], n: [-1, 0, 0] })));
  return {
    one: surfaces.of('carpet', HEX.carpet, wall(1.03, 0.5, 0.97, 0.82, -1), wall(-0.62, FLOOR - 0.01, 0.40, 0.80, 1)),
    sided: surfaces.of('carpet', HEX.carpet, net(side)),
  };
}

/** { interior, sided } */
export function floor() {
  const walls = closing();
  return {
    interior: [
      ...carpet(), ...mat(SEAT, 0.77, 0.24, 0.215, true), ...mat(-SEAT, 0.77, 0.24, 0.215, false), ...pedals(), ...shelf(), ...walls.one,
    ],
    sided: [...pillar(), ...sills(), ...quarter(), ...walls.sided],
  };
}
