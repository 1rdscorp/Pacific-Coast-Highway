// Makes a plain copy of a fine shape, for the view from further away, with as few triangles as will do if its surface may move by some millimetres.
// The two ends of an edge are drawn together into one corner, over and over again, first where that shows least. Every corner knows the planes of all
// the triangles that it stands for, and how far away from them it is on average (after Garland and Heckbert, 1997).
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE } from '../lib.mjs';
import { vec } from './skin.mjs';

const { cross, dot, minus, unit } = vec;

// ---------------------------------------------------------------- planes
// The squares of the distances from a place to any number of planes, each with its weight, take ten numbers that can be added up. The eleventh is
// the weight of all of them.

/** The plane through p that faces along n. It weighs as much as n is long. */
function plane(n, p) {
  const weight = Math.hypot(...n);
  const [a, b, c] = unit(n);
  const d = -dot([a, b, c], p);
  return [a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d, 1].map((v) => v * weight);
}
const added = (q, r) => q.map((v, k) => v + r[k]);
/** The average square of the distances from a place. */
const square = ([aa, ab, ac, ad, bb, bc, bd, cc, cd, dd, weight], [x, y, z]) => (
  Math.max(0, aa * x * x + bb * y * y + cc * z * z + dd + 2 * (ab * x * y + ac * x * z + bc * y * z + ad * x + bd * y + cd * z)) / weight);

/** The place that is nearest to all of the planes, or null if they do not say clearly where that is, as on a flat sheet or along a straight edge. */
function nearest([aa, ab, ac, ad, bb, bc, bd, cc, cd]) {
  const m = new THREE.Matrix3().set(aa, ab, ac, ab, bb, bc, ac, bc, cc);
  if (Math.abs(m.determinant()) < 1e-3 * Math.abs(aa * bb * cc)) return null;
  return new THREE.Vector3(-ad, -bd, -cd).applyMatrix3(m.invert()).toArray();
}

// ---------------------------------------------------------------- the shape
const pairs = ([a, b, c]) => [[a, b], [b, c], [c, a]];
const nameOf = (a, b) => (a < b ? `${a} ${b}` : `${b} ${a}`);
const facing = (p, q, r) => cross(minus(q, p), minus(r, p));

/** The corners of a shape, each once, its triangles as numbers of corners, and which of the groups each of them belongs to. */
function taken(shape, groups) {
  const g = mergeVertices(new THREE.BufferGeometry().setAttribute('position', shape.attributes.position).setIndex(shape.index), 1e-4);
  const { position } = g.attributes;
  const at = Array.from({ length: position.count }, (_, k) => [position.getX(k), position.getY(k), position.getZ(k)]);
  const faces = Array.from({ length: g.index.count / 3 }, (_, k) => [0, 1, 2].map((i) => g.index.getX(k * 3 + i)));
  return { at, ...whole(faces, faces.map((_, k) => groups.findIndex(({ start, count }) => k * 3 >= start && k * 3 < start + count))) };
}
/** Leaves out triangles that have shrunk to a line or a point. */
function whole(faces, group) {
  const kept = [...faces.keys()].filter((k) => new Set(faces[k]).size === 3);
  return { faces: kept.map((k) => faces[k]), group: kept.map((k) => group[k]) };
}

/**
 * A rim has to stay where it is, or gaps would open where one shape ends beside another. So a place that is off its edges costs so many times as much as
 * one that is off a square over them.
 */
const RIM = 4;

/** For every corner the planes of its triangles, and those that hold the rim, or the line between two groups. */
function planes(at, faces, group) {
  const own = at.map(() => new Array(11).fill(0));
  const sides = new Map();
  faces.forEach((face, i) => {
    const n = facing(...face.map((k) => at[k]));
    if (dot(n, n) < 1e-20) return;
    for (const k of face) own[k] = added(own[k], plane(n, at[k]));
    for (const [a, b] of pairs(face)) sides.set(nameOf(a, b), [...(sides.get(nameOf(a, b)) ?? []), { a, b, n, of: group[i] }]);
  });
  for (const [side, ...more] of sides.values()) {
    if (more.length && more.every(({ of }) => of === side.of)) continue;
    const { a, b, n } = side;
    const along = minus(at[b], at[a]);
    for (const across of [n, cross(n, along)]) { // two planes that meet in the edge
      const held = plane(unit(across).map((v) => v * RIM * dot(along, along)), at[a]);
      held[10] = 0; // their weight counts against the place, and not towards the average
      for (const k of [a, b]) own[k] = added(own[k], held);
    }
  }
  return own;
}

/** Where the ends a and b of an edge would best meet, and what that costs, `dear` times as much as elsewhere. Among places that are equally good the middle is. */
function meeting(at, own, a, b, dear) {
  const [p, q, all] = [at[a], at[b], added(own[a], own[b])];
  const middle = p.map((v, k) => (v + q[k]) / 2);
  const long = Math.hypot(...minus(p, q));
  const corner = nearest(all);
  const places = [middle, p, q, ...(corner && Math.hypot(...minus(corner, middle)) < 2 * long ? [corner] : [])];
  const costs = places.map((place) => dear * square(all, place));
  const least = Math.min(...costs);
  return { a, b, all, place: places[costs.findIndex((cost) => cost <= least + 1e-12)], cost: least, long };
}

/** Draws together as many edges as can be without one getting in the way of another. Returns the triangles as they are then. `dear` are the prices of the triangles, see meeting(). */
function drawnTogether(at, own, faces, most, dear) {
  const round = at.map(() => []); // the triangles round every corner
  faces.forEach((face, k) => face.forEach((corner) => round[corner].push(k)));
  const edges = new Map(faces.flatMap(pairs).map(([a, b]) => [nameOf(a, b), [a, b]]));
  const price = round.map((own) => Math.max(1, ...own.map((k) => dear[k])));
  const list = [...edges.values()].map(([a, b]) => meeting(at, own, a, b, Math.max(price[a], price[b]))).filter(({ cost }) => cost < most).sort((p, q) => p.cost - q.cost || p.long - q.long);
  const busy = new Set();
  const left = [...faces];
  for (const { a, b, all, place } of list) {
    const near = [...new Set([...round[a], ...round[b]])];
    if (near.some((k) => faces[k].some((corner) => busy.has(corner)))) continue;
    // corners beside the edge that belong to no triangle on it: the sheet would be folded onto itself
    const [besideA, besideB] = [a, b].map((end) => new Set(round[end].flatMap((k) => faces[k])));
    const onIt = near.filter((k) => faces[k].includes(a) && faces[k].includes(b));
    if ([...besideA].filter((k) => besideB.has(k)).length > onIt.length + 2) continue;
    const turns = near.some((k) => {
      if (onIt.includes(k)) return false;
      const [before, after] = [faces[k].map((c) => at[c]), faces[k].map((c) => (c === a || c === b ? place : at[c]))].map((corners) => facing(...corners));
      return dot(before, after) < 0.3 * Math.hypot(...before) * Math.hypot(...after);
    });
    if (turns) continue;
    for (const k of near) {
      faces[k].forEach((corner) => busy.add(corner));
      left[k] = faces[k].map((corner) => (corner === b ? a : corner));
    }
    [at[a], own[a]] = [place, all];
  }
  return left;
}

/**
 * `off` is how far the surface may move on average, metres. Edges where it bends by more than `crease` radians stay sharp. Colours and pictures are lost.
 * With `groups` [{ start, count }], as mergeGeometries() makes them, parts of a shape stay apart, and no gaps open between them. The copy has the same groups.
 * A group may have an `off` of its own.
 */
export function coarser(shape, off, crease = 0.6, groups = []) {
  let { at, faces, group } = taken(shape, groups);
  const own = planes(at, faces, group);
  for (let before = Infinity; faces.length < before;) {
    before = faces.length;
    ({ faces, group } = whole(drawnTogether(at, own, faces, off ** 2, group.map((g) => (off / (groups[g]?.off ?? off)) ** 2)), group));
  }
  const sorted = [...faces.keys()].sort((a, b) => group[a] - group[b]);
  const position = new THREE.BufferAttribute(Float32Array.from(sorted.flatMap((k) => faces[k]).flatMap((k) => at[k])), 3);
  const plain = new THREE.BufferGeometry().setAttribute('position', position);
  groups.forEach((_, i) => plain.addGroup(3 * group.filter((g) => g < i).length, 3 * group.filter((g) => g === i).length));
  return toCreasedNormals(plain, crease);
}

/** How much surface a shape has, square metres. */
export function surface({ index, attributes: { position } }) {
  const corner = (k) => new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(k) : k);
  const triangle = new THREE.Triangle();
  return Array.from({ length: (index ?? position).count / 3 }, (_, k) => triangle.set(corner(3 * k), corner(3 * k + 1), corner(3 * k + 2)).getArea())
    .reduce((sum, area) => sum + area, 0);
}
