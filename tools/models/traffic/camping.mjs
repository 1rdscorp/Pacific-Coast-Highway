// What motorhomes and travel trailers have on their walls and roofs: ladder, spare wheel, door, air conditioner, vents, awning, marker lamps, and curtains behind
// the windows. Each gives [[shapes, finish], ...] for the lists of levels.mjs, on the left half or wherever it is put.
//
// A wall is told by a function wall(across, up, deep) => [x, y, z]: a place on it, and `deep` metres behind it. `across` runs along the wall. sideWall() and
// backWall() make such functions for flat walls, and shellWall() for the sides of shell.mjs.
import { box, put, THREE } from '../lib.mjs';
import { beam } from '../shared/bars.mjs';
import { curve, evenly, lerp } from '../shared/curves.mjs';
import { cushion, sheet, towards, turned } from '../shared/solids.mjs';
import { between, patch } from './dress.mjs';
import { COLOR, inColor, inSatin, rgb } from './finish.mjs';
import { limb } from './people.mjs';

/**
 * The wall on the left side, `x` metres from the middle: across is z. And the one at the back, at `z`: across is x. Both may lean: `lean` is how far they come in
 * for each metre up, from `from` on.
 */
export const sideWall = (x, { lean = 0, from = 0 } = {}) => Object.assign((z, y, deep = 0) => [x - deep - lean * (y - from), y, z], { out: [1, 0, 0] });
export const backWall = (z, { lean = 0, from = 0 } = {}) => Object.assign((x, y, deep = 0) => [x, y, z + deep + lean * (y - from)], { out: [0, 0, -1] });
/** The same on the left side of a shell. */
export const shellWall = (s) => Object.assign((z, y, deep = 0) => [s.wide(y, z) - deep, y, z], { out: [1, 0, 0] });

/** A thin tube along points. */
export const tube = (points, radius = 0.014, sides = 5) => points.slice(1).map((p, k) => limb(points[k], p, radius, radius, sides));

/**
 * A window in a wall, for the list of dress(): `at` is [from, to, low, high] in a view of the shell. `frame` is its frame, `bars` are the places of upright bars
 * across it. Behind it belong curtains().
 */
export function wallWindow(s, view, [from, to, low, high], { round = 0.06, frame = { wide: 0.030, material: 'gloss' }, bars = [], glass = 'tinted' } = {}) {
  const inner = bars.length ? [{ in: between(...bars.map((u) => [u - 0.012, u + 0.012])), material: 'gloss' }] : [];
  const corners = [[from, low, round], [to, low, round], [to, high, round], [from, high, round]];
  return patch(s, view, corners, { material: glass, edge: frame, inner });
}

/** A band of a color of its own between two flowing lines [[across, height], ...] in a view of the shell, for the list of dress(). */
export function band(s, view, color, upper, lower, pieces = 9) {
  const [a, b] = [upper, lower].map((points) => [curve(points), points[0][0], points.at(-1)[0]]);
  const line = ([f, from, to]) => evenly(from, to, pieces).map((u) => [u, f(u)]);
  return patch(s, view, [...line(a), ...line(b).reverse()], { material: 'stripe', tint: rgb(color) });
}

/**
 * Curtains behind windows, with folds, and the dark room behind them. Without that one would look right through the vehicle, for nobody sees its walls from inside.
 *   windows [{ from, to, low, high, drawn: [a, b], color }, ...]     where the glass is, and how much of its width is covered from each end: with [1, 0] a curtain
 *                                                                    is drawn shut
 * `far` is for the view from further away: then they are flat.
 */
export function curtains(wall, windows, { far = false, deep = 0.10 } = {}) {
  const facing = towards(...wall.out);
  const flat = (from, to, low, high, at) => sheet([low, high].map((y) => [from, to].map((u) => wall(u, y, at))), facing);
  return windows.flatMap(({ from, to, low, high, drawn = [0.3, 0.3], color = 0x8d8573 }) => {
    const wide = to - from;
    const cloth = [[from - 0.02, from + wide * drawn[0]], [to + 0.02, to - wide * drawn[1]]].filter((_, k) => drawn[k] > 0).map(([a, b]) => {
      if (far) return flat(a, b, low - 0.02, high + 0.02, 0.03);
      const folds = Math.max(4, 2 * Math.round(Math.abs(b - a) / 0.09));
      const line = evenly(a, b, folds).map((u, k) => [u, 0.022 + (k % 2) * 0.030]);
      return sheet([low - 0.02, high + 0.02].map((y) => line.map(([u, at]) => wall(u, y, at))), facing, 1.3);
    });
    return [inColor(0x0f1011, flat(from - 0.03, to + 0.03, low - 0.03, high + 0.03, deep)), inColor(color, ...cloth)];
  });
}

/**
 * A ladder up the wall at the back to the roof. `x` is its middle, `wide` between its rails, `z(y)` where the wall is, and it ends `over` metres ahead of there on
 * the roof, whose height is `roof`.
 */
export function ladder({ x, wide = 0.34, low, roof, z, over = 0.30, off = 0.10, steps = 0.29, color = 0xb2b6b8 }) {
  const line = [[low, 0], [low + 0.05, off], [roof - 0.10, off], [roof + 0.07, off * 0.55], [roof + 0.09, -0.10], [roof + 0.05, -over]]
    .map(([y, out]) => [y, z(Math.min(y, roof - 0.05)) - out]);
  const many = Math.floor((roof - 0.05 - low - 0.12) / steps);
  const half = (low + roof) / 2;
  // square tubes that face the back like the wall does: round ones are dark below, and thin dark lines on a white wall flicker from far away
  const rails = [-1, 1].flatMap((side) => {
    const at = x + (side * wide) / 2;
    return [...line.slice(1).flatMap(([y, back], k) => beam([at, ...line[k]], [at, y, back], 0.032, 0.032, { up: [1, 0, 0] })),
      ...beam([at, half, z(half)], [at, half, z(half) - off], 0.024, 0.024)];
  });
  const rungs = evenly(low + 0.12, low + 0.12 + many * steps, many).flatMap((y) => beam([x - wide / 2, y, z(y) - off], [x + wide / 2, y, z(y) - off], 0.026, 0.030));
  return [inSatin(color, ...rails, ...rungs)];
}

/**
 * A spare wheel that hangs at the back, its middle at [x, y, z] and its outside to the back. With `cover` it wears a hood of vinyl of that color, with a ring
 * of another one on it, or else one sees a steel rim.
 */
export function spareWheel([x, y, z], { radius, width, cover = null, ring = null, segments = 18 }) {
  const half = width / 2;
  const back = (g) => put(g.rotateY(Math.PI / 2), x, y, z);
  const round = (profile, crease) => back(turned(profile, segments, { facing: (p, n) => n[0] + 0.4 * (n[1] * p[1] + n[2] * p[2]), crease }));
  if (cover !== null) {
    const face = (r) => half * lerp(1.06, 1, r / (radius * 0.94));
    const band = ring === null ? [] : [inColor(ring, round([[radius * 0.78, face(radius * 0.78) + 0.003], [radius * 0.66, face(radius * 0.66) + 0.003]], 0.9))];
    return [inColor(cover, round([[radius, -half], [radius, half * 0.62], [radius * 0.94, half], [0, half * 1.06]], 0.9)), ...band];
  }
  const rim = radius * 0.62;
  const hole = (a) => new THREE.CircleGeometry(rim * 0.10, 6).rotateY(Math.PI / 2).translate(half * 0.55 + 0.004, rim * 0.70 * Math.cos(a),
    rim * 0.70 * Math.sin(a));
  const holes = evenly(0, 2 * Math.PI, 8).slice(1).map((a) => back(hole(a)));
  return [
    inColor(COLOR.tire,
      round([[radius * 0.96, -half], [radius, -half * 0.7], [radius, half * 0.7], [radius * 0.955, half], [rim * 1.12, half * 1.02], [rim, half * 0.9]], 0.8)),
    inColor(0x7c8083, round([[rim, half * 0.9], [rim * 0.88, half * 0.5], [rim * 0.45, half * 0.62], [rim * 0.36, half * 0.85], [0, half * 0.88]], 0.6)),
    inColor(COLOR.dish, ...holes),
  ];
}

/**
 * The door on the right side, `x` metres from the middle, which is below 0 there: `at` is [from, to, low, high] on the wall. It has a dark window from one height to
 * another, a handle, a bar to hold on to at the place `bar` beside it, and a step at the height `step`.
 */
export function entryDoor(x, [from, to, low, high], { pane: [foot, head], bar, step }) {
  const [middle, wide] = [(from + to) / 2, to - from];
  const upright = [from, to].map((z) => box(0.016, high - low, 0.022, x, (low + high) / 2, z));
  const level = [low, high].map((y) => box(0.016, 0.022, wide, x, y, middle));
  const grip = [[0.54, 0], [0.58, 0.028], [1.24, 0.028], [1.28, 0]].map(([up, out]) => [x - out, low + up, bar]);
  // one flat sheet: a thin box would be drawn together to a triangle in the plainer levels
  const window = sheet([foot, head].map((y) => [-0.31, 0.31].map((share) => [x - 0.006, y, middle + share * wide])), towards(-1, 0, 0));
  return [
    [[...upright, ...level, ...tube(grip, 0.012, 4)], 'silver'],
    [[window, box(0.04, 0.10, 0.06, x - 0.012, low + 0.74, from + 0.07)], 'gloss'],
    inColor(COLOR.trim, box(0.32, 0.05, 0.60, x + 0.17, step, middle)),
  ];
}

/** An air conditioner on the roof: `y` is the height of the roof below it. */
export const airConditioner = ([x, y, z], { wide = 0.68, long = 0.98, high = 0.24, color = 0xb9b8b2 } = {}) => [
  inColor(color, put(cushion(wide, high * 2, long, 7, [3, 2, 3]), x, y, z)),
  inColor(COLOR.trim, box(wide * 0.62, high * 0.42, 0.02, x, y + high * 0.45, z - long / 2 + 0.012)),
];
/** The lid of a hatch in the roof. */
export const roofVent = ([x, y, z], { size = 0.40, high = 0.10, color = 0x3a3d40 } = {}) => [inColor(color,
  put(cushion(size, high * 2, size, 8, [2, 1, 2]), x, y, z))];

/** An awning, rolled up in its case along the edge of the roof on the right side: `x` is where the wall is there, below 0. */
export function awning({ x, y, from, to, color = 0xc4c4c0, arms = 0 }) {
  const middle = (from + to) / 2;
  const profile = [[0, 0.075], [0.075, 0.062], [0.098, 0.01], [0.085, -0.045], [0, -0.065]];
  const roll = sheet([from, to].map((z) => profile.map(([out, up]) => [x - out, y + up, z])), (p, n) => n[0] * (p[0] - x) + n[1] * (p[1] - y), 0.7);
  const ends = [[from, -1], [to, 1]].map(([z, way]) => sheet([profile.map(([out, up]) => [x - out, y + up, z]), profile.map(() => [x - 0.03, y, z])],
    towards(0, 0, way)));
  // the arms that carry it when it is rolled out lie flat against the wall
  const legs = arms ? [from + 0.12, to - 0.12].map((z) => box(0.022, arms, 0.05, x - 0.008, y - 0.05 - arms / 2, z)) : [];
  return [inColor(color, roll), inColor(0x8f9192, ...ends, ...legs), inColor(0x4c4f52, box(0.02, 0.02, to - from - 0.04, x - 0.09, y - 0.045, middle))];
}

/** Small marker lamps, `places` [[x, y, z], ...], that shine forward (way 1, amber) or back (-1, red). */
export const markers = (places, way) => [[places.map(([x, y, z]) => box(0.075, 0.028, 0.024, x, y, z + way * 0.006)), way > 0 ? 'markerlight' : 'taillight']];

/** The flap of rubber behind the left rear wheel. */
export const flap = ({ x, wide = 0.42, high = 0.34, low = 0.16, z }) => [inColor(0x141414, box(wide, high, 0.012, x, low + high / 2, z))];
