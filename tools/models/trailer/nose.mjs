// What is bolted to the front wall: the couplings for air and electricity, the box for the papers, and the lamps.
import { rounded } from '../shared/curves.mjs';
import { bar, beam, gather, lean, pipe, round } from './kit.mjs';
import { AHEAD, METAL } from './frame.mjs';
import { markerLamp } from './lamps.mjs';
import { HALF, NOSE, SIDE, TOP } from './plan.mjs';

const WALL = NOSE - 0.007;
const BLACK = 0x161718;

/**
 * The couplings sit left of the middle: in the centre the socket for the cable, beside it the "glad hands" for the air, blue for
 * the brakes and red for the supply. src/vehicles/AirLines.ts brings the lines to these places; the empty node "lines_trailer"
 * marks the socket.
 */
export const COUPLINGS = { at: [0.6, 1.61, NOSE + 0.075], apart: 0.125 };

/** One glad hand: an elbow out of the wall and the flat round head that the hose is twisted onto. */
function gladHand(x, hex) {
  const [, y, z] = COUPLINGS.at;
  return [
    ...pipe(METAL.edge, [[x, y + 0.035, WALL], [x, y + 0.035, z - 0.042], [x, y + 0.012, z - 0.03]], 0.017, 6),
    ...round(hex, [[0, -0.03], [0.034, -0.03], [0.041, -0.018], [0.041, 0.004], [0.03, 0.012], [0, 0.012]], 12, 'z', [x, y - 0.005, z - 0.012], { crease: 0.7 }),
    ...bar(hex, [x - 0.017, x + 0.017], [y - 0.062, y - 0.028], [z - 0.036, z - 0.018]),
  ];
}

function couplings() {
  const [x, y, z] = COUPLINGS.at;
  const { apart } = COUPLINGS;
  const back = rounded([[x - 0.2, y - 0.115, 0.02], [x + 0.2, y - 0.115, 0.02], [x + 0.2, y + 0.105, 0.02], [x - 0.2, y + 0.105, 0.02]], { step: 0.8 });
  return {
    metal: [
      ...lean(beam(METAL.zinc, back, 'z', WALL - 0.001, WALL + 0.007), AHEAD),
      ...gladHand(x + apart, 0xa3201d), ...gladHand(x - apart, 0x1d4d94),
      ...round(METAL.edge, [[0.043, 0.006], [0.041, 0.05], [0.036, 0.055], [0.031, 0.055]], 14, 'z', [x, y, WALL]),
      ...bar(METAL.edge, [x - 0.03, x + 0.03], [y + 0.034, y + 0.05], [WALL + 0.04, z - 0.004]), // the lid of the socket, held open by the plug
    ],
    dark: round(BLACK, [[0.031, 0.052], [0, 0.052]], 14, 'z', [x, y, WALL], { look: 1 }),
  };
}

/** The box for the papers of the load, near the corner on the driver's side. */
function papers() {
  const [x0, x1, y0, y1] = [0.86, 1.08, 1.44, 1.76];
  const lid = rounded([[x0, y0, 0.02], [x1, y0, 0.02], [x1, y1, 0.02], [x0, y1, 0.02]], { step: 0.6 });
  return {
    metal: [
      ...beam(0xb4b7b6, lid, 'z', WALL - 0.001, WALL + 0.042),
      ...lean(bar(METAL.edge, [x0 - 0.006, x1 + 0.006], [y1 - 0.055, y1 - 0.045], [WALL, WALL + 0.047]), AHEAD),
      ...bar(METAL.edge, [x0 + 0.095, x0 + 0.125], [y0 + 0.02, y0 + 0.07], [WALL + 0.04, WALL + 0.052]),
    ],
  };
}

export function noseFittings() {
  const high = TOP - 0.095;
  return {
    // as high and as far out as they go, which tells others how big the trailer is
    both: gather(
      markerLamp([HALF - 0.21, high, NOSE - 0.0005], '+z', 'markerlight'),
      markerLamp([HALF - 0.0005, high, SIDE.front - 0.16], '+x', 'markerlight'),
    ),
    one: gather(couplings(), papers()),
  };
}
