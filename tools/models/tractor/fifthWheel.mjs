// The fifth wheel: the greased plate that carries the front of the trailer. It tips about X on two brackets, so it is a node of its
// own with its origin at the pivot; brackets and slide rails belong to the frame.
import { box, put, THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { beam, both, plate, tube } from '../shared/bars.mjs';
import { evenly } from '../shared/curves.mjs';
import { sheet, towards } from '../shared/solids.mjs';
import { HEX } from './colours.mjs';
import { FRAME, KINGPIN } from './plan.mjs';

/** Height of the pivot below the top of the plate, metres. */
const BELOW = 0.085;
export const PIVOT = [0, KINGPIN.y - BELOW, KINGPIN.z];

/** Radius of the round hole that the kingpin turns in, and half the width of the throat that leads to it. */
const HOLE = 0.044;
/**
 * The left half of the plate from above, [x, z] from the kingpin, clockwise from its front end: an arc in front, two ramps behind, and
 * between them a throat of 40 degrees that guides the kingpin into the jaws.
 */
const HALF = [
  ...evenly(Math.PI / 2, 0, 9).map((a) => [0.462 * Math.cos(a), 0.343 * Math.sin(a)]),
  [0.449, -0.085], [0.418, -0.175], [0.366, -0.262], [0.336, -0.440], [0.318, -0.476], [0.290, -0.483], [0.232, -0.483],
  [0.180, -0.440], [0.062, -0.115], [HOLE, -0.055],
  ...evenly(0, 1, 4).map((t) => [HOLE * Math.cos((t * Math.PI) / 2), HOLE * Math.sin((t * Math.PI) / 2)]),
];
/** The ramps slope down behind, so that the trailer slides up on them. */
const drop = (z) => -0.055 * Math.max(0, (-z - 0.27) / 0.213) ** 1.4;

/** The top of one half with its rounded border, and the edge below that. */
function half() {
  // the border falls away over the last centimetre; the middle of the plate is the seam between the halves and has none
  const inner = HALF.map(([x, z], k) => {
    const [a, b] = [HALF[Math.max(0, k - 1)], HALF[Math.min(HALF.length - 1, k + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [x === 0 || x < 1e-9 ? x : x + ((b[1] - a[1]) / l) * 0.010, z - ((b[0] - a[0]) / l) * 0.010];
  });
  const at = ([x, z], down) => [x, BELOW + drop(z) - down, z];
  const faces = THREE.ShapeUtils.triangulateShape(inner.map(([x, z]) => new THREE.Vector2(x, z)), []);
  const top = new THREE.BufferGeometry();
  top.setAttribute('position', new THREE.BufferAttribute(new Float32Array(inner.flatMap((p) => at(p, 0))), 3));
  top.setIndex(faces.flatMap(([a, b, c]) => {
    const [p, q, r] = [a, b, c].map((k) => inner[k]);
    return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) > 0 ? [a, c, b] : [a, b, c];
  }));
  top.computeVertexNormals();
  const edges = HALF.slice(1).map((_, k) => {
    const [a, b] = [HALF[k], HALF[k + 1]];
    const out = [-(b[1] - a[1]), b[0] - a[0]]; // to the left of the way, clockwise: outwards
    const rows = [[inner[k], inner[k + 1], 0], [a, b, 0.007], [a, b, 0.040]].map(([p, q, down]) => [at(p, down), at(q, down)]);
    return sheet(rows, towards(out[0], 0.05, out[1]), 0.9);
  });
  return { top, edges };
}

/** The plate with its ribs, jaws and release handle, round its pivot. */
export function fifthWheel() {
  const { top, edges } = half();
  /** Grooves for the grease: dark lines a hair above the plate. */
  const groove = (r, from, to) => sheet(evenly(from, to, 9).map((a) => (
    [r, r + 0.011].map((q) => [q * Math.sin(a), BELOW + 0.0008, 0.74 * q * Math.cos(a) + 0.01]))), towards(0, 1, 0));
  const ribs = [
    ...both([box(0.03, 0.055, 0.46, 0.385, 0.02, -0.02), box(0.03, 0.05, 0.38, 0.19, 0.02, -0.03)]),
    box(0.80, 0.05, 0.03, 0, 0.02, 0.17), box(0.62, 0.045, 0.03, 0, 0.02, 0.10),
  ];
  const pins = both([put(new THREE.CylinderGeometry(0.036, 0.036, 0.075, 12).rotateZ(Math.PI / 2), 0.455, 0, 0)]);
  // the jaws under the hole, and the bar that locks them
  const jaws = [
    put(new THREE.CylinderGeometry(0.085, 0.085, 0.040, 16), 0, BELOW - 0.047, 0.0), box(0.17, 0.03, 0.16, 0, BELOW - 0.052, 0.07),
  ];
  const handle = tube([
    [0.28, 0.035, 0.13], [0.46, 0.030, 0.15], [0.51, 0.026, 0.19], [0.555, 0.026, 0.15], [0.51, 0.026, 0.11], [0.46, 0.030, 0.15],
  ], 0.008, { sides: 5, steps: 14 });
  return {
    dull: [
      ...paint(0x35373a, ...both([top])), ...paint(HEX.steel, ...both(edges), ...ribs, ...pins, handle),
      ...paint(0x17150f, ...both([groove(0.19, 0.3, 2.15), groove(0.33, 0.35, 2.0)])), ...paint(0x1d1e1f, ...jaws),
    ],
  };
}

/** What carries it: two brackets on slide rails, and the plates between them. */
export function fifthWheelMount() {
  const [x, y, z] = [0.405, FRAME.top, KINGPIN.z];
  const top = PIVOT[1] + 0.012;
  const bracket = plate([
    [y + 0.02, z - 0.20], [y + 0.02, z + 0.20], [y + 0.055, z + 0.14], [top, z + 0.055], [top, z - 0.055], [y + 0.055, z - 0.14],
  ], 'x', x, 0.05);
  const along = (bx, by, from, to, wide, high) => beam([bx, by, z + from], [bx, by, z + to], wide, high, { caps: true });
  const rails = [...along(x + 0.055, y + 0.012, -0.62, 0.60, 0.075, 0.024), ...along(x + 0.02, y + 0.034, -0.60, 0.58, 0.02, 0.022)];
  const angle = along(0.442, 0.93, -0.60, 0.60, 0.014, 0.16);
  const across = [-0.56, 0.54].map((d) => box(2 * x, 0.016, 0.11, 0, y + 0.014, z + d));
  const base = box(2 * x, 0.02, 0.44, 0, y + 0.03, z);
  return { dull: [...paint(HEX.frame, ...both([bracket, ...rails, ...angle])), ...paint(HEX.steel, ...across, base)] };
}
