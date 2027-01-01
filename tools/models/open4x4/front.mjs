// The front bumper: a beam of steel whose ends sweep up and back, with the winch lying in it, two red hooks to pull at and the license plate. Below it a plate of steel that guards
// the steering.
import { beam, both, drum } from '../shared/bars.mjs';
import { curve, evenly, lerp } from '../shared/curves.mjs';
import { block, contour, lid, loft, outline, pipe, placed, slab, spun } from '../shared/forms.mjs';
import { sheet, towards } from '../shared/solids.mjs';
import { fitted, HEX } from './plan.mjs';

/** The beam from the middle outwards: [metres from the middle, height below, above, z ahead, z behind]. */
const BEAM = [[0.225, 0.560, 0.730, 1.952, 1.780], [0.42, 0.560, 0.730, 1.952, 1.780], [0.60, 0.568, 0.729, 1.940, 1.775], [0.76, 0.594, 0.725, 1.902, 1.745], [0.87, 0.622, 0.717, 1.842, 1.690],
  [0.915, 0.640, 0.708, 1.792, 1.660]];
/** Half the width of the tray in its middle that holds the winch, and the middle of the drum. The cable leaves through the rollers at the height of `out`. */
export const WINCH = { half: 0.225, drum: [0, 0.718, 1.862], radius: 0.046, out: [0, 0.638, 1.975] };

const lines = [1, 2, 3, 4].map((k) => curve(BEAM.map((row) => [row[0], row[k]])));
const sectionAt = (x) => {
  const [low, high, ahead, behind] = lines.map((f) => f(x));
  return outline([[ahead, high, 0.026], [ahead + 0.004, lerp(low, high, 0.42), 0.05], [ahead - 0.020, low, 0.018], [behind, low, 0.010], [behind, high, 0.014]], 2);
};
function bumper() {
  const last = BEAM.at(-1)[0];
  const xs = [WINCH.half, 0.42, ...evenly(0.50, last, 9)];
  const arm = loft(xs.map(sectionAt), (k, z, y) => [xs[k], y, z], { ring: true });
  // its end is drawn in towards the middle of the beam and closed
  const middle = [1.726, 0.674];
  const tip = sectionAt(last).map(({ q: [z, y], n }) => ({ q: [lerp(middle[0], z, 0.72), lerp(middle[1], y, 0.55)], n }));
  const end = loft([sectionAt(last), tip], (k, z, y) => [last + 0.016 * k, y, z], { ring: true });
  return both([arm, end, lid(tip.map(({ q: [z, y] }) => ({ p: [last + 0.016, y, z] })), [1, 0, 0])]);
}
/** The tray between the two arms: a plate in front with a slot for the cable, a floor and a back. */
function tray() {
  const { half } = WINCH;
  const slot = outline([[-0.125, 0.612, 0.008], [0.125, 0.612, 0.008], [0.125, 0.664, 0.008], [-0.125, 0.664, 0.008]], 1);
  const front = slab(outline([[-half, 0.560, 0.004], [half, 0.560, 0.004], [half, 0.708, 0.012], [-half, 0.708, 0.012]], 2), { high: 0.012, round: 0.003, steps: 1, holes: [slot], deep: 0.030 });
  const floor = (y, way) => sheet([-half, half].map((x) => [[x, y, 1.95], [x, y, 1.78]]), towards(0, way, 0));
  return [...placed(front, [0, 0, 1.940]), floor(0.575, 1), floor(0.560, -1), sheet([0.560, 0.730].map((y) => [[-half, y, 1.782], [half, y, 1.782]]), towards(0, 0, 1))];
}

/** The winch: a drum with its cable between a motor on the left and the gears on the right, and four rollers in front through which the cable comes out. */
function winch() {
  const [, y, z] = WINCH.drum;
  const turns = evenly(-0.098, 0.098, 11);
  const cable = spun(contour(turns.flatMap((x, k) => [[WINCH.radius + 0.011, x - 0.0075], [WINCH.radius + 0.0175, x, 0.006],
    ...(k === turns.length - 1 ? [[WINCH.radius + 0.011, x + 0.0075]] : [])]), { steps: 1, flip: true }), 20);
  const flange = (x) => drum([x - 0.005, y, z], [x + 0.005, y, z], 0.074, { sides: 22 });
  const roller = (from, to, r) => drum(from, to, r, { sides: 10, bulge: 0.002 });
  const ahead = WINCH.out[2] - 0.012;
  return [
    ...fitted('dull', HEX.rope, placed(cable, [0, y, z], [0, Math.PI / 2, 0])),
    ...fitted('satin', 0x2d2f31, flange(0.110), flange(-0.110), drum([0.118, y, z], [0.212, y, z], 0.062, { sides: 20, bulge: 0.012 }),
      placed(block(0.088, 0.130, 0.128, 0.016, { steps: 2 }), [-0.163, y, z])),
    ...fitted('satin', HEX.trim, ...placed(block(0.300, 0.014, 0.034, 0.003), [0, 0.680, ahead - 0.008]), ...placed(block(0.300, 0.014, 0.034, 0.003), [0, 0.596, ahead - 0.008]),
      ...[1, -1].flatMap((s) => placed(block(0.012, 0.084, 0.034, 0.003), [s * 0.146, 0.638, ahead - 0.008]))),
    ...fitted('steel', HEX.alloy, roller([-0.110, 0.660, ahead], [0.110, 0.660, ahead], 0.0125), roller([-0.110, 0.616, ahead], [0.110, 0.616, ahead], 0.0125),
      ...[1, -1].map((s) => roller([s * 0.125, 0.604, ahead - 0.004], [s * 0.125, 0.672, ahead - 0.004], 0.0125))),
  ];
}
/** The hook at the end of the cable, which hangs in the rollers while nobody needs it, and the strap to hold it by. It is an object of its own: the game can hide it. */
export const winchHook = () => {
  const [, y, z] = WINCH.out;
  return [
    ...fitted('satin', HEX.hook, pipe([[0, y + 0.006, z + 0.006], [0, y - 0.018, z + 0.012], [0.016, y - 0.040, z + 0.014], [0.004, y - 0.060, z + 0.014], [-0.016, y - 0.046, z + 0.014]],
      (t) => lerp(0.0095, 0.0055, t), { sides: 8, steps: 12, caps: true }), drum([0, y + 0.004, z - 0.010], [0, y + 0.004, z + 0.016], 0.012, { sides: 10 })),
    ...fitted('dull', HEX.hook, sheet([0, 1].map((k) => [[-0.014, y - 0.056 - 0.085 * k, z + 0.014], [0.014, y - 0.056 - 0.085 * k, z + 0.014]]), towards(0, 0, 1)),
      sheet([0, 1].map((k) => [[-0.014, y - 0.056 - 0.085 * k, z + 0.012], [0.014, y - 0.056 - 0.085 * k, z + 0.012]]), towards(0, 0, -1))),
  ];
};

/** A ring of steel to pull at on each side, and the plate that it is welded to. */
const RING = [[0.560, 0.690, 1.925], [0.560, 0.698, 1.972], [0.560, 0.652, 1.994], [0.560, 0.606, 1.972], [0.560, 0.614, 1.925]];
const rings = () => both(pipe(RING, 0.0115, { sides: 8, steps: 14, up: [1, 0, 0] }));
const ringPlates = () => both(placed(block(0.066, 0.124, 0.014, 0.004), [0.560, 0.652, 1.946]));

/** Where the plate hangs: in front of the right arm of the beam. */
export const PLATE = { at: [-0.400, 0.646, 1.966] };

export const bumperInFront = () => [
  ...fitted('satin', HEX.beam, bumper(), tray(), ringPlates()), ...winch(), ...fitted('satin', HEX.hook, rings()),
  ...fitted('dull', HEX.trim, placed(block(0.326, 0.170, 0.010, 0.003), [PLATE.at[0], PLATE.at[1], PLATE.at[2] - 0.007])),
  // the guard below it
  ...fitted('steel', HEX.steel, sheet([[1.905, 0.566], [1.800, 0.500], [1.560, 0.470]].map(([z, y]) => [-0.34, 0.34].map((x) => [x, y, z])), towards(0, -1, 0.3), 0.2),
    sheet([[1.905, 0.566], [1.800, 0.500], [1.560, 0.470]].map(([z, y]) => [-0.34, 0.34].map((x) => [x, y + 0.006, z])), towards(0, 1, 0), 0.2)),
  ...fitted('satin', HEX.frame, both([...beam([0.37, 0.630, 1.80], [0.37, 0.680, 1.55], 0.07, 0.11), ...beam([0.315, 0.480, 1.585], [0.348, 0.650, 1.600], 0.05, 0.020),
    ...beam([0.315, 0.510, 1.790], [0.348, 0.620, 1.790], 0.05, 0.020)])),
];
