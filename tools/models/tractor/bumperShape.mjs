// The front bumper: bumper(x, y, z) is negative inside and 0 on the surface. Metres, measured from the front axle: see plan.mjs.
import { blend, curve, ease } from '../shared/curves.mjs';

/** Upper edge, the crease that runs right round, and where the paint ends and the dark lip begins. */
export const [TOP, CREASE, LIP] = [0.772, 0.522, 0.404];
/** The front along the middle: [height, z]. Below the crease it is tucked in. */
const face = curve([[0.18, 1.172], [0.26, 1.206], [0.36, 1.240], [0.46, 1.262], [0.56, 1.272], [0.66, 1.264], [0.74, 1.242], [0.82, 1.215]]);
/** Lower edge: higher under the middle than in front of the wheels. */
export const hem = curve([[0, 0.268], [0.5, 0.262], [0.85, 0.240], [1.2, 0.222]]);

export function bumper(x, y, z) {
  x = Math.abs(x);
  const ledge = 0.014 * ease(CREASE - 0.006, CREASE + 0.006, y);
  const front = z - face(y) - ledge + 0.075 * (x / 0.7) ** 2.2;
  const side = x - 1.196 - ledge + 0.25 * Math.max(0, CREASE - y) ** 1.6 + 0.12 * Math.max(0, y - 0.62) ** 1.5;
  return blend(0.022, blend(0.52, side, front), y - TOP);
}
