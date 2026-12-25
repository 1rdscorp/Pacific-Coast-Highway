// The net of points from which the skin of the car starts: one half of the body, following its creases and edges.
import { evenly, lerp, root } from '../shared/curves.mjs';
import { belt, crest, hem, inBowl, outside } from './shape.mjs';
import { Skin, slope, vec } from '../shared/skin.mjs';

/** Where the net stops running straight across and fans out round the corners, seen from above: [x, z]. */
export const CORNER = { front: [0.5, 1.86], rear: [0.52, -2.12] };
/** The windows and their pillars run from here to here. */
const CABIN = [-1.2, 0.86];
/** A turn of one radian gets as many rows as this many metres of flat sheet. */
const TURN = 0.22;
/** The top of the car begins where the surface leans back this far (upward part of its normal). */
export const TOP = 0.66;

/** Rows between the marks along a section: hem, sill, crease, edge of the top, rail of the roof, and a little further in ... */
const CELLS = [3, 6, 4, 5, 3];
/** ... and from there evenly to the middle of the car. The planes at nose and tail end on these last points, so nothing gapes. */
const INWARD = 6;

/**
 * The net hangs on upright planes. Along the sides they stand across the car; at the corners they fan out, and at nose and tail
 * they stand lengthwise. Each is { from: [x, z], to: [dx, dz] }.
 */
function planes() {
  const fan = ([x, z], a, b) => evenly(a, b, 11).map((t) => ({ from: [x, z], to: [Math.cos(t), Math.sin(t)] }));
  const { front, rear } = CORNER;
  return [
    ...evenly(0, rear[0], INWARD).map((x) => ({ from: [x, rear[1]], to: [0, -1] })),
    ...fan(rear, -Math.PI / 2, 0),
    ...evenly(rear[1], front[1], 53).map((z) => ({ from: [0, z], to: [1, 0] })),
    ...fan(front, 0, Math.PI / 2),
    ...evenly(front[0], 0, INWARD).map((x) => ({ from: [x, front[1]], to: [0, 1] })),
  ];
}

/** Follows the surface in one plane from the hem over the top to the middle of the car. */
function trace({ from, to }) {
  const EYE = 0.55; // every part of the section can be seen from this height
  const f = (r, y) => outside(from[0] + to[0] * r, y, from[1] + to[1] * r);
  const hit = (c, s, near) => {
    const at = (r) => f(r * c, EYE + r * s);
    if (near && at(near + 0.03) > 0 && at(near - 0.03) < 0) return root(at, near - 0.03, near + 0.03);
    let far = 1.4;
    while (at(far - 0.04) > 0 && far > 0.04) far -= 0.04;
    return root(at, far - 0.04, far);
  };
  let wide = 1.2; // the hem lies at a known height, so its direction has to be searched for
  const low = () => hem(from[1] + to[1] * wide);
  while (f(wide, low()) > 0) wide -= 0.005;
  const start = Math.atan2(low() - EYE, wide);
  const line = [];
  let r = null;
  const COUNT = 420;
  for (let k = 0; k <= COUNT; k++) {
    const a = lerp(start, Math.PI / 2, k / COUNT);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    r = hit(c, s, r);
    const p = [from[0] + to[0] * r * c, EYE + r * s, from[1] + to[1] * r * c];
    line.push({ p, n: vec.unit(slope(outside, p)) });
  }
  return line;
}

/** Rows of the net between marks on the section, closer together where it bends. */
function rows(line, { from, to }) {
  const long = [0];
  for (let k = 1; k < line.length; k++) {
    const [a, b] = [line[k - 1], line[k]];
    long.push(long[k - 1] + vec.length(vec.minus(b.p, a.p)) + TURN * Math.acos(Math.min(1, vec.dot(a.n, b.n))));
  }
  const at = (s) => {
    let k = 1;
    while (k < long.length - 1 && long[k] < s) k++;
    const t = Math.min(1, Math.max(0, (s - long[k - 1]) / (long[k] - long[k - 1] || 1)));
    return [0, 1, 2].map((q) => lerp(line[k - 1].p[q], line[k].p[q], t));
  };
  /** Where the section first reaches a height that may depend on how far forward it is. */
  const mark = (height) => {
    const over = (q) => q.p[1] - (typeof height === 'number' ? height : height(q.p[2]));
    const k = line.findIndex((q) => over(q) >= 0);
    return k < 1 ? 0 : lerp(long[k - 1], long[k], over(line[k - 1]) / (over(line[k - 1]) - over(line[k])));
  };
  const first = line.findIndex((q, k) => k > 60 && q.n[1] > TOP);
  let last = line.length - 1;
  while (last > first && line[last - 1].n[1] > TOP) last--;
  const z = line[first].p[2];
  const crease = mark(crest);
  const shoulder = z > CABIN[0] && z < CABIN[1] ? mark(belt) : long[first];
  const across = to[0] === 1 && from[0] === 0; // a plane that reaches the middle of the car
  const inner = lerp(CORNER.rear[0], CORNER.front[0], (from[1] - CORNER.rear[1]) / (CORNER.front[1] - CORNER.rear[1]));
  const turn = across ? line.findLastIndex((q) => q.p[0] >= inner) : line.length - 1;
  const marks = [0, mark(0.31), crease, shoulder, Math.max(shoulder, long[last]), long[turn]];
  for (let k = 1; k < marks.length; k++) marks[k] = Math.max(marks[k], marks[k - 1]);
  const end = line.at(-1).p;
  return [
    ...CELLS.flatMap((n, k) => Array.from({ length: n }, (_, i) => at(lerp(marks[k], marks[k + 1], i / n)))),
    ...Array.from({ length: INWARD + 1 }, (_, k) => (across ? above(inner * (1 - k / INWARD), from[1]) : end)),
  ];
}

/** The point on top of the car above a place on the map. */
const above = (x, z) => [x, root((y) => outside(x, y, z), 0.6, 1.6), z];

/** The finished net of one half: fine where the car is tightly bent, coarse where it is almost flat. */
export function bodyNet() {
  const skin = new Skin(outside).net(planes().map((q) => rows(trace(q), q)));
  const shortest = ([, , z]) => (z < -2.1 ? 0.005 : 0.008);
  const longest = ([, y, z]) => (inBowl(z, y) < 1.4 ? 0.02 : 0.11);
  return skin.refine({ angle: 0.11, shortest, longest });
}
