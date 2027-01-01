// Linings folded from the skin of the bodywork: the same shape a little further in, seen from inside. How deep a place lies below the skin is a function of the vehicle, so the edges of a lining can roll
// over towards the glass, and seals can bulge.
import { THREE } from '../lib.mjs';
import { net as sheet } from './forms.mjs';
import { edge, vec } from './skin.mjs';

const { cross, minus, unit } = vec;

/**
 * Where a triangle lies among the `levels` that the skin was cut at, by the values `at` its corners. Its middle will not do: where a line is bent it may lie
 * beyond the line, and the edge of a window would get a notch. So this is half way between the level that is closest and the corner that is furthest from it.
 * The value in the `middle` only counts if all corners are on the line, or if one of them has none.
 */
export function between(levels, at, middle) {
  if (at.includes(null)) return middle;
  const mean = (at[0] + at[1] + at[2]) / 3;
  const level = levels.reduce((best, l) => (Math.abs(l - mean) < Math.abs(best - mean) ? l : best));
  const far = at.reduce((best, v) => (Math.abs(v - level) > Math.abs(best - level) ? v : best));
  return Math.abs(far - level) > 1e-4 ? (far + level) / 2 : middle;
}

/**
 * Where two zones meet at different depths, as at the foot of the pillars, a wall closes the step. Or sunlight that comes in at the very edge of a window would
 * get behind the lining, and out again there. `zones` holds the name of the zone of every triangle, 'away' for those that are left out, and `depth(name, p, n)` is how
 * far below a place on the skin a zone lies.
 */
export function steps(skin, zones, depth) {
  const first = new Map(); // the zone on one side of every edge
  return skin.t.flatMap((t, i) => t.flatMap((a, k) => {
    const b = t[(k + 1) % 3];
    const id = edge(a, b);
    if (!first.has(id)) {
      first.set(id, zones[i]);
      return [];
    }
    const pair = [first.get(id), zones[i]];
    if (pair[0] === pair[1] || pair.includes('away')) return [];
    const [one, other] = pair.map((name) => [a, b].map((c) => depth(name, skin.p[c], skin.n[c])));
    const step = one[0] + one[1] - other[0] - other[1];
    if (Math.abs(step) < 0.002) return [];
    // it can be seen from the zone that lies closer to the skin: from this triangle, if the other one lies deeper
    const n = unit(cross(minus(skin.p[b], skin.p[a]), skin.n[a])).map((v) => (step > 0 ? -v : v));
    const at = (c, d) => ({ p: skin.p[c].map((v, j) => v - skin.n[c][j] * d), n });
    return [sheet([[at(a, one[0]), at(b, one[1])], [at(a, other[0]), at(b, other[1])]])];
  }));
}

/** Triangles of the skin moved inwards by depth(p, n) and seen from inside. */
export function folded(skin, triangles, depth) {
  const H = 2e-4;
  const at = (k) => {
    const [p, n] = [skin.p[k], skin.n[k]];
    const deep = (q) => depth(q, n);
    const d = deep(p);
    // the surface leans where the depth changes: measured along two directions within the skin
    const u = unit(cross(n, Math.abs(n[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0]));
    const v = cross(n, u);
    const rise = [u, v].map((w) => (deep(p.map((c, i) => c + w[i] * H)) - deep(p.map((c, i) => c - w[i] * H))) / (2 * H));
    return { p: p.map((c, i) => c - n[i] * d), n: unit(n.map((c, i) => -(c + u[i] * rise[0] + v[i] * rise[1]))) };
  };
  const number = new Map();
  const [position, normal, index] = [[], [], []];
  const corner = (k) => {
    if (!number.has(k)) {
      const { p, n } = at(k);
      number.set(k, position.length / 3);
      position.push(...p);
      normal.push(...n);
    }
    return number.get(k);
  };
  for (const [a, b, c] of triangles) index.push(corner(a), corner(c), corner(b));
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normal), 3));
  return g;
}
