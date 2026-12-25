// What is bolted onto the bodywork: mirrors, door handles, wipers, aerial and exhaust tips.
import { put } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { ease, evenly, lerp, root, rounded } from '../shared/curves.mjs';
import { frontFoot } from './lines.mjs';
import { BOWLS, outside } from './shape.mjs';
import { slope, vec } from '../shared/skin.mjs';
import { cushion, sheet, towards } from '../shared/solids.mjs';

const { cross, minus, unit } = vec;
const loop = (n) => evenly(0, 2 * Math.PI, n);

/** The point of the bodywork that a line of sight meets, and the direction it faces there. */
function hit(from, to) {
  const at = (t) => from.map((v, k) => lerp(v, to[k], t));
  const off = (t) => outside(...at(t));
  let t = 0;
  while (off(t) > 0 && t < 1) t += 0.01;
  const p = at(root(off, t - 0.01, t));
  return { p, n: unit(slope(outside, p)) };
}
export const onSide = (y, z) => hit([1.3, y, z], [0.2, y, z]);
export const onTop = (x, z) => hit([x, 1.7, z], [x, 0.5, z]);
export const onTail = (x, y) => hit([x, y, -3], [x, y, -2]);
export const onNose = (x, y) => hit([x, y, 3], [x, y, 2]);

/** A rod with a rectangular section, `wide` by `tall`, along points that each know which way is up. */
function rod(points, wide, tall) {
  const rows = points.map(({ p, up }, k) => {
    const [a, b] = [points[Math.max(0, k - 1)].p, points[Math.min(points.length - 1, k + 1)].p];
    const side = unit(cross(up, minus(b, a)));
    return [[-1, 0], [-0.7, 1], [0.7, 1], [1, 0]].map(([s, h]) => p.map((v, i) => v + side[i] * s * (wide / 2) + up[i] * h * tall));
  });
  const { up } = points[Math.floor(points.length / 2)];
  return sheet(rows, towards(...up), 0.4);
}

/** Two wipers at rest along the foot of the windscreen, their arms coming up out of the cowl. */
function wipers() {
  /** A place `up` metres behind the foot of the windscreen, `off` metres clear of the glass. */
  const over = (x, up, off) => {
    const { p, n } = onTop(Math.abs(x), frontFoot(Math.abs(x)) - up);
    const s = Math.sign(x) || 1;
    return { p: [s * (p[0] + n[0] * off), p[1] + n[1] * off, p[2] + n[2] * off], up: [s * n[0], n[1], n[2]] };
  };
  const blade = (a, b, up) => rod(evenly(a, b, 6).map((x) => over(x, up, 0.002)), 0.011, 0.012);
  /** An arm rises out of the recess in front of the glass, `pivot` across, and holds a blade at `end`. */
  const arm = (pivot, end, up) => rod(evenly(0, 1, 4).map((t) => {
    const off = 0.004 - 0.022 * ease(0.33, 0, t) + 0.010 * Math.sin(Math.PI * t);
    return over(lerp(pivot, end, t), lerp(-0.03, up, ease(0, 1, t)), off);
  }), 0.016, 0.008);
  return [blade(0.6, 0.0, 0.052), arm(0.6, 0.3, 0.052), blade(0.03, -0.5, 0.036), arm(-0.02, -0.26, 0.036)];
}

/**
 * Middle of the outside mirror on the left door, where its opening faces back: 1.06 m behind the front axle. Any further ahead the driver would see the pillar
 * beside the windscreen instead of the glass.
 */
const MIRROR = [0.953, 1.038, 0.358];
/** The head turns about an upright axis through its middle, so many metres ahead of its opening. */
const PIVOT = 0.05;
const headed = (g, turn) => put(g.translate(-MIRROR[0], 0, -MIRROR[2] - PIVOT).rotateY(turn), MIRROR[0], 0, MIRROR[2] + PIVOT);
/** A place in the frame of the head before it was turned. */
function fromHead([x, y, z], turn) {
  const [dx, dz] = [x - MIRROR[0], z - MIRROR[2] - PIVOT];
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return [MIRROR[0] + dx * c - dz * s, y, MIRROR[2] + PIVOT + dx * s + dz * c];
}
/** Its outline seen from behind: a rounded wedge, lower on the outside. */
function wedge(a) {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const r = (Math.abs(c) ** 3.2 + Math.abs(s) ** 3.2) ** (-1 / 3.2);
  const u = 0.0945 * c * r;
  return [u, (0.064 - 0.12 * u * (s > 0 ? 1 : -0.25)) * s * r];
}
const lean = (u) => 0.03 * (0.03 - u); // the opening faces the driver a little

/**
 * The flat glass of an outside mirror, and the dark sides of its housing round it. It is turned half way between the eyes and the lane behind the car, as
 * far as the housing has room for that beyond its own `turn`.
 */
function mirrorGlass(eye, headTurn) {
  const MOST = 0.24; // radians
  const [SHARE, CLEAR] = [0.905, 0.004]; // of the outline, and how far its outer edge lies inside the opening, metres
  const toEye = unit(minus(fromHead(eye, headTurn), MIRROR));
  const back = unit(minus(fromHead([MIRROR[0] + 0.45, MIRROR[1] - 0.15, MIRROR[2] - 5], headTurn), MIRROR)); // the lane beside the car
  const half = unit(toEye.map((v, k) => v + back[k]));
  const turn = Math.max(0, Math.min(MOST, Math.atan2(-half[0], -half[2])));
  const tip = Math.asin(half[1]);
  const deep = CLEAR + 0.0945 * SHARE * Math.sin(turn);
  const points = loop(28).map((a) => {
    const [u, v] = wedge(a);
    return [MIRROR[0] + u * SHARE * Math.cos(turn), MIRROR[1] + v * SHARE, MIRROR[2] + deep - u * SHARE * Math.sin(turn) + v * SHARE * Math.sin(tip)];
  });
  const middle = [MIRROR[0], MIRROR[1], MIRROR[2] + deep];
  const rim = loop(28).map((a) => {
    const [u, v] = wedge(a);
    return [MIRROR[0] + u * 0.912, MIRROR[1] + v * 0.912, MIRROR[2] + lean(u) + 0.005];
  });
  return {
    glass: sheet(points.map((p) => [p, middle]), towards(0, 0, -1)),
    sides: sheet(rim.map((p, k) => [p, points[k]]), (p, n) => n[0] * (MIRROR[0] - p[0]) + n[1] * (MIRROR[1] - p[1]), 1),
  };
}

/** The housing of the mirror on the left door: a smooth shell, the foot, and the indicator along its leading edge. */
function housing() {
  const [cx, cy, back] = MIRROR;
  const ring = (t) => loop(22).map((a) => {
    const [u, v] = wedge(a);
    const shrink = Math.cos((t * Math.PI) / 2) ** 0.55;
    return [cx + u * shrink - 0.012 * t, cy + v * shrink, back + 0.125 * Math.sin((t * Math.PI) / 2) + lean(t < 1 ? u : 0)];
  });
  const away = (p, n) => n[0] * (p[0] - cx) + n[1] * (p[1] - cy) + n[2] * (p[2] - back + 0.02);
  const shell = sheet([0, 0.12, 0.28, 0.45, 0.62, 0.78, 0.9, 1].map(ring), away, 1.2);
  const edge = loop(22).map((a) => wedge(a));
  const at = (k, s, z) => [cx + edge[k][0] * s, cy + edge[k][1] * s, back + lean(edge[k][0]) + z];
  const rim = sheet(edge.map((_, k) => [at(k, 1, 0), at(k, 0.93, -0.002), at(k, 0.91, 0.006)]), towards(0, 0, -1), 0.3);
  const foot = put(cushion(0.14, 0.045, 0.08, 5, [4, 3, 3]), cx - 0.053, cy - 0.080, back + 0.06, 0, 0, 0.12);
  const lamp = sheet(evenly(0.15, 1.25, 7).map((t) => [-0.0055, 0.0055].map((dy) => { // follows the shell a little below its middle
    const u = 0.093 * Math.sin(t);
    return [cx + u + 0.0035, cy - 0.012 + dy, back + 0.118 * Math.cos(t) ** 0.9 + 0.01];
  })), towards(0.6, 0, 1));
  return { shell, rim, foot, lamp };
}

/**
 * The mirror on the left door by material, for a driver with his eyes at `eye`. Its head is turned towards him by `turn` radians. For the right door everything
 * is drawn as in a looking glass, and the mirror stands `back` metres further back than the left one: on that side the pillar hides more from the driver. `out`
 * metres further out it reaches as far as the other one, although it is turned more.
 */
export function outsideMirror([x, y, z], { turn, back, out }) {
  const { shell, rim, foot, lamp } = housing();
  const { glass, sides } = mirrorGlass([x - out, y, z + back], turn);
  const place = (g) => g.translate(out, 0, -back);
  const head = (g) => place(headed(g, turn));
  return { paint: paint(0xffffff, head(shell)), gloss: [place(foot), head(rim), head(sides)], indicator: [head(lamp)], mirror: [head(glass)] };
}

/** A door handle over its bowl: a bow of 21 cm that stands clear of the door. */
function handle([middle, y]) {
  const [z, long] = [middle - 0.045, 0.215];
  const flat = [onSide(y, z - long / 2), onSide(y, z + long / 2)]; // on the door itself, not in the bowl
  const rows = evenly(-1, 1, 10).map((t) => {
    const [p, n] = ['p', 'n'].map((q) => flat[0][q].map((v, k) => lerp(v, flat[1][q][k], (t + 1) / 2)));
    const lift = 0.018 * (1 - t ** 6) - 0.007;
    const h = 0.0125 * (1 - 0.35 * t ** 4);
    return loop(8).map((a) => [p[0] + n[0] * (lift + 0.0075 * Math.cos(a)), p[1] + h * Math.sin(a) + n[1] * lift, p[2]]);
  });
  return sheet(rows, (p, n) => n[0] * (p[0] - rows[5][0][0] + 0.008) + n[1] * (p[1] - rows[5][0][1]), 1.2);
}

/** Shark-fin aerial at the rear end of the roof. */
function fin() {
  const z0 = -0.985;
  const outline = [[0, 1], [0.006, 0.97], [0.02, 0.8], [0.034, 0.58], [0.044, 0.38], [0.05, 0.18]]; // [height, share of the length]
  const rows = outline.map(([h, size]) => loop(16).map((a) => {
    const along = 0.078 * size * Math.cos(a) - 0.055 * (h / 0.05) ** 1.3;
    const wide = 0.024 * (1 - h / 0.062) * Math.sin(a) * (1 - 0.35 * Math.cos(a));
    return [wide, onTop(0, z0 + along).p[1] + h - 0.002, z0 + along];
  }));
  const top = rows.at(-1);
  const tip = [0, 1, 2].map((k) => top.reduce((s, q) => s + q[k], 0) / top.length);
  return sheet([...rows, top.map(() => [tip[0], tip[1] + 0.0015, tip[2]])], (p, n) => n[0] * p[0], 1.2);
}

/** One exhaust tip: a flat tube let into the diffuser. Its throat goes to the dark material. */
function exhaustTip() {
  const R = 0.018;
  const outline = rounded([[-0.066, -0.021, R], [0.060, -0.021, R], [0.052, 0.021, R], [-0.062, 0.021, R]], { step: 0.4 });
  const [x, y, z] = [0.555, 0.323, -2.452];
  /** Runs along [size, how far inside] steps all the way round. */
  const round = (steps) => sheet([...outline, outline[0]].map(([u, v]) => (
    steps.map(([s, inside]) => [x + u * s, y + v * s, z + inside]))), towards(0, 0, -1), 0.7);
  const tube = round([[1.01, 0.06], [1, -0.006], [0.975, -0.009], [0.94, -0.006], [0.91, 0.03]]);
  return { tube, throat: round([[0.92, 0.028], [0, 0.028]]) };
}

/** Everything else by material: `both` for parts that the right side has too, `one` for the rest. */
export function fittings() {
  const tip = exhaustTip();
  return {
    both: { paint: paint(0xffffff, ...BOWLS.map(handle)), chrome: [tip.tube], trim: [tip.throat] },
    one: { trim: wipers(), gloss: [fin()] },
  };
}
