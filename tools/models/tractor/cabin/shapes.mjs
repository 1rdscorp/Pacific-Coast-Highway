// Shapes for the inside of the cab: panels, buttons and frames with rounded edges, and the places they are put in.
//
// Parts of the dashboard are made the way one looks at them, x to the right, y up and z towards the viewer, and then put in their place.
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE } from '../../lib.mjs';
import { evenly } from '../../shared/curves.mjs';
import { sheet } from '../../shared/solids.mjs';

/**
 * A place for a part that one looks at: the matrix from the part's own axes to the truck. Without angles the part stands upright and looks
 * back at the seats. `turn` turns it to the left, towards the driver, `lean` tips it back so that it looks up; both in radians.
 */
export function facing(at, { turn = 0, lean = 0 } = {}) {
  const upright = new THREE.Matrix4().makeRotationY(Math.PI - turn); // x to the right for somebody who looks ahead
  return upright.multiply(new THREE.Matrix4().makeRotationX(-lean)).setPosition(...at);
}

/** Such a place on another one: `x` to the right, `y` up and `z` out from it, turned further by `turn` to its left, `lean` back and `roll` anticlockwise. */
export function on(place, x = 0, y = 0, z = 0, { turn = 0, lean = 0, roll = 0 } = {}) {
  const own = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-lean, -turn, roll, 'YXZ')).setPosition(x, y, z);
  return place.clone().multiply(own);
}

/** Bends flat shapes so that they lie on a hollow of this curvature (1 / radius in metres) from left to right. */
export const bent = (curvature, ...shapes) => shapes.flat(Infinity).map((g) => {
  const { position: p, normal: n } = g.attributes;
  const v = new THREE.Vector3();
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k);
    p.setZ(k, p.getZ(k) + (curvature * x * x) / 2);
    v.fromBufferAttribute(n, k);
    n.setXYZ(k, ...v.setX(v.x - curvature * x * v.z).normalize().toArray());
  }
  return g;
});

/** Puts shapes, or lists of them, in a place. */
export const placed = (place, ...shapes) => shapes.flat(Infinity).map((g) => g.applyMatrix4(place));

// ---------------------------------------------------------------- outlines
// Each is a function of how far inside its edge the line runs, metres, and returns points [x, y] anticlockwise, always as many.

/** A rectangle with round corners. `steps` is the number of pieces in each corner. */
export const rectangle = (w, h, r, steps = 4) => Object.assign((inset = 0) => {
  const [a, b, q] = [w / 2 - inset, h / 2 - inset, Math.max(r - inset, 1e-5)];
  return [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].flatMap(([sx, sy, corner]) => evenly(corner, corner + 1, steps).map((t) => {
    const angle = (t * Math.PI) / 2;
    return [sx * (a - q) + q * Math.cos(angle), sy * (b - q) + q * Math.sin(angle)];
  }));
}, { half: Math.min(w, h) / 2 });

export const circle = (r, sides = 24) => (inset = 0) => (
  evenly(0, 2 * Math.PI, sides).slice(0, -1).map((t) => [(r - inset) * Math.cos(t), (r - inset) * Math.sin(t)]));

/** Any outline of points [x, y], anticlockwise. The line inside it stays parallel to its sides. */
export const shaped = (points) => (inset = 0) => points.map(([x, y], k) => {
  const [before, after] = [points[(k + points.length - 1) % points.length], points[(k + 1) % points.length]];
  const side = ([ax, ay], [bx, by]) => {
    const l = Math.hypot(bx - ax, by - ay) || 1;
    return [-(by - ay) / l, (bx - ax) / l]; // to the left of the way, which is inside
  };
  const [p, q] = [side(before, [x, y]), side([x, y], after)];
  const share = inset / Math.max(0.35, 1 + p[0] * q[0] + p[1] * q[1]);
  return [x + (p[0] + q[0]) * share, y + (p[1] + q[1]) * share];
});

/** The same outline moved aside. */
export const moved = (outline, dx, dy) => (inset) => outline(inset).map(([x, y]) => [x + dx, y + dy]);

// ---------------------------------------------------------------- solids
/** The lids of rectangles with a shorter half side than this, metres, are closed from their middle. */
const BROAD = 0.035;

/**
 * Sweeps a profile round an outline. The profile is a list of [how far inside the outline, how far towards the viewer], from the outside
 * to the middle. `lid` closes the hole that is left in the middle, at that height above the last line; null leaves it open.
 */
export function around(outline, profile, { lid = 0, crease = 0.9 } = {}) {
  const rows = profile.map(([inset, up]) => {
    const line = outline(inset).map(([x, y]) => [x, y, up]);
    return [...line, line[0]];
  });
  const half = outline.half ?? 0;
  if (lid !== null && half > BROAD) { // lines that run along the edges, up to where they meet: light and shade fall better on them
    const [inset, up] = profile.at(-1);
    for (const share of [0.25, 0.6, 1]) {
      const line = outline(inset + (half - inset - 1e-5) * share).map(([x, y]) => [x, y, up + lid * (1 - (1 - share) ** 2)]);
      rows.push([...line, line[0]]);
    }
  } else if (lid !== null) {
    const last = rows.at(-1).slice(0, -1);
    const middle = [0, 1].map((k) => (Math.min(...last.map((p) => p[k])) + Math.max(...last.map((p) => p[k]))) / 2);
    rows.push(rows.at(-1).map(() => [...middle, profile.at(-1)[1] + lid]));
  }
  return sheet(rows, () => 1, crease); // outline and profile run so that its triangles face outwards as they are
}

/** The rounded edge of a profile: from [inset, up] on the side to the front, with radius r. */
export const edge = (r, up, { inset = 0, steps = 2 } = {}) => (
  evenly(0, Math.PI / 2, steps).map((t) => [inset + r * (1 - Math.cos(t)), up - r * (1 - Math.sin(t))]));
/** The same the other way: from the front down into a hole. The hole's own edge is at `inset`. */
export const lip = (r, up, { inset = 0, steps = 2 } = {}) => (
  evenly(0, Math.PI / 2, steps).map((t) => [inset - r + r * Math.sin(t), up - r * (1 - Math.cos(t))]));

/** A box without a back: `d` thick from z = 0, round at the corners (r) and at the front edges (e). `crown` lets its front bulge. */
export const block = (w, h, d, { r = 0.004, e = 0.002, crown = 0, steps = 2, corner = 2 } = {}) => (
  around(rectangle(w, h, Math.max(r, e), corner), [[0, 0], ...edge(e, d, { steps })], { lid: crown }));

/** A knob: a round block. `waist` makes it narrower at its foot. */
export const knob = (r, d, { e = 0.003, sides = 20, waist = 0, crown = 0 } = {}) => (
  around(circle(r, sides), [[waist, 0], ...edge(e, d)], { lid: crown }));

/** A frame round an opening: an outer outline, an inner one, `wide` metres further in, and how far it stands out. It ends `deep` below 0 inside. */
export const frame = (outline, wide, high, { e = 0.0015, deep = 0.004, steps = 1 } = {}) => (
  around(outline, [[0, 0], ...edge(e, high, { steps }), ...lip(e, high, { inset: wide, steps }), [wide, -deep]], { lid: null }));

/**
 * The surface of a box with bulging sides, w by h by d round 0: the place of a point of the plain box, given from -1 to 1 along each axis.
 * `form(x, y, z)` may push it somewhere else, for bolsters, pleats and hollows.
 */
export const pad = (w, h, d, { plump = 5, form = (x, y, z) => [x, y, z] } = {}) => (...q) => {
  const r = q.reduce((sum, v) => sum + Math.abs(v) ** plump, 0) ** (1 / plump);
  return form((q[0] / r) * (w / 2), (q[1] / r) * (h / 2), (q[2] / r) * (d / 2));
};

/**
 * Upholstery: the whole of such a surface. `lines` holds, for x, y and z, where its lines of points run, from -1 to 1; put them close together
 * where it bends. `hidden(x, y, z)`, with places from -1 to 1, says where nobody will see it: triangles with all their corners there are left out.
 */
export function padded(w, h, d, { lines, hidden = null, ...shape }) {
  const [xs, ys, zs] = lines;
  const g = new THREE.BoxGeometry(2, 2, 2, xs.length - 1, ys.length - 1, zs.length - 1);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const p = g.attributes.position;
  const pick = (list, v) => list[Math.round(((v + 1) / 2) * (list.length - 1))];
  const at = (k) => [pick(xs, p.getX(k)), pick(ys, p.getY(k)), pick(zs, p.getZ(k))];
  if (hidden) {
    const { array } = g.index;
    g.setIndex([...array].filter((_, k) => ![0, 1, 2].every((c) => hidden(...at(array[k - (k % 3) + c])))));
  }
  const place = pad(w, h, d, shape);
  for (let k = 0; k < p.count; k++) p.setXYZ(k, ...place(...at(k)));
  const joined = mergeVertices(g, 1e-6);
  joined.computeVertexNormals();
  return joined;
}
