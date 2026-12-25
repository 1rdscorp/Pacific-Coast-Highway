// The paint: a white fleet trailer with three quiet bands along the bottom that rise towards the back like headlands behind one
// another. No name and no lettering. The colours belong to those of the tractor.
import { curve } from '../shared/curves.mjs';
import { blend, chance, rgb } from './kit.mjs';
import { HALF, NOSE, REAR, WALL } from './plan.mjs';

export const PAINT = {
  /** From the ground up: the nearest headland, those behind it, and the white above. */
  bands: [0x103a5c, 0x1c6470, 0x86b5b0],
  white: 0xe4e6e3,
  roof: 0xb4b8b9,
};

/** Upper edge of each band on the side: metres behind the nose, metres above the road. */
const RISE = [
  [[0, 1.36], [3.4, 1.38], [6.2, 1.62], [8.6, 1.79], [10.6, 1.83], [12.8, 2.06], [14.6, 2.42], [16.1, 2.62]],
  [[0, 1.38], [2.2, 1.44], [4.6, 1.76], [7.0, 2.05], [9.2, 2.13], [11.6, 2.40], [13.8, 2.86], [16.1, 3.12]],
  [[0, 1.40], [1.2, 1.46], [3.4, 1.74], [6.0, 2.14], [8.4, 2.31], [11.0, 2.60], [13.4, 3.06], [16.1, 3.42]],
];
const SIDES = RISE.map(curve);
/** On the doors the bands go on from the corner posts and fall towards the middle, like the shore of a bay. */
const FALL = [0.2, 0.26, 0.29];

export const onSide = SIDES.map((line) => (z) => line(NOSE - z));
export const onDoors = SIDES.map((line, k) => {
  const corner = line(NOSE - REAR);
  const steep = line(NOSE - REAR) - line(NOSE - REAR - 1);
  return curve([[0, corner - FALL[k]], [0.45, corner - FALL[k] * 0.9], [0.9, corner - FALL[k] * 0.42], [HALF, corner + steep * 0.02]]);
}).map((line) => (x) => line(Math.abs(x)));

const DUST = rgb(0x9c9384);

/** The colour of a painted place: which band it is in, how high above the road, and `k` for sheets that have aged differently. */
export function painted(band, y, k) {
  const base = rgb(PAINT.bands[band] ?? PAINT.white);
  const age = 1 - 0.035 * chance(k);
  const low = Math.max(0, 1 - (y - WALL.low) / 1.3);
  // the same dust shows much more on dark paint than on white
  return blend(base.map((v) => v * age), DUST, (0.03 + 0.2 * low ** 1.7) * (band < PAINT.bands.length - 1 ? 0.4 : 1));
}
