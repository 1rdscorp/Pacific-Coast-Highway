// What is bolted to the outside of the SUV: the flares over its wheels, the steel in the front bumper with the winch, the rack on the roof, mirrors, handles, badges. Each gives a list of
// [shapes, finish, colour] for the left half (`half`) or for what stands in the middle or on one side only (`whole`).
import { box, put, THREE } from '../lib.mjs';
import { beam } from '../shared/bars.mjs';
import { evenly } from '../shared/curves.mjs';
import { facing, oblong, pipe, placed, slab } from '../shared/forms.mjs';
import { letters } from '../shared/letters.mjs';
import { onto } from '../shared/onto.mjs';
import { vec } from '../shared/skin.mjs';
import { cushion, sheet, towards } from '../shared/solids.mjs';
import { face, fin, highLamp, spoiler, wiper } from '../traffic/fittings.mjs';
import { HEX, made } from './finish.mjs';
import { EYE, outside, shape } from './shape.mjs';

export const onTail = (x, y) => onto(outside, [x, y, -3.2], [x, y, -1.6]);
export const onNose = (x, y) => onto(outside, [x, y, 3], [x, y, 1.6]);
const onSide = (y, z) => onto(outside, [1.4, y, z], [0.3, y, z]);
/** Height of the roof at a place. */
const roofAt = (x, z) => onto(outside, [x, 2.2, z], [x, 1.2, z]).p[1];

/** A flare over a wheel: a band of plastic that stands out from the sheet metal, with a flat face and both edges bevelled, and a lip that leads into the arch. */
function flare({ z: axle, y, r }) {
  const below = (way) => Math.asin(Math.min(0.5, (y - shape.hem(axle + way * r) - 0.004) / r)); // it ends at the lower edge of the body
  const section = [[-0.002, -0.030], [-0.002, 0.008], [0.004, 0.014], [0.046, 0.013], [0.060, -0.002]]; // [beyond the edge of the arch, out of the skin]
  const at = (a, off, out) => {
    const [z, h] = [axle + (r + off) * Math.cos(a), y + (r + off) * Math.sin(a)];
    return [shape.wide(h, z) + out, h, z];
  };
  const [first, last] = [-below(1), Math.PI + below(-1)];
  return [
    sheet(evenly(first, last, 36).map((a) => section.map(([off, out]) => at(a, off, out))), (p, n) => n[0], 0.35),
    ...[first, last].map((a) => sheet([section.slice(1).map(([off, out]) => at(a, off, out)), section.slice(1).map(([off]) => at(a, off, -0.010))], towards(0, -1, 0))), // closed at both ends
  ];
}

/** The steel in the middle of the front bumper: half its width, its height, how far it stands out, and the opening for the rope. */
const STEEL = { half: 0.500, low: 0.590, high: 0.792, out: 0.022 };
/** Where the face of it is at a distance from the middle. */
const steelAt = (x) => onNose(Math.min(x, STEEL.half), 0.70).p[2] + STEEL.out;
function steel() {
  const { half, low, high } = STEEL;
  const xs = [0, 0.12, 0.24, 0.36, half - 0.045, half];
  const rows = xs.map((x) => {
    const back = x === half ? 0.030 : 0;
    const z = steelAt(x) - back;
    return [[low - 0.020, z - 0.055], [low, z - 0.004], [low + 0.006, z], [high - 0.006, z], [high, z - 0.006], [high + 0.006, z - 0.050]].map(([y, at]) => [x, y, at]);
  });
  const end = sheet(rows.at(-1).map(([x, y, z]) => [[x, y, z], [x - 0.002, y, z - 0.05]]), towards(1, 0, 0));
  return [sheet(rows, (p, n) => n[2], 0.25), end];
}

/** A loop of forged steel to pull the car out by, `x` metres from the middle: it lies level, its ends go through a plate into the frame. `way` is 1 in front and -1 behind. */
function loop(x, y, z, way = 1) {
  const points = [[-0.036, -0.012], [-0.038, 0.030], [-0.030, 0.058], [-0.012, 0.072], [0.012, 0.072], [0.030, 0.058], [0.038, 0.030], [0.036, -0.012]];
  return [made('satin', HEX.hook, pipe(points.map(([u, out]) => [x + u, y, z + way * out]), 0.0115, { sides: 8, steps: 18 })), made('satin', HEX.frame, box(0.125, 0.052, 0.012, x, y, z + way * 0.002))];
}

/** Places of the rack on the roof: its rails, how high they stand, and its crossbars. */
const RACK = { x: 0.600, from: -1.98, to: 0.00, top: 1.850, bars: 5 };
function rail() {
  const { x, from, to, top } = RACK;
  const line = [[x, roofAt(x, to) - 0.004, to + 0.075], [x, top - 0.034, to + 0.020], [x, top - 0.016, to - 0.045], [x, top - 0.016, (from + to) / 2], [x, top - 0.016, from + 0.045],
    [x, top - 0.034, from - 0.020], [x, roofAt(x, from) - 0.004, from - 0.075]];
  const feet = evenly(from + 0.16, to - 0.16, 3).map((z) => box(0.030, top - 0.025 - roofAt(x, z) + 0.006, 0.070, x, (top - 0.025 + roofAt(x, z) - 0.006) / 2, z));
  return made('satin', HEX.rack, pipe(line, 0.0165, { sides: 8, steps: 34, up: [1, 0, 0], flat: 0.9 }), feet);
}
const crossbars = () => made('satin', HEX.rack, ...evenly(RACK.from + 0.22, RACK.to - 0.22, RACK.bars - 1).map((z) => box(2 * RACK.x, 0.014, 0.042, 0, RACK.top - 0.018, z)));

/** A handle on a door at [height, z]: a strap of black plastic that stands out from a shallow dish. */
function handle([y, z]) {
  const at = (off, along, up = 0) => { const { p, n } = onSide(y + up, z + along); return p.map((v, k) => v + n[k] * off); };
  const strap = pipe([at(0.004, 0.105), at(0.026, 0.088), at(0.034, 0.045), at(0.034, -0.045), at(0.026, -0.088), at(0.004, -0.105)], 0.0135, { sides: 8, steps: 14, flat: 0.62, up: [1, 0, 0] });
  const dish = sheet(evenly(-1, 1, 8).map((t) => [-1, 1].map((s) => at(0.0012, t * 0.088, s * 0.024 * Math.sqrt(1 - Math.min(1, t * t) * 0.9)))), towards(1, 0, 0));
  return made('gloss', null, strap, dish);
}

/** Flat letters that follow the left side of the body, standing on the height y round z, as somebody reads them who looks at that side. */
function onDoor(text, high, [y, z], gap, side) {
  const g = letters(text, high, gap);
  const { position, normal } = g.attributes;
  for (let k = 0; k < position.count; k++) {
    const { p, n } = onSide(y + position.getY(k), z - side * position.getX(k));
    position.setXYZ(k, side * (p[0] + n[0] * 0.0015), p[1] + n[1] * 0.0015, p[2] + n[2] * 0.0015);
    normal.setXYZ(k, side * n[0], n[1], n[2]);
  }
  return g;
}
/** The word on the sides, as others put the name of a version there. */
export const sideWord = (text) => [1, -1].map((side) => onDoor(text, 0.036, [1.290, -1.86], 0.35, side));

/**
 * The mirrors on the doors: [height, z] of the foot, the size of the head and how far that stands away from the door and above the foot, and how far it is turned towards the driver on the left and on the
 * right, radians.
 */
const MIRROR = { foot: [1.168, 0.562], size: [0.222, 0.184, 0.128], out: 0.042, up: 0.132, turn: { left: 0.32, right: 0.50 } };
/** Their glass is turned half way between the eyes and the lane behind the car. */
const LANE = [1.6, 1.0, -8];
/** The mirror on the left (side 1) or the right (side -1), drawn on the left in both cases. */
export function mirror(side) {
  const { foot: [y, z], size: [w, h, d], out, up, turn: turns } = MIRROR;
  const turn = turns[side > 0 ? 'left' : 'right'];
  const door = shape.wide(y, z);
  const middle = [door + out + w / 2, y + up, z];
  const back = d * 0.18; // so far behind its middle the head is cut off. The glass stands askew in a frame on that cut
  const head = cushion(w, h, d, 5, [6, 5, 3]);
  const { position } = head.attributes;
  for (let k = 0; k < position.count; k++) position.setZ(k, Math.max(position.getZ(k), -back));
  const [eye, lane] = [[side * EYE[0], EYE[1], EYE[2]], LANE].map((q) => vec.unit(vec.minus(q, middle)));
  const way = vec.unit(eye.map((v, k) => v + lane[k]));
  const opening = oblong(w * 0.84, h * 0.80, 0.030, 4);
  const at = (off) => [middle[0] - Math.sin(turn) * (back + off), middle[1], middle[2] - Math.cos(turn) * (back + off)];
  return [
    made('gloss', null, put(head, ...middle, 0, turn),
      facing(slab(oblong(w * 0.985, h * 0.975, 0.040, 4), { high: 0.0265, round: 0.004, steps: 1, holes: [opening], deep: 0.0215 }), at(0), { turn: -turn })),
    [facing(slab(oblong(w * 0.83, h * 0.78, 0.028, 4), { high: 0.0004, round: 0.0001, steps: 1 }).slice(1), at(0.0195), { lean: Math.asin(way[1]), turn: Math.atan2(way[0], -way[2]) }), 'mirror'],
    made('dull', null, pipe([[door + 0.001, y, z + 0.012], [door + 0.055, y + 0.018, z + 0.012], [door + 0.088, y + 0.085, z + 0.012]], 0.020, { sides: 8, steps: 6, flat: 1.8, up: [0, 0, 1] })),
  ];
}

export const half = () => [
  made('dull', null, ...shape.arches.flatMap(flare)), made('satin', 0x2b2e30, steel()), ...loop(0.385, 0.645, steelAt(0.385)), rail(), handle([1.075, 0.045]), handle([1.085, -0.890]),
  spoiler(shape, { z: -2.09, long: 0.190, wide: 0.600, bow: 0.030, thick: 0.020, foot: [0.074, 0.84] }), // no overhang: its shadow would be thinner than a pixel of the shadow picture, and ragged
  // a mud flap behind each rear wheel
  made('dull', HEX.rubber, put(box(0.265, 0.235, 0.012), 0.800, 0.395, -1.945, 0.06)),
];

/** Where the rope of the winch leaves the bumper: as `fairlead` under `suv` in src/config/physics.ts. */
const ROPE = [0, 0.672, steelAt(0) + 0.022];
/** The plate of aluminum with round edges that the rope runs through. */
function fairlead() {
  const [x, y, z] = ROPE;
  return [
    made('steel', 0xa9adb0, placed(slab(oblong(0.300, 0.086, 0.020, 3), { high: 0.022, round: 0.004, holes: [oblong(0.205, 0.030, 0.0145, 4)], deep: 0.012 }), [x, y, z - 0.022])),
    made('dull', HEX.liner, placed(new THREE.PlaneGeometry(0.21, 0.034), [x, y, z - 0.018])),
    made('chrome', 0x77797b, ...[-0.127, 0.127].map((u) => put(new THREE.CylinderGeometry(0.010, 0.010, 0.010, 6).rotateX(Math.PI / 2), u, y, z + 0.002))),
  ];
}
/** The hook at the end of the rope, as it hangs in the bumper while nobody needs it: an object of its own, because the game takes it away while the rope is out. */
export function winchHook() {
  const [x, y, z] = ROPE;
  const r = 0.027;
  const bend = evenly(1.85, -2.45, 12).map((a) => [x + r * Math.cos(a) * 1.05, y - 0.060 + r * Math.sin(a) * 1.15, z + 0.030]);
  return [
    made('satin', 0x232527, ...[box(0.034, 0.026, 0.040, x, y, z + 0.008)], put(new THREE.CylinderGeometry(0.019, 0.019, 0.030, 10).rotateZ(Math.PI / 2), x, y - 0.012, z + 0.030)),
    made('satin', HEX.hook, pipe([[x, y - 0.014, z + 0.030], [x, y - 0.026, z + 0.030], ...bend], (t) => 0.0098 - 0.0034 * t ** 3, { sides: 8, steps: 22, caps: true })),
    made('dull', 0x7d2419, box(0.020, 0.052, 0.003, x + 0.014, y - 0.112, z + 0.032)),
  ];
}

/** The back of the fin for the radio on the roof, which is open there. */
function finBack(z) {
  const y = roofAt(0, z);
  return made('gloss', null, sheet([[[-0.022, y - 0.01, z - 0.070], [0.022, y - 0.01, z - 0.070]], [[0, y + 0.058, z - 0.065], [0, y + 0.058, z - 0.065]]], towards(0, 0, -1)));
}

export const whole = () => [
  ...fairlead(), crossbars(), fin(shape, -1.86), finBack(-1.86),
  highLamp(shape, { y: 1.700, wide: 0.34 }), ...[wiper(shape, -1, [0.02, 1.352], [0.37, 1.374])].map(([list]) => made('dull', null, list)),
  // the handle of the tailgate over the number plate
  made('gloss', null, box(0.270, 0.026, 0.022, 0, 1.063, face(shape, 1.063, -1) - 0.004)),
  // the receiver for a trailer hitch, and a loop to pull by on each side of it
  made('satin', HEX.frame, ...beam([0, 0.578, -2.36], [0, 0.578, -2.560], 0.075, 0.075, { caps: true }), box(0.70, 0.050, 0.060, 0, 0.570, -2.42)),
  made('dull', HEX.liner, box(0.052, 0.052, 0.004, 0, 0.578, -2.5605)),
  ...[1, -1].flatMap((side) => loop(side * 0.300, 0.580, -2.480, -1)),
];
/** Where the number plate stands, in the hollow of the tailgate. There is none in front: the winch takes its place. */
export const plateAt = () => [0, 0.960, face(shape, 0.960, -1) + 0.012];
