// Pipes, beams, drums and plates: what a truck is bolted together from.
import { put, THREE } from '../lib.mjs';
import { mirrored, vec } from './skin.mjs';
import { sheet, turned } from './solids.mjs';

const { cross, dot, minus, unit } = vec;

/** Parts of the left side, each followed by its mirror image. */
export const both = (list) => list.flatMap((g) => [g, mirrored(g)]);

/** A round pipe, hose or handle along points [x, y, z]. The way between them is curved unless `straight`. */
export function tube(points, radius, { sides = 6, steps = points.length * 4, straight = false } = {}) {
  const at = points.map((p) => new THREE.Vector3(...p));
  let path;
  if (straight) {
    path = new THREE.CurvePath();
    for (let k = 1; k < at.length; k++) path.add(new THREE.LineCurve3(at[k - 1], at[k]));
  } else path = new THREE.CatmullRomCurve3(at, false, 'centripetal');
  const g = new THREE.TubeGeometry(path, straight ? at.length - 1 : steps, radius, sides);
  g.deleteAttribute('uv');
  return g;
}

/** A beam with a rectangular section, `wide` across and `high` upwards, from one place to another. Its ends are open unless `caps`. */
export function beam(from, to, wide, high, { caps = false, up = [0, 1, 0] } = {}) {
  const along = unit(minus(to, from));
  const side = unit(cross(up, along));
  const over = cross(along, side);
  const corner = (p, a, b) => p.map((v, k) => v + side[k] * a * (wide / 2) + over[k] * b * (high / 2));
  const loop = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]];
  const middle = from.map((v, k) => (v + to[k]) / 2);
  const rows = [from, to].map((p) => loop.map(([a, b]) => corner(p, a, b)));
  const away = (p, n) => n[0] * (p[0] - middle[0]) + n[1] * (p[1] - middle[1]) + n[2] * (p[2] - middle[2]);
  const parts = [sheet(rows, away)];
  if (caps) {
    for (const [p, s] of [[from, -1], [to, 1]]) {
      parts.push(sheet([[corner(p, -1, -1), corner(p, 1, -1)], [corner(p, -1, 1), corner(p, 1, 1)]], (_, n) => s * dot(n, along)));
    }
  }
  return parts;
}

/** A drum: a cylinder from one place to another, closed at both ends. `bulge` rounds the ends off by so much. */
export function drum(from, to, radius, { sides = 14, bulge = 0 } = {}) {
  const along = minus(to, from);
  const long = Math.hypot(...along);
  const [b, r] = [bulge, radius];
  const end = [[0, b], ...(b ? [[r * 0.6, b * 0.72], [r * 0.92, b * 0.25]] : []), [r, 0]]; // [radius, how far beyond the cylinder]
  const profile = [...end.map(([q, off]) => [q, -off]), ...end.reverse().map(([q, off]) => [q, long + off])];
  const g = turned(profile, sides, { facing: (p, n) => n[0] * (p[0] - long / 2) + n[1] * p[1] + n[2] * p[2], crease: 0.7 });
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(...along).normalize());
  return g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...from), q, new THREE.Vector3(1, 1, 1)));
}

/**
 * A flat plate cut to an outline [[u, v], ...], `thick` metres, standing across an axis at `at`: u and v are the other two axes in
 * the order x, y, z.
 */
export function plate(outline, axis, at, thick) {
  const shape = new THREE.Shape(outline.map(([u, v]) => new THREE.Vector2(u, v)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 1 });
  g.deleteAttribute('uv');
  if (axis === 'z') return put(g, 0, 0, at - thick / 2);
  // (u, v, w) -> x: (w, u, v), y: (u, w, v) with the winding kept right
  const m = new THREE.Matrix4();
  if (axis === 'x') m.set(0, 0, 1, at - thick / 2, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);
  else m.set(1, 0, 0, 0, 0, 0, 1, at - thick / 2, 0, 1, 0, 0, 0, 0, 0, 1);
  g.applyMatrix4(m);
  if (axis === 'y') { // this one turns left into right
    const i = g.index?.array ?? null;
    if (i) for (let k = 0; k < i.length; k += 3) [i[k + 1], i[k + 2]] = [i[k + 2], i[k + 1]];
    else {
      for (const name of ['position', 'normal']) {
        const a = g.attributes[name].array;
        for (let k = 0; k < a.length; k += 9) for (let q = 0; q < 3; q++) [a[k + 3 + q], a[k + 6 + q]] = [a[k + 6 + q], a[k + 3 + q]];
      }
    }
  }
  return g;
}
