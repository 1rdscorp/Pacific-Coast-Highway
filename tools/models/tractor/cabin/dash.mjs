// The dashboard: one padded roll from door to door over the panels. In front of the driver it rises over the gauges, in the middle it turns
// towards him, and in front of the passenger there is a tray over the glove box.
//
// It is made of sections, one beside the other. Each is a line of [y, z] from the windshield over the roll, down the face and to the floor.
import { curve, ease, evenly, lerp } from '../../shared/curves.mjs';
import { onto } from '../../shared/onto.mjs';
import { sheet, towards } from '../../shared/solids.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { cab, door, within } from '../cabShape.mjs';
import { made, surfaces } from './looks.mjs';
import { CENTRE, CLUSTER, FLOOR } from './plan.mjs';

/** The roll seen from above and from behind: how far back its edge is, and how high its top. At both ends it curves away from the doors. */
const EDGE = curve([
  [0.94, -0.560], [0.915, -0.596], [0.88, -0.630], [0.83, -0.655], [0.77, -0.667], [0.70, -0.671], [0.60, -0.668], [0.46, -0.669], [0.36, -0.673],
  [0.28, -0.684], [0.21, -0.704], [0.13, -0.738], [0.03, -0.790], [-0.04, -0.821], [-0.085, -0.832], [-0.13, -0.826], [-0.20, -0.792], [-0.29, -0.752],
  [-0.42, -0.730], [-0.60, -0.722], [-0.74, -0.713], [-0.82, -0.694], [-0.88, -0.658], [-0.915, -0.618], [-0.94, -0.575],
]);
const TOP = curve([
  [0.94, 2.118], [0.90, 2.134], [0.86, 2.150], [0.79, 2.170], [0.70, 2.190], [0.60, 2.196], [0.46, 2.190], [0.36, 2.168], [0.28, 2.132], [0.21, 2.104],
  [0.13, 2.088], [0.0, 2.078], [-0.2, 2.072], [-0.5, 2.070], [-0.92, 2.072],
]);
/** Radius of the edge of the roll, and how thick it is. */
const ROLL = { r: 0.019, thick: 0.044 };

/** The trough under the windshield out of which the air comes: from and to, metres behind the glass, how deep, and how far to both sides. */
const TROUGH = { from: 0.054, to: 0.082, deep: 0.013, half: 0.77 };

/** The windshield where the dashboard meets it, z at x. */
const FOOT = 2.112; // height of that line
const screenAt = new Map();
function screen(x) {
  const a = Math.min(Math.abs(x), 0.88);
  const key = a.toFixed(4);
  if (!screenAt.has(key)) screenAt.set(key, onto(cab, [a, FOOT, 0.6], [a, FOOT, -1.8]).p[2]);
  return screenAt.get(key);
}

/** z on a flat panel at a place across and up, `off` metres in front of it. */
function plane(place, off = 0) {
  const e = place.elements;
  const [n, p] = [[e[8], e[9], e[10]], [e[12] + e[8] * off, e[13] + e[9] * off, e[14] + e[10] * off]];
  return (x, y) => p[2] - (n[0] * (x - p[0]) + n[1] * (y - p[1])) / n[2];
}
const behindGauges = plane(CLUSTER, -0.004);
const behindSwitches = plane(CENTRE, -0.004);

/** Half the width of the hollow with the gauges, and where it begins and ends from bottom to top. */
export const HOLLOW = { half: 0.274, low: 1.914, high: 2.140 };
/** The tray in front of the passenger: from, to, its floor and its ceiling, and how deep it is. */
export const TRAY = { from: -0.735, to: -0.30, low: 1.905, high: 2.005, deep: 0.17 };

const inHollow = (x) => Math.abs(x - 0.6) <= HOLLOW.half;
const inTray = (x) => x >= TRAY.from && x <= TRAY.to;
/** How much a place belongs to the part that turns towards the driver, 0 to 1. */
const turned = (x) => ease(0.345, 0.326, x) * ease(-0.125, -0.088, x);

/** The face of the dashboard below the roll, without hollows: z at a place across and up. */
export function face(x, y) {
  const roll = EDGE(x) + 0.030; // the roll hangs over it a little
  const straight = roll + 0.13 * Math.max(0, 1.98 - y) - 0.02 * ease(1.98, 1.80, y);
  return lerp(straight, behindSwitches(x, y), turned(x));
}

/** Section of the roll at x: from under the windshield over the top and round the edge to where it meets the face. */
function rollSection(x) {
  const [glass, edge, top] = [screen(x), EDGE(x), TOP(x)];
  const { r, thick } = ROLL;
  const [from, crest] = [glass - 0.030, edge + 0.045];
  const over = (t) => { // hollow in the middle, and level where the edge begins
    const y = 2.094 + (top - 2.094) * (1.5 * t - 0.5 * t ** 3) - 0.012 * Math.sin(Math.PI * t) ** 2;
    return [y, lerp(from, crest, t)];
  };
  const share = (back, most) => { // beside the doors there is no room for the trough
    const t = (glass - back - from) / (crest - from);
    return t > 0 && t < most ? t : most;
  };
  const [ahead, behind] = [share(TROUGH.from, 0.25), share(TROUGH.to, 0.45)];
  const deep = Math.abs(x) < TROUGH.half ? TROUGH.deep : 0;
  const trough = [ahead, ahead, behind, behind].map(over).map(([y, z], k) => (k === 1 || k === 2 ? [y - deep, z] : [y, z]));
  const round = evenly(0, Math.PI, 6).slice(1).map((a) => {
    const under = (thick - 2 * r) * ease(Math.PI / 2, Math.PI, a);
    return [top - r + r * Math.cos(a) - under, edge + r - r * Math.sin(a)];
  });
  const rest = evenly(behind, 1, 4).slice(1).map(over);
  return [[FOOT, glass - 0.006], over(0), ...trough, ...rest, [top - 0.0015, edge + 0.028], ...round, [top - thick - 0.002, edge + 0.075]];
}

/** Height of the top of the dashboard at x and z. */
export function topAt(x, z) {
  const line = rollSection(x);
  const k = Math.max(1, line.findIndex(([, back]) => back <= z));
  const [[y0, z0], [y1, z1]] = [line[k - 1], line[k]];
  return lerp(y0, y1, (z - z0) / (z1 - z0 || 1));
}

/** Section of the face at x, from the roll down. `hollow` is the panel of the gauges, `tray` the shelf in front of the passenger. */
function faceSection(x, hollow, tray) {
  const start = TOP(x) - ROLL.thick - 0.001;
  const { low, high } = hollow ? HOLLOW : TRAY;
  const back = (y) => (hollow ? behindGauges(x, y) : tray ? face(x, 1.95) + TRAY.deep : face(x, y));
  const top = turned(x) > 0.5 && !hollow ? start - 0.002 : Math.min(start - 0.002, high);
  const front = (y) => (hollow ? behindGauges(x, low) - 0.014 : face(x, y));
  return [
    [start, EDGE(x) + 0.055], [top, hollow ? back(top) + 0.004 : front(top)], [top - 0.001, back(top)], ...evenly(top, low, 3).slice(1).map((y) => [y, back(y)]),
    [low - 0.001, front(low)],
  ];
}

/** Section below that: over the knees or the glove box, round the lower edge, and down behind the pedals to the floor. */
function lowerSection(x, hollow) {
  const low = (hollow ? HOLLOW : TRAY).low - 0.001;
  const start = hollow ? behindGauges(x, low) - 0.014 : face(x, low);
  const knees = ease(0.30, 0.42, x);
  const bottom = lerp(lerp(1.60, 1.70, ease(-0.12, -0.06, x)), 1.70, knees);
  const at = (y) => lerp(face(x, y), start + (low - y) * 0.42 - 0.012 * ease(low, low - 0.02, y), knees);
  const line = evenly(low, bottom + 0.03, 3).map((y) => [y, at(y)]);
  const [, end] = line.at(-1);
  return [
    [low + 0.0005, start + 0.001], ...line, [bottom + 0.010, end + 0.004], [bottom, end + 0.016], [bottom - 0.002, end + 0.05],
    [bottom - 0.02, -0.52], [1.45, -0.455], [FLOOR + 0.10, -0.46], [FLOOR, -0.50],
  ];
}

/** The dark ground of the trough, and the ribs across it. */
function trough() {
  const { from, to, deep, half } = TROUGH;
  const strip = (x, wide, high) => [from + 0.001, to - 0.001].map((back) => {
    const z = screen(x) - back;
    return [x + wide, topAt(x, z) + high, z];
  });
  const ground = sheet(evenly(half, -half, 24).map((x) => strip(x, 0, 0.0006)), towards(0, 1, 0), 1);
  const ribs = evenly(-half, half, 37).slice(1, -1).map((x) => (
    sheet([[-0.002, 0], [-0.0016, deep - 0.002], [0.0016, deep - 0.002], [0.002, 0]].map(([wide, high]) => strip(x, wide, high)), towards(0, 1, 0), 0.5)));
  return [...made('carpet', 'night', ground), ...made('hard', 'black', ribs)];
}

/** Sections all the way across; twice at the same place where a hollow begins, so that it gets a wall there. With `few` there are half as many elsewhere. */
function across(few = false) {
  const step = 0.0004;
  const edges = [0.6 + HOLLOW.half, 0.6 - HOLLOW.half, TRAY.to, TRAY.from, TROUGH.half, -TROUGH.half];
  const plain = [
    0.94, 0.925, ...evenly(0.905, 0.62, 12), ...evenly(0.575, 0.30, 11), ...evenly(0.275, -0.15, 19), ...evenly(-0.18, -0.80, 14),
    ...evenly(-0.825, -0.925, 5), -0.94,
  ];
  const some = plain.filter((x, k) => !few || k % 2 === 0);
  const all = [...some.filter((x) => edges.every((e) => Math.abs(x - e) > 0.006)), ...edges.flatMap((e) => [e + step, e - step])];
  return all.sort((a, b) => b - a);
}

/** At the doors the dashboard runs on behind their trim and into the lining of the pillars. */
function fit(x, [y, z]) {
  const wall = door(Math.max(y, 1.3), Math.min(z, -0.46)) - (y > 2 ? 0.010 : 0.028);
  return within([Math.abs(x) > 0.935 ? Math.sign(x) * wall : Math.max(-wall, Math.min(wall, x)), y, z]);
}

/** A strip over the joint between the panel of the gauges and the part that turns towards the driver, from the roll down to the lower edge. */
function divider() {
  const [right, left] = [0.306, 0.337];
  const inFrontOf = plane(CENTRE, 0.005);
  /** z of the foremost place of the dashboard at a height. */
  const foremost = (y) => Math.min(inFrontOf(right, y), ...[0.328, left].flatMap((x) => [faceSection, lowerSection].flatMap((section) => {
    const line = section(x, true, false);
    return line.slice(1).flatMap(([y1, z1], k) => {
      const [y0, z0] = line[k];
      return (y0 - y) * (y1 - y) <= 0 && y0 !== y1 ? [lerp(z0, z1, (y - y0) / (y1 - y0))] : [];
    });
  })));
  const [low, high] = [1.698, 2.115];
  const lip = HOLLOW.low - 0.001; // under the gauges, where the dashboard stands out most
  const run = curve([low + 0.004, 1.76, 1.82, 1.87, lip, 1.96, 2.02, 2.07, high].map((y) => [y, foremost(y) - 0.007]));
  const across = [[0, 0.03], [0, 0.005], [0.0015, 0.0015], [0.005, 0], [0.5 * (left - right), -0.0012]]; // [from the edge inwards, how far back], up to the middle
  const section = (y, back) => {
    const half = across.map(([inset, out]) => [inset, run(y) + out + back]);
    return [...half.map(([inset, z]) => [right + inset, y, z]), ...half.slice(0, -1).reverse().map(([inset, z]) => [left - inset, y, z])];
  };
  const rows = [section(low, 0.03), section(low, 0.004), section(low + 0.004, 0), ...evenly(low + 0.02, high, 14).map((y) => section(y, 0))];
  return made('hard', 'iron', sheet(rows, towards(0, 0, -1), 0.9));
}

/** The sides of the footwells, from the dashboard to the doors. For the left. */
export function footwell() {
  const rows = [-0.44, -0.50, -0.575].map((z) => [FLOOR, 1.4, 1.7, 1.95, 2.05].map((y) => within([door(Math.max(y, 1.3), z) - 0.045, y, z])));
  return made('hard', 'slate', sheet(rows, towards(-1, 0, 0), 0.6));
}

export function dashboard() {
  const rows = (section, few) => across(few).map((x) => section(x, inHollow(x), inTray(x)).map((p) => fit(x, p)));
  const back = towards(0, 0.4, -1);
  // the stitches run a little ahead of the edge, from section to section, so that they lie on the triangles between them
  const [seamLine, slope] = [[], []];
  for (const x of across().filter((q) => Math.abs(q) < 0.91)) {
    const z = EDGE(x) + 0.066;
    seamLine.push([x, topAt(x, z), z]);
    slope.push([0, 0.02, topAt(x, z - 0.01) - topAt(x, z + 0.01)]);
  }
  return [
    ...made('matte', 'soot', sheet(rows(rollSection), towards(0, 1, -0.3), 0.7)),
    ...made('soft', 'graphite', sheet(rows(faceSection), back, 0.5)),
    ...made('hard', 'slate', sheet(rows(lowerSection, true), back, 0.6)),
    surfaces.seam('dash', ribbon(seamLine, slope, surfaces.width('dash'))), ...trough(), ...divider(),
  ];
}
