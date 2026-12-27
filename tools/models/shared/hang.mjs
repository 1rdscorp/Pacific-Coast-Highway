// Nets for big shells: rows of points on the surface of a formula, one row in each upright plane. A Skin starts from such a net.
import { evenly, lerp, root } from './curves.mjs';
import { slope, vec } from './skin.mjs';

/** The surface is followed in steps of this length, metres. Bends must be wider than that. */
const STEP = 0.009;
const H = 1e-4;

/**
 * Follows the surface in an upright plane { at: [x, z], to: [dx, dz], eye }, which stands on the map at `at` and runs in the
 * direction `to`. It begins where a ray from the height `eye` meets the surface from inside, `angle` radians above level, and goes
 * up and over until it is above `at` again. Ledges and hollows on the way do not matter.
 */
function trace(formula, { at: [x, z], to: [dx, dz], eye }, angle, far) {
  const f = (r, y) => formula(x + dx * r, y, z + dz * r);
  const uphill = (r, y) => [(f(r + H, y) - f(r - H, y)) / (2 * H), (f(r, y + H) - f(r, y - H)) / (2 * H)];
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const on = (t) => f(t * c, eye + t * s);
  let out = far;
  while (on(out - 0.03) > 0 && out > 0.03) out -= 0.03;
  const first = root(on, out - 0.03, out);
  let [r, y] = [first * c, eye + first * s];
  const line = [];
  for (let k = 0; k < 2000; k++) {
    const p = [x + dx * r, y, z + dz * r];
    line.push({ p, n: vec.unit(slope(formula, p)) });
    if (r === 0) break;
    const [a, b] = uphill(r, y);
    const l = Math.hypot(a, b);
    const before = [r, y];
    r -= (b / l) * STEP; // along the surface, with the inside on the left hand
    y += (a / l) * STEP;
    for (let i = 0; i < 4; i++) { // and back onto it
      const g = uphill(r, y);
      const miss = f(r, y) / (g[0] ** 2 + g[1] ** 2);
      r -= g[0] * miss;
      y -= g[1] * miss;
    }
    if (r < 1e-6) {
      y = lerp(before[1], y, before[0] / (before[0] - r));
      r = 0;
    }
  }
  return line;
}

/** Splits a traced line into `cells` pieces, shorter ones where it bends: a turn of one radian counts as `turn` metres. */
function even(line, cells, turn) {
  const long = [0];
  for (let k = 1; k < line.length; k++) {
    const [a, b] = [line[k - 1], line[k]];
    long.push(long[k - 1] + vec.length(vec.minus(b.p, a.p)) + turn * Math.acos(Math.min(1, vec.dot(a.n, b.n))));
  }
  let k = 1;
  return evenly(0, long.at(-1), cells).map((s) => {
    while (k < long.length - 1 && long[k] < s) k++;
    const t = Math.min(1, Math.max(0, (s - long[k - 1]) / (long[k] - long[k - 1] || 1)));
    return [0, 1, 2].map((q) => lerp(line[k - 1].p[q], line[k].p[q], t));
  });
}

/**
 * Rows of points for Skin.net(): each plane is followed from `angle` radians above level (see trace) and split into `cells`. `far`
 * is further from the eye than the place where a row begins. A plane with `inner` stops short of the middle: from there on its row
 * follows `inner`, points [x, z] on the map, so that the planes of a rounded front can end on the same points; see front(). The surface above them is looked for up to
 * `high` metres above the eye.
 */
export function hang(formula, planes, { angle = -0.6, far = 3, cells = 24, turn = 0.2, high = far }) {
  return planes.map((plane) => {
    const line = trace(formula, plane, angle, far);
    if (!plane.inner) return even(line, cells, turn);
    const [stop] = plane.inner;
    const across = plane.to[0] === 1 && plane.at[0] === 0; // the others run lengthwise or fan out, and end above `inner` anyway
    const cut = across ? line.findLastIndex((q) => q.p[0] >= stop[0]) + 1 : line.length;
    const top = ([x, z]) => [x, root((y) => formula(x, y, z), plane.eye, plane.eye + high), z];
    return [...even(line.slice(0, cut), cells, turn).slice(0, -1), ...plane.inner.map(top)];
  });
}

/**
 * Planes for a shell with a rounded front: across the truck at each of `back`, then fanning out round `corner` = [x, z], then
 * lengthwise to the middle. `closed` says that the shell has a top; `inward` is the number of points from the corner to the middle.
 */
export function front({ back, corner: [x, z], fan = 11, inward = 5, eye, closed = true }) {
  const xs = evenly(x, 0, inward);
  const over = (points) => (closed ? { inner: points } : {});
  return [
    ...back.map((at) => ({ at: [closed ? 0 : x, at], to: [1, 0], eye, ...over(xs.map((v) => [v, at])) })),
    ...(closed ? [] : [{ at: [x, z], to: [1, 0], eye }]),
    ...evenly(0, Math.PI / 2, fan).slice(1, -1).map((t) => ({ at: [x, z], to: [Math.cos(t), Math.sin(t)], eye, ...over(xs.map(() => [x, z])) })),
    ...xs.map((v) => ({ at: [v, z], to: [0, 1], eye, ...over(xs.map(() => [v, z])) })),
  ];
}
