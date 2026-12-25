// Collects the parts of one corner of the cab while they are being made: shapes with a finish and a colour, and small drawings on the
// picture that the dials share.
import { made } from './looks.mjs';
import { placed } from './shapes.mjs';

export class Kit {
  /** Geometries for the material `interior`, and for `gauge`. */
  interior = [];
  gauge = [];

  /** `drawing` is only needed for label(). */
  constructor(drawing = null) {
    this.drawing = drawing;
  }

  /** Adds shapes with a finish and a colour from looks.mjs in a place, a matrix from shapes.mjs. */
  add(place, finish, colour, ...shapes) {
    this.interior.push(...placed(place, made(finish, colour, ...shapes)));
  }

  /**
   * Adds a drawing `wide` by `high` metres that lies in a place and faces its viewer: draw(room) fills it (see Room in ../../shared/drawing.mjs).
   * `ground` is its colour, `shape` a flat shape to put it on instead of a rectangle.
   */
  label(place, [wide, high], draw, { ground = null, shape = null } = {}) {
    const room = this.drawing.room(wide, high);
    if (ground) room.fill([[[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([x, y]) => [(x * wide) / 2, (y * high) / 2])], ground);
    draw(room);
    this.gauge.push(...placed(place, shape ? room.onto(shape) : room.face()));
  }
}

/** Colours in drawings, red, green, blue. */
export const INKS = {
  white: [233, 235, 231], soft: [170, 174, 174], dark: [20, 21, 23], off: [58, 60, 62],
  red: [214, 48, 34], blue: [70, 140, 214],
};
