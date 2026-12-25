// Cab, sleeper and roof fairing as one formula: cab(x, y, z) is negative inside and 0 on the surface. Metres, measured from the
// front axle: see plan.mjs.
//
// The cab is half a metre narrower than the trailer, the sleeper almost as wide; between them the sides swing out. One line
// rises from the foot of the windshield over the roof to the end of the side fairings. The roof is a cap of its own: it widens
// from the corners of the windshield to the sleeper and so hangs a little over the doors. To change the design, change the lines.
import { blend, curve, ease, lerp, root } from '../shared/curves.mjs';
import { SILL } from './plan.mjs';

// ---------------------------------------------------------------- lines seen from the side: [z, height]
/** Windshield and roof along the middle. */
const roof = curve([
  [-0.18, 1.79], [-0.30, 2.032], [-0.42, 2.268], [-0.54, 2.492], [-0.64, 2.664], [-0.74, 2.808], [-0.86, 2.938], [-1.02, 3.066],
  [-1.25, 3.204], [-1.55, 3.349], [-1.9, 3.488], [-2.3, 3.614], [-2.7, 3.718], [-3.1, 3.808], [-3.5, 3.884], [-3.8, 3.932], [-4.2, 3.984],
]);
/** 1 where the roof is level, less where it is steep: turns a difference in height into a distance. */
const level = curve([-0.18, -0.3, -0.45, -0.6, -0.74, -0.86, -1.02, -1.25, -1.6, -2.1, -3, -4.2].map((z) => (
  [z, 1 / Math.hypot(1, (roof(z + 0.01) - roof(z - 0.01)) / 0.02)])));
/** The crease along the doors that carries on the shoulder of the hood. */
export const belt = curve([[-4.2, 1.93], [-2, 1.915], [-1.2, 1.90], [-0.5, 1.875], [0.2, 1.84]]);
/** Lower edge of the roof cap. */
export const CAP = 2.745;

// ---------------------------------------------------------------- lines seen from above: [z, x]
/** Half the width of the cab at the crease. */
export const cabWidth = curve([[-0.1, 0.885], [-0.35, 0.93], [-0.6, 0.965], [-1.0, 1.003], [-1.4, 1.028], [-1.8, 1.045], [-2.6, 1.06]]);
/** Half the width of the sleeper; the side fairings behind it flare out. */
const sleeperWidth = (z) => 1.21 + (z < -3.4 ? 0.092 * (-3.4 - z) ** 1.5 : 0);
/** How far the corners of the windshield lie behind its middle, 0.9 m out; the bend dies away along the roof. */
const bent = curve([[-0.2, 0.205], [-0.7, 0.18], [-1.5, 0.14], [-2.5, 0.08], [-3.5, 0.035], [-4.2, 0.03]]);
/** How much the roof falls away towards the sides on top of that. */
const crown = curve([[-0.2, 0], [-0.7, 0.01], [-1.2, 0.055], [-2, 0.115], [-3, 0.095], [-3.6, 0.085], [-4.2, 0.08]]);
/** Radius of the long edges between the roof and the sides. */
const edge = curve([[-0.2, 0.05], [-0.7, 0.06], [-1.1, 0.12], [-1.6, 0.20], [-2.2, 0.26], [-3.2, 0.25], [-4.2, 0.21]]);
/** The middle of the roof stands a little higher, between two soft creases: x of each, and half its width. */
const SPINE = { edge: curve([[-0.85, 0.40], [-2, 0.50], [-3.4, 0.66], [-4.2, 0.72]]), half: 0.03, high: 0.013 };

/** The side of the cab at the doors: x at a height. */
export function door(y, z) {
  const up = y - belt(z);
  // above the crease it leans in; below it is hollowed a little and tucked in towards the sill
  if (up > 0) return cabWidth(z) - 0.055 * up - 0.018 * up * up;
  return cabWidth(z) + 0.030 * up - 0.085 * up * up - 0.010 * ease(0, -0.05, up) * ease(-0.42, -0.12, up);
}

/** The whole side without its upper edge, from the doors to the end of the side fairings. */
export function flank(y, z) {
  const box = sleeperWidth(z) - (y > 2.6 ? 0.035 * (y - 2.6) ** 1.5 : 0) - (y < 1.35 ? 0.12 * (1.35 - y) ** 2 : 0);
  const swing = ease(-1.735, -2.03, z); // from the door to the sleeper
  const cap = ease(-0.72, -2.25, z) * ease(CAP - 0.012, CAP + 0.04, y); // the same, in one long sweep under the roof
  return lerp(door(y, z), box, swing + cap - swing * cap);
}

/** The top without its edges: distance from the windshield and the roof. */
function above(x, y, z) {
  const at = Math.min(z + bent(z) * (x / 0.9) ** 2, -0.1);
  const spine = SPINE.high * ease(SPINE.half, -SPINE.half, x - SPINE.edge(z)) * ease(-0.95, -1.5, z) * ease(-4.05, -3.55, z);
  return (y - roof(at) + crown(z) * x ** 1.7 - spine) * level(at);
}

/** The lining of the cab lies this far inside, metres. */
export const LINED = 0.045;
/** Distance from a lining that lies thick(x, y, z) metres inside: roof, pillars and the doors above the belt, without the overhang of the roof. */
export const linedBy = (thick) => (x, y, z) => {
  x = Math.abs(x);
  const t = thick(x, y, z);
  return blend(0.05, (x - door(y, z) + t) * 0.95, above(x, y, z) + t);
};
export const lining = linedBy(() => LINED);

/** Distance from the outside of cab, sleeper and side fairings. It is open in front, under the hood, and behind. */
export function cab(x, y, z) {
  x = Math.abs(x);
  const side = (x - flank(y, z)) * 0.95;
  return blend(0.03, blend(edge(z), side, above(x, y, z)), SILL - y);
}

/** A place inside the cab: the same one, or one further back where it would come nearer to the sheet than `gap` metres. */
export function within([x, y, z], gap = 0.006) {
  const off = (q) => cab(x, y, q) + gap;
  return [x, y, off(z) > 0 ? root(off, z - 0.4, z) : z];
}
