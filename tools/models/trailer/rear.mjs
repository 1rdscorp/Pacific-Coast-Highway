// Under and round the doors: lamps, rubber bumpers, the bar that stops cars from sliding under the trailer, and the license plate.
import { put } from '../lib.mjs';
import { rounded } from '../shared/curves.mjs';
import * as PLATE from '../shared/plate.mjs';
import { bar, beam, gather, lean, plate } from './kit.mjs';
import { BACK, FRAME, METAL } from './frame.mjs';
import { markerLamp, middleLamp, roundLamp } from './lamps.mjs';
import { at, HALF, HEM, REAR, TAIL, TOP, WALL } from './plan.mjs';
import { across } from './tape.mjs';

/**
 * Characters on the license plate, at most 7. Change them here and run `npm run models -- trailer`. These are not in the order that
 * California uses for trailers, so that they are nobody's number.
 */
const NUMBER = 'BX1932T';
const BLACK = 0x131415;

/** Three lamps on each side in a black guard on the sill: two red ones for driving and braking, and the turn signal. */
const LAMPS = { x: [1.198, 1.066, 0.934], y: 1.168 };

function cluster() {
  const [x0, x1, y0, y1] = [LAMPS.x[2] - 0.078, LAMPS.x[0] + 0.076, LAMPS.y - 0.073, LAMPS.y + 0.073];
  const [back, front] = [REAR - 0.003, REAR - 0.034];
  const wall = 0.011;
  const [red, amber] = [['taillight', 'brakelight'], 'indicator'];
  return gather(
    {
      dark: [
        ...bar(BLACK, [x0, x1], [y0, y1], [back, REAR + 0.001], '-z'),
        ...bar(BLACK, [x0, x1], [y1 - wall, y1], [front, back], '-z', '+y', '-y'), ...bar(BLACK, [x0, x1], [y0, y0 + wall], [front, back], '-z', '+y', '-y'),
        ...[x0, x0 + 0.1315, x0 + 0.2635, x1 - wall].flatMap((x) => bar(BLACK, [x, x + wall], [y0 + wall, y1 - wall], [front, back], '-z', '+x', '-x')),
      ],
    },
    ...LAMPS.x.map((x, k) => roundLamp([x, LAMPS.y, back], k < 2 ? red : amber)),
  );
}

/** Rubber blocks that touch the loading dock before anything else does. */
const bumper = () => beam(BLACK, rounded([[0.655, REAR + 0.002], [0.655, TAIL, 0.018], [0.76, TAIL, 0.018], [0.76, REAR + 0.002]], { step: 0.6 }), 'y', 1.075, 1.285);

/** The rear impact guard: a wide bar on two posts, each braced forward against the frame under the floor. */
const GUARD = { half: 1.2, y: [0.505, 0.612], z: [TAIL + 0.1, TAIL + 0.205], post: 0.61 };

function guard() {
  const { half, y: [low, high], z: [back, front], post } = GUARD;
  const hex = METAL.zinc;
  const tube = rounded([[back, low, 0.012], [back, high, 0.012], [front, high, 0.012], [front, low, 0.012]], { step: 0.8 });
  // seen from the side: from the sill down to the bar, and forward up to the floor
  const brace = [[back + 0.012, 1.066], [back + 0.012, high - 0.004], [front, high - 0.004], [front + 0.03, high + 0.03], [front + 0.44, 1.066]];
  const hole = [[back + 0.075, 1.0], [front + 0.24, 1.0], [front + 0.02, 0.745], [back + 0.075, 0.745]];
  return gather(
    { metal: [...beam(hex, tube, 'x', -half, half), ...lean([1, -1].flatMap((s) => [
      ...plate(hex, brace, 0.012, 'zy', s * (post + 0.074), [hole]), ...plate(hex, brace, 0.012, 'zy', s * (post - 0.074), [hole]),
      ...bar(hex, [s * (post - 0.074), s * (post + 0.074)], [high - 0.004, 1.064], [back + 0.01, back + 0.022], '-z', '+z'),
    ]), BACK)] },
    { reflector: across(-half + 0.012, half - 0.012, (low + high) / 2, back) },
  );
}

/** The license plate on its bracket under the left end of the sill, and the lamp that lights it. */
function licensePlate() {
  const [x, y, z] = [0.98, 0.965, REAR + 0.016];
  return {
    plate: [put(PLATE.plate(), x, y, z - 0.004, 0.03, Math.PI)],
    metal: lean(bar(METAL.edge, [x - 0.17, x + 0.17], [y - 0.09, 1.066], [z, z + 0.004], '-z', '+z', '+x', '-x', '-y'), BACK, (_, look) => look[2] < 0.5),
    dark: bar(BLACK, [x - 0.035, x + 0.035], [y + 0.082, y + 0.106], [z - 0.035, z], '-z', '+x', '-x', '+y', '-y'),
  };
}
export const platePicture = () => PLATE.platePicture(NUMBER, '');

/** The little amber lamp at the left rear corner that reports a fault of the anti-lock brakes. It is never lit here. */
const abs = () => beam(0xb5610c, rounded([[REAR + 0.13, 1.525, 0.01], [REAR + 0.17, 1.525, 0.01], [REAR + 0.17, 1.55, 0.01], [REAR + 0.13, 1.55, 0.01]], { step: 0.8 }), 'x', WALL.x, HALF + 0.004);

export function rear() {
  const header = [TOP - FRAME.header / 2, REAR - 0.012];
  const red = (x) => markerLamp([x, ...header], '-z', 'taillight');
  /** The three in the middle have to be 6 to 12 inches apart, and those at the sides clear of the keepers of the lock rods. */
  const apart = 0.235;
  const low = FRAME.sill[1] + 0.07;
  return {
    /** The lamps of the left side; `indicator` becomes indicator_left or indicator_right. */
    sided: gather(cluster(), red(HALF - 0.1), markerLamp([HALF, low, REAR + 0.16], '+x', 'taillight'), middleLamp([HALF - 0.022, HEM.rear - 0.055, at(7.9)])),
    both: { dark: bumper() },
    one: gather(guard(), licensePlate(), red(0), red(apart), red(-apart), { reflector: abs() }),
  };
}
