// What is bolted together from sheet metal and beams: the bodies of trucks and trailers, what one sees below them, their lamps and flaps. Everything is made for the
// left half,
// x = 0 and above, unless it is said to be whole. Each gives [shapes, finish] or a list of such entries for write() in levels.mjs.
import { box, put, THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { beam, drum } from '../shared/bars.mjs';
import { words } from '../shared/forms.mjs';
import { sheet, towards, turned } from '../shared/solids.mjs';
import { COLOR, inColor, inSatin } from './finish.mjs';

/**
 * A flat plate that looks aside (+x), back (-z), ahead (+z), up or down: `at` is where it lies on that axis, `u` and `v` from where to where on the other
 * two: [z, y], [x, y] or [x, z].
 */
export function face(way, at, [u0, u1], [v0, v1]) {
  const [wide, high, u, v] = [Math.abs(u1 - u0), Math.abs(v1 - v0), (u0 + u1) / 2, (v0 + v1) / 2];
  const g = new THREE.PlaneGeometry(wide, high);
  g.deleteAttribute('uv');
  if (way === 'side') return put(g, at, v, u, 0, Math.PI / 2);
  if (way === 'back') return put(g, u, v, at, 0, Math.PI);
  if (way === 'ahead') return put(g, u, v, at);
  return put(g, u, at, v, way === 'up' ? -Math.PI / 2 : Math.PI / 2);
}

/**
 * A long body with the same cross-section all the way: `section` [[x, y], ...] from the middle outwards and back to the middle, from z0 to z1. Where it bends by
 * more than half a radian
 * its edge is sharp. `ends` says which ends are closed.
 */
export function prism(section, z0, z1, { ends = [true, true], closed = false } = {}) {
  const loop = closed ? [...section, section[0]] : section;
  const middle = section.reduce((s, [x, y]) => [s[0] + x / section.length, s[1] + y / section.length], [0, 0]);
  const parts = [sheet([z0, z1].map((z) => loop.map(([x, y]) => [x, y, z])), (p, n) => n[0] * (p[0] - middle[0]) + n[1] * (p[1] - middle[1]), 0.5)];
  const shape = () => {
    const g = new THREE.ShapeGeometry(new THREE.Shape(section.map(([x, y]) => new THREE.Vector2(x, y))));
    g.deleteAttribute('uv');
    return g;
  };
  if (ends[0]) parts.push(shape().rotateY(Math.PI).scale(-1, 1, 1).translate(0, 0, z0));
  if (ends[1]) parts.push(shape().translate(0, 0, z1));
  for (const g of parts.slice(1)) facingZ(g, g === parts.at(-1) && ends[1] ? 1 : -1);
  return parts;
}
/** Turns the triangles of a flat shape so that they look ahead or back. */
function facingZ(g, way) {
  const { position: p, normal: n } = g.attributes;
  const i = g.index.array;
  const [a, b, c] = [i[0], i[1], i[2]].map((k) => new THREE.Vector3().fromBufferAttribute(p, k));
  if (b.sub(a).cross(c.sub(a)).z * way < 0) for (let k = 0; k < i.length; k += 3) [i[k + 1], i[k + 2]] = [i[k + 2], i[k + 1]];
  for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, 0, way);
}

/**
 * The left half of a box from y0 to y1 and z0 to z1, `x` to the side, its long upper edge cut off by `cut` so that it catches the light. `rows` are more
 * heights with corners on its side.
 */
export const crate = (x, [y0, y1], [z0, z1], { cut = 0.02, rows = [], ends } = {}) => prism(
  [[0, y0], [x, y0], ...rows.map((y) => [x, y]), [x, y1 - cut], [x - cut, y1], [0, y1]], z0, z1, { ends },
);

/**
 * Dust from the road: the colors of an entry get darker below the height `high`, down to the share `dark` at `low`. Only corners can be darker, see `rows` of
 * crate().
 */
export function dusty([shapes, finish], [low, high], dark = 0.72) {
  for (const { attributes: { position, color } } of shapes) {
    for (let k = 0; k < position.count; k++) {
      const share = dark + (1 - dark) * Math.min(1, Math.max(0, (position.getY(k) - low) / (high - low)));
      for (let c = 0; c < 3; c++) color.array[k * color.itemSize + c] *= share * (c === 2 ? 0.97 + 0.03 * share : 1);
    }
  }
  return [shapes, finish];
}

/** Capitals `high` metres high on a face, see face(): whole, from its middle [u, v]. With the finish `words` only every third vehicle has them. */
export function lettering(text, high, way, at, [u, v], hex, finish = 'satin') {
  const g = words(text, high, { smooth: 1 });
  if (way === 'ahead') g.translate(u, v, at);
  else if (way === 'back') g.rotateY(Math.PI).translate(u, v, at);
  else g.rotateY(way === 'left' ? Math.PI / 2 : -Math.PI / 2).translate(way === 'left' ? at : -at, v, u);
  return [paint(hex, g), finish];
}

// ---------------------------------------------------------------- below
/** The frame of a truck: a rail on the left from z0 to z1 whose upper edge is at `top`, with crossbeams between both rails. */
export const rails = ([z0, z1], top, { x = 0.42, high = 0.24, beams = [] } = {}) => inSatin(COLOR.frame,
  box(0.075, high, z1 - z0, x, top - high / 2, (z0 + z1) / 2), ...beams.map((z) => box(x, high * 0.8, 0.07, x / 2, top - high / 2, z)));

/** An axle with two halves of its housing in the middle: at z, `y` high, reaching to `out`. */
export const axle = (z, y, out, { hub = 0.20 } = {}) => inSatin(COLOR.frame, ...beam([0, y, z], [out, y, z], 0.11, 0.11),
  ...(hub ? [turned([[hub * 0.4, 0.13], [hub * 0.85, 0.09], [hub, 0]], 12, { crease: 0.8 }).translate(0, y, z)] : []));

/** A mud flap behind a wheel: from x0 to x1, from y0 to y1, at z. It is seen from both sides. */
export const flap = ([x0, x1], [y0, y1], z) => inColor(0x131313, box(x1 - x0, y1 - y0, 0.016, (x0 + x1) / 2, (y0 + y1) / 2, z));

/** A fuel tank of aluminum along the frame, with two straps and a step on it. */
export function tank([x, y], r, [z0, z1]) {
  const g = drum([x, y, z0], [x, y, z1], r, { sides: 14, bulge: 0.03 });
  const straps = [0.22, 0.78].map((t) => drum([x, y, z0 + (z1 - z0) * t - 0.025], [x, y, z0 + (z1 - z0) * t + 0.025], r + 0.007, { sides: 14 }));
  return [[[g], 'silver'], inSatin(COLOR.frame, ...straps, box(0.16, 0.03, (z1 - z0) * 0.5, x + r * 0.35, y + r + 0.01, (z0 + z1) / 2))];
}

// ---------------------------------------------------------------- lamps and tape
/** The red and white tape that trucks wear: pieces of `long` metres with gaps, along a line on one of the faces, see face(). */
export function tape(way, at, [from, to], [low, high], { long = 0.30, gap = 0.30, red = 0.6 } = {}) {
  const parts = [[], []];
  const step = long + gap;
  const many = Math.max(1, Math.floor((Math.abs(to - from) + gap) / step));
  const start = (from + to) / 2 - ((many * step - gap) / 2);
  for (let k = 0; k < many; k++) {
    const a = start + k * step;
    parts[0].push(face(way, at, [a, a + long * red], [low, high]));
    parts[1].push(face(way, at, [a + long * red, a + long], [low, high]));
  }
  return [[...paint(0x8c1210, ...parts[0]), ...paint(0xd2d2cc, ...parts[1])], 'tape'];
}

/** A small lamp near the upper edge: `at` its middle, looking ahead (1) or back (-1). */
export const marker = ([x, y, z], way, [wide, high] = [0.10, 0.032]) => [[box(wide, high, 0.03, x, y, z + way * 0.010)], 'markerlight'];

/** A round lamp of `r` metres in a black ring, looking back. */
export function lampBack(r, [x, y, z], finish) {
  const lens = put(turned([[r, 0], [0, 0.014]], 12, { facing: towards(1, 0, 0), crease: 0.9 }).rotateY(Math.PI / 2), x, y, z);
  const ring = put(turned([[r * 1.18, -0.010], [r * 0.98, 0.006]], 12, { facing: towards(1, 0, 0) }).rotateY(Math.PI / 2), x, y, z);
  return [[[lens], finish], inColor(COLOR.trim, ring)];
}
