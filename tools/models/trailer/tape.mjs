// The red and white reflecting tape that makes a trailer visible at night, where US law (49 CFR 571.108, S8.2) wants it: along at
// least half of each side, right across the back and on the bar under it, with white corners at the top.
import { bar } from './kit.mjs';
import { SIDE } from './plan.mjs';

/** The usual roll: 2 inches wide, 11 inches of red and 7 of white. Metres. */
const [WIDTH, RED, WHITE] = [0.05, 0.2794, 0.1778];
export const TAPE = { red: 0xa81b1b, white: 0xd4d8d8, width: WIDTH };
const PIECE = RED + WHITE;

/** On the sides there is a gap after every piece, a little shorter than the piece itself. */
const PITCH = PIECE * 1.93;
const FIRST = SIDE.front - 0.16;

/** Every place on the lower rail between two z where the tape begins, ends or changes its colour. */
export function stripes(front, rear) {
  const out = [];
  for (let z = FIRST; z - PIECE > rear + 0.12; z -= PITCH) out.push(z, z - RED, z - PIECE);
  return out.filter((z) => z < front && z > rear);
}

/** What the strip for the tape looks like at z: see rail() in kit.mjs. */
export const onRail = (metal) => (z) => {
  const s = (FIRST - z) % PITCH;
  const last = stripes(SIDE.front, SIDE.rear).at(-1);
  if (z > FIRST || z < last || s > PIECE) return { hex: metal };
  return { hex: s < RED ? TAPE.red : TAPE.white, to: 'reflector' };
};

/** A strip of tape from x0 to x1 on something that faces the back, red at both ends. */
export function across(x0, x1, y, z, wide = WIDTH) {
  const out = [];
  const count = Math.round((x1 - x0 - RED) / PIECE);
  const fit = (x1 - x0) / (count * PIECE + RED); // the pieces are cut so that the strip ends where the metal does
  for (let k = 0, x = x0; k <= count; k++) {
    out.push(...bar(TAPE.red, [x, x + RED * fit], [y - wide / 2, y + wide / 2], [z - 0.0012, z], '-z'));
    x += RED * fit;
    if (k < count) out.push(...bar(TAPE.white, [x, x + WHITE * fit], [y - wide / 2, y + wide / 2], [z - 0.0012, z], '-z'));
    x += WHITE * fit;
  }
  return out;
}
