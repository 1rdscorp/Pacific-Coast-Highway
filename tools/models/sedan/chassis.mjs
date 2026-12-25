// The dark parts under the car: the housings the wheels stand in, and the floor.
import { box, put, THREE } from '../lib.mjs';
import { evenly, root } from '../shared/curves.mjs';
import { ARCHES, hem, outside } from './shape.mjs';
import { outwards, sheet, towards } from '../shared/solids.mjs';

/** The housings have to clear a wheel pushed up by 9 cm, the front ones also a wheel steered by 36 degrees. */
export const HOUSING = { r: 0.425, y: 0.352, inner: { front: 0.455, rear: 0.665 } };
/** How far a housing reaches ahead of its axle and behind it at a height y. Below the axle its walls go straight down. */
export const housingReach = (y) => Math.sqrt(Math.max(0, HOUSING.r ** 2 - Math.max(0, y - HOUSING.y) ** 2));
/** They end this far below the middle of the wheel, radians: lower down they would hang out under the bumpers. */
const END = 0.34;
/** Depth of the flange that the wheel arch is folded into, metres. */
export const FLANGE = 0.034;

/** x of the bodywork at a place seen from the side. */
const skinAt = (y, z) => root((x) => outside(x, y, z), 0.4, 1.1);

/** Height of the floor under the car at a place z. */
const low = (z) => hem(z) + 0.012;

/** One housing on the left: from the flange of the arch over the wheel and down to the inner wall, and at both ends straight down to the floor. */
function housing({ z: axle, y: middle, r }) {
  const inner = axle > 0 ? HOUSING.inner.front : HOUSING.inner.rear;
  const flange = (y, z) => [skinAt(Math.max(0.17, y), z) - FLANGE + 0.004, y, z];
  const wall = [inner, HOUSING.y, axle];
  const rows = evenly(-END, Math.PI + END, 20).map((a) => {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const first = flange(middle + r * s, axle + r * c);
    const roof = (x) => [x, HOUSING.y + HOUSING.r * s, axle + HOUSING.r * c];
    return [first, roof(Math.min(first[0] - 0.004, 0.875)), roof(inner), wall];
  });
  const [ahead, behind] = [rows[0], rows.at(-1)].map(([, [x, , z]]) => {
    const y = low(z);
    return [flange(y, axle + Math.sign(z - axle) * Math.sqrt(r ** 2 - (middle - y) ** 2)), [x, y, z], [inner, y, z], wall];
  });
  return sheet([ahead, ...rows, behind], (p, n) => outwards(-1)([p[0] - 0.75, p[1] - HOUSING.y, p[2] - axle], n), 0.7);
}

/** Half the length of the gap in the floor where a wheel stands, metres. */
const GAP = 0.4;

/**
 * The floor: one closed sheet from the lower edge of the bodywork inwards, so that nobody can look into the hollow body when the
 * car lies on its side or roof. It leaves a gap for each wheel and closes it with a wall behind the wheel.
 */
function floor() {
  const inner = (axle) => (axle > 0 ? HOUSING.inner.front : HOUSING.inner.rear);
  const steps = ARCHES.flatMap(({ z }) => [z - GAP, z + GAP]).flatMap((z) => [z - 1e-4, z + 1e-4]);
  const [rear, front] = [-2.65, 2.5].map((far) => root((z) => outside(0, low(z), z), Math.sign(far) * 1.9, far) - Math.sign(far) * 0.004);
  // close together at the ends, where it follows the round corners of the bumpers
  const along = evenly(0, Math.PI, 60).map((a) => (rear + front) / 2 - (Math.cos(a) * (front - rear)) / 2);
  const rows = [...along, ...steps].sort((a, b) => a - b).map((z) => {
    const y = low(z);
    const arch = ARCHES.find((a) => Math.abs(z - a.z) < GAP);
    const wide = root((x) => outside(x, y, z), 0, 1.1) - 0.004;
    return [[0, y, z], [arch ? Math.min(wide, inner(arch.z)) : wide, y, z]];
  });
  const walls = ARCHES.map(({ z }) => sheet([z - GAP, z + GAP].map((at) => [[inner(z), 0.165, at], [inner(z), HOUSING.y + 0.01, at]]), towards(1, 0, 0)));
  return [sheet(rows, towards(0, -1, 0)), ...walls, box(0.38, 0.05, 2.9, 0.19, 0.165, 0.3)]; // the box is what hangs lowest: exhaust and front frame
}

/** The silencer that lies across the car in front of the rear bumper. */
const silencer = () => put(
  new THREE.CylinderGeometry(0.09, 0.09, 0.5, 10).rotateZ(Math.PI / 2), 0.25, 0.275, -2.14, 0, 0, 0, [1, 0.75, 1.3],
);

/** Everything on the left half; the right half is a mirror image. */
export const chassis = () => [...ARCHES.map(housing), ...floor(), silencer()];
