// The outside of what is one large box with round corners: a bus, the cab of a truck, a hood. Like shell.mjs a formula made from a list of lines, and it gives what
// dress(), patch(), joint() and arches() of dress.mjs want to know, so that windows, lamps and joints are drawn on it in the same way as on a car. Metres; x aside, y up, z forward.
//
// The design `d`. A line is a list of points [at, value] with a flowing curve through them, straight beyond its ends:
//   wide [[z, half the width], ...]       seen from above, at the height where it is widest
//   lean [[height, metres], ...]          how much it is narrower than that at a height
//   nose, tail [[height, z], ...]         how far ahead of the origin its front is in the middle, and how far ahead its rear: both are places along the truck
//   roof [[z, height], ...], hem [[z, height], ...]        its upper side, and where its lower edge is
//   bow { front, rear, roof }             how round these are across: metres that they lie back 1 m from the middle
//   round { front, rear, roof }           radii of the corners seen from above, and of the edge round the roof
//   arches [{ z, y, r }, ...]             openings for wheels
//   creases { side: [[[z, height], ...], high, up, down], ... }        a line where the side stands out by `high` metres, fading within `up` and `down` metres
import { blend, curve, evenly, root } from '../shared/curves.mjs';
import { unroll } from '../shared/shells.mjs';
import { sheet, towards } from '../shared/solids.mjs';
import { inColor } from './finish.mjs';
import { net } from './shell.mjs';

export function hull(d) {
  const lines = Object.fromEntries(['wide', 'lean', 'nose', 'tail', 'roof', 'hem'].map((k) => [k, curve(d[k])]));
  const { bow, round, arches = [] } = d;
  const folds = (d.creases ?? []).map(({ at, high, up, down }) => ({ at: curve(at), high, up, down }));
  const side = (x, y, z) => {
    const out = folds.reduce((sum, { at, high, up, down }) => {
      const off = y - at(z);
      return sum + high * Math.exp(-((Math.hypot(off, 0.006) - 0.006) / (off > 0 ? up : down)));
    }, 0);
    return x - lines.wide(z) + lines.lean(y) - out;
  };
  /** What a slope takes off a distance that was measured straight along. */
  const level = (f, v) => 1 / Math.hypot(1, (f(v + 0.01) - f(v - 0.01)) / 0.02);
  const outside = (x, y, z) => {
    x = Math.abs(x);
    const front = (z - lines.nose(y) + bow.front * x ** 2.4) * level(lines.nose, y);
    const rear = (lines.tail(y) - z + (bow.rear ?? 0) * x ** 2.4) * level(lines.tail, y);
    const top = (y - lines.roof(z) + (bow.roof ?? 0) * x ** 2.4) * level(lines.roof, z);
    return blend(round.roof, blend(round.rear, blend(round.front, side(x, y, z), front), rear), top);
  };
  const middle = d.eye ?? 1.0;
  /** Where the round corners begin, for the net and for views that go round them. */
  const [ahead, behind] = [lines.nose(middle), lines.tail(middle)];
  const reach = (r, z) => Math.max(0.12, lines.wide(z) - r - 0.03);
  const corner = {
    front: [reach(round.front, ahead), ahead - round.front - bow.front - 0.05], rear: [reach(round.rear, behind), behind + round.rear + (bow.rear ?? 0) + 0.05],
  };
  const heights = d.roof.map(([, y]) => y);
  const [nose, tail] = [[corner.front, 1], [corner.rear, -1]].map(([[x, z], way], k) => unroll({ x, z: z * way, r: k ? round.rear : round.front }));
  return {
    d, ...lines, arches, outside, cabin: outside, lower: outside, corner, belt: curve(d.belt ?? [[0, 1.2], [1, 1.2]]),
    fromArch: (z, y) => Math.min(9, ...arches.map((a) => Math.hypot(z - a.z, y - a.y) - a.r)),
    net: (fine) => net({ outside, hem: lines.hem, corner, high: Math.max(...heights) + 0.4 }, { eye: middle, ...fine }),
    views: {
      side: (p, n) => (n[0] > 0.3 ? [p[2], p[1]] : null),
      nose: (p, n) => (p[2] > corner.front[1] - 0.6 && n[1] < 0.93 ? [nose(p), p[1]] : null),
      tail: (p, n) => (p[2] < corner.rear[1] + 0.6 && n[1] < 0.93 ? [tail([p[0], p[1], -p[2]]), p[1]] : null),
      top: (p, n) => (n[1] > 0.4 ? [p[0], p[2]] : null),
    },
    /** Half the width at a place, and z of the front (way 1) or the rear (-1) at a height. */
    wideAt: (y, z) => root((x) => outside(x, y, z), 0, 2),
    end: (y, way, x = 0) => root((z) => outside(x, y, z), (ahead + behind) / 2, way > 0 ? ahead + 1.5 : behind - 1.5),
  };
}

/** The thinned-out skin may lie so far above its formula, metres: what is drawn on it has to lie higher. */
const OVER = 0.009;
/**
 * A joint drawn on the skin as a dark line, 7 mm wide, along points of a side ([z, y]) or an end ([x, y]): for the long straight ones of large vehicles, where
 * joint() of dress.mjs would cut thousands of small triangles. An entry for the list `fine` of write().
 */
export function line(s, view, points, { wide = 0.007, apart = 0.5, hex = 0x0c0d0e } = {}) {
  const way = view === 'nose' ? 1 : -1;
  const at = ([a, y]) => (view === 'side' ? [s.wideAt(y, a) + OVER, y, a] : [a, y, s.end(y, way, a) + way * OVER]);
  const look = view === 'side' ? towards(1, 0, 0) : towards(0, 0, way);
  const strips = points.slice(1).map((to, k) => {
    const from = points[k];
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const off = [(-(to[1] - from[1]) / long) * (wide / 2), ((to[0] - from[0]) / long) * (wide / 2)];
    const steps = evenly(0, 1, Math.max(1, Math.round(long / apart)));
    const rows = steps.map((t) => [1, -1].map((side) => at([0, 1].map((i) => from[i] + (to[i] - from[i]) * t + off[i] * side))));
    return sheet(rows, look, 1);
  });
  return inColor(hex, ...strips);
}

/** How far the skin of a hull may be thinned out: more than that of a car, because it is larger and one is further away. For dress(). */
export const PLAINER = { limits: { off: 0.008, line: 0.008, bend: { paint: 0.16, gap: 0.9, glass: 0.45, dull: 1.1, chrome: 0.9, gloss: 1, others: 0.7 } } };

/** Points of a rectangle with round corners, for patch(): from and to across, from and to up. */
export const oblong = ([a, b], [low, high], r = 0.02) => [[a, high, r], [b, high, r], [b, low, r], [a, low, r]];
/** The same across the middle, for patch() with `middle`. */
export const across = (half, [low, high], r = 0.02) => [[0, high], [half, high, r], [half, low, r], [0, low]];
