// The outside of any car, SUV, van or pickup as one formula, made from a list of lines: what a few large sheets have in common (sides, hood, nose, tail), and a cabin of
// the same kind on top (side windows, roof, windshield, back). The formula is negative inside and grows with the distance outside, so ../shared/skin.mjs can follow it.
// Metres. x is the distance from the middle (both sides are alike), y the height above the road, z forward from half way between the axles.
//
// The design `d` of a vehicle, see kinds/suv.mjs. A line is a list of points [at, value] with a flowing curve through them, straight beyond its ends:
//   seen from the side, [z, height]     deck: hood, and below the windows of the cabin where the body ends; crest: where the side turns into the shoulder; belt: foot of
//                                       the side windows; rocker: where the side turns under; hem: lower edge of the bodywork; roof
//   seen from the side, [height, z]     nose and tail: how far ahead of, and behind, the middle; wind and back: windshield and back window, wind forward, back backward
//   seen from above, [z, metres]        hip: half the width; tuck: how far the windows stand in from there
//   along the car, [z, metres]          lean: how much the shoulder comes in for each metre up; crown: how round the hood is across; edge: radius between side and top
//   corner { front, rear }              the round corners: [x, z] where they begin, radius, how far the sides lie back, radius of the edge across the end of the hood
//   house [from, to]                    z of the cabin where it stands on the body. In there the belt lies a centimetre or more below the deck
//   tumble [a, b], pillar [r, r]        how far the windows lean in: a * up + b * up^2; radii between roof and sides, and between sides and back
//   bow { front, rear }, camber         how round the windshield, the back window and the roof are across
//   arches [{ y, r }, { y, r }]         the round openings for the wheels; flare: how far the sides swell round them
//   An open car has no `roof`, `wind`, `back`, `tuck`, `tumble`, `pillar`, `bow` and `camber`, and no cabin then: see open.mjs.
//   creases { side, nose, tail, hood }  sharp lines in the sheet, lists of crease() below: side [[z, height], ...], nose and tail [[x, height], ...], hood [[z, x], ...]
import { blend, curve, ease, evenly, join, lerp, root } from '../shared/curves.mjs';
import { hang } from '../shared/hang.mjs';
import { unroll } from '../shared/shells.mjs';
import { edge, Skin, slope, vec } from '../shared/skin.mjs';

const LINES = ['deck', 'crest', 'belt', 'rocker', 'hem', 'nose', 'tail', 'hip', 'lean', 'crown', 'edge', 'roof', 'wind', 'back', 'tuck'];

/** What a slope takes off a distance that was measured straight up or straight along. */
const level = (f, a, b) => {
  const H = 0.01;
  return curve(evenly(a, b, 24).map((v) => [v, 1 / Math.hypot(1, (f(v + H) - f(v - H)) / (2 * H))]));
};

/**
 * A sharp line, { at: [[along, across], ...], high, up, down, soft, ends: [from, to, fade] }: the sheet stands out by `high` metres there (or lies back, if that is below 0)
 * and comes back within about `up` metres above or outside of it and `down` metres on the other side. `soft` is the radius of its edge.
 */
function crease({ at, high, up = 0.05, down = 0.05, soft = 0.004, ends: [from, to, fade] = [-9, 9, 0.1] }) {
  const line = curve(at);
  return (across, along) => {
    const off = across - line(along);
    const far = (Math.hypot(off, soft) - soft) / (off > 0 ? up : down);
    return far > 7 ? 0 : high * Math.exp(-far) * ease(from, from + fade, along) * ease(to, to - fade, along);
  };
}
/** All of them together. */
const creases = (list = []) => {
  const each = list.map(crease);
  return (across, along) => each.reduce((sum, f) => sum + f(across, along), 0);
};

/** The lines of a vehicle, all of it moved ahead and up by so many metres: for a kind that has the front of another one. */
export function moved(d, ahead, up) {
  const seen = (list) => list.map(([z, y, ...more]) => [z + ahead, y + up, ...more]);
  const upright = (way) => (list) => list.map(([y, z]) => [y + up, z + way * ahead]);
  const above = (list) => list.map(([z, v]) => [z + ahead, v]);
  const how = {
    ...Object.fromEntries(['deck', 'crest', 'belt', 'rocker', 'hem', 'roof'].map((k) => [k, seen])), nose: upright(1), wind: upright(1), tail: upright(-1), back: upright(-1),
    ...Object.fromEntries(['hip', 'lean', 'crown', 'edge', 'tuck'].map((k) => [k, above])),
    corner: ({ front, rear }) => Object.fromEntries(Object.entries({ front, rear }).map(([k, [x, z, ...more]]) => [k, [x, z + ahead, ...more]])),
    house: (list) => list.map((z) => z + ahead), arches: (list) => list.map(({ y, r }) => ({ y: y + up, r })), widest: (y) => y + up, height: (y) => y + up,
    creases: ({ side = [], hood = [], nose = [], tail = [] }) => ({
      side: side.map((c) => ({ ...c, at: seen(c.at), ends: c.ends?.map((v, k) => (k < 2 ? v + ahead : v)) })), hood: hood.map((c) => ({ ...c, at: above(c.at), ends: c.ends?.map((v, k) => (k < 2 ? v + ahead : v)) })),
      ...Object.fromEntries(Object.entries({ nose, tail }).map(([k, list]) => [k, list.map((c) => ({ ...c, at: c.at.map(([x, y]) => [x, y + up]) }))])),
    }),
  };
  return Object.fromEntries(Object.entries(d).map(([k, v]) => [k, how[k] ? how[k](v) : v]));
}

export function shell(d) {
  const line = Object.fromEntries(LINES.filter((k) => d[k]).map((k) => [k, curve(d[k])]));
  const arches = d.axles.map((z, k) => ({ z, ...d.arches[k] }));
  const fromArch = (z, y) => Math.min(...arches.map((a) => Math.hypot(z - a.z, y - a.y) - a.r));
  const { front, rear } = d.corner;
  const fold = Object.fromEntries(['side', 'nose', 'tail', 'hood'].map((k) => [k, creases(d.creases?.[k])]));
  const [first, last] = [arches[0], arches.at(-1)];
  const doors = [last.z + last.r, first.z - first.r]; // from wheel to wheel

  /** The side of the body without its edges: x at a height. */
  const flank = (y, z) => {
    let x = line.hip(z) - d.barrel * (y - d.widest) ** 2;
    x += d.flare * ease(0.02, 0.12, line.crest(z) - y) * Math.exp(-((Math.max(0, fromArch(z, y)) / 0.075) ** 2));
    const t = (y - line.rocker(z)) / 0.40; // the doors are hollowed out above the sill
    if (t > 0 && t < 1) x -= d.hollow * 6.75 * t * (1 - t) ** 2 * ease(doors[1] + 0.05, doors[1] - 0.35, z) * ease(doors[0] - 0.05, doors[0] + 0.35, z);
    return x + fold.side(y, z);
  };
  const [under, tuckedIn] = [Math.max(first.z, -last.z) + 0.4, d.undercut ?? 0.12]; // the bumpers are narrower at their lower edge than the sills
  const side = (x, y, z) => {
    const [top, low] = [line.crest(z), line.rocker(z)];
    const up = y - top;
    const shoulder = flank(top, z) - line.lean(z) * up - (up > 0 ? 1.2 * up * up : 0);
    const sill = flank(low, z) + 0.42 * (y - low) + tuckedIn * ease(under, under + 0.4, Math.abs(z));
    return blend(0.006, blend(0.003, x - flank(y, z), (x - shoulder) * 0.95), (x - sill) * 0.92);
  };
  const [noseLevel, tailLevel] = [level(line.nose, 0.15, 1.3), level(line.tail, 0.15, 1.3)];
  /** The body up to the hood and the foot of the windows. */
  const lower = (x, y, z) => {
    x = Math.abs(x);
    const c = z > 0 ? front : rear;
    const bow = c[3] * (x / 0.75) ** 2.3;
    const face = z > 0 ? (z - line.nose(y) - fold.nose(y, x) + bow) * noseLevel(y) : (-z - line.tail(y) - fold.tail(y, x) + bow) * tailLevel(y);
    const wall = blend(c[2], side(x, y, z), face);
    const top = line.deck(z) - line.crown(z) * (x / 0.8) ** 2.2 + fold.hood(x, z);
    const round = Math.atan2(Math.abs(z) - Math.abs(c[1]), Math.max(0.01, x - c[0]));
    return blend(lerp(line.edge(z), c[4], ease(0.1, 1.2, round)), wall, (y - top) * 0.98);
  };

  const cabin = d.roof ? cabinOn({ d, line, lower }) : () => 1; // metres: far from everywhere
  const groove = d.groove ?? (() => 0.004);
  const outside = d.roof ? (x, y, z) => join(groove(Math.abs(x), z), lower(x, y, z), cabin(x, y, z)) : lower;

  return {
    ...line, d, arches, doors, fromArch, flank, lower, cabin, outside,
    net: (fine) => net({ outside, hem: line.hem, corner: d.corner, high: d.height + 0.3 }, fine),
    views: views({ d, lower, cabin }),
    ...edges({ d, line, cabin }),
    /** Half the width at a height. */
    wide: (y, z) => root((x) => outside(x, y, z), 0, 1.5),
  };
}

/** The formula of the cabin that stands on a body: windows, roof, windshield and back. */
function cabinOn({ d, line, lower }) {
  /** Half the width at the belt, where the side windows begin. */
  const [from, to] = d.house;
  for (const z of evenly(from, to, 31)) {
    if (lower(0.3, line.belt(z), z) >= 0) throw new Error(`At z = ${z.toFixed(2)} the belt lies above the bodywork: from ${from} to ${to} (house) it has to stay below the deck, and within nose and tail`);
  }
  const shoulderWidth = curve(evenly(from, to, 31).map((z) => [z, root((x) => lower(x, line.belt(z), z), 0.3, 1.4)]));
  const heights = [line.belt(0) - 0.2, d.height + 0.1];
  const [windLevel, backLevel] = [level(line.wind, ...heights), level(line.back, ...heights)];
  const [a, b] = d.tumble;
  return (x, y, z) => {
    x = Math.abs(x);
    const up = y - line.belt(z);
    const slant = up > -0.04 ? a * up + b * up * Math.abs(up) : -0.04 * a - 0.8 * (up + 0.04); // out of the way below the belt
    const wall = (x - (shoulderWidth(Math.min(to, Math.max(from, z))) - Math.max(0, line.tuck(z)) - slant)) * 0.94;
    const windshield = (z - line.wind(y) + d.bow.front * (x / 0.65) ** 2) * windLevel(y);
    const end = (-z - line.back(y) + d.bow.rear * (x / 0.65) ** 2) * backLevel(y);
    const roof = y - line.roof(z) + d.camber * x ** 2.4;
    const floor = line.belt(z) - 0.2 - y; // inside the body, or the slope of the windshield would come out again under the nose
    return blend(d.pillar[0], blend(d.pillar[1], wall, end), windshield, roof, floor);
  };
}

/** Upright planes for the net: lengthwise at the tail, fanning out round its corner, across, and the same in front. */
function planes({ corner: { front: [fx, fz], rear: [rx, rz] } }, { across, fan, inward, eye }) {
  const xs = (x) => evenly(x, 0, inward);
  const at = (z) => lerp(rx, fx, (z - rz) / (fz - rz));
  return [
    ...xs(rx).reverse().map((v) => ({ at: [v, rz], to: [0, -1], eye, inner: xs(rx).map(() => [v, rz]) })),
    ...evenly(-Math.PI / 2, 0, fan).slice(1, -1).map((t) => ({ at: [rx, rz], to: [Math.cos(t), Math.sin(t)], eye, inner: xs(rx).map(() => [rx, rz]) })),
    ...evenly(rz, fz, across).map((z) => ({ at: [0, z], to: [1, 0], eye, inner: xs(at(z)).map((v) => [v, z]) })),
    ...evenly(0, Math.PI / 2, fan).slice(1, -1).map((t) => ({ at: [fx, fz], to: [Math.cos(t), Math.sin(t)], eye, inner: xs(fx).map(() => [fx, fz]) })),
    ...xs(fx).map((v) => ({ at: [v, fz], to: [0, 1], eye, inner: xs(fx).map(() => [v, fz]) })),
  ];
}

/**
 * The first skin of the left half. `fine` { across, fan, inward, cells, angle, shortest, longest, eye }: how many planes lie along the car, in each corner and from there to
 * the middle, how many points on each, and how the triangles are split afterwards (see Skin.refine). `eye` is a height at which every plane meets the bodywork from inside.
 * With `snap` (see Skin) cuts are less than a millimeter off, and that takes away almost a third of the triangles.
 */
export function net({ outside, hem, corner, high }, { across = 34, fan = 8, inward = 4, cells = 20, angle = 0.16, shortest = 0.012, longest = 0.16, eye = 0.7, snap = 7e-4 } = {}) {
  const rows = planes({ corner }, { across, fan, inward, eye }).flatMap((plane) => { // each begins at the lower edge of the bodywork
    const { at: [x, z], to: [dx, dz] } = plane;
    let r = 1.4;
    const low = () => hem(z + dz * r);
    while (outside(x + dx * r, low(), z + dz * r) > 0) r -= 0.004;
    return hang(outside, [plane], { angle: Math.atan2(low() - eye, r), far: Math.hypot(low() - eye, r) + 0.06, cells, turn: 0.2, high });
  });
  const skin = new Skin(outside, { snap }).net(rows);
  // where the fans end, triangles without any width lie across the first and the last upright plane
  skin.t = skin.t.filter((t) => [corner.front[1], corner.rear[1]].every((z) => t.some((k) => Math.abs(skin.p[k][2] - z) > 1e-3)));
  const gap = hole(skin, hem);
  if (gap) throw new Error(`The skin has a hole at x, y, z = ${gap.map((v) => v.toFixed(2)).join(', ')}. Is there bodywork above corner.front and corner.rear, and does every upright plane through them meet it at the height of the eye?`);
  return skin.refine({ angle, shortest: () => shortest, longest: () => longest });
}

/** A place on an edge that has a triangle on one side only, though it lies neither in the middle nor along the lower edge of the bodywork. */
function hole({ p, t }, hem) {
  const open = new Map();
  for (const [a, b, c] of t) {
    for (const [from, to] of [[a, b], [b, c], [c, a]]) {
      if (!open.delete(edge(from, to))) open.set(edge(from, to), [p[from], p[to]]);
    }
  }
  return [...open.values()].map(([a, b]) => a.map((v, k) => (v + b[k]) / 2)).find(([x, y, z]) => x > 1e-4 && y > hem(z) + 0.05);
}

/**
 * How one looks at the skin to draw on it. Each view turns a point and the way it faces into a place [across, up] on paper, or null where it cannot be seen from there:
 *   side [z, y]     nose, tail [w, y]: w runs from the middle outwards and round the corner     top [x, z]: the hood     windshield, back [x, y]
 */
function views({ d, lower, cabin }) {
  const { front, rear } = d.corner;
  const [nose, tail] = [unroll({ x: front[0], z: front[1], r: front[2] }), unroll({ x: rear[0], z: -rear[1], r: rear[2] })];
  const onCabin = (p) => cabin(...p) < lower(...p);
  const middle = (d.house[0] + d.house[1]) / 2;
  return {
    side: (p, n) => (n[0] > 0.25 ? [p[2], p[1]] : null),
    nose: (p, n) => (p[2] > front[1] - 0.55 && n[1] < 0.9 && !onCabin(p) ? [nose(p), p[1]] : null),
    tail: (p, n) => (p[2] < rear[1] + 0.25 && n[1] < 0.9 && !onCabin(p) ? [tail([p[0], p[1], -p[2]]), p[1]] : null),
    top: (p, n) => (n[1] > 0.4 && p[2] > middle && !onCabin(p) ? [p[0], p[2]] : null),
    windshield: (p, n) => (n[2] > 0.2 && p[2] > middle && onCabin(p) ? [p[0], p[1]] : null),
    back: (p, n) => (n[2] < -0.12 && p[2] < middle && onCabin(p) ? [p[0], p[1]] : null),
  };
}

/** Where the big windows end. */
function edges({ d, line, cabin }) {
  const facing = (x, y, z) => vec.unit(slope(cabin, [x, y, z]));
  return {
    /** The edge of the roof above the side windows: its height at z. */
    rail(z) {
      let y = line.belt(z);
      const x = (h) => root((v) => cabin(v, h, z), 0, 1.4);
      while (y < d.height && facing(x(y), y, z)[1] < 0.62) y += 0.004;
      return y;
    },
    /** The corner between windshield (or back window) and side at a height: [x, z]. `way` is 1 in front and -1 behind. */
    pillar(y, way) {
      const z = (x) => root((v) => cabin(x, y, v * way), 0, 3.6) * way;
      let x = 0.3;
      while (x < 1.2 && Math.abs(facing(x, y, z(x))[0]) < 0.5) x += 0.004;
      return [x, z(x)];
    },
  };
}
