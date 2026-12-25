// The lining of roof and pillars with the frames of the doors, all of it folded from the skin of the bodywork: the same shape a little further in, with the
// same windows. Its edges are rolled over towards the glass, so nothing in the driver's view ends in a sharp sheet.
import { THREE } from '../../lib.mjs';
import { blend, curve, ease, lerp } from '../../shared/curves.mjs';
import { net as sheet } from '../../shared/forms.mjs';
import { across } from '../../shared/panels.mjs';
import { edge, vec } from '../../shared/skin.mjs';
import { thin } from '../../shared/thin.mjs';
import * as LINES from '../lines.mjs';
import { belt, lower } from '../shape.mjs';
import { bar, PRINT, RUBBER } from '../zones.mjs';
import { HEX, surfaces } from './plan.mjs';

const { BARS, VIEW } = LINES;
const { cross, minus, unit } = vec;

/** Thickness of roof and pillars, metres. */
export const THICK = 0.030;
/** The bar between the doors is this much wider inside than outside. */
const POST = 0.012;
/** Width of the frame of a door round its window, and of the rubber seal round the frame. */
const [FRAME, SEAL] = [0.022, 0.010];
/** From inside one looks at the edges of the windows aslant, past the lining: so all openings are so much smaller than the glass, less at the sill. */
const [LESS, SILL] = [0.007, 0.003];
/** So much of the black print along the edge of the big windows can be seen from inside; the lining hides the rest. */
const SHOWN = 0.021;

/**
 * The windows as seen from inside. Outside their edges are drawn with straight pieces, which nobody notices from there; here they flow, and corners are round.
 * `round` is the radius of the corners: the outline is drawn that much smaller, and everything is measured from there. All this needs a shape that bulges on
 * every side, so an upper edge that is hollow is straightened first: `hollow` is how far it lies back for each square metre from the middle.
 */
function softened(line, inset, round, hollow = 0) {
  const hull = convex(line.points.map(([u, v]) => [u, v + hollow * u * u]));
  let shape = [[-3, -3], [3, -3], [3, 3], [-3, 3]];
  hull.forEach(([u, v], k) => { // cuts away what is closer than inset + round to each side
    const [a, b] = hull[(k + 1) % hull.length];
    const l = Math.hypot(a - u, b - v);
    const [nu, nv] = [(b - v) / l, (u - a) / l];
    shape = clipped(shape, ([p, q]) => (p - u) * nu + (q - v) * nv + inset + round);
  });
  return (u, v) => beside(shape, u, v + hollow * u * u) - round;
}

/** Distance from a shape whose corners all point outwards, given counterclockwise: negative inside. */
function beside(shape, u, v) {
  let [inside, near] = [-Infinity, Infinity];
  shape.forEach(([au, av], k) => {
    const [bu, bv] = shape[(k + 1) % shape.length];
    const [du, dv] = [bu - au, bv - av];
    const l = Math.hypot(du, dv);
    if (l < 1e-9) return;
    inside = Math.max(inside, ((u - au) * dv - (v - av) * du) / l);
    const t = Math.min(1, Math.max(0, ((u - au) * du + (v - av) * dv) / (l * l)));
    near = Math.min(near, Math.hypot(u - au - t * du, v - av - t * dv));
  });
  return inside < 0 ? inside : near;
}

/** The corners of points that a rubber band round all of them would touch, counterclockwise. */
function convex(points) {
  const sorted = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const half = (list) => list.reduce((chain, p) => {
    while (chain.length > 1) {
      const [[au, av], [bu, bv]] = chain.slice(-2);
      if ((bu - au) * (p[1] - av) - (bv - av) * (p[0] - au) > 0) break;
      chain.pop();
    }
    return [...chain, p];
  }, []);
  return [...half(sorted).slice(0, -1), ...half(sorted.reverse()).slice(0, -1)];
}

/** What is left of a shape where `off` is negative. */
const clipped = (shape, off) => shape.flatMap((p, k) => {
  const q = shape[(k + 1) % shape.length];
  const [d, e] = [off(p), off(q)];
  return [...(d <= 0 ? [p] : []), ...(d * e < 0 ? [p.map((v, i) => v + ((q[i] - v) * d) / (d - e))] : [])];
});

const [middle, rear] = [bar(BARS.middle), bar(BARS.rear)];
/** Upper edge of the side windows as a flowing line: height above the road at z. */
const upper = curve(LINES.topEdge);
const slant = (f, z) => Math.hypot(1, (f(z + 1e-3) - f(z - 1e-3)) / 2e-3);
/** Distance from the glass of the nearest side window, seen from the side: negative on the glass. */
const fromSide = (z, y) => blend(
  lerp(0.026, 0.010, ease(0.15, 0.40, z)), // round corners, but for the long one in front: there the driver looks at the mirrors
  (y - upper(z)) / slant(upper, z) + RUBBER + LESS, (belt(z) + 0.012 - y) + RUBBER + SILL, POST - middle(z, y), 0.004 - rear(z, y),
  (-1.462 - z + 1.63 * (y - 1.0725)) * 0.52 + RUBBER + LESS, // the slanted end behind the rear doors
);
const [front, back] = [softened(LINES.windscreen, PRINT + LESS, 0.05, 0.15), softened(LINES.rearWindow, PRINT + LESS, 0.05, -0.06)];
/**
 * The same for windscreen and rear window, seen from above. The windscreen has a dent in its lower corners, which must not open a gap: up to there the print is
 * a hair wide.
 */
const fromTop = (x, z) => {
  const a = Math.abs(x);
  return z > -0.4 ? Math.max(front(a, z), Math.min(LINES.windscreen(a, z) + PRINT + 0.004, 0.0012)) : back(a, z);
};

/** Where the big windows come down to the dashboard, and to the shelf behind the rear seat. */
const atFoot = ([x, , z]) => z > LINES.frontFoot(Math.min(x, 0.6)) - 0.078 || z < LINES.rearFoot(Math.min(x, 0.6)) + 0.070;
/** Positive where there is a lining: in the cabin above the doors, but not at the feet of the big windows. */
const inCabin = (p) => (p[1] < 0.9 || atFoot(p) ? null : lower(...p) - 0.003);

/**
 * A share of the way from 0 to 1 that stays 0 and 1 for a hundredth at both ends. The lines between two zones are only exact to some hundredths of a millimetre: where a
 * surface rises steeply right behind such a line, the two would part there, and the sky would show through in single pixels.
 */
const calm = (t) => Math.min(1, Math.max(0, (t - 0.01) / 0.98));
/** Steep at first and level at the end, like a quarter of a circle. */
const roll = (t) => Math.sqrt(1 - (1 - calm(t)) ** 2);

/** How far each kind of surface lies below the skin, by the distances from the windows beside and above. */
const DEPTH = {
  // everything starts right behind the glass, which lies 3 mm deep: a wider step would let people see through along the glass, a smaller one would show outside
  frame: (side) => lerp(0.0038, 0.013, ease(0, 0.0065, side)),
  seal: (side) => {
    const t = calm((side - FRAME) / SEAL);
    return lerp(0.013, 0.019, t) + 0.0095 * Math.max(0, Math.sin(Math.PI * t)) ** 0.8;
  },
  print: (side, top) => lerp(0.0038, 0.0050, ease(0, 0.012, top)) + 0.0050 * ease(0.012, SHOWN, top),
  shell: () => 0.010, // the back of the bodywork round the cabin: what one would see through the gaps between dashboard, doors and shelf
  lining: (side, top) => Math.min(lerp(0.019, THICK, roll((side - FRAME - SEAL) / 0.014)), lerp(0.0100, THICK, roll((top - SHOWN) / 0.020))),
};
const LOOKS = {
  frame: ['hard', HEX.plastic], seal: ['rubber', HEX.rubber], print: ['gloss', HEX.gloss], lining: ['cloth', HEX.lining], shell: ['rubber', HEX.rubber],
};

const NOWHERE = 1;
/** Distances of a place from the windows; far away from those that cannot be seen from there. */
const distances = (p, n) => [n[0] > 0.2 ? fromSide(p[2], p[1]) : NOWHERE, n[1] > 0.3 && p[1] > 0.93 ? fromTop(p[0], p[2]) : NOWHERE];

/** Distances from the windows between which the edges of the lining roll over and the seal bulges. */
const F = FRAME;
const S = FRAME + SEAL;
const [AT_SIDE, AT_TOP] = [
  [0, 0.0055, F, F + SEAL * 0.3, F + SEAL * 0.7, S, S + 0.005, S + 0.014], [0, 0.012, SHOWN, SHOWN + 0.004, SHOWN + 0.011, SHOWN + 0.020],
];

/** Behind this place, metres, nobody is near enough to see a dent in the edge of the lining. */
const CLOSE = -0.45;
/** The zone of a place at such distances from the windows; `inside` is what inCabin() says about it. */
function look(p, side, top, inside) {
  if (top < 0) return 'away';
  if ((top < SHOWN && top < side) || (top < 0.18 && atFoot(p))) return 'print';
  if (side < 0) return 'away';
  if ((inside ?? -1) < 0) return p[2] < LINES.frontFoot(Math.min(p[0], 0.6)) + 0.08 && p[2] > LINES.rearFoot(Math.min(p[0], 0.6)) - 0.06 ? 'shell' : 'away';
  return side < FRAME ? 'frame' : side < FRAME + SEAL ? 'seal' : 'lining';
}

/**
 * Where a triangle lies among the `levels` that the skin was cut at, by the values `at` its corners. Its middle will not do: where a line is bent it may lie
 * beyond the line, and the edge of a window would get a notch. So this is half way between the level that is closest and the corner that is furthest from it.
 * The value in the `middle` only counts if all corners are on the line, or if one of them has none.
 */
function between(levels, at, middle) {
  if (at.includes(null)) return middle;
  const mean = (at[0] + at[1] + at[2]) / 3;
  const level = levels.reduce((best, l) => (Math.abs(l - mean) < Math.abs(best - mean) ? l : best));
  const far = at.reduce((best, v) => (Math.abs(v - level) > Math.abs(best - level) ? v : best));
  return Math.abs(far - level) > 1e-4 ? (far + level) / 2 : middle;
}

/** The zone of every triangle, and its band: bands are kept apart when points are taken away, or the rolled edges would get dents. */
function zonesOf(skin) {
  const values = (p, n) => [...distances(p, n), inCabin(p)];
  const corners = skin.p.map((p, k) => values(p, skin.n[k]));
  const band = (levels, d) => levels.findIndex((level) => d < level);
  return skin.t.map((t) => {
    const [p, n] = skin.middle(t);
    const middle = values(p, n);
    const [side, top, inside] = [AT_SIDE, AT_TOP, [0]].map((levels, i) => between(levels, t.map((k) => corners[k][i]), middle[i]));
    const name = look(p, side, top, inside);
    if (name === 'print' || name === 'away' || p[2] < CLOSE) return name;
    return `${name} ${top < SHOWN + 0.020 ? `t${band(AT_TOP, top)}` : band(AT_SIDE, side)}`;
  });
}

/** One side of the lining as geometries, for the left; the right side is a mirror image. */
export function linings(net) {
  const skin = net.copy().keep(([, y]) => y > 0.86);
  skin.cut(inCabin);
  across(skin, VIEW.side, fromSide, AT_SIDE, ([, y]) => y > 0.95, 0.02);
  across(skin, VIEW.top, fromTop, AT_TOP, undefined, 0.02);
  const limits = { off: 0.0012, line: 0.0006, bend: () => 0.08, depth: (name) => (name === 'away' ? 0 : THICK) };
  const zones = thin(skin, zonesOf(skin), limits).map((name) => name.split(' ')[0]);
  return [
    ...Object.keys(DEPTH).flatMap((name) => surfaces.of(...LOOKS[name], folded(skin, skin.t.filter((_, k) => zones[k] === name), DEPTH[name]))),
    ...surfaces.of(...LOOKS.shell, walls(skin, zones)),
  ];
}

/**
 * Where two zones meet at different depths, as at the foot of the pillars, a wall closes the step. Or sunlight that comes in at the very edge of a window would
 * get behind the lining, and out again there.
 */
function walls(skin, zones) {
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
    const [one, other] = pair.map((name) => [a, b].map((c) => DEPTH[name](...distances(skin.p[c], skin.n[c]))));
    const step = one[0] + one[1] - other[0] - other[1];
    if (Math.abs(step) < 0.002) return [];
    // it can be seen from the zone that lies closer to the skin: from this triangle, if the other one lies deeper
    const n = unit(cross(minus(skin.p[b], skin.p[a]), skin.n[a])).map((v) => (step > 0 ? -v : v));
    const at = (c, d) => ({ p: skin.p[c].map((v, j) => v - skin.n[c][j] * d), n });
    return [sheet([[at(a, one[0]), at(b, one[1])], [at(a, other[0]), at(b, other[1])]])];
  }));
}

/** Triangles of the skin moved inwards by depth(side, top) and seen from inside. */
function folded(skin, triangles, depth) {
  const H = 2e-4;
  const at = (k) => {
    const [p, n] = [skin.p[k], skin.n[k]];
    const deep = (q) => depth(...distances(q, n));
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
