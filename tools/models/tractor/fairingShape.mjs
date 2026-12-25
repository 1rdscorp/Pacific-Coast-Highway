// The fairings along the chassis, from the front wheel to the end of the sleeper: fairing(x, y, z) is negative inside and 0 on the
// surface. Metres, measured from the front axle: see plan.mjs.
import { blend, curve, ease } from '../shared/curves.mjs';

/** Upper edge, hard lower edge (a rubber skirt hangs below it), and the height up to which it is dark, as on the bumper. */
export const [TOP, LOW, LIP] = [0.985, 0.335, 0.404];
/** The two steps to the door are let into the fairing: from and to, floor of the lower step, and underside of the upper one. */
export const STEPS = { from: -0.86, to: -1.90, low: 0.475, high: 0.872 };
/** The side is hollowed a little between these heights, with a crease along both. */
export const HOLLOW = [0.55, 0.85];
/** Half the width along the truck, at the height of the axles. */
const wide = curve([[-0.3, 1.196], [-0.7, 1.206], [-1.2, 1.216], [-2.0, 1.216], [-2.8, 1.212], [-3.4, 1.22], [-3.8, 1.236], [-4.2, 1.262]]);

export function fairing(x, y, z) {
  x = Math.abs(x);
  // a ledge runs along the bottom; at the steps it swells into a tread
  const ledge = 0.022 + 0.052 * ease(-0.62, -0.92, z) * ease(-2.12, -1.86, z);
  const low = ledge * ease(0.545, 0.47, y);
  const [from, to] = HOLLOW;
  const hollow = 0.014 * Math.sin(Math.PI * Math.min(1, Math.max(0, (y - from) / (to - from))));
  const side = x - wide(z) - low + hollow + 0.10 * Math.max(0, y - to) + 0.9 * Math.max(0, 0.40 - y) ** 1.5;
  return blend(0.035, side, y - TOP);
}
