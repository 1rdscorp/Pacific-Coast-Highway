// What an open car has where others have a cabin: the opening in the bodywork with its lining, a windshield in a frame, the folded top behind the seats. All of it can be seen from
// all sides, so it is part of the outside. Metres; x from the middle, y up, z forward.
import { box, put } from '../lib.mjs';
import { closed, evenly, lerp, outline, root, rounded } from '../shared/curves.mjs';
import { vec } from '../shared/skin.mjs';
import { cushion, sheet, towards } from '../shared/solids.mjs';
import { cutAway } from './dress.mjs';
import { COLOR, inColor } from './finish.mjs';

const { cross, minus, unit } = vec;

/**
 * The opening of the cockpit, `points` [[x, z, radius], ...] seen from above, from the middle in front round the left side to the middle behind.
 *   cut                 for the list of dress(): leaves out the skin in there
 *   lining(s, way)      what covers its edge and goes down inside: `way` [[inwards, down], ...] from the edge, for each colour one after the other: [[colour, way], ...]
 */
export function opening(points) {
  const at = outline(closed(rounded(points, { closed: false })));
  const line = rounded(points, { closed: false, step: 0.4 });
  const dense = line.slice(1).reduce((all, q) => {
    const [x, z] = all.at(-1);
    const count = Math.ceil(Math.hypot(q[0] - x, q[1] - z) / 0.24);
    return [...all, ...evenly(0, 1, count).slice(1).map((t) => [lerp(x, q[0], t), lerp(z, q[1], t)])];
  }, [line[0]]);
  /** The way into the opening at each point of its edge, on the map. */
  const inwards = dense.map((_, k) => {
    const [a, b] = [dense[Math.max(0, k - 1)], dense[Math.min(dense.length - 1, k + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return k === 0 ? [0, -1] : k === dense.length - 1 ? [0, 1] : [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  });
  return {
    cut: cutAway((x, y, z) => at(x, z)),
    lining: (s, colours) => colours.map(([colour, way]) => {
      const rows = dense.map(([x, z], k) => {
        const [u, w] = inwards[k];
        const high = root((y) => s.outside(x, y, z), 0.5, 1.6);
        return way.map(([far, down]) => [Math.max(0, x + u * far), high - down, z + w * far]);
      });
      return inColor(colour, sheet(rows, (p, n) => n[1] - 0.6 * n[0], 0.7));
    }),
  };
}

/**
 * A windshield that stands by itself: `foot` and `head` are functions of the share of the way from the middle to the side, 0 to 1, that give [x, y, z]. The frame is `wide` in front, and
 * has the colour of the car outside and is black inside. Gives { half, whole } for write(),
 * and `glass(level)` for its `only`: the two sheets lie in the same place, and simpler() would take them for one thing without any body.
 */
export function standing({ foot, head, wide = 0.030, bulge = 0.02 }) {
  const place = (u, v) => {
    const [a, b] = [foot(Math.abs(u)), head(Math.abs(u))];
    const p = a.map((c, k) => lerp(c, b[k], v));
    return [Math.sign(u) * p[0], p[1], p[2] + bulge * 4 * v * (1 - v)];
  };
  const H = 0.01;
  /** The way the glass faces, forward and up. */
  const facing = (u, v) => unit(cross(minus(place(u + H, v), place(u - H, v)), minus(place(u, v + H), place(u, v - H))));
  // up the pillar, round the corner, and along the upper edge to the middle
  const [cu, cv] = [0.90, 0.88];
  const bend = evenly(0, Math.PI / 2, 4).slice(1, -1).map((a) => [cu + (1 - cu) * Math.cos(a), cv + (1 - cv) * Math.sin(a)]);
  const path = [...evenly(-0.05, cv, 5).map((v) => [1, v]), ...bend, ...evenly(cu, 0, 5).map((u) => [u, 1])];
  const middle = place(0, 0.5);
  const section = (q) => path.map(([u, v], k) => {
    const [p, n] = [place(u, v), facing(u, v)];
    const [before, after] = [place(...path[Math.max(0, k - 1)]), k === path.length - 1 ? place(-0.05, 1) : place(...path[k + 1])];
    const along = unit(minus(after, before));
    const side = cross(along, n);
    const away = vec.dot(side, minus(p, middle)) > 0 ? 1 : -1; // out of the glass
    return q.map(([out, ahead]) => {
      const r = p.map((c, i) => c + away * side[i] * out * wide + n[i] * ahead);
      return k === path.length - 1 ? [0, r[1], r[2]] : r;
    });
  });
  const outer = sheet(section([[-0.9, -0.002], [-0.75, 0.012], [0.3, 0.016], [0.85, 0.002], [0.9, -0.018]]), (p, n) => n[1] + n[2], 0.9);
  const inner = sheet(section([[0.9, -0.018], [0.4, -0.034], [-0.7, -0.030], [-0.95, -0.010], [-0.9, -0.002]]), (p, n) => -n[2] - n[1], 0.9);
  /** A sheet between two heights, shares of the way up, `off` metres in front of the glass, seen from the front (way 1) or from the seats (-1). `cells` are its pieces, up and across. */
  const pane = ([low, high], way, off = 0, cells = [2, 8]) => {
    const across = evenly(-0.97, 0.97, cells[1]);
    return sheet(evenly(low, high, cells[0]).map((v) => across.map((u) => place(u, v).map((c, k) => c + facing(u, v)[k] * off))), (p, n) => way * (n[2] + n[1]), 1);
  };
  return {
    half: [[[outer], 'paint'], inColor(COLOR.trim, inner)],
    whole: [inColor(COLOR.trim, ...[1, -1].map((way) => pane([-0.03, 0.06], way, way * 0.001)))],
    // one sheet for each side to see it from, so that one never looks through both
    glass: (level) => [[1, -1].map((way) => pane([0.055, 0.985], way, 0, level ? [1, 4] : [2, 8])), level === 2 ? 'window' : 'glass'],
  };
}

/**
 * The dashboard of an open car: `at` [y, z] is the middle of its upper edge towards the seats, `deep` how far it reaches ahead from there. A hood over the dials in front of the driver, who sits
 * at x = `driver`, and a screen in the middle.
 */
export function board({ at: [y, z], deep, wide, driver, color, top = COLOR.dash }) {
  const shape = (rows, facing) => sheet(rows, facing, 0.5);
  const xs = evenly(-wide / 2, wide / 2, 6);
  const profile = [[0, deep], [-0.004, deep * 0.45], [0.004, 0.05], [-0.018, 0], [-0.06, -0.012]];
  const lower = [[-0.06, -0.012], [-0.17, 0.02], [-0.30, 0.10], [-0.42, 0.24]];
  const lay = (list) => xs.map((x) => list.map(([up, ahead]) => [x, y + up, z + ahead - 0.10 * (x / wide) ** 2]));
  return [
    inColor(top, shape(lay(profile), (p, n) => n[1]), put(cushion(0.34, 0.085, 0.20, 4, [3, 1, 2]), driver, y + 0.018, z + 0.06, 0.1)),
    inColor(color, shape(lay(lower), towards(0, 0.2, -1)), put(box(0.19, 0.34, 0.60), 0, y - 0.46, z - 0.30), put(cushion(0.20, 0.06, 0.34, 6, [1, 1, 1]), 0, y - 0.27, z - 0.46)),
    [[put(box(0.26, 0.15, 0.012), 0, y + 0.02, z - 0.012, -0.12)], 'gloss'],
  ];
}

/** The top, folded into a soft bundle behind the seats under its cover: its middle [y, z], how wide, high and deep. */
export const folded = ([y, z], [wide, high, deep], color = 0x1d1d1f) => inColor(color,
  put(cushion(wide, high, deep, 5, [6, 2, 3]), 0, y, z), put(cushion(wide * 0.97, high * 0.8, deep * 0.34, 4, [6, 1, 1]), 0, y + high * 0.30, z + deep * 0.12));
