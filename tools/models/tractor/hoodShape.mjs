// The hood with its two fenders, one big piece of plastic that tilts forward: hood(x, y, z) is negative inside and 0 on the
// surface. Metres, measured from the front axle: see plan.mjs.
import { blend, curve, ease, join } from '../shared/curves.mjs';
import { cabWidth } from './cabShape.mjs';
import { fromArch } from './plan.mjs';

// ---------------------------------------------------------------- lines seen from the side: [z, height]
/** The hood along the middle. */
export const deck = curve([
  [-0.7, 2.135], [-0.5, 2.092], [-0.3, 2.046], [0, 1.972], [0.3, 1.892], [0.6, 1.805], [0.9, 1.710], [1.1, 1.640], [1.3, 1.562],
]);
/** Top of the fenders, 1 m from the middle: it follows the wheel. */
const fenderTop = curve([
  [-0.95, 0.80], [-0.82, 0.965], [-0.7, 1.108], [-0.55, 1.246], [-0.4, 1.338], [-0.2, 1.402], [0, 1.424], [0.2, 1.414],
  [0.45, 1.370], [0.7, 1.296], [0.9, 1.216], [1.05, 1.142], [1.2, 1.05],
]);
/** The front of the nose: [height, z]. It leans back. */
const nose = curve([[0.7, 1.222], [0.85, 1.238], [1.0, 1.240], [1.2, 1.226], [1.4, 1.194], [1.55, 1.152], [1.7, 1.09]]);

// ---------------------------------------------------------------- lines seen from above: [z, x]
/** Half the width of the hood between the fenders. At the back it meets the cab. */
const wide = curve([[-0.7, cabWidth(-0.7)], [-0.5, cabWidth(-0.5)], [-0.2, 0.918], [0.2, 0.882], [0.5, 0.844], [0.8, 0.794], [1.0, 0.750], [1.25, 0.688]]);
/** Radius of the long edge on either side of the hood. */
const edge = curve([[-0.6, 0.06], [0, 0.065], [0.6, 0.07], [1.2, 0.07]]);
/** The creases on the hood: x of each and half its width. Between them it stands higher. */
const DOME = { edge: curve([[-0.6, 0.60], [0.2, 0.545], [0.8, 0.475], [1.2, 0.42]]), half: 0.022, high: 0.018 };

/** The hood without the fenders. */
function middle(x, y, z) {
  const lean = 0.075 * (1.9 - y) - 0.05 * Math.max(0, y - 1.6) ** 2; // wider towards the bottom
  const side = (x - wide(z) - lean * ease(-0.5, 0.1, z)) * 0.97;
  const dome = DOME.high * ease(DOME.half, -DOME.half, x - DOME.edge(z)) * ease(1.2, 0.85, z);
  const top = (y - deck(z) + 0.07 * x ** 2.4 - dome) * 0.965;
  const front = z - nose(y) + 0.13 * (x / 0.6) ** 2.6;
  return blend(0.055, blend(edge(z), side, top), front);
}

/** A fender on its own: it wraps round the wheel and round the corner of the truck. */
function fender(x, y, z) {
  const d = fromArch(z, y);
  const lip = 0.011 * ease(0.084, 0.064, d); // a flat band round the wheel opening stands out a little
  const side = x - 1.194 - lip + 0.10 * Math.max(0, y - 1.12) ** 1.4;
  const front = (z - 1.142 + 0.24 * (x - 0.6) + 0.16 * (y - 0.8) + 0.12 * Math.max(0, x - 0.6) ** 2) * 0.95;
  const top = (y - fenderTop(z) + 0.09 * (x - 1)) * (0.94 - 0.13 * ease(0.5, 1.1, z) - 0.25 * ease(-0.4, -0.8, z));
  return blend(0.05, blend(0.36, side, front), top);
}

/** Distance from the outside of hood and fenders. It is open below and at the back. */
export function hood(x, y, z) {
  x = Math.abs(x);
  return join(0.075, middle(x, y, z), fender(x, y, z));
}
