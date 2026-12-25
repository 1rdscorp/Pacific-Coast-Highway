// Building blocks for the trailer: bars, rails, pipes, plates and large painted sheets. Every one returns a list of shapes that
// already have the colour of their paint, so parts of many colours can share one material and one draw call.
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, extrude, put, THREE } from '../lib.mjs';
import { boxFaces, paint } from '../parts/roadside.mjs';
import { lerp } from '../shared/curves.mjs';
import { mirrored, vec } from '../shared/skin.mjs';
import { sheet, turned } from '../shared/solids.mjs';
import { CORNER, HALF, NOSE } from './plan.mjs';

const { cross, dot, minus, unit } = vec;

/** Colour as three numbers the way light adds up (linear), which is what the points of a model store. */
export const rgb = (hex) => new THREE.Color(hex).toArray();
export const blend = (a, b, t) => a.map((v, k) => lerp(v, b[k], t));

/** A number between 0 and 1 that looks random but is always the same for the same k. */
export const chance = (k) => {
  const h = Math.sin(k * 91.17 + 12.9) * 43758.5453;
  return h - Math.floor(h);
};

/** Shares corners between triangles where place, direction, colour and picture agree. */
export const weld = (list) => list.map((g) => mergeVertices(g, 1e-5));
/** The same parts on both sides of the trailer. */
export const both = (list) => weld(list).flatMap((g) => [g, mirrored(g)]);

/** Puts lists of parts together that are sorted by material: { metal: [...], dark: [...] }. */
export function gather(...sets) {
  const all = {};
  for (const set of sets) for (const [name, list] of Object.entries(set)) (all[name] ??= []).push(...list);
  return all;
}

/** A bar from x[0] to x[1], y[0] to y[1] and z[0] to z[1]. `faces` names the ones to keep, such as '+x', when some cannot be seen. */
export function bar(hex, x, y, z, ...faces) {
  const [[w, a], [h, b], [d, c]] = [x, y, z].map(([p, q]) => [Math.abs(q - p), (p + q) / 2]);
  const g = box(w, h, d, a, b, c);
  return paint(hex, faces.length ? boxFaces(g, ...faces) : g);
}

/** A flat plate cut to an outline. `plane` says what the outline's two numbers are: 'zy' (seen from the side), 'xy' or 'xz' (from above). */
export function plate(hex, outline, thick, plane, where, holes = []) {
  const g = extrude(outline, thick, { holes });
  if (plane === 'zy') put(g, where, 0, 0, 0, -Math.PI / 2);
  else if (plane === 'xz') put(g, 0, where, 0, Math.PI / 2);
  else put(g, 0, 0, where);
  return paint(hex, g);
}

/**
 * A beam with a closed cross-section, from `from` to `to` along an axis. The outline's two numbers are the other two axes in the
 * order x, y, z, except along x, where they are z and y. Rounded edges shine evenly; edges sharper than `crease` stay sharp.
 */
export function beam(hex, outline, axis, from, to, { crease = 0.7, caps = true } = {}) {
  const place = { x: ([z, y], s) => [s, y, z], y: ([x, z], s) => [x, s, z], z: ([x, y], s) => [x, y, s] }[axis];
  const middle = [0, 1].map((k) => outline.reduce((sum, p) => sum + p[k], 0) / outline.length);
  const ends = [from, to].map((s) => ({ s, c: place(middle, s) }));
  const rows = ends.map(({ s }) => [...outline, outline[0]].map((q) => place(q, s)));
  const parts = [sheet(rows, (p, n) => dot(n, minus(p, place(middle, axis === 'x' ? p[0] : axis === 'y' ? p[1] : p[2]))), crease)];
  if (caps) {
    const faces = THREE.ShapeUtils.triangulateShape(outline.map(([a, b]) => new THREE.Vector2(a, b)), []);
    for (const { s } of ends) {
      const mesh = new Mesh();
      const look = Math.sign(s - (from + to) / 2);
      const n = { x: [look, 0, 0], y: [0, look, 0], z: [0, 0, look] }[axis];
      for (const f of faces) {
        const [a, b, c] = f.map((k) => place(outline[k], s));
        const out = dot(cross(minus(b, a), minus(c, a)), n) > 0;
        mesh.piece((out ? [a, b, c] : [a, c, b]).map((p) => ({ p, n, c: [1, 1, 1] })));
      }
      const g = mesh.geometry();
      g.deleteAttribute('uv');
      parts.push(g);
    }
  }
  return paint(hex, parts);
}

/** A pipe or a bent rod through points, with mitred corners. `sides` is 4 for a square bar. */
export function pipe(hex, points, radius, sides = 6, { ends = true, turn = 0 } = {}) {
  const ways = points.slice(1).map((p, k) => unit(minus(p, points[k])));
  let side = unit(cross(ways[0], Math.abs(ways[0][1]) > 0.9 ? [0, 0, 1] : [0, 1, 0]));
  const rings = points.map((c, k) => {
    const way = ways[Math.max(0, k - 1)];
    side = unit(minus(side, way.map((v) => v * dot(side, way)))); // turned along with the pipe, but never twisted
    const up = cross(way, side);
    const cut = unit(way.map((v, i) => v + (ways[k] ?? way)[i])); // the corner is cut half way between both directions
    return Array.from({ length: sides + 1 }, (_, i) => {
      const a = turn + ((i % sides) / sides) * 2 * Math.PI;
      const out = side.map((v, q) => v * Math.cos(a) + up[q] * Math.sin(a));
      const slide = -dot(out, cut) / dot(way, cut);
      return c.map((v, q) => v + (out[q] + way[q] * slide) * radius);
    });
  });
  if (ends) {
    rings.unshift(rings[0].map(() => points[0]));
    rings.push(rings[0].map(() => points.at(-1)));
  }
  const middle = (p) => points.reduce((best, c) => (Math.hypot(...minus(p, c)) < Math.hypot(...minus(p, best)) ? c : best));
  return paint(hex, sheet(rings, (p, n) => dot(n, minus(p, middle(p))), sides > 5 ? 1.2 : 0.5));
}

/**
 * Something round: a profile of [radius, along] points turned round an axis through `at`. `inside` is for tubes seen from within,
 * and a flat disc looks along the axis (1) or against it (-1).
 */
export function round(hex, profile, segments, axis, at, { crease = 0.6, inside = false, look = 0 } = {}) {
  const g = turned(profile, segments, { crease, facing: (p, n) => (look ? look * n[0] : (inside ? -1 : 1) * outward(profile, p, n)) });
  if (axis === 'y') g.rotateZ(Math.PI / 2);
  else if (axis === 'z') g.rotateY(-Math.PI / 2);
  return paint(hex, put(g, ...at));
}
/** Away from the middle of the shape, which also tells which way its flat ends look. */
function outward(profile, p, n) {
  const xs = profile.map(([, x]) => x);
  const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
  return n[0] * (p[0] - middle) + n[1] * p[1] + n[2] * p[2];
}

/** Changes the colour of every point: look([r, g, b], [x, y, z]) returns the new one. */
export function tint(list, look) {
  for (const g of list) {
    const { color, position } = g.attributes;
    for (let k = 0; k < color.count; k++) {
      const [c, p] = [color, position].map((a) => [a.getX(k), a.getY(k), a.getZ(k)]);
      color.setXYZ(k, ...look(c, p));
    }
  }
  return list;
}

/** Lets points look a little more in a direction than they do, by adding it to the way they look. `where` picks them by place and look. */
export function lean(list, [x, y, z], where = () => true) {
  for (const { attributes: { position: p, normal: n } } of list) {
    for (let k = 0; k < n.count; k++) {
      const look = [n.getX(k), n.getY(k), n.getZ(k)];
      if (where([p.getX(k), p.getY(k), p.getZ(k)], look)) n.setXYZ(k, ...unit([look[0] + x, look[1] + y, look[2] + z]));
    }
  }
  return list;
}

/** Collects triangles with everything that a point can have. */
class Mesh {
  lists = { position: [], normal: [], color: [], uv: [], uv1: [] };
  count = 0;

  /** A flat piece with straight edges; its corners run round it against the clock, seen from outside. */
  piece(corners) {
    for (let k = 2; k < corners.length; k++) for (const c of [corners[0], corners[k - 1], corners[k]]) this.corner(c);
  }

  corner({ p, n, c, uv = [0, 0], uv1 = null }) {
    this.lists.position.push(...p);
    this.lists.normal.push(...n);
    this.lists.color.push(...c);
    this.lists.uv.push(...uv);
    if (uv1) this.lists.uv1.push(...uv1);
    this.count++;
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [name, list] of Object.entries(this.lists)) {
      if (list.length) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), name.startsWith('uv') ? 2 : 3));
    }
    g.setIndex([...Array(this.count).keys()]);
    return g;
  }
}

/** The part of a flat outline on one side of a line: where height(point) times `sign` is not negative. */
function half(points, height, sign) {
  const heights = points.map((p) => height(p) * sign).map((h) => (Math.abs(h) < 1e-9 ? 0 : h));
  return points.flatMap((p, k) => {
    const next = (k + 1) % points.length;
    const [a, b] = [heights[k], heights[next]];
    const cut = a * b < 0 ? [[0, 1].map((i) => lerp(p[i], points[next][i], a / (a - b)))] : [];
    return a >= 0 ? [p, ...cut] : cut;
  });
}

/**
 * A large sheet, drawn flat: `us` and `vs` are the places of its grid, metres, and `lines` are functions v = line(u) along which
 * it is cut, so that painted bands have clean edges at any distance. corner(u, v, band, column) says where a point is in space
 * and what it looks like; `band` is the first line that lies above it, or lines.length.
 * With `flip` the sheet is seen from its other side.
 */
export function panel(us, vs, lines, corner, flip = false) {
  const mesh = new Mesh();
  for (let i = 0; i < us.length - 1; i++) {
    const [u0, u1] = [us[i], us[i + 1]];
    const heights = lines.map((line) => {
      const [a, b] = [line(u0), line(u1)];
      return ([u, v]) => v - lerp(a, b, (u - u0) / (u1 - u0));
    });
    for (let j = 0; j < vs.length - 1; j++) {
      let rest = [[u0, vs[j]], [u1, vs[j]], [u1, vs[j + 1]], [u0, vs[j + 1]]];
      for (let band = 0; band <= lines.length && rest.length > 2; band++) {
        const h = heights[band];
        const part = h ? half(rest, h, -1) : rest;
        if (part.length > 2 && size(part) > 1e-8) mesh.piece((flip ? [...part].reverse() : part).map(([u, v]) => corner(u, v, band, i)));
        if (h) rest = half(rest, h, 1);
      }
    }
  }
  return mesh.geometry();
}
const size = (points) => Math.abs(points.reduce((s, [a, b], k) => {
  const [c, d] = points[(k + 1) % points.length];
  return s + a * d - b * c;
}, 0)) / 2;

/** Stations for rail() on the straight side, from front to rear, and round the front corner to the middle of the nose. */
export const along = (...zs) => zs.map((z) => ({ at: [INNER, z], out: [1, 0], way: NOSE - z }));
export const aroundFront = (steps = 6) => [
  { at: [0, NOSE - CORNER], out: [0, 1], way: -INNER - 0.19 },
  ...Array.from({ length: steps + 1 }, (_, k) => {
    const a = (1 - k / steps) * (Math.PI / 2);
    return { at: [INNER, NOSE - CORNER], out: [Math.cos(a), Math.sin(a)], way: -0.19 * Math.sin(a) + CORNER };
  }),
];
/** Middle of the arc of the front corners, from the middle of the trailer. */
const INNER = HALF - CORNER;

/**
 * A rail round the trailer. `outline(z)` gives the points of its cross-section from the top down the outside, [out, y], where `out`
 * is measured from the middle of the trailer as on the straight side. `looks[k]` says what lies between points k and k + 1:
 * { hex, rivets }, or a function of z that returns it, with `to` for another material than metal. Rivets are { at, big }: a row at
 * the share `at` of the strip's height, `big` times the usual size.
 */
export function rail(outline, stations, looks, crease = 0.6) {
  const meshes = {};
  const steady = Math.cos(crease);
  const faces = (q) => q.slice(1).map((b, k) => unit([q[k][1] - b[1], b[0] - q[k][0], 0]));
  const slices = stations.map((s) => {
    const q = outline(s.at[1]);
    return { ...s, q, n: faces(q) };
  });
  for (let j = 0; j < slices.length - 1; j++) {
    const [a, b] = [slices[j], slices[j + 1]];
    looks.forEach((look, k) => {
      const { hex, to = 'metal', rivets } = typeof look === 'function' ? look((a.at[1] + b.at[1]) / 2) : look;
      const c = rgb(hex);
      const corner = ({ at, out, way, q, n }, i) => {
        const next = n[i === k ? k - 1 : k + 1];
        const [nx, ny] = next && dot(next, n[k]) > steady ? unit([n[k][0] + next[0], n[k][1] + next[1], 0]) : n[k];
        const far = q[i][0] - INNER;
        const uv = rivets ? riveted(rivets, i - k, Math.hypot(q[k + 1][0] - q[k][0], q[k + 1][1] - q[k][1]), way) : [0, 0];
        return { p: [at[0] + out[0] * far, q[i][1], at[1] + out[1] * far], n: [nx * out[0], ny, nx * out[1]], c, uv };
      };
      (meshes[to] ??= new Mesh()).piece([corner(a, k), corner(a, k + 1), corner(b, k + 1), corner(b, k)]);
    });
  }
  return Object.fromEntries(Object.entries(meshes).map(([name, m]) => [name, [m.geometry()]]));
}

/** Width of the picture of the rivets, metres, and where its left column stands in it, as a share. See pictures.mjs. */
export const RIVETS = { size: 0.4064, column: 0.446, middle: 0.5 };
/** The place in that picture for a strip with one row of rivets running along it. `side` is 0 at its upper edge and 1 at the lower. */
function riveted({ at = 0.5, big = 1 }, side, width, way) {
  return [RIVETS.column + ((side - at) * width) / (RIVETS.size * big), way / (RIVETS.size * big)];
}

