// The floor with its rubber mats, the pedals, and the lever of the gearbox.
import { tube } from '../../shared/bars.mjs';
import { ease, evenly } from '../../shared/curves.mjs';
import { sheet, towards, turned } from '../../shared/solids.mjs';
import { flank } from '../cabShape.mjs';
import { INKS, Kit } from './kit.mjs';
import { made } from './looks.mjs';
import { BACK, FLOOR, SEAT } from './plan.mjs';
import { around, block, facing, knob, on, padded, rectangle } from './shapes.mjs';

/** The carpet, from the pedals to the bunk. Over the gearbox the floor rises a little. */
function carpet() {
  const zs = [-0.44, ...evenly(-0.55, BACK - 0.05, 10), BACK - 0.35, -2.66];
  const rows = zs.map((z) => evenly(-1, 1, 14).map((t) => {
    const x = t * (flank(1.32, Math.min(z, -0.46)) - 0.05);
    return [x, FLOOR + 0.045 * ease(0.30, 0.17, Math.abs(x)) * ease(-1.75, -1.55, z), z];
  }));
  return made('carpet', 'carpet', sheet(rows, towards(0, 1, 0), 0.7));
}

/** A rubber mat with a rim and ribs from side to side: `wide` metres to either side of x, between two lines of z. */
function mat(x, wide, from, to) {
  const [step, high, low] = [0.0125, 0.0095, 0.0065];
  const rib = (z) => [[z, high], [z - step * 0.45, high], [z - step * 0.55, low], [z - step * 0.95, low]];
  const ribs = evenly(from, to, Math.round((from - to) / step)).slice(0, -1).flatMap(rib);
  const rows = ribs.map(([z, y]) => [-1, 1].map((s) => [x + s * (wide - 0.016), FLOOR + y, z]));
  const profile = [[0, 0.002], [0.002, 0.012], [0.004, 0.0135], [0.012, 0.0135], [0.0155, 0.011], [0.0165, 0.006]];
  const rim = around(rectangle(2 * wide, from - to, 0.03, 4), profile, { lid: null }).rotateX(-Math.PI / 2).translate(x, FLOOR, (from + to) / 2);
  return made('rubber', 'graphite', sheet(rows, towards(0, 1, 0), 0.4), rim);
}

/** Clutch and brake hang from above, the throttle stands on the floor. Beside the clutch is a rest for the left foot. */
function pedals(kit) {
  const plate = (x, up, z, wide, high, lean) => {
    const place = facing([SEAT + x, FLOOR + up, z], { lean });
    kit.add(place, 'rubber', 'black', block(wide, high, 0.012, { r: 0.010, e: 0.003 }));
    const rib = () => block(wide - 0.020, 0.0055, 0.0030, { r: 0.002, e: 0.001, steps: 1, corner: 1 });
    const edge = high / 2 - 0.014;
    kit.add(place, 'rubber', 'lead', evenly(-edge, edge, Math.round(high / 0.016)).map((y) => rib().translate(0, y, 0.012)));
  };
  plate(0.165, 0.225, -0.618, 0.078, 0.068, 0.55);
  plate(0.005, 0.225, -0.622, 0.094, 0.072, 0.55);
  plate(-0.150, 0.135, -0.600, 0.068, 0.235, 0.62);
  for (const x of [SEAT + 0.165, SEAT + 0.005]) {
    const arm = [[0.225, -0.612], [0.27, -0.575], [0.42, -0.525]].map(([up, z]) => [x, FLOOR + up, z]);
    kit.interior.push(...made('hard', 'black', tube(arm, 0.011, { sides: 8, steps: 8 })));
  }
  kit.add(facing([SEAT + 0.262, FLOOR + 0.12, -0.575], { lean: 0.7 }), 'rubber', 'charcoal', block(0.075, 0.22, 0.02, { r: 0.01, e: 0.004 }));
}

/** The lever of the gearbox: a bent rod, from the floor to its knob. */
const LEVER = [[0.150, FLOOR + 0.04, -0.93], [0.156, 1.45, -0.945], [0.176, 1.66, -0.985], [0.196, 1.782, -1.020]];
/** The rubber boot round its foot, in folds: [radius, height]. */
const BOOT = [
  [0.088, 0], [0.090, 0.010], [0.082, 0.016], [0.074, 0.030], [0.078, 0.040], [0.066, 0.056], [0.060, 0.068], [0.064, 0.078], [0.050, 0.096], [0.044, 0.110],
  [0.047, 0.120], [0.032, 0.142], [0.021, 0.165], [0.017, 0.190], [0, 0.192],
];

/** The knob carries the switch for the upper five gears in front, and on top the pattern of the lower ones. */
function lever(kit) {
  const [foot, end] = [LEVER[0], LEVER.at(-1)];
  kit.interior.push(...made('satin', 'dim', tube(LEVER, 0.0105, { sides: 10, steps: 12 })));
  kit.interior.push(...made('rubber', 'charcoal', turned(BOOT, 16, { crease: 0.9 }).rotateZ(Math.PI / 2).translate(foot[0], FLOOR + 0.030, foot[2])));
  const grip = facing([end[0] + 0.004, end[1] + 0.036, end[2] - 0.010], { lean: 0.55, turn: 0.1 });
  const lines = [evenly(-1, 1, 5), evenly(-1, 1, 6), evenly(-1, 1, 5)];
  kit.add(grip, 'leather', 'black', padded(0.058, 0.086, 0.052, { plump: 3, lines, form: (x, y, z) => [x * (1 + 1.6 * y), y, z * (1 + 1.2 * y)] }));
  kit.add(on(grip, 0, 0.012, 0.022), 'smooth', 'black', block(0.024, 0.016, 0.012, { r: 0.004 }));
  kit.add(on(grip, 0, 0.012, 0.034), 'smooth', 'red', knob(0.0045, 0.006, { e: 0.0015, sides: 12 }));
  kit.label(on(grip, 0, 0.0485, 0.004, { lean: 1.35 }), [0.034, 0.034], (room) => {
    const stroke = (x0, y0, x1, y1) => {
      const w = 0.0006;
      room.fill([[[x0 - w, y0 - w], [x0 - w, y1 + w], [x1 + w, y1 + w], [x1 + w, y0 - w]]], INKS.white);
    };
    for (const x of [-0.0085, 0, 0.0085]) stroke(x, -0.0058, x, 0.0058);
    stroke(-0.0085, 0, 0.0085, 0);
    const gears = [['R', -0.0085, 1], ['1', -0.0085, -1], ['2', 0, 1], ['3', 0, -1], ['4', 0.0085, 1], ['5', 0.0085, -1]];
    for (const [gear, x, side] of gears) room.text(gear, x, side * 0.0108, 0.0068, INKS.white);
  }, { ground: INKS.dark });
}

export function floor(drawing) {
  const kit = new Kit(drawing);
  kit.interior.push(...carpet(), ...mat(SEAT - 0.01, 0.285, -0.60, -1.06), ...mat(-SEAT + 0.01, 0.285, -0.60, -1.20));
  pedals(kit);
  lever(kit);
  return kit;
}
