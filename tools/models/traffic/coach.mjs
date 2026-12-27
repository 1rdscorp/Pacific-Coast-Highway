// The outside of motorhomes, travel trailers and other bodies that are boxes: a line seen from the side, as wide as the vehicle everywhere, with its edges rounded.
// It gives the same things as the shell of a car in shell.mjs, so windows, joints, stripes and lamps are drawn on it with the same tools of dress.mjs.
//
//   const s = coach({ line: [[z, height, radius], ...], half: 1.27, edge: () => 0.05, hem: 0.44 });
//   dress(s, s.net(), [patch(s, 'side', ...), patch(s, 'tail', ...), ...])
//
//   line     from the foot of the back up, over the roof and down to the foot of the front
//   half     half the width, metres
//   edge     (z, height) => radius of the edge between the side and what is above, in front or behind
//   bow      { front: [deep, z], rear: [deep, z] } how round the ends are across: how far their edges lie back at the side, and where along the vehicle that
//            begins. May be left out
//   hem      the lower edge of the body, everywhere the same
//   axles, arches [{ y, r }, ...]     the openings for the wheels
import { THREE } from '../lib.mjs';
import { blend, ease, evenly, lerp, outline, root, rounded } from '../shared/curves.mjs';
import { edge, Skin, vec } from '../shared/skin.mjs';
import { LIMITS } from './dress.mjs';

/** Metres, for measuring slopes. */
const H = 1e-4;
/** See triangulated(): a line of 10 m stands out by 7 mm in its middle. */
const BENT = 3e-4;
/** Points round an edge as blend() makes it, evenly spread by the way they face: how far out they are, and how far up, as shares of its radius. */
const ROUND = evenly(Math.PI / 2, 0, 10).map((facing) => {
  const t = Math.atan(Math.tan(facing) ** 0.75);
  return [Math.cos(t) ** (2 / 3), Math.sin(t) ** (2 / 3)];
});
/** The edges of such large things may be a little less smooth than those of a car. */
export const PLAIN = { ...LIMITS, bend: { ...LIMITS.bend, paint: 0.13, stripe: 0.16 } };
/** And the plainer levels of them, for write(), may be off by more than those of a car, because the game changes to them from further away. */
export const FAR = { off: [0.026, 0.10] };
/** Where a point comes to lie on the surface when it is added to a skin. */
const slid = (formula, p) => {
  const skin = new Skin(formula);
  return skin.p[skin.add(p)];
};
/** Which of the points is nearest to a place. */
const nearest = (p, points) => {
  const far = points.map((q) => Math.hypot(...vec.minus(p, q)));
  return far.indexOf(Math.min(...far));
};

/** What a list of triangles leaves open between `lines`, closed lines of numbers of points: each gap as such a line. */
function gaps(list, lines) {
  const open = new Map();
  const turn = (a, b) => (open.delete(edge(a, b)) ? null : open.set(edge(a, b), [a, b]));
  for (const line of lines) line.forEach((a, k) => turn(a, line[(k + 1) % line.length]));
  for (const [a, b, c] of list) for (const pair of [[a, b], [b, c], [c, a]]) turn(...pair);
  const found = [];
  while (open.size) {
    const gap = [];
    for (let at = [...open.values()][0][0]; ;) {
      const next = [...open].find(([, pair]) => pair.includes(at));
      if (!next) break;
      open.delete(next[0]);
      gap.push(at);
      at = next[1].find((k) => k !== at);
    }
    found.push(gap);
  }
  return found;
}

/**
 * Triangles between the points of a rim and of holes, by their numbers. three.js passes over points in the middle of a straight line, which would leave cracks, so
 * the lines are bent a little for that, and what is open even so is filled. Then edges between two triangles are laid the other way for as long as that makes both
 * of them less narrow (after Delaunay).
 */
function triangulated(rim, holes) {
  const points = [...rim, ...holes.flat()];
  const flat = (list) => list.map(([z, y]) => new THREE.Vector2(z - BENT * y * y, y - BENT * z * z));
  const list = THREE.ShapeUtils.triangulateShape(flat(rim), holes.map(flat));
  const numbers = [rim, ...holes].map((line, k, all) => line.map((_, i) => i + all.slice(0, k).flat().length));
  for (const [a, ...others] of gaps(list, numbers)) others.slice(1).forEach((c, k) => list.push([a, others[k], c]));
  /** The angle at c between a and b. */
  const angle = (c, a, b) => {
    const [[u, v], [s, t]] = [a, b].map((k) => [points[k][0] - points[c][0], points[k][1] - points[c][1]]);
    return Math.atan2(Math.abs(u * t - v * s), u * s + v * t);
  };
  for (let turned = true; turned;) {
    turned = false;
    const beside = new Map();
    for (const [k, t] of list.entries()) {
      for (const [a, b, c] of [t, [t[1], t[2], t[0]], [t[2], t[0], t[1]]]) {
        const [other, d] = beside.get(edge(a, b)) ?? [];
        beside.set(edge(a, b), [k, c]);
        if (d === undefined || angle(c, a, b) + angle(d, a, b) < Math.PI + 1e-6) continue;
        [list[k], list[other]] = [[a, c, d], [b, d, c]];
        turned = true;
        break;
      }
      if (turned) break;
    }
  }
  return list;
}

/** Squares of a grid that lie wholly inside, where inside(z, y) says so, and the lines round all of them together: places [z, y]. */
function grid(inside, [z0, z1, y0, y1], step) {
  const [across, up] = [evenly(z0, z1, Math.round((z1 - z0) / step)), evenly(y0, y1, Math.round((y1 - y0) / step))];
  const within = across.map((z) => up.map((y) => inside(z, y)));
  const fits = across.slice(1).map((_, i) => up.slice(1).map((__, j) => within[i][j] && within[i + 1][j] && within[i][j + 1] && within[i + 1][j + 1]));
  // where two of them would touch with nothing but a corner, one goes, or the line round them would cross itself there
  for (let again = true; again;) {
    again = false;
    for (let i = 1; i < fits.length; i++) {
      for (let j = 1; j < fits[i].length; j++) {
        const [a, b, c, e] = [fits[i][j], fits[i - 1][j - 1], fits[i - 1][j], fits[i][j - 1]];
        if (a === b && c === e && a !== c) [fits[i][j], fits[i][j - 1], again] = [false, false, true];
      }
    }
  }
  const cells = fits.flatMap((column, i) => column.flatMap((fit, j) => (fit ? [[[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]] : [])));
  // what two squares have in common runs once each way; the rest is the line round them
  const edges = new Map();
  for (const cell of cells) {
    cell.forEach((from, k) => {
      const to = cell[(k + 1) % 4];
      if (!edges.delete(`${to} ${from}`)) edges.set(`${from} ${to}`, [from, to]);
    });
  }
  const next = new Map([...edges.values()].map(([from, to]) => [String(from), to]));
  const holes = [];
  while (next.size) {
    const loop = [];
    for (let at = [...next.keys()][0]; next.has(at);) {
      const to = next.get(at);
      next.delete(at);
      loop.push(to);
      at = String(to);
    }
    holes.push(loop);
  }
  const place = ([i, j]) => [across[i], up[j]];
  return { cells: cells.map((cell) => cell.map(place)), holes: holes.map((loop) => loop.map(place)) };
}

export function coach(d) {
  const { line, half, hem, bow = {}, arches = [], axles = [] } = d;
  const ends = [Math.min(...line.map(([z]) => z)), Math.max(...line.map(([z]) => z))];
  const path = rounded(line, { closed: false, step: 0.2 });
  const paper = outline([...path, [line.at(-1)[0], hem - 0.5], [line[0][0], hem - 0.5]]); // it goes on below the hem, so that the skin ends there without a bend
  /** The ends lie further back towards the sides. */
  const bowed = (x, z) => {
    const end = z > (ends[0] + ends[1]) / 2 ? bow.front : bow.rear;
    return end ? z + Math.sign(end[1]) * end[0] * (x / half) ** 2.4 * ease(end[1], ends[Number(end[1] > 0)], z) : z;
  };
  const outside = (x, y, z) => blend(d.edge(z, y), Math.abs(x) - half, paper(bowed(Math.abs(x), z), y));
  const wheels = axles.map((z, k) => ({ z, ...arches[k] }));
  const fromArch = (z, y) => Math.min(...wheels.map((a) => Math.hypot(z - a.z, y - a.y) - a.r));

  /** The skin of the left half: strips across the roof and the ends and round the edge, and the flat side within them. */
  const net = ({ step = 0.15, angle = 0.16, shortest = 0.012, snap = 7e-4 } = {}) => {
    const between = (points) => points.slice(1).flatMap((p, k) => {
      const long = Math.hypot(p[0] - points[k][0], p[1] - points[k][1]);
      return evenly(0, 1, Math.max(1, Math.ceil(long / step))).slice(1).map((t) => points[k].map((v, i) => lerp(v, p[i], t)));
    });
    const [back, front] = [[path[0][0], hem], [path.at(-1)[0], hem]];
    const rows = [back, ...between([back, ...path.slice(1, -1), front])].map(([z, y]) => {
      const r = d.edge(z, y);
      const inwards = [z, y].map((_, k) => (paper(z - (k ? 0 : H), y - (k ? H : 0)) - paper(z + (k ? 0 : H), y + (k ? H : 0))) / (2 * H));
      const laid = (x) => z - (bowed(x, z) - z); // where the end of the body lies at the side
      const at = (x, inside) => [x, y === hem ? hem : Math.max(hem, y + inwards[1] * inside), laid(x) + inwards[0] * inside];
      return [...evenly(0, half - 1.2 * r, Math.ceil(half / step)).map((x) => at(x, 0)), ...ROUND.map(([u, v]) => at(half - r * (1 - u), r * (1 - v))),
        at(half, 1.2 * r)];
    });
    const skin = new Skin(outside, { snap }).net(rows);
    // the flat side: a grid as far as it fits, and triangles between that and the points of the rim
    const foot = [rows.at(-1), rows[0]].map((row) => row.at(-1)[2]);
    const rim = [
      ...rows.map((row) => nearest(slid(outside, row.at(-1)), skin.p)).map((k) => ({ at: skin.p[k], k })),
      ...evenly(...foot, Math.round((foot[0] - foot[1]) / step)).slice(1, -1).map((z) => [half, hem, z]).map((p) => ({ at: p, k: skin.add(p) })),
    ];
    const { cells, holes } = grid((z, y) => paper(bowed(half, z), y) < -1.2 * d.edge(z, y) - 0.07 && y > hem + 0.08,
      [ends[0], ends[1], hem, Math.max(...path.map(([, y]) => y))], step);
    const numbers = new Map();
    const corner = ([z, y]) => {
      const name = `${z} ${y}`;
      if (!numbers.has(name)) numbers.set(name, skin.add([half, y, z]));
      return numbers.get(name);
    };
    for (const [a, b, c, e] of cells) for (const t of [[a, b, c], [a, c, e]]) skin.triangle(...t.map(corner));
    const all = [...rim.map(({ k }) => k), ...holes.flat().map(corner)];
    for (const t of triangulated(rim.map(({ at }) => [at[2], at[1]]), holes)) skin.triangle(...t.map((k) => all[k]));
    return skin.refine({ angle, shortest: () => shortest, longest: () => step * 1.6 });
  };

  return {
    d, hem: () => hem, arches: wheels, fromArch, outside, net,
    views: {
      side: (p, n) => (n[0] > 0.3 ? [p[2], p[1]] : null),
      nose: (p, n) => (n[2] > 0.3 ? [p[0], p[1]] : null),
      tail: (p, n) => (n[2] < -0.3 ? [p[0], p[1]] : null),
      top: (p, n) => (n[1] > 0.6 ? [p[0], p[2]] : null),
    },
    /** Half the width at a height. */
    wide: (y, z) => root((x) => outside(x, y, z), 0, half + 0.3),
    /** Where it ends in front (way 1) or behind (-1), at a height and `x` metres from the middle: z. */
    end: (y, way, x = 0) => {
      let z = ends[way > 0 ? 1 : 0] + way * 0.1;
      while (outside(x, y, z) > 0) z -= way * 0.02;
      return root((v) => outside(x, y, v), z, z + way * 0.02);
    },
  };
}
