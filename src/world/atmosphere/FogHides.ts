/**
 * What the bank of fog hides need not be drawn. For a fan of lines of sight all round the compass, from steeply down to steeply up, this knows how far away one
 * sees nothing any more. A few of them are looked at anew in every frame. A box is hidden if all lines that lead to it end before they reach it. Lines that
 * leave the fog again never end: so hills above it are always drawn.
 */
import type { FogBank } from './FogBank';

/** Directions around the compass, and slopes of the lines: metres up for every metre ahead. */
const COMPASS = 24;
const SLOPES = [-1.4, -0.5, -0.24, -0.12, -0.05, 0.005, 0.05, 0.11, 0.22, 0.45];
/** Fog of this optical depth hides everything: 1 part in 5,000 gets through, which leaves room for thinner fog between two lines. */
const DEPTH = 8.5;
/** Lines are followed no further than this, metres, and nothing nearer than that is ever hidden. */
const FURTHEST = 6000;
const NEAREST = 80;
/** So many lines are looked at in one frame: all of them in half a second. */
const EACH = 8;
/**
 * What a line says holds for eyes that are so close to where it was looked at, metres to the side and up or down. A camera that flies faster than that has
 * nothing hidden from it.
 */
const HOLDS = { aside: 50, up: 4 };
/**
 * A line only counts if it ends so far below the top of the fog, metres. One that merely skims over the waves of the top may meet enough of them to end, while a
 * line right beside it meets none and shows a mountain far away.
 */
const INSIDE = 12;
const TURN = 2 * Math.PI;

interface Point { x: number; y: number; z: number }
interface Box { min: Point; max: Point }

export class FogHides {
  /** Level metres to where each line ends, compass direction by compass direction, and the eye from which that was so: x, y, z. */
  private readonly ends = new Float32Array(COMPASS * SLOPES.length).fill(Infinity);
  private readonly from = new Float32Array(COMPASS * SLOPES.length * 3);
  private readonly eye: Point = { x: 0, y: 0, z: 0 };
  private next = 0;
  private any = false;

  constructor(private readonly bank: FogBank) {}

  /** The next lines from this eye, which is at a map position; or all of them after a jump. */
  follow(eye: Point, all: boolean): void {
    const { bank, ends, from } = this;
    [this.eye.x, this.eye.y, this.eye.z] = [eye.x, eye.y, eye.z];
    this.any = bank.fill === 1; // while the fog comes and goes it changes too fast for this
    if (!this.any) {
      ends.fill(Infinity);
      return;
    }
    for (let left = all ? ends.length : EACH; left > 0; left--, this.next = (this.next + 1) % ends.length) {
      const angle = (Math.floor(this.next / SLOPES.length) / COMPASS) * TURN;
      const slope = SLOPES[this.next % SLOPES.length]!;
      const [east, south] = [Math.cos(angle), Math.sin(angle)];
      const end = bank.ends(eye, east, slope, south, DEPTH, FURTHEST);
      const inside = end < Infinity && eye.y + slope * end < bank.at(eye.x + east * end, eye.z + south * end).top - INSIDE;
      ends[this.next] = inside ? end : Infinity;
      from.set([eye.x, eye.y, eye.z], this.next * 3);
    }
  }

  /** Level metres to the end of a line as it is seen now. */
  private end(line: number): number {
    const { ends, from, eye } = this;
    const near = Math.abs(from[line * 3 + 1]! - eye.y) < HOLDS.up && Math.hypot(from[line * 3]! - eye.x, from[line * 3 + 2]! - eye.z) < HOLDS.aside;
    return near ? ends[line]! : Infinity;
  }

  /** Whether a box is out of sight. Both are in the same axes. */
  hides({ min, max }: Box, eye: Point): boolean {
    if (!this.any) return false;
    const near = Math.hypot(Math.max(min.x - eye.x, 0, eye.x - max.x), Math.max(min.z - eye.z, 0, eye.z - max.z));
    if (near < NEAREST) return false;
    const [dx, dz] = [(min.x + max.x) / 2 - eye.x, (min.z + max.z) / 2 - eye.z];
    const [half, middle] = [Math.hypot(max.x - min.x, max.z - min.z) / 2, Math.hypot(dx, dz)];
    if (half >= middle) return false;
    const [up, down] = [max.y - eye.y, min.y - eye.y];
    const [steepest, lowest] = [up / (up > 0 ? near : middle + half), down / (down < 0 ? near : middle + half)];
    if (steepest > SLOPES.at(-1)! || lowest < SLOPES[0]!) return false;
    // the lines on both sides of the box, and all between them
    const [from, to] = [SLOPES.findLastIndex((s) => s <= lowest), SLOPES.findIndex((s) => s >= steepest)];
    const [towards, wide] = [Math.atan2(dz, dx), Math.asin(half / middle)];
    const [first, last] = [Math.floor(((towards - wide) / TURN) * COMPASS), Math.ceil(((towards + wide) / TURN) * COMPASS)];
    for (let k = first; k <= last; k++) {
      const row = ((k + COMPASS * 2) % COMPASS) * SLOPES.length;
      for (let s = from; s <= to; s++) if (this.end(row + s) > near) return false;
    }
    return true;
  }
}
