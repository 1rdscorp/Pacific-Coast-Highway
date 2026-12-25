// Symbols on the switches of the dashboard, drawn for this truck. Each is a function that draws with a `pen` into a square of 1 by 1 round
// (0, 0), y upwards: see drawn() for what the pen can do.
import { evenly } from '../../shared/curves.mjs';
import { arc, disc, stroke } from '../../shared/drawing.mjs';

const TURN = Math.PI / 2;
/** A wave from one height to another. */
const wave = (x, from, to, swing = 0.07) => evenly(from, to, 10).map((y, k) => [x + swing * Math.sin((k / 10) * 2 * Math.PI), y]);
/** A place at an angle from straight down, so far from (0, high). */
const below = (high, a, r) => [r * Math.sin(a), high - r * Math.cos(a)];
/** The glass of a lamp: a half-disc that looks to the right. */
const lamp = (pen) => pen.ring(0.30, 0.02, 0, 0, 2 * TURN).line([0.02, 0.30], [0.02, -0.30]);
/** One of three blades of a fan. */
const blade = (turn) => [...evenly(-0.15, 0.55, 6).map((a) => [0.42, a]), ...evenly(0.75, 0, 6).map((a) => [0.12, a])]
  .map(([r, a]) => [r * Math.cos(a + turn), r * Math.sin(a + turn)]);

const SYMBOLS = {
  headlamps(pen) {
    lamp(pen);
    for (const y of [-0.24, -0.08, 0.08, 0.24]) pen.line([-0.12, y], [-0.46, y]);
  },
  fog(pen) {
    lamp(pen).line(...wave(-0.28, -0.42, 0.40));
    for (const y of [-0.2, 0, 0.2]) pen.line([-0.10, y], [-0.46, y - 0.1]);
  },
  markers(pen) {
    for (const s of [-1, 1]) {
      pen.dot(0.13, s * 0.16, 0);
      for (const a of [-0.6, 0, 0.6]) pen.line(...[0.22, 0.34].map((r) => [s * (0.16 + r * Math.cos(a)), r * Math.sin(a)]));
    }
  },
  worklamp(pen) {
    pen.shape([-0.24, 0.40], [0.24, 0.40], [0.32, 0.16], [-0.32, 0.16]);
    for (const s of [-1, 0, 1]) pen.line([s * 0.21, 0.04], [s * 0.37, -0.38]);
  },
  cablamp(pen) {
    pen.line([-0.40, 0.30], [0.40, 0.30]).ring(0.20, 0, 0.28, TURN, 3 * TURN);
    for (const a of [-0.7, 0, 0.7]) pen.line(below(0.28, a, 0.30), below(0.28, a, 0.62));
  },
  mirrors(pen) {
    pen.line([-0.26, 0.40], [0.26, 0.40], [0.30, 0.34], [0.26, -0.40], [-0.26, -0.40], [-0.30, 0.34], [-0.26, 0.40]);
    for (const x of [-0.13, 0, 0.13]) pen.line(...wave(x, -0.24, 0.24, 0.04));
  },
  hazard(pen) {
    pen.line([0, 0.40], [0.44, -0.34], [-0.44, -0.34], [0, 0.40]).line([0, 0.13], [0.20, -0.20], [-0.20, -0.20], [0, 0.13]);
  },
  cruise(pen) {
    pen.ring(0.36, 0, -0.06, -1.9, 1.9).line([0, -0.06], [0.20, 0.14]).dot(0.07, 0, -0.06).shape([0.34, 0.44], [0.12, 0.40], [0.30, 0.24]);
  },
  engineBrake(pen) { // a piston on its rod
    pen.line([-0.24, 0.02], [-0.24, 0.38], [0.24, 0.38], [0.24, 0.02], [-0.24, 0.02]).line([-0.24, 0.22], [0.24, 0.22]);
    pen.line([0, 0.02], [0, -0.22]).ring(0.12, 0, -0.32, 0, 4 * TURN);
  },
  traction(pen) { // a wheel and its winding tracks
    pen.ring(0.20, 0, 0.18, 0, 4 * TURN);
    for (const x of [-0.16, 0.16]) pen.line(...wave(x, -0.42, -0.10, 0.08));
  },
  axleLock(pen) {
    for (const s of [-1, 1]) pen.line([s * 0.36, 0.30], [s * 0.36, -0.30]).line([s * 0.36, 0], [s * 0.17, 0]).line([-0.12, -0.12 * s], [0.12, 0.12 * s]);
  },
  lower(pen) { // lets the air out of the springs
    pen.line([-0.40, 0.38], [0.40, 0.38]).line([-0.26, 0.24], [0.26, 0.24]).line([-0.26, 0.10], [0.26, 0.10]);
    pen.line([0, 0], [0, -0.34]).shape([0, -0.44], [0.16, -0.22], [-0.16, -0.22]);
  },
  coupling(pen) {
    pen.ring(0.32, 0, 0.02, -2.5, 2.5).line([0, -0.40], [0, -0.04]).dot(0.09, 0, 0.02);
  },
  fan(pen) {
    for (const k of [0, 1, 2]) pen.shape(...blade((k * 4 * TURN) / 3));
    pen.dot(0.07, 0, 0);
  },
  heat(pen) {
    for (const x of [-0.18, 0, 0.18]) pen.line(...wave(x, -0.34, 0.34));
  },
  mode(pen) { // somebody who sits, with air to the head and to the feet
    pen.dot(0.11, -0.05, 0.30).line([-0.05, 0.14], [-0.05, -0.16], [0.22, -0.16], [0.22, -0.40]);
    pen.line([-0.42, 0.02], [-0.20, 0.02]).line([-0.42, -0.36], [-0.06, -0.36]);
  },
};

/** Draws a symbol into a room() of a Drawing round (x, y): `size` metres high, with lines of the width `wide`, a share of the size. */
export function drawn(room, symbol, x, y, size, colour, wide = 0.075) {
  const at = ([u, v]) => [x + u * size, y + v * size];
  const pen = {
    /** A line through places. */
    line(...points) {
      for (const piece of stroke(points.map(at), wide * size)) room.fill([piece], colour);
      return pen;
    },
    /** A filled outline. */
    shape(...points) {
      room.fill([points.map(at)], colour);
      return pen;
    },
    dot(r, u, v) {
      room.fill([disc(r * size, ...at([u, v]))], colour);
      return pen;
    },
    /** A piece of a circle round (u, v), between two angles clockwise from the top. */
    ring(r, u, v, from, to) {
      const [cx, cy] = at([u, v]);
      room.fill([arc((r - wide / 2) * size, (r + wide / 2) * size, from, to).map(([a, b]) => [a + cx, b + cy])], colour);
      return pen;
    },
  };
  SYMBOLS[symbol](pen);
}
