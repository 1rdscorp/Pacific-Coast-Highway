// What one sees through the windows, and later from the driver's seat: dashboard, seats, gear lever, door trims, the shelf over the
// windshield and the curtain in front of the bunk. Simple shapes in the right places, all in one dull material.
import { box, put, THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { both, tube } from '../shared/bars.mjs';
import { ease, evenly, lerp, root } from '../shared/curves.mjs';
import { onto } from '../shared/onto.mjs';
import { cushion, sheet, towards, turned } from '../shared/solids.mjs';
import { cab, door, flank } from './cabShape.mjs';
import { HEX } from './colours.mjs';
import { SILL } from './plan.mjs';

/** The driver sits this far from the middle, the passenger too. */
const SEAT = 0.6;
/** Height of the floor, and how far back the cab reaches: there hangs the curtain. */
const [FLOOR, BACK] = [1.19, -2.0];
/** Middle of the steering wheel, how far its axis is tilted from level (radians), and its radius. */
export const STEERING = { at: [SEAT, 2.005, -0.815], tilt: 0.68, radius: 0.23 };

const inside = (y, z) => door(y, z) - 0.055;

/** A seat on its air spring, with armrests. `side` is 1 for the driver. */
function seat(side) {
  const [x, z] = [side * SEAT, -1.46];
  const lean = 0.20;
  const back = (g, up, out = 0) => put(put(g, 0, up, out), x, FLOOR + 0.50, z - 0.20, -lean);
  const folds = evenly(0, 5, 5).map((k) => [0.17 + (k % 2) * 0.025, FLOOR + 0.12 + k * 0.032]); // [radius, height]
  const bellows = turned([[0.12, folds[0][1]], ...folds, [0.12, folds.at(-1)[1]]], 12, { crease: 0.3 }).rotateZ(Math.PI / 2);
  const armrests = [-1, 1].map((s) => put(cushion(0.055, 0.06, 0.46, 4, [2, 2, 4]), x + s * 0.285, FLOOR + 0.70, z - 0.04)); // from the backrest
  return [
    ...paint(HEX.plastic, box(0.40, 0.12, 0.44, x, FLOOR + 0.06, z + 0.02), box(0.44, 0.05, 0.46, x, FLOOR + 0.31, z + 0.02)),
    ...paint(HEX.rubber, bellows.translate(x, 0, z + 0.02)),
    ...paint(
      HEX.cloth, put(cushion(0.53, 0.155, 0.53, 5, [5, 3, 5]), x, FLOOR + 0.42, z + 0.03, -0.10), // seat, backrest and headrest
      back(cushion(0.52, 0.66, 0.145, 4.5, [6, 7, 3]), 0.35), back(cushion(0.34, 0.21, 0.115, 4, [5, 4, 3]), 0.77, 0.005),
    ),
    ...paint(HEX.seam, back(cushion(0.30, 0.50, 0.05, 6, [4, 5, 1]), 0.35, 0.062)),
    ...paint(HEX.plastic, ...armrests),
  ];
}

/** Dashboard: one sheet from door to door. In front of the driver it rises over the gauges; the middle part turns towards him. */
function dashboard() {
  const wide = 0.93;
  const rows = evenly(-wide, wide, 34).map((x) => {
    const a = Math.abs(x);
    const screen = onto(cab, [Math.min(a, 0.9), 2.062, 0.6], [Math.min(a, 0.9), 2.062, -1.8]).p[2] - 0.03;
    const hump = ease(0.30, 0.22, Math.abs(x - SEAT)); // over the gauges
    const centre = ease(0.325, 0.26, x) * ease(-0.36, -0.24, x); // the panel in the middle
    const near = -0.735 + 0.010 * hump - centre * lerp(0.150, 0.045, ease(0.26, -0.24, x)) + 0.05 * (a / wide) ** 4;
    const top = 1.985 + 0.165 * hump;
    return [
      // from the windshield back over the top, round its edge, into the hollow with the gauges, and down to the floor
      [2.045, screen], [2.000 + 0.03 * hump, lerp(screen, near, 0.45)], [top, near + 0.075], [top - 0.004, near + 0.006], [top - 0.022, near],
      [top - 0.034, near + 0.022 + 0.020 * hump], [1.775 + 0.175 * hump, near + 0.055 + 0.010 * hump], [1.750 + 0.17 * hump, near + 0.02],
      [1.60, near + 0.045 - 0.05 * centre], [1.40, near + 0.16 - 0.10 * centre], [FLOOR, near + 0.23 - 0.10 * centre],
    ].map(([y, z]) => [x, y, z]);
  });
  return sheet(rows, towards(0, 1, -1), 0.55);
}

/** A round gauge of radius r on a flat panel, at x and y: face, ring, marks and needle, each a hair above the one before. */
function dial(x, y, r) {
  /** Something `far` from the middle of the dial, `turn` radians clockwise from its top. */
  const on = (g, turn, far, up, twist) => put(g, Math.sin(turn) * far, Math.cos(turn) * far, up, 0, 0, twist);
  const marks = evenly(-2.2, 2.2, 8).map((a) => on(new THREE.PlaneGeometry(r * 0.05, r * 0.16), a, r * 0.72, 0.0015, -a));
  const needle = on(new THREE.PlaneGeometry(r * 0.07, r * 0.74), 0.9, -r * 0.30, 0.003, Math.PI - 0.9);
  return [
    ...paint(HEX.black, new THREE.CircleGeometry(r, 20)), ...paint(0x565b5f, put(new THREE.RingGeometry(r * 0.86, r, 20, 1), 0, 0, 0.001)),
    ...paint(0xc9ccc8, ...marks), ...paint(0xc4531a, needle),
  ].map((g) => put(g, x, y, 0));
}

/** The gauges in front of the driver, two large and four small ones; in the middle a screen, switches and the knobs of the air brakes. */
function gauges() {
  // the panel leans like the sheet of the dashboard behind it
  const panel = [
    [-0.098, 0.004, 0.068], [0.098, 0.004, 0.068], [0, 0.045, 0.027], [0, -0.022, 0.027], [-0.200, 0.02, 0.030], [0.200, 0.02, 0.030],
  ].flatMap((at) => dial(...at)).map((g) => put(g, SEAT, 2.044, -0.672, -0.14, Math.PI, 0));
  const screen = [...paint(0x0b1216, box(0.23, 0.135, 0.010)), ...paint(0x26343b, box(0.205, 0.112, 0.011, 0, 0, -0.001))]
    .map((g) => put(g, 0.045, 1.885, -0.868, 0.05, 0.20, 0));
  const knob = (r0, r1, long, x, z) => put(new THREE.CylinderGeometry(r0, r1, long, 8).rotateX(Math.PI / 2), x, 1.70, z);
  const switches = evenly(-0.10, 0.18, 4).map((x) => knob(0.013, 0.015, 0.018, x, lerp(-0.80, -0.878, ease(-0.24, 0.26, x))));
  const brakes = [[0.235, 0xb3a114], [0.290, 0x9c1a16]].flatMap(([x, hex]) => paint(hex, knob(0.016, 0.016, 0.022, x, -0.85)));
  return [...panel, ...screen, ...paint(HEX.seam, ...switches), ...brakes];
}

/** Trim of one door, with armrest and pocket. */
function doorTrim() {
  const section = [ // [height, how far it stands out]
    [2.03, 0.0], [1.955, 0.012], [1.90, 0.035], [1.80, 0.030], [1.735, 0.032], [1.725, 0.085], [1.685, 0.088], [1.655, 0.03], [1.42, 0.02],
    [1.40, 0.055], [1.24, 0.055], [1.225, 0.02], [FLOOR, 0.02],
  ];
  const rows = evenly(-0.50, BACK, 9).map((z) => (
    section.map(([y, d]) => [inside(y, z) - d * ease(-0.55, -0.75, z) * ease(-1.78, -1.62, z), y, z])));
  return sheet(rows, towards(-1, 0, 0), 0.5);
}

/** Shelf with two flaps over the windshield, and the sun visors under it. */
function overhead() {
  const rows = evenly(-0.92, 0.92, 12).map((x) => {
    const a = Math.abs(x);
    const front = -0.80 - 0.16 * (a / 0.9) ** 2;
    return [
      [2.735, 0.02], [2.70, -0.10], [2.715, -0.34], [2.76, -0.37], [2.93, -0.37], [2.955, -0.34], [2.955, -0.24],
    ].map(([y, d]) => [x, y, front + d]);
  });
  const visors = [SEAT - 0.10, -SEAT + 0.10].map((x) => put(cushion(0.62, 0.02, 0.15, 8, [4, 1, 2]), x, 2.690, -0.965, 0.25));
  const seams = [-0.45, 0, 0.45].map((x) => box(0.008, 0.15, 0.006, x, 2.845, -1.175 - 0.16 * (Math.abs(x) / 0.9) ** 2));
  return { shelf: sheet(rows, (_, n) => -n[1] - n[2], 0.5), visors, seams };
}

/** The curtain in front of the bunk, in folds. */
function curtain() {
  const rows = evenly(-1.02, 1.02, 70).map((x) => {
    const fold = 0.022 * Math.sin(x * 38) + 0.008 * Math.sin(x * 91);
    const roof = root((y) => cab(x, y, BACK), 2, 3.8) - 0.07;
    return [FLOOR, 2.2, roof].map((y) => [x, y, BACK - 0.02 + fold]);
  });
  return sheet(rows, towards(0, 0, 1), 1);
}

/** Drawn curtains behind the small windows of the bunk. */
function bunkCurtains() {
  const rows = evenly(-2.56, -3.26, 20).map((z, k) => [2.03, 2.54].map((y) => [flank(y, z) - 0.045 - 0.012 * (k % 2), y, z]));
  return sheet(rows, towards(1, 0, 0), 0.2);
}

/** The gear lever on the floor, with its boot and knob. */
function gearLever() {
  const stick = tube([[0.17, FLOOR, -0.98], [0.175, 1.50, -1.00], [0.20, 1.72, -1.06], [0.215, 1.83, -1.09]], 0.0125, { sides: 6, steps: 8 });
  const boot = put(new THREE.ConeGeometry(0.095, 0.17, 10, 1, true), 0.17, FLOOR + 0.085, -0.98);
  const knob = put(cushion(0.055, 0.085, 0.055, 3.4, [3, 3, 3]), 0.219, 1.865, -1.10);
  return [...paint(HEX.steel, stick), ...paint(HEX.rubber, boot, knob)];
}

/** The floor from door to door; over the gearbox it rises. */
function floor() {
  const rows = [-0.52, -0.85, -1.4, BACK - 0.03].map((z) => [-1, 1].map((s) => [s * (inside(FLOOR, z) - 0.01), FLOOR + 0.006, z]));
  return [sheet(rows, towards(0, 1, 0)), box(0.34, 0.10, 0.9, 0.0, FLOOR + 0.05, -0.86)];
}

/** Geometries by material. */
export function interior() {
  const top = overhead();
  const column = put(new THREE.CylinderGeometry(0.048, 0.060, 0.34, 10, 1, true), SEAT, 1.880, -0.660, Math.PI / 2 + STEERING.tilt);
  const pedals = [[0.42, 0.075, 0.13], [0.60, 0.085, 0.10], [0.76, 0.07, 0.24]] // clutch, brake, throttle: x, width, height
    .map(([x, w, h]) => put(cushion(w, h, 0.022, 6, [2, 2, 1]), x, FLOOR + 0.05 + h / 2, -0.565, -0.75));
  return {
    dull: [
      ...paint(HEX.dash, dashboard(), column), ...gauges(), ...seat(1), ...seat(-1), ...gearLever(), ...paint(HEX.trim, ...both([doorTrim()])),
      ...paint(HEX.lining, top.shelf, ...top.visors), ...paint(HEX.plastic, ...top.seams, ...pedals), ...paint(HEX.floor, ...floor()),
      ...paint(HEX.curtain, curtain(), ...both([bunkCurtains()])),
      // closes the shell from below; without the thick part in the middle one could look through between cab and frame
      ...paint(HEX.frame, box(1.78, 0.01, 3.02, 0, SILL + 0.012, -2.04), box(1.5, 0.10, 3.0, 0, SILL - 0.04, -2.03)),
    ],
  };
}

/** The steering wheel, standing upright: its axis is z, and the driver looks at it along +z. */
export function steeringWheel() {
  const { radius } = STEERING;
  const rim = new THREE.TorusGeometry(radius, 0.0165, 8, 40);
  const pad = put(cushion(0.17, 0.15, 0.06, 3.2, [5, 5, 2]), 0, 0, 0.016);
  const arm = (angle, w) => put(cushion(radius - 0.06, w, 0.020, 8, [2, 2, 1]), (radius + 0.055) / 2, 0, 0.012).rotateZ(angle);
  const keys = [0, Math.PI].map((a) => put(cushion(0.045, 0.030, 0.012, 5, [2, 2, 1]), 0.112, 0, -0.002).rotateZ(a - 0.15));
  const arms = [arm(-0.15, 0.044), arm(Math.PI + 0.15, 0.044), arm(-Math.PI / 2, 0.036)];
  return [...paint(HEX.plastic, rim, pad), ...paint(HEX.seam, ...arms), ...paint(HEX.rubber, ...keys)];
}
