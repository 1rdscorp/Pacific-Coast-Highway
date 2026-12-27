// Round things that no net of rows fits: a rider in a leather jacket, a tank, a saddlebag. They are put together like clay from a few simple bodies that melt into
// one another:
//
//   clay(fuse(0.05, bone([0, 1, 0], [0, 1.3, 0], 0.15, 0.12), egg([0, 1.5, 0], [0.12, 0.14, 0.13])), { from: [-0.3, 0.8, -0.3], to: [0.3, 1.8, 0.3], cell: 0.015 })
//
// gives a Skin (../shared/skin.mjs), which can be cut, sorted into zones and thinned out like the bodywork of a car: see figure() below. A body is a formula
// of x, y, z, metres: negative inside, and outside about as large as the distance from it.
import { outline } from '../shared/curves.mjs';
import { panelled } from '../shared/shells.mjs';
import { Skin } from '../shared/skin.mjs';
import { THREE } from '../lib.mjs';
import { isColored, rgb } from './finish.mjs';

const clamp = (v) => Math.min(1, Math.max(0, v));

// ---------------------------------------------------------------- bodies
/** From one place to another, as thick as `r0` there and `r1` here, with round ends: an arm, a pipe. */
export function bone(from, to, r0, r1 = r0) {
  const way = to.map((v, k) => v - from[k]);
  const long = way.reduce((s, v) => s + v * v, 0);
  return (x, y, z) => {
    const [a, b, c] = [x - from[0], y - from[1], z - from[2]];
    const t = clamp((a * way[0] + b * way[1] + c * way[2]) / long);
    return Math.hypot(a - way[0] * t, b - way[1] * t, c - way[2] * t) - (r0 + (r1 - r0) * t);
  };
}

/** An egg with half its sizes [across, up, along]. */
export const egg = (at, [a, b, c]) => (x, y, z) => {
  const [u, v, w] = [(x - at[0]) / a, (y - at[1]) / b, (z - at[2]) / c];
  const far = Math.hypot(u, v, w);
  return far < 1e-6 ? -Math.min(a, b, c) : (far * (far - 1)) / Math.hypot(u / a, v / b, w / c);
};

/** A box with half its sizes [across, up, along], its edges rounded by `r`. */
export const brick = (at, half, r) => (x, y, z) => {
  const q = [x - at[0], y - at[1], z - at[2]].map((v, k) => Math.abs(v) - half[k] + r);
  return Math.hypot(...q.map((v) => Math.max(v, 0))) + Math.min(Math.max(...q), 0) - r;
};

/** Everything on one side of a plane: below 0 where (p - at) * n is. */
export const side = (at, n) => (x, y, z) => (x - at[0]) * n[0] + (y - at[1]) * n[1] + (z - at[2]) * n[2];

/** A body that was drawn round the origin, turned by radians about x, y and z and moved to its place. */
export function posed(body, at, turn = [0, 0, 0]) {
  const back = new THREE.Matrix4().compose(
    new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1),
  ).invert().elements;
  return (x, y, z) => body(...[0, 1, 2].map((k) => back[k] * x + back[k + 4] * y + back[k + 8] * z + back[k + 12]));
}

// ---------------------------------------------------------------- how they go together
/** One of two, with the crease between them filled over a width of about `r`. */
const melted = (r, a, b) => {
  const h = Math.max(0, r - Math.abs(a - b)) / r;
  return Math.min(a, b) - (h * h * r) / 4;
};
/** All of them in one, the creases between them filled. */
export const fuse = (r, ...bodies) => (x, y, z) => bodies.reduce((sum, body) => (sum === null ? body(x, y, z) : melted(r, sum, body(x, y, z))), null);
/** What the first has and the others have not, the edges rounded in the same way. */
export const carve = (r, body, ...tools) => (x, y, z) => -tools.reduce((sum, tool) => melted(r, sum, tool(x, y, z)), -body(x, y, z));
/** What all of them have in common. */
export const shared = (r, ...bodies) => (x, y, z) => -bodies.reduce((sum, body) => (sum === null ? -body(x, y, z) : melted(r, sum, -body(x, y, z))), null);

// ---------------------------------------------------------------- its skin
/** The skin of a body within the box between two corners. `cell` is how far apart its points are at first. With `half` only the left half of it, x = 0 and above. */
export function clay(body, { from, to, cell = 0.014, half = false }) {
  const count = from.map((v, k) => Math.ceil((to[k] - v) / cell) + 1);
  const [nx, ny, nz] = count;
  const at = (i, j, k) => (k * ny + j) * nx + i;
  const place = (i, j, k) => [from[0] + i * cell, from[1] + j * cell, from[2] + k * cell];
  const value = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) value[at(i, j, k)] = body(...place(i, j, k));

  const skin = new Skin(body);
  const known = new Map();
  /** The point of the skin in a cell: the middle of the places where its edges meet the surface. */
  const point = (i, j, k) => {
    const id = at(i, j, k);
    if (known.has(id)) return known.get(id);
    const sum = [0, 0, 0];
    let many = 0;
    for (const axis of [0, 1, 2]) {
      for (const a of [0, 1]) {
        for (const b of [0, 1]) {
          const p = [i, j, k];
          p[(axis + 1) % 3] += a;
          p[(axis + 2) % 3] += b;
          const q = [...p];
          q[axis]++;
          const [v, w] = [value[at(...p)], value[at(...q)]];
          if (v < 0 === w < 0) continue;
          const [here, there] = [place(...p), place(...q)];
          const t = v / (v - w);
          here.forEach((c, n) => { sum[n] += c + (there[n] - c) * t; });
          many++;
        }
      }
    }
    known.set(id, skin.add(sum.map((v) => v / many)));
    return known.get(id);
  };
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        for (const axis of [0, 1, 2]) {
          const [here, next] = [[i, j, k], [i, j, k]];
          next[axis]++;
          if (value[at(...here)] < 0 === value[at(...next)] < 0) continue;
          const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
          const [a, b, c, d] = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([s, t]) => {
            const cellAt = [...here];
            cellAt[u] -= s;
            cellAt[v] -= t;
            return point(...cellAt);
          });
          skin.triangle(a, b, c);
          skin.triangle(a, c, d);
        }
      }
    }
  }
  if (!half) return skin;
  for (const k of skin.cut(([x]) => x, cell)) skin.p[k][0] = 0;
  return skin.keep(([x]) => x > 0);
}

/** How far the thinned-out skin may be off, metres, and its normals, radians. */
const LIMITS = { off: 0.004, line: 0.004, bend: { others: 0.3 } };
/**
 * Finished parts of a body, [[geometry, finish], ...]:
 *   skin                    from clay()
 *   finish, color           of all that no zone says otherwise about. Only finishes that bring colors along have a color
 *   zones [{ in, finish, color, depth }, ...]     `in` is a function of (point, normal) that is below 0 in the zone, or null where the skin stays whole; the skin is
 *                           cut where it is 0. The first zone counts. For narrow ones see stripe()
 *   bend, off               how much the shape may lose when it is thinned out: radians and metres
 */
export function figure(skin, { finish = 'dull', color = 0xffffff, zones = [], bend = LIMITS.bend.others, off = LIMITS.off }) {
  const style = (z) => ({
    material: z.finish ?? finish, depth: z.depth ?? 0, wall: z.finish ?? finish, ...(isColored(z.finish ?? finish) ? { tint: z.tint ?? rgb(z.color ?? color) } : {})
  });
  const names = zones.map((_, k) => `zone ${k}`);
  return panelled(skin, {
    cuts: zones.flatMap((z) => (z.in.first ? [z.in.first, z.in] : [z.in])).map((cut) => (net) => net.cut(cut, 0.02)),
    zone: (p, n) => names[zones.findIndex((z) => (z.in(p, n) ?? 1) < 0)] ?? 'rest',
    styles: { rest: style({}), ...Object.fromEntries(zones.map((z, k) => [names[k], style(z)])) },
    limits: { off, line: off, bend: { others: bend } },
  })[0];
}

/**
 * For `in`: what lies within `half` metres of the line where f(point, normal) is 0. The skin is cut along the middle first, or triangles that reach across
 * the stripe would hide it.
 */
export const stripe = (f, half) => Object.assign((p, n) => {
  const off = f(p, n);
  return off === null ? null : Math.abs(off) - half;
}, { first: f });
/** For stripe(): how far a place is from a line of points on paper; `look` turns a place into one on the paper, or null. */
export const from = (look, points) => {
  const line = outline(points, false);
  return (p, n) => {
    const q = look(p, n);
    return q && line(...q);
  };
};
/** For `in`: what lies within a closed line on paper. */
export const within = (look, points) => {
  const line = outline(points);
  return (p, n) => {
    const q = look(p, n);
    return q && line(...q);
  };
};
