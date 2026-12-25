// Shapes with rounded edges, for things that are seen from close by. Every corner of a shape knows exactly which way the rounded surface faces
// there, so a few triangles look smooth, and flat faces stay flat right up to the edge.
//
// Most of them begin with a contour: a line on paper with its corners rounded off. It is then turned round an axis (spun), pushed out of the
// paper (slab), drawn along another line (moulding), or many of them, which may differ, are joined to one surface (loft).
import { THREE } from '../lib.mjs';
import { Font } from '../font.mjs';
import { vec } from './skin.mjs';

const { cross, dot, minus, unit } = vec;
const add = (a, b, s = 1) => a.map((v, k) => v + b[k] * s);

/**
 * A line through `points` [u, v, radius], with its corners rounded by their radius in `steps` pieces. Returns places { q: [u, v], n: [nu, nv] }, where n is the
 * way the line faces: to its left, seen along the line with v upwards, or to its right if `flip`. A corner without a radius stays sharp: it is there twice,
 * facing both ways. A radius that is too large for its neighbours is cut down.
 */
export function contour(points, { closed = false, steps = 3, flip = false } = {}) {
  const count = points.length;
  const side = flip ? -1 : 1;
  const way = (a, b) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    return { d: [(b[0] - a[0]) / l, (b[1] - a[1]) / l], l };
  };
  const left = ([u, v]) => [-v * side, u * side];
  return points.flatMap((point, k) => {
    const [u, v, r] = point;
    const [first, last] = [k === 0 && !closed, k === count - 1 && !closed];
    const before = first ? null : way(points[(k + count - 1) % count], point);
    const after = last ? null : way(point, points[(k + 1) % count]);
    if (first || last) return [{ q: [u, v], n: left((after ?? before).d) }];
    const [n0, n1] = [left(before.d), left(after.d)];
    if (r === undefined) return n0[0] * n1[0] + n0[1] * n1[1] > 0.9999 ? [{ q: [u, v], n: n0 }] : [{ q: [u, v], n: n0 }, { q: [u, v], n: n1 }];
    const turn = Math.atan2(before.d[0] * after.d[1] - before.d[1] * after.d[0], before.d[0] * after.d[0] + before.d[1] * after.d[1]);
    const reach = Math.min(r * Math.tan(Math.abs(turn) / 2), before.l * 0.499, after.l * 0.499);
    const radius = Math.abs(turn) < 1e-4 ? 0 : reach / Math.tan(Math.abs(turn) / 2);
    const start = [u - before.d[0] * reach, v - before.d[1] * reach];
    const s = Math.sign(turn) * side; // the middle of the arc lies on the side to which the line turns
    const middle = [start[0] + n0[0] * s * radius, start[1] + n0[1] * s * radius];
    return Array.from({ length: steps + 1 }, (_, i) => {
      const a = (turn * i) / steps;
      const n = [n0[0] * Math.cos(a) - n0[1] * Math.sin(a), n0[0] * Math.sin(a) + n0[1] * Math.cos(a)];
      return { q: [middle[0] - n[0] * s * radius, middle[1] - n[1] * s * radius], n };
    });
  });
}

/** A closed contour that faces outwards, whichever way round its points are given. */
export function outline(points, steps = 3) {
  const area = points.reduce((sum, [u, v], k) => {
    const [a, b] = points[(k + 1) % points.length];
    return sum + u * b - a * v;
  }, 0);
  return contour(points, { closed: true, steps, flip: area > 0 });
}

/**
 * A smooth line that runs through all `points` [u, v], as places like those of contour(). `pieces` is how many pieces there are between two points, one number
 * for all or one for each gap. It faces to its left, or to its right if `flip`.
 */
export function flowing(points, { pieces = 2, flip = false } = {}) {
  const at = (k) => points[Math.min(points.length - 1, Math.max(0, k))];
  const side = flip ? -1 : 1;
  const place = (k, t) => {
    const [a, b, c, d] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
    const q = [0, 1].map(
      (i) => 0.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t ** 3),
    );
    const e = [0, 1].map((i) => 0.5 * (c[i] - a[i] + 2 * (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t + 3 * (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t * t));
    const l = Math.hypot(...e) || 1;
    return { q, n: [(-e[1] / l) * side, (e[0] / l) * side] };
  };
  const last = points.length - 2;
  return points.slice(1).flatMap((_, k) => {
    const n = Array.isArray(pieces) ? pieces[k] : pieces;
    return Array.from({ length: n + (k === last ? 1 : 0) }, (__, i) => place(k, i / n));
  });
}

/** Places on a contour at distances along it, metres. Between two places the direction is mixed. */
export function walked(places, distances) {
  const long = [0];
  for (let k = 1; k < places.length; k++) long.push(long[k - 1] + Math.hypot(places[k].q[0] - places[k - 1].q[0], places[k].q[1] - places[k - 1].q[1]));
  return distances.map((s) => {
    let k = 1;
    while (k < long.length - 1 && long[k] < s) k++;
    const t = Math.min(1, Math.max(0, (s - long[k - 1]) / (long[k] - long[k - 1] || 1)));
    const mix = (key) => [0, 1].map((i) => places[k - 1][key][i] + (places[k][key][i] - places[k - 1][key][i]) * t);
    const n = mix('n');
    const l = Math.hypot(...n) || 1;
    return { q: mix('q'), n: n.map((v) => v / l) };
  });
}
/** How long a contour is, metres. */
export const lengthOf = (places) => places.reduce((sum, { q }, k) => (k ? sum + Math.hypot(q[0] - places[k - 1].q[0], q[1] - places[k - 1].q[1]) : 0), 0);

/** A rectangle round the origin with rounded corners. */
export const oblong = (wide, high, radius, steps = 3) => outline(
  [[-wide / 2, -high / 2, radius], [wide / 2, -high / 2, radius], [wide / 2, high / 2, radius], [-wide / 2, high / 2, radius]], steps);

/** A circle round (u, v) as an outline. */
export const circle = (radius, count = 24, [u, v] = [0, 0]) => Array.from({ length: count }, (_, k) => {
  const n = [Math.cos((k / count) * 2 * Math.PI), Math.sin((k / count) * 2 * Math.PI)];
  return { q: [u + n[0] * radius, v + n[1] * radius], n };
});
/** An oval round the origin, `a` wide to each side and `b` high. */
export const oval = (a, b, count = 12) => circle(1, count).map(({ n: [c, s] }) => ({ q: [a * c, b * s], n: unit([c * b, s * a]) }));
/** The same outline somewhere else. */
export const shifted = (shape, [u, v]) => shape.map(({ q, n }) => ({ q: [q[0] + u, q[1] + v], n }));
/** Points [u, v] all the way round an outline, about `apart` metres from one another or closer: for strips on a surface that is a little curved. */
export const paced = (shape, apart) => shape.flatMap(({ q }, k) => {
  const next = shape[(k + 1) % shape.length].q;
  const n = Math.max(1, Math.round(Math.hypot(next[0] - q[0], next[1] - q[1]) / apart));
  return Array.from({ length: n }, (_, i) => q.map((v, c) => v + ((next[c] - v) * i) / n));
});

/** Triangles between corners { p, n } that are given by number, each turned to face the way its corners do. */
function geometry(places, triangles) {
  const index = [];
  for (const [a, b, c] of triangles) {
    const face = cross(minus(places[b].p, places[a].p), minus(places[c].p, places[a].p));
    if (dot(face, face) < 1e-18) continue;
    const out = add(add(places[a].n, places[b].n), places[c].n);
    index.push(...(dot(face, out) < 0 ? [a, c, b] : [a, b, c]));
  }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(places.flatMap(({ p }) => p)), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(places.flatMap(({ n }) => n)), 3));
  return g;
}

/** A surface through rows of places { p, n }, rows[i][j]. `loop` joins the last row to the first one, `ring` the ends of every row. */
export function net(rows, { loop = false, ring = false } = {}) {
  const wide = rows[0].length;
  const id = (i, j) => (i % rows.length) * wide + (j % wide);
  const triangles = [];
  for (let i = 0; i < rows.length - (loop ? 0 : 1); i++) {
    for (let j = 0; j < wide - (ring ? 0 : 1); j++) {
      const [a, b, c, d] = [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)];
      const [p, q, r, s] = [a, b, c, d].map((k) => rows[Math.floor(k / wide)][k % wide].p);
      const [one, other] = [minus(p, r), minus(q, s)];
      triangles.push(...(dot(one, one) <= dot(other, other) ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]));
    }
  }
  return geometry(rows.flat(), triangles);
}

/** A flat face inside a ring of places { p }, all facing `n`. */
export function lid(ring, n, holes = []) {
  const [u, v] = Math.abs(n[1]) > 0.9 ? [[1, 0, 0], cross(n, [1, 0, 0])] : [unit(cross([0, 1, 0], n)), unit(cross(n, cross([0, 1, 0], n)))];
  const all = [ring, ...holes].map((loop) => loop.filter(({ p }, k) => k === 0 || Math.hypot(...minus(p, loop[k - 1].p)) > 1e-7));
  const flat = all.map((loop) => loop.map(({ p }) => new THREE.Vector2(dot(p, u), dot(p, v))));
  const places = all.flat().map(({ p }) => ({ p, n }));
  return geometry(places, THREE.ShapeUtils.triangulateShape(flat[0], flat.slice(1)));
}

/** The places of a quarter round that leads from an outline to a flat face inside it: { out, up, n: [along the outline's own direction, up] }. */
const quarter = (round, steps) => Array.from({ length: steps + 1 }, (_, k) => {
  const a = (k / steps) * (Math.PI / 2);
  return { out: -round * (1 - Math.cos(a)), up: round * Math.sin(a), n: [Math.cos(a), Math.sin(a)] };
});

/** An outline moved outwards by `out` and up to the height z, its places facing out and up as n says. */
const ringOf = (shape, out, z, n) => shape.map(
  ({ q, n: side }) => ({ p: [q[0] + side[0] * out, q[1] + side[1] * out, z], n: unit([side[0] * n[0], side[1] * n[0], n[1]]) }),
);

/**
 * A plate cut to an outline (see outline()), standing on z = 0 and facing +z: `high` metres thick, its front edge rounded by `round`. Its back is open. The
 * corners of the outline need a larger radius than `round`. `holes` are outlines of openings in its face, whose edges are rounded in the same way and go down
 * by `deep`.
 */
export function slab(shape, { high, round = 0.001, steps = 2, holes = [], deep = 0.004 }) {
  const rings = [ringOf(shape, 0, 0, [1, 0]), ...quarter(round, steps).map(({ out, up, n }) => ringOf(shape, out, high - round + up, n))];
  const inner = holes.map((hole) => [
    ...quarter(round, steps).reverse().map(({ out, up, n }) => ringOf(hole, -out, high - round + up, [-n[0], n[1]])),
    ringOf(hole, 0, high - round - deep, [-1, 0]),
  ]);
  return [net(rings, { ring: true }), lid(rings.at(-1), [0, 0, 1], inner.map(([edge]) => edge)), ...inner.map((edge) => net(edge, { ring: true }))];
}

/**
 * A strip with the cross-section `profile` that follows an outline: the frame round a screen, the lip of a pocket. The profile is a contour whose two numbers
 * are how far it stands outside the outline and how high above the paper.
 */
export const moulding = (shape, profile, { closed = true } = {}) => net(shape.map(({ q, n }) => profile.map(({ q: [out, up], n: [a, b] }) => (
  { p: [q[0] + n[0] * out, q[1] + n[1] * out, up], n: [n[0] * a, n[1] * a, b] }))), { loop: closed });

/** A contour of [radius, height] turned round the z axis. With a line that runs from the middle outwards, `flip` it if it looks into the shape. */
export const spun = (profile, segments, { from = 0, to = 2 * Math.PI } = {}) => {
  const whole = to - from > 2 * Math.PI - 1e-6;
  return net(Array.from({ length: segments + (whole ? 0 : 1) }, (_, k) => {
    const a = from + ((to - from) * k) / segments;
    return profile.map(({ q: [r, z], n: [out, up] }) => ({ p: [r * Math.cos(a), r * Math.sin(a), z], n: [out * Math.cos(a), out * Math.sin(a), up] }));
  }), { loop: whole });
};

/**
 * A surface through a row of contours that all have the same number of places. `lay(k, u, v)` puts the place [u, v] of contour number k into space: it returns
 * [x, y, z], and may bend and squeeze the contour as it likes. Which way the surface faces is worked out from that. `ring` is for closed contours, `loop` joins
 * the last one to the first.
 */
export function loft(contours, lay, { loop = false, ring = false } = {}) {
  const H = 1e-5;
  const last = contours.length - 1;
  const at = (k, j) => lay(k, ...contours[k][j].q);
  return net(contours.map((row, k) => row.map(({ q: [u, v], n: [a, b] }, j) => {
    const p = lay(k, u, v);
    const [before, after] = loop ? [k ? k - 1 : last, k === last ? 0 : k + 1] : [Math.max(0, k - 1), Math.min(last, k + 1)];
    const along = minus(at(after, j), at(before, j));
    const round = minus(lay(k, u - b * H, v + a * H), p);
    const out = cross(along, round);
    const want = minus(lay(k, u + a * H, v + b * H), p);
    const l = Math.hypot(...out);
    return { p, n: l < 1e-14 ? unit(want) : out.map((c) => (c / l) * (dot(out, want) < 0 ? -1 : 1)) };
  })), { loop, ring });
}

/**
 * A box round the origin with all its edges rounded by `r` in `steps` pieces, for buttons, housings and trims. `without` names sides that nobody sees and that
 * are left out: any of +x -x +y -y +z -z.
 */
export function block(wide, high, deep, r, { steps = 1, without = [] } = {}) {
  const half = [wide / 2, high / 2, deep / 2].map((v) => v - r);
  const arc = [-1, 1].flatMap((side) => Array.from({ length: steps + 1 }, (_, k) => [side, Math.tan(((side < 0 ? k / steps - 1 : k / steps) * Math.PI) / 4)]));
  return ['+x', '-x', '+y', '-y', '+z', '-z'].filter((name) => !without.includes(name)).map((name) => {
    const f = 'xyz'.indexOf(name[1]);
    const [s, t] = [(f + 1) % 3, (f + 2) % 3];
    const sign = name[0] === '+' ? 1 : -1;
    return net(arc.map(([a, ta]) => arc.map(([b, tb]) => {
      const [n, p] = [[0, 0, 0], [0, 0, 0]];
      [n[f], n[s], n[t]] = [sign, ta, tb];
      const d = unit(n);
      [p[f], p[s], p[t]] = [sign * half[f], a * half[s], b * half[t]];
      return { p: add(p, d, r), n: d };
    })));
  });
}

/**
 * A pipe along points [x, y, z] with a bend between them unless `straight`. `radius` is a number or a function of the share of the way, `flat` how much thinner
 * it is in the direction `up`.
 */
export function pipe(points, radius, { sides = 8, steps = points.length * 4, closed = false, up = [0, 1, 0], flat = 1, caps = false } = {}) {
  const line = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed, 'centripetal');
  const r = typeof radius === 'function' ? radius : () => radius;
  const count = closed ? steps : steps + 1;
  const rows = Array.from({ length: count }, (_, k) => {
    const t = k / steps;
    const [p, along] = [line.getPointAt(t).toArray(), line.getTangentAt(t).toArray()];
    const side = unit(cross(up, along));
    const over = cross(along, side);
    return Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * 2 * Math.PI;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      return { p: p.map((v, q) => v + r(t) * (side[q] * c + over[q] * s * flat)), n: unit(side.map((v, q) => v * c * flat + over[q] * s)) };
    });
  });
  const parts = [net(rows, { ring: true, loop: closed })];
  const ends = caps && !closed ? [[rows[0], 0, -1], [rows.at(-1), 1, 1]] : [];
  return [...parts, ...ends.map(([row, end, way]) => lid(row, line.getTangentAt(end).toArray().map((v) => v * way)))];
}

/**
 * A plump shape over an outline, like a cushion or the pad of a steering wheel: `sides` are steps from its edge to its middle, each [share of the outline's
 * size, height].
 */
export function plump(shape, sides) {
  const rows = sides.map(() => shape);
  const top = sides.at(-1);
  const g = loft(rows, (k, u, v) => [u * sides[k][0], v * sides[k][0], sides[k][1]], { ring: true });
  return top[0] > 0 ? [g, lid(shape.map(({ q }) => ({ p: [q[0] * top[0], q[1] * top[0], top[1]] })), [0, 0, 1])] : [g];
}

// ---------------------------------------------------------------- lines on surfaces
/**
 * A strip that lies on a surface along a line of points: `ups` says which way the surface faces, for all points or for each. `across` lists its columns, each
 * [metres to the right of the line, metres above the surface, how much it leans to the right, colour]. Colours are ordinary sRGB numbers.
 */
export function strip(path, ups, across, { closed = false } = {}) {
  const last = path.length - 1;
  const g = net(path.map((p, k) => {
    const n = unit(Array.isArray(ups[0]) ? ups[k] : ups);
    const [before, after] = closed ? [path[k ? k - 1 : last], path[k === last ? 0 : k + 1]] : [path[Math.max(0, k - 1)], path[Math.min(last, k + 1)]];
    const side = unit(cross(minus(after, before), n));
    return across.map(([off, high, tip]) => ({ p: p.map((v, i) => v + side[i] * off + n[i] * high), n: unit(n.map((v, i) => v + side[i] * tip)) }));
  }), { loop: closed });
  const colours = across.map(([, , , hex]) => new THREE.Color(hex).toArray());
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(path.flatMap(() => colours.flat())), 3));
  return g;
}

/** The gap between two parts, `wide` metres, drawn on a surface of the colour `hex`: dark, with lips that are rolled over on both sides. */
export const gap = (path, ups, hex, { wide = 0.0026, closed = false, dark = 0x0c0c0d } = {}) => strip(path, ups, [
  [-wide * 1.15, 0.0003, 0, hex], [-wide * 0.55, 0.0003, 0.55, hex], [-wide * 0.45, 0.0003, 0, dark], [wide * 0.45, 0.0003, 0, dark],
  [wide * 0.55, 0.0003, -0.55, hex], [wide * 1.15, 0.0003, 0, hex],
], { closed });

// ---------------------------------------------------------------- printed on things
const plain = new Font(700);

/** Words of capitals and figures `height` metres high round the origin, flat and facing +z: the print on buttons. */
export function words(text, height, { gap = 0.06, smooth = 2 } = {}) {
  const path = new THREE.ShapePath();
  path.subPaths = plain.outlines(text, height, { gap, smooth }).map((loop) => new THREE.Path(loop.map(([x, y]) => new THREE.Vector2(x, y - height / 2))));
  const g = new THREE.ShapeGeometry(path.toShapes(false), 1);
  g.deleteAttribute('uv');
  return g;
}

/** A line of even width through points [u, v], flat and facing +z: for the signs on switches. */
export function stroke(points, width, { closed = false } = {}) {
  const n = points.length;
  const rows = points.map((q, k) => {
    const [a, b] = closed ? [points[(k + n - 1) % n], points[(k + 1) % n]] : [points[Math.max(0, k - 1)], points[Math.min(n - 1, k + 1)]];
    const one = unit([q[0] - a[0], q[1] - a[1], 0]);
    const two = unit([b[0] - q[0], b[1] - q[1], 0]);
    const d = closed || (k && k < n - 1) ? unit(add(one, two)) : k ? one : two;
    const reach = (width / 2) / Math.max(0.35, k && k < n - 1 ? Math.abs(dot(d, two)) : 1);
    return [1, -1].map((s) => ({ p: [q[0] - d[1] * s * reach, q[1] + d[0] * s * reach, 0], n: [0, 0, 1] }));
  });
  return net(rows, { loop: closed });
}

// ---------------------------------------------------------------- putting them in their place
/**
 * Where a sheet of paper stands in front of somebody in the seats: u runs to his right, v up, and what is drawn above the paper (+z) comes towards him. `lean`
 * tips the paper so that it looks up from level, `turn` turns it towards the left side of the vehicle, `roll` turns it clockwise as he sees it. Radians.
 */
export const paper = (at, { lean = 0, turn = 0, roll = 0 } = {}) => new THREE.Matrix4().makeTranslation(...at)
  .multiply(new THREE.Matrix4().makeRotationY(-turn))
  .multiply(new THREE.Matrix4().makeRotationX(lean))
  .multiply(new THREE.Matrix4().makeRotationY(Math.PI))
  .multiply(new THREE.Matrix4().makeRotationZ(-roll));

/** Puts parts that were drawn on paper in their place: see paper(). Returns a list. */
export function facing(parts, at, how) {
  const m = paper(at, how);
  return [parts].flat(Infinity).map((g) => g.applyMatrix4(m));
}

/** Moves parts, and turns them by radians about x, y and z before that. */
export function placed(parts, at, turn = [0, 0, 0], order = 'XYZ') {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn, order)), new THREE.Vector3(1, 1, 1),
  );
  return [parts].flat(Infinity).map((g) => g.applyMatrix4(m));
}
