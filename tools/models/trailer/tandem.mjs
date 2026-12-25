// The two axles on their sliding frame. The frame hangs in two rails under the floor and is held by four pins, so that the axles
// can be moved to shift weight; in California they have to stand this far forward. Air springs carry the trailer, drum brakes
// with a chamber of their own on each wheel stop it.
import { rounded } from '../shared/curves.mjs';
import { bar, beam, gather, lean, pipe, plate, round } from './kit.mjs';
import { BLACK, SHADED } from './floor.mjs';
import { METAL } from './frame.mjs';
import { AXLES, TYRE } from './plan.mjs';

const RUBBER = 0x141516;
const HUB = TYRE.radius;
/** Rails under the floor and the frame that slides in them: from, to, metres forward of the kingpin. */
const RAILS = { x: 0.628, y: [1.034, 1.2], z: [-14.95, -9.72] };
const FRAME = { x: [0.49, 0.608], y: [0.925, 1.036], z: [AXLES[1] - 0.6, AXLES[0] + 0.72] };
/** Pin holes, 6 inches apart. */
const HOLE = { apart: 0.1524, radius: 0.0215, y: 1.1 };

function rails() {
  const { x, y: [low, high], z: [rear, front] } = RAILS;
  const outline = [[x, high], [x, low, 0.01], [x - 0.095, low], [x - 0.095, low + 0.01], [x - 0.012, low + 0.01], [x - 0.012, high]];
  const holes = [];
  for (let z = front - 0.12; z > rear + 0.1; z -= HOLE.apart) {
    holes.push(...round(0x050506, [[HOLE.radius, 0.0012], [0, 0.0012]], 8, 'x', [x, HOLE.y, z], { look: 1 }));
  }
  return [...beam(0x33363a, rounded(outline, { step: 0.8 }), 'z', rear, front), ...holes];
}

/** The sliding frame, its cross members and the four pins that hold it. */
function slider() {
  const { x: [inner, outer], y, z: [rear, front] } = FRAME;
  const across = (z, wide = 0.09) => bar(BLACK, [-inner, inner], [y[0] + 0.012, y[1] - 0.01], [z - wide / 2, z + wide / 2], '+z', '-z', '-y');
  const pins = [AXLES[0] + 0.36, AXLES[1] - 0.3].flatMap((z) => (
    round(METAL.edge, [[0.019, -0.02], [0.019, 0.03], [0.014, 0.034], [0, 0.034]], 10, 'x', [RAILS.x, HOLE.y, z])));
  return {
    both: { dark: bar(0x2b2e31, [inner, outer], y, [rear, front]), metal: pins },
    one: { dark: [front - 0.07, AXLES[0] + 0.14, AXLES[1] + 0.5, AXLES[1] + 0.12, rear + 0.05].flatMap((z) => across(z)) },
  };
}

/** One end of an axle: the bracket under the frame, the arm that swings from it, the air spring behind the axle and the brake chamber. */
function corner(z) {
  const middle = 0.53;
  // the arm seen from the side: metres behind the axle, metres above the road
  const arm = rounded([
    [-0.545, 0.80, 0.03], [0.04, 0.6], [0.045, 0.628], [0.235, 0.612], [0.235, 0.55, 0.02], [0.13, 0.485], [0.075, 0.415, 0.03], [0, 0.388, 0.03],
    [-0.075, 0.42, 0.03], [-0.17, 0.525, 0.05], [-0.5, 0.615, 0.05], [-0.59, 0.7, 0.05],
  ], { step: 0.5 }).map(([back, y]) => [z - back, y]);
  const spring = [middle - 0.06, 0, z - 0.143];
  // the chamber lies on the arm ahead of the axle and pushes up and back at the lever of the brake
  const tilt = 0.52;
  const chamber = (from, to, r) => {
    const place = (s) => [middle, 0.405 + s * Math.sin(tilt), z + 0.42 - s * Math.cos(tilt)];
    return pipe(BLACK, [place(from), place(to)], r, 12);
  };
  return {
    dark: [
      ...bar(BLACK, [middle - 0.075, middle + 0.075], [0.615, FRAME.y[0] + 0.004], [z + 0.425, z + 0.6], '+x', '-x', '+z', '-z', '-y'),
      ...beam(0x222427, arm, 'x', middle - 0.07, middle + 0.07),
      ...round(RUBBER, [[0.1, 0.62], [0.1, 0.665], [0.142, 0.69], [0.155, 0.735], [0.157, 0.8], [0.146, 0.862], [0.12, 0.882]], 20, 'y', spring, { crease: 0.9 }),
      ...round(BLACK, [[0.12, 0.882], [0.12, FRAME.y[0]]], 16, 'y', spring),
      ...chamber(0, 0.115, 0.086), ...chamber(0.115, 0.135, 0.093), ...chamber(0.135, 0.245, 0.083), ...chamber(0.245, 0.36, 0.014),
      ...bar(BLACK, [middle - 0.016, middle + 0.016], [0.46, 0.66], [z + 0.085, z + 0.125]),
    ],
    metal: round(METAL.zinc, [[0.09, 0.612], [0.09, 0.622]], 16, 'y', spring),
  };
}

const axle = (z) => ({ dark: round(0x202224, [[0.066, -0.86], [0.066, 0.86]], 14, 'x', [0, HUB, z]) });

/** Air tank between the axles. */
const tank = () => ({
  dark: round(0x1b1d1f, [[0, -0.33], [0.075, -0.322], [0.115, -0.3], [0.128, -0.27], [0.128, 0.27], [0.115, 0.3], [0.075, 0.322], [0, 0.33]], 18, 'x',
    [0, 0.785, (AXLES[0] + AXLES[1]) / 2 + 0.03], { crease: 0.7 }),
});

/** The flaps behind the last wheels hang from a bar across the frame. They have ribs that let spray run down. */
const FLAP = { x: [0.69, 1.285], y: [0.135, 0.9], z: AXLES[1] - 0.77 };

function flap() {
  const { x: [inner, outer], y: [low, high], z } = FLAP;
  // the wind bends the lower end back a little
  const section = [[z, high], [z - 0.004, 0.6], [z - 0.02, 0.36], [z - 0.045, low]];
  const outline = [...section, ...[...section].reverse().map(([a, y]) => [a - 0.009, y])];
  return {
    dark: [
      ...beam(RUBBER, outline, 'x', inner, outer, { crease: 0.4 }),
      ...Array.from({ length: 7 }, (_, k) => inner + 0.075 + k * 0.0742).flatMap((x) => (
        beam(RUBBER, section.map(([a, y]) => [a - 0.009, y]).concat([...section].reverse().map(([a, y]) => [a - 0.0135, y])), 'x', x, x + 0.012, { caps: false }))),
      ...beam(0x1f2123, rounded([[z + 0.006, 0.855], [z + 0.006, 0.93, 0.01], [z + 0.075, 0.93, 0.01], [z + 0.075, 0.855]], { step: 0.8 }), 'x', 0, outer + 0.005),
      ...plate(0x1f2123, [[z + 0.02, 0.875], [z + 0.02, 0.935], [FRAME.z[0] + 0.02, 1.03], [FRAME.z[0] + 0.02, 0.93]], 0.012, 'zy', 0.55),
    ],
    metal: Array.from({ length: 4 }, (_, k) => inner + 0.07 + k * 0.152).flatMap((x) => round(METAL.zinc, [[0.016, 0], [0.014, -0.007], [0, -0.007]], 6, 'z', [x, high - 0.028, z - 0.009])),
  };
}

/** The handle that pulls the pins, on the driver's side. */
const handle = () => ({
  dark: pipe(0x4a4d4f, [[0.4, 0.985, FRAME.z[1] - 0.25], [0.7, 0.985, FRAME.z[1] - 0.25], [0.86, 0.9, FRAME.z[1] - 0.22], [1.2, 0.9, FRAME.z[1] - 0.22], [1.2, 0.83, FRAME.z[1] - 0.22]], 0.011, 6),
});

export function tandem() {
  const slide = slider();
  const high = gather({ dark: rails() }, slide.both);
  const between = gather(slide.one, tank());
  lean([...high.dark, ...between.dark], SHADED, ([x]) => Math.abs(x) < RAILS.x - 0.001); // their outer sides are in the light
  return { both: gather(high, ...AXLES.map(corner), flap()), one: gather(between, ...AXLES.map(axle), handle()) };
}
