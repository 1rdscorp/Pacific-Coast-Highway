// Axles, springs and drive line: dark steel under the truck that one sees through the wheel openings and from behind. They stand
// still in the model; only the wheels go up and down, and these hide the difference.
import { box, put, THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { beam, both, drum, plate, tube } from '../shared/bars.mjs';
import { evenly } from '../shared/curves.mjs';
import { sheet, turned } from '../shared/solids.mjs';
import { HEX } from './colours.mjs';
import { ARCH, AXLES, WHEEL } from './plan.mjs';

/** Height of the hubs. */
const HUB = WHEEL.radius;
/** A straight rod or pipe through some places. */
const rod = (points, radius, sides = 6) => tube(points, radius, { sides, straight: true });

/** A flat bar bent along points [z, y], `wide` across the truck round x, `thick` metres. */
function bent(points, x, wide, thick) {
  const rows = points.map(([z, y], k) => {
    const [a, b] = [points[Math.max(0, k - 1)], points[Math.min(points.length - 1, k + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l].map((v) => v * (thick / 2)); // across the bar
    const at = (s, t) => [x + s * (wide / 2), y + t * n[1], z + t * n[0]];
    return [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), at(-1, -1)];
  });
  // each stretch is judged on its own: bent as much as this, there is no common inside
  return points.slice(1).map((_, k) => {
    const c = [0, 1, 2].map((q) => (rows[k][0][q] + rows[k][2][q] + rows[k + 1][0][q] + rows[k + 1][2][q]) / 4);
    return sheet([rows[k], rows[k + 1]], (p, n) => n[0] * (p[0] - c[0]) + n[1] * (p[1] - c[1]) + n[2] * (p[2] - c[2]), 0.3);
  });
}

/** One air-sprung drive axle: arms, bags, shock absorbers and brake chambers on both sides, and the housing between the wheels. */
function driveAxle(z0) {
  // a steel arm runs from its hanger ahead of the axle over it and down to the bag behind: [z, y]
  const arm = bent([
    [0.66, 0.622], [0.46, 0.664], [0.22, 0.694], [0, 0.704], [-0.11, 0.690], [-0.185, 0.610], [-0.215, 0.475], [-0.285, 0.388],
    [-0.54, 0.372],
  ].map(([z, y]) => [z0 + z, y]), 0.515, 0.098, 0.042);
  const hanger = plate([
    [0.985, -0.17], [0.985, 0.17], [0.90, 0.21], [0.745, 0.075], [0.585, 0.06], [0.585, -0.06], [0.745, -0.075], [0.90, -0.21],
  ].map(([y, z]) => [y, z + z0 + 0.66]), 'x', 0.485, 0.09);
  const eye = put(new THREE.CylinderGeometry(0.052, 0.052, 0.125, 12).rotateZ(Math.PI / 2), 0.515, 0.622, z0 + 0.66);
  const seat = [box(0.13, 0.15, 0.19, 0.515, 0.605, z0), box(0.12, 0.035, 0.20, 0.515, 0.74, z0)];
  const bow = [[0.468, 0.42], [0.468, 0.78], [0.562, 0.78], [0.562, 0.42]];
  const bolts = [-0.075, 0.075].map((dz) => rod(bow.map(([x, y]) => [x, y, z0 + dz]), 0.011, 5));
  const shock = [
    rod([[0.50, 0.93, z0 - 0.20], [0.545, 0.70, z0 - 0.155]], 0.024, 8),
    rod([[0.543, 0.71, z0 - 0.157], [0.585, 0.46, z0 - 0.105]], 0.033, 8),
  ];
  // the bag is a bellows between the arm and the frame
  const bag = turned([
    [0, 0.755], [0.115, 0.755], [0.138, 0.735], [0.140, 0.640], [0.137, 0.560], [0.125, 0.530], [0.098, 0.515], [0.098, 0.395], [0, 0.395],
  ], 16, { crease: 0.5 }).rotateZ(Math.PI / 2).translate(0.425, 0, z0 - 0.405);
  const chamber = [
    drum([0.520, 0.335, z0 + 0.36], [0.505, 0.405, z0 + 0.20], 0.084, { sides: 14, bulge: 0.012 }),
    rod([[0.505, 0.405, z0 + 0.2], [0.505, 0.44, z0 + 0.11]], 0.03),
  ];
  // the housing swells in the middle for the differential; its cover looks back
  const tubes = sheet(evenly(0.10, 0.63, 6).map((x) => {
    const r = 0.074 + 0.085 * Math.max(0, 1 - (x - 0.10) / 0.16) ** 2;
    return evenly(0, 2 * Math.PI, 12).map((a) => [x, HUB + r * Math.sin(a), z0 + r * Math.cos(a)]);
  }), (p, n) => n[1] * (p[1] - HUB) + n[2] * (p[2] - z0), 1);
  const cover = turned([
    [0, -0.165], [0.08, -0.155], [0.14, -0.12], [0.185, -0.055], [0.195, 0], [0.195, 0.05], [0.16, 0.08], [0.12, 0.22], [0.095, 0.24],
    [0.085, 0.42], [0.06, 0.43], [0.06, 0.50], [0, 0.50],
  ], 20, { crease: 0.5 }).rotateY(-Math.PI / 2).translate(0.02, HUB + 0.02, z0);
  const guide = rod([[-0.33, 0.80, z0 - 0.02], [0.05, 0.74, z0 - 0.02]], 0.022); // keeps the axle in the middle
  return {
    steel: [...both([...arm, hanger, eye, ...seat, ...bolts, ...shock]), ...both([tubes]), cover, guide],
    rubber: both([bag]), chamber: both(chamber),
  };
}

/** Front axle: a forged beam under two leaf springs, and the rod that turns both wheels. */
function frontAxle() {
  const line = [[-0.84, 0.50], [-0.66, 0.485], [-0.54, 0.40], [0.54, 0.40], [0.66, 0.485], [0.84, 0.50]].map(([x, y]) => [x, y, 0]);
  const beams = line.slice(1).flatMap((to, k) => beam(line[k], to, 0.10, 0.10));
  const leaf = (k) => evenly(0.74 - 0.16 * k, -0.78 + 0.16 * k, 6).map((z) => [z, 0.505 - 0.024 * k + 0.17 * (z / 0.78) ** 2]);
  const leaves = [0, 1].flatMap((k) => bent(leaf(k), 0.415, 0.088, 0.018));
  // both end inside the wheel housings, where a wheel that is turned all the way does not get
  const tie = rod([[-0.565, 0.42, -0.21], [0.565, 0.42, -0.21]], 0.022);
  const drag = rod([[0.47, 0.62, 0.55], [0.555, 0.50, 0.08]], 0.02);
  return [...beams, ...both(leaves), tie, drag];
}

/** The housing a front wheel turns in: from the edge of the opening over the wheel to an inner wall beside the frame. */
function wheelHousing() {
  const [r, inner] = [ARCH.r + 0.03, 0.565];
  const rows = evenly(-0.32, Math.PI + 0.36, 22).map((a) => {
    const at = (x, d) => [x, ARCH.y + (r + d) * Math.sin(a), ARCH.z + (r + d) * Math.cos(a)];
    return [at(1.165, -0.01), at(1.05, 0.012), at(inner, 0.012), [inner, 0.36, ARCH.z + 0.35 * Math.cos(a)]];
  });
  return sheet(rows, (p, n) => -n[1] * (p[1] - ARCH.y) - n[2] * (p[2] - ARCH.z) + n[0] * 0.2, 0.6);
}

/** Engine, gearbox and drive shafts, as far as one can see them from below, the exhaust, and the radiator behind the grille. */
function driveLine() {
  const [front, rear] = AXLES.drive;
  const shaft = (a, b) => rod([a, b], 0.055, 10);
  const pipe = [[-0.42, 0.52, -2.6], [-0.30, 0.56, -3.2], [-0.27, 0.56, -3.9], [-0.27, 0.52, -4.22], [-0.30, 0.42, -4.42]];
  return {
    dark: [
      box(0.62, 0.55, 1.55, 0, 0.86, 0.12), box(0.40, 0.18, 1.0, 0, 0.52, 0.25), // engine and its oil pan
      drum([0, 0.78, -0.62], [0, 0.72, -1.75], 0.21, { sides: 12 }), // gearbox
      shaft([0, 0.72, -1.75], [0, 0.65, -3.35]), shaft([0, 0.65, -3.35], [0, 0.56, front + 0.48]),
      shaft([0, 0.60, front - 0.15], [0, 0.55, rear + 0.48]),
      box(0.10, 0.09, 0.11, 0, 0.65, -3.35), // bearing between the first two
    ],
    exhaust: [drum([-0.42, 0.52, -1.1], pipe[0], 0.19, { sides: 14, bulge: 0.02 }), tube(pipe, 0.062, { sides: 10, steps: 16 })],
    radiator: [box(1.0, 0.66, 0.05, 0, 1.15, 0.94)],
  };
}

/** Everything as { dull: [geometry, ...] }, in its colours. */
export function axles() {
  const drives = AXLES.drive.map(driveAxle);
  const line = driveLine();
  return {
    dull: [
      ...paint(HEX.steel, ...drives.flatMap((d) => d.steel), ...frontAxle()),
      ...paint(HEX.rubber, ...drives.flatMap((d) => d.rubber), ...line.radiator),
      ...paint(0x5a5e61, ...drives.flatMap((d) => d.chamber)),
      ...paint(HEX.frame, ...both([wheelHousing()]), ...line.dark),
      ...paint(0x5d5953, ...line.exhaust),
    ],
  };
}
