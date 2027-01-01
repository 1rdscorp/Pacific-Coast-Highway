// What one sees below the SUV, from the side of a trail as much as through the arches: the linings of the arches, the floor of the body, and under it the frame with everything that hangs in it. Below the
// belly two steel plates slide over rocks. Made for the left half if it is called `half`, and whole otherwise.
import { box, put, THREE } from '../lib.mjs';
import { beam, drum, tube } from '../shared/bars.mjs';
import { evenly, lerp, root } from '../shared/curves.mjs';
import { sheet, towards, turned } from '../shared/solids.mjs';
import { HEX, made } from './finish.mjs';
import { AXLE, outside, shape } from './shape.mjs';

/** So far below the skin the lining of an arch begins, metres: the edge of the arch reaches further in. */
const BELOW = 0.018;
/** From the middle of the car to the wall beside a wheel, and how far down that reaches. Within `gap` metres of the axle it ends higher up, `over` the arms in front and the beam axle behind. */
const INNER = { front: { x: 0.445, low: 0.470, over: 0.700, gap: 0.27 }, rear: { x: 0.575, low: 0.500, over: 0.625, gap: 0.25 } };
/** Height of the underside of the body: under the people, and over the rear axle. */
export const FLOOR = { cabin: 0.475, axle: 0.640 };
/** Flat pieces of the lining over a wheel, whose middles lie on the edge of the arch and not inside of it. */
const PIECES = 18;
const hemAt = (z) => shape.hem(z) + 0.004;

/** The lining of an arch on the left: over the wheel, at both ends straight down to the lower edge of the body, and the wall beside the wheel. */
function lining({ z: axle, y, r }, { x: inner, low, over: higher, gap }) {
  const R = r / Math.cos(Math.PI / (2 * PIECES));
  const over = evenly(0, Math.PI, PIECES).map((a) => [axle + R * Math.cos(a), y + R * Math.sin(a)]);
  const line = [[over[0][0], hemAt(over[0][0])], ...over, [over.at(-1)[0], hemAt(over.at(-1)[0])]];
  const out = ([z, h]) => shape.wide(Math.max(shape.hem(z) + 0.01, h), z) - 0.002 - BELOW * Math.min(1, Math.max(0, h - y) / 0.1);
  const roof = sheet(line.map((q) => [out(q), inner].map((x) => [x, q[1], q[0]])), (p, n) => n[1] * (y - p[1]) * (p[1] > y ? 1 : 0) + n[2] * (axle - p[2]), 0.7);
  /** Height of the lining on its flat pieces. */
  const top = (z) => {
    const k = Math.max(1, over.findIndex(([at]) => at <= z));
    const [a, b] = [over[k - 1], over[k]];
    return lerp(a[1], b[1], (a[0] - z) / (a[0] - b[0]));
  };
  const zs = [...over.map(([z]) => z), ...[-1, 1].flatMap((way) => [0, 1e-4].map((e) => axle + way * (gap + e)))].sort((a, b) => b - a);
  const wall = (x, way) => sheet(zs.map((z) => [Math.min(top(z), Math.abs(z - axle) > gap + 5e-5 ? low : higher), top(z)].map((h) => [x, h, z])), towards(way, 0, 0));
  // whoever looks at it from below the middle of the car sees its other side, and that of its end towards the people
  const end = axle - Math.sign(axle) * (r + 0.001);
  const back = sheet([hemAt(end), FLOOR.cabin].map((h) => [[inner, h, end], [0.780, h, end]]), towards(0, 0, -Math.sign(axle)));
  return [roof, wall(inner, 1), wall(inner - 0.001, -1), back];
}

/** The underside of the body: under the people it is flat between the sills and steps up to clear the rear axle; below the bumpers it follows their lower edges. Nobody can look into the hollow body. */
function floor() {
  const [front, rear] = [AXLE.front - 0.50, AXLE.rear + 0.50];
  const level = (rows) => sheet(rows, towards(0, -1, 0));
  const edge = (z) => shape.wide(hemAt(z), z) - 0.002;
  /** Half the width of a wall across the car at z that reaches up to a height: inside the skin all the way. */
  const within = (z, high) => Math.min(edge(z), shape.wide(high, z) - 0.008);
  const zs = evenly(front, rear, 6);
  /** Below a bumper, from the wheels to its end: close together there, where it follows the round corners. */
  const bumper = (way) => {
    const [from, to] = [AXLE[way > 0 ? 'front' : 'rear'] + way * 0.50, way * root((v) => outside(0, hemAt(v * way), v * way), 0.5, 3)];
    return level(evenly(0, Math.PI / 2, 12).map((a) => from + (to - way * 0.003 - from) * Math.sin(a)).map((z) => [[0, hemAt(z), z], [edge(z), hemAt(z), z]]));
  };
  /** A wall across the car at z, up to a height that may differ from the middle to the side. */
  const across = (z, half, low, high, way) => sheet(evenly(0, half, 6).map((x) => [low, high(x)].map((y) => [x, y, z])), towards(0, 0, way));
  const hood = (z) => (x) => Math.max(1.0, root((y) => outside(x, y, z), 0.9, 1.5) - 0.012);
  return [
    level(zs.map((z) => [[0, FLOOR.cabin, z], [0.760, FLOOR.cabin, z]])), sheet(zs.map((z) => [[0.760, FLOOR.cabin, z], [0.775, hemAt(z), z], [edge(z), hemAt(z), z]]), (p, n) => -n[1] - n[0], 0.3),
    across(rear, 0.80, FLOOR.cabin, () => FLOOR.axle, -1), level([rear, AXLE.rear - 0.50].map((z) => [[0, FLOOR.axle, z], [INNER.rear.x + 0.001, FLOOR.axle, z]])),
      across(AXLE.rear - 0.50, within(AXLE.rear - 0.50, FLOOR.axle), hemAt(AXLE.rear - 0.50), () => FLOOR.axle, 1),
    bumper(-1), bumper(1), across(AXLE.front + 0.50, within(AXLE.front + 0.50, 0.95), hemAt(AXLE.front + 0.50), () => 0.95, -1),
    // the wall ahead of the feet, and the underside of the hood over the engine
    across(front + 0.002, 0.83, FLOOR.cabin, hood(front + 0.002), 1), level([front, 2.06].map((z) => [[0, 1.045, z], [0.62, 1.045, z]])),
  ];
}

/** A rail of the frame along points [x, y, z]: a box as wide and as high as given, which stays upright. */
function rail(points, wide, high) {
  const loop = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]];
  const rows = points.map(([x, y, z]) => loop.map(([a, b]) => [x + (a * wide) / 2, y + (b * high) / 2, z]));
  const at = (z) => points.reduce((best, q) => (Math.abs(q[2] - z) < Math.abs(best[2] - z) ? q : best));
  return sheet(rows, (p, n) => n[0] * (p[0] - at(p[2])[0]) + n[1] * (p[1] - at(p[2])[1]), 0.5);
}
/** From the front bumper over the arms, along under the people, up over the rear axle and to the bumper behind. */
const RAIL = [[0.405, 0.520, 2.16], [0.405, 0.530, 1.70], [0.405, 0.530, 1.02], [0.455, 0.415, 0.76], [0.470, 0.405, -0.60], [0.490, 0.430, -0.84], [0.505, 0.570, -1.10], [0.505, 0.585, -1.72],
  [0.505, 0.575, -2.05], [0.505, 0.590, -2.42]];

/** A plate of steel between two lines across the car, [z, y, half its width]: bent up at both sides, with its edge. */
function plate(rows) {
  const across = ([z, y, half], up = 0) => [[-half, y + 0.030 + up, z], [-half + 0.045, y + up, z], [half - 0.045, y + up, z], [half, y + 0.030 + up, z]];
  const [below, above] = [rows.map((q) => across(q)), rows.map((q) => across(q, 0.005))];
  const edge = (pick, way) => sheet([below, above].map(pick), towards(...way));
  return [
    sheet(below, (p, n) => n[2] * 0.3 - n[1], 0.3), sheet(above, (p, n) => n[1], 0.3),
    edge((all) => all[0], [0, 0, 1]), edge((all) => all.at(-1), [0, 0, -1]), edge((all) => all.map((row) => row[0]), [-1, 0, 0]), edge((all) => all.map((row) => row.at(-1)), [1, 0, 0]),
  ];
}
/** Pressed ribs on it, lengthwise at x. */
const rib = (x, rows) => sheet(rows.map(([z, y]) => [[x - 0.016, y, z], [x - 0.008, y - 0.007, z], [x + 0.008, y - 0.007, z], [x + 0.016, y, z]]), (p, n) => -n[1], 0.3);

/** The first one runs from the bumper back under the engine, the second one lies under the transfer case. */
const FRONT_PLATE = [[2.215, 0.545, 0.40], [2.07, 0.455, 0.39], [1.74, 0.315, 0.37], [1.60, 0.290, 0.365], [0.98, 0.285, 0.36], [0.93, 0.300, 0.36]];
const MIDDLE_PLATE = [[0.50, 0.305, 0.33], [0.44, 0.285, 0.33], [-0.34, 0.285, 0.33], [-0.40, 0.305, 0.33]];

export const half = () => [
  made('dull', HEX.liner, ...shape.arches.map((a) => lining(a, a.z > 0 ? INNER.front : INNER.rear)), floor()),
  made('satin', HEX.frame, rail(RAIL, 0.062, 0.120), sheet([[2.16, 1]].flatMap(([z]) => [-1, 1].map((b) => [-1, 1].map((a) => [0.405 + a * 0.031, 0.520 + b * 0.06, z]))), towards(0, 0, 1))),
  // brackets that carry the body, and the bow of the frame over the coil spring in front
  made('satin', HEX.frame, ...[0.62, -0.02, -0.66].map((z) => box(0.20, 0.045, 0.085, 0.58, 0.445, z)), beam([0.42, 0.60, AXLE.front], [0.478, 0.80, AXLE.front], 0.12, 0.05),
    box(0.105, 0.030, 0.105, 0.498, 0.815, AXLE.front)),
  // a steel tube beside the sill, on three arms from the frame, that slides over rocks
  made('satin', HEX.rack,
    tube([[0.78, 0.440, 0.845], [0.872, 0.395, 0.755], [0.885, 0.395, 0.70], [0.885, 0.395, -0.66], [0.872, 0.395, -0.715], [0.78, 0.440, -0.805]], 0.0285, { sides: 10, straight: true }),
    ...[0.52, 0.0, -0.50].flatMap((z) => beam([0.47, 0.385, z], [0.87, 0.392, z], 0.05, 0.035))),
];

/** What hangs in the frame: engine, gearbox, transfer case, shafts, tank, exhaust and the spare wheel below the floor behind. */
export function whole() {
  const gearbox = (rows) => sheet(rows.map(([z, y, r]) => evenly(0, 2 * Math.PI, 10).map((a) => [r * Math.cos(a) * 1.05, y + r * Math.sin(a), z])), (p, n) => n[0] * p[0] + n[1] * (p[1] - 0.45), 0.9);
  const tire = [[0.235, -0.105], [0.30, -0.130], [0.37, -0.118], [0.398, -0.085], [0.401, 0], [0.398, 0.085], [0.37, 0.118], [0.30, 0.130]];
  return [
    made('dull', HEX.frame, box(0.52, 0.42, 0.62, 0, 0.63, 1.42), gearbox([[1.10, 0.50, 0.185], [0.92, 0.47, 0.150], [0.60, 0.43, 0.105], [0.42, 0.43, 0.095]]), box(0.20, 0.10, 0.40, 0, 0.345, 1.40)),
    made('satin', HEX.cast, gearbox([[0.42, 0.455, 0.120], [0.36, 0.455, 0.145], [0.10, 0.455, 0.140], [0.02, 0.445, 0.095], [-0.06, 0.435, 0.055]]),
      put(new THREE.SphereGeometry(0.105, 12, 8), 0.06, 0.415, 1.33), ...beam([0.06, 0.415, 1.36], [0.06, 0.415, 1.10], 0.09, 0.09)),
    made('steel', 0x55585a, ...[[[-0.15, 0.400, 0.16], [0.06, 0.410, 1.12], 0.026]].map(([a, b, r]) => drum(a, b, r, { sides: 10 }))),
    // crossbeams of the frame
    made('satin', HEX.frame, ...[[2.02, 0.50, 0.81], [1.02, 0.385, 0.84], [-0.52, 0.385, 0.94], [-1.16, 0.585, 1.0], [-2.30, 0.545, 1.0]].map(([z, y, w]) => box(w, 0.055, 0.075, 0, y, z))),
    // the tank on the left with its plate
    made('dull', HEX.frame, box(0.34, 0.15, 0.66, 0.255, 0.405, -0.66)), made('steel', 0x4a4d4f, box(0.36, 0.008, 0.68, 0.255, 0.326, -0.66)),
    // the exhaust on the right: down from the engine, a drum, over the axle and out behind the wheel
    made('steel', HEX.pipe, tube([[-0.24, 0.48, 1.05], [-0.30, 0.42, 0.72], [-0.30, 0.415, -0.20], [-0.30, 0.415, -0.34]], 0.027, { sides: 8, steps: 10 }),
      drum([-0.30, 0.410, -0.34], [-0.30, 0.410, -0.84], 0.082, { sides: 14, bulge: 0.02 }),
      tube([[-0.30, 0.42, -0.84], [-0.34, 0.50, -1.02], [-0.42, 0.655, -1.22], [-0.42, 0.655, -1.55], [-0.52, 0.55, -1.92], [-0.66, 0.505, -2.10], [-0.72, 0.500, -2.22]], 0.026, { sides: 8, steps: 20 })),
    // the spare wheel below the floor
    made('dull', HEX.rubber, put(turned(tire, 26, { crease: 0.7 }), 0, 0.588, -1.99, 0, 0, Math.PI / 2)),
    made('satin', 0x2a2c2e, put(turned([[0.235, -0.105], [0.205, -0.06], [0.06, -0.05], [0, -0.05]], 20, { facing: towards(-1, 0, 0) }), 0, 0.588, -1.99, 0, 0, Math.PI / 2)),
    made('steel', null, plate(FRONT_PLATE), plate(MIDDLE_PLATE),
      ...[-0.24, -0.08, 0.08, 0.24].map((x) => rib(x, FRONT_PLATE.slice(1, -1))), ...[-0.18, 0, 0.18].map((x) => rib(x, MIDDLE_PLATE.slice(1, -1)))),
  ];
}
