// Small mathematics for drawing a car: flowing lines, rounded edges and flat outlines.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
/** 0 below a, 1 above b (or the other way round when a > b), with a soft start and end. */
export const ease = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** n + 1 numbers from a to b. */
export const evenly = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => lerp(a, b, k / n));

/** Where a function that rises or falls through 0 between a and b does so. */
export function root(f, a, b) {
  const start = f(a) > 0;
  for (let k = 0; k < 40; k++) {
    const m = (a + b) / 2;
    if (f(m) > 0 === start) a = m; else b = m;
  }
  return (a + b) / 2;
}

/** A flowing line through [at, value] points, without kinks in its curvature (natural cubic spline). Straight beyond its ends. */
export function curve(points) {
  const p = [...points].sort((a, b) => a[0] - b[0]);
  const n = p.length;
  const h = p.slice(1).map((q, k) => q[0] - p[k][0]);
  const slope = p.slice(1).map((q, k) => (q[1] - p[k][1]) / h[k]);
  // second derivatives: a tridiagonal system, solved from both ends
  const [m, c, d] = [new Array(n).fill(0), new Array(n).fill(0), new Array(n).fill(0)];
  for (let k = 1; k < n - 1; k++) {
    const w = 2 * (h[k - 1] + h[k]) - h[k - 1] * c[k - 1];
    c[k] = h[k] / w;
    d[k] = (6 * (slope[k] - slope[k - 1]) - h[k - 1] * d[k - 1]) / w;
  }
  for (let k = n - 2; k > 0; k--) m[k] = d[k] - c[k] * m[k + 1];
  const first = slope[0] - (h[0] * m[1]) / 6;
  const last = slope[n - 2] + (h[n - 2] * m[n - 2]) / 6;
  const value = (x) => {
    if (x <= p[0][0]) return p[0][1] + (x - p[0][0]) * first;
    if (x >= p[n - 1][0]) return p[n - 1][1] + (x - p[n - 1][0]) * last;
    let k = 0;
    while (x > p[k + 1][0]) k++;
    const [a, b, size] = [p[k + 1][0] - x, x - p[k][0], h[k]];
    const straight = (p[k][1] * a + p[k + 1][1] * b) / size;
    return straight + (m[k] * a * (a * a - size * size) + m[k + 1] * b * (b * b - size * size)) / (6 * size);
  };
  // the same place is often asked for several times running
  let [asked, answer] = [NaN, 0];
  return (x) => {
    if (x !== asked) [asked, answer] = [x, value(x)];
    return answer;
  };
}

/** Roundness of blended edges: 2 is a plain arc. With 3 the bend sets in gradually, so reflections show no line where it starts. */
const ROUND = 3;

/** What several solids have in common, with the edges between them rounded by `r`. Works on distances (negative = inside). */
export function blend(r, ...distances) {
  let sum = 0;
  for (const d of distances) if (d > -r) sum += (d + r) ** ROUND;
  return sum > 0 ? sum ** (1 / ROUND) - r : Math.max(...distances);
}

/** Two solids grown together, with the groove between them filled by `r`. */
export const join = (r, a, b) => -blend(r, -a, -b);

/** Cuts the corners of a line or closed shape: each point is [u, v, radius]. Returns plain points, close together on the bends. */
export function rounded(points, { closed = true, step = 0.12 } = {}) {
  const n = points.length;
  return points.flatMap(([u, v, r = 0], k) => {
    if (!r || (!closed && (k === 0 || k === n - 1))) return [[u, v]];
    const to = (q) => {
      const l = Math.hypot(q[0] - u, q[1] - v);
      return [(q[0] - u) / l, (q[1] - v) / l];
    };
    const [a, b] = [to(points[(k + n - 1) % n]), to(points[(k + 1) % n])];
    const angle = Math.acos(clamp(a[0] * b[0] + a[1] * b[1], -1, 1));
    if (angle > 3.1) return [[u, v]];
    const reach = r / Math.tan(angle / 2);
    const middle = r / Math.sin(angle / 2);
    const half = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const l = Math.hypot(...half);
    const c = [u + (half[0] / l) * middle, v + (half[1] / l) * middle];
    const from = [u + a[0] * reach - c[0], v + a[1] * reach - c[1]];
    const turn = Math.sign(from[0] * (v + b[1] * reach - c[1]) - from[1] * (u + b[0] * reach - c[0])) * (Math.PI - angle);
    const count = Math.max(2, Math.ceil(Math.abs(turn) / step));
    return Array.from({ length: count + 1 }, (_, i) => {
      const t = (turn * i) / count;
      return [c[0] + from[0] * Math.cos(t) - from[1] * Math.sin(t), c[1] + from[0] * Math.sin(t) + from[1] * Math.cos(t)];
    });
  });
}

/** Closes a line [[x, y], ...] that starts and ends in the middle, x = 0, with its mirror image. */
export const closed = (points) => [...points, ...[...points].reverse().filter(([x]) => x > 1e-6).map(([x, y]) => [-x, y])];

/**
 * How far a point lies from a line on paper. For a closed shape: negative inside. For an open line: negative on its left,
 * seen along the line with v upwards; if `beside` is true, null for places past its ends.
 */
export function outline(points, closed = true) {
  const n = points.length;
  const last = closed ? n : n - 1;
  const [us, vs] = [points.map((p) => p[0]), points.map((p) => p[1])];
  const box = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  const at = (u, v, beside = false) => {
    if (closed) { // a rough answer will do for places far outside
      const far = Math.hypot(Math.max(box[0] - u, 0, u - box[1]), Math.max(box[2] - v, 0, v - box[3]));
      if (far > 0.05) return far;
    }
    let best = Infinity;
    let square = 0;
    let past = false;
    let left = false;
    let inside = false;
    for (let k = 0; k < last; k++) {
      const [au, av] = points[k];
      const [bu, bv] = points[(k + 1) % n];
      const [du, dv, pu, pv] = [bu - au, bv - av, u - au, v - av];
      const long = du * du + dv * dv;
      if (long === 0) continue;
      const t = clamp((pu * du + pv * dv) / long, 0, 1);
      const d = Math.hypot(pu - t * du, pv - t * dv);
      const side = (du * pv - dv * pu) / Math.sqrt(long);
      // where two pieces meet they are equally far away: the one that looks more squarely at the point decides on the side
      if (d < best - 1e-9 || (d < best + 1e-9 && Math.abs(side) > square)) {
        [left, square] = [side > 0, Math.abs(side)];
        past = (k === 0 && t === 0) || (k === last - 1 && t === 1);
      }
      best = Math.min(best, d);
      if (closed && (av > v) !== (bv > v) && u < au + ((v - av) / dv) * du) inside = !inside;
    }
    if (beside && !closed && past) return null;
    return (closed ? inside : left) ? -best : best;
  };
  return Object.assign(at, { points, box, closed });
}
