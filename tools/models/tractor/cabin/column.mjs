// What stands still under the steering wheel: the column, two shells that meet in a seam, and its stalks.
import { THREE } from '../../lib.mjs';
import { tube } from '../../shared/bars.mjs';
import { curve, evenly } from '../../shared/curves.mjs';
import { sheet } from '../../shared/solids.mjs';
import { made } from './looks.mjs';
import { STEERING } from './plan.mjs';
import { around, edge, placed, rectangle } from './shapes.mjs';

/** Half the width of the column at a distance from the wheel, and how far it reaches into the dashboard, metres. */
const half = curve([[0.045, 0.050], [0.07, 0.056], [0.14, 0.062], [0.24, 0.066], [0.36, 0.066]]);
const [FROM, TO] = [0.045, 0.34];

/** The upper shell (s = 1) is flatter than the lower one (s = -1). */
function shell(s) {
  const rows = evenly(FROM, TO, 6).map((z) => evenly(0, Math.PI, 12).map((a) => {
    const [across, up] = [Math.cos(a), Math.sin(a)];
    return [Math.sign(across) * Math.abs(across) ** 0.7 * half(z), s * (0.0008 + up ** 0.75 * half(z) * (s > 0 ? 0.62 : 0.95)), z];
  }));
  return sheet(rows, (p, n) => n[0] * p[0] + n[1] * p[1], 0.9);
}

/** A stalk along points: a rod `thick` metres in radius, with an end piece `long` metres long and behind a white ring a cap that can be turned. */
function stalk(points, thick, long) {
  const [a, b] = points.slice(-2).map((q) => new THREE.Vector3(...q));
  const along = b.clone().sub(a).normalize();
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along);
  const piece = (from, to, r) => {
    const middle = b.clone().addScaledVector(along, (from + to) / 2);
    return new THREE.CylinderGeometry(r, r, to - from, 14).applyQuaternion(turn).translate(...middle.toArray());
  };
  const wide = thick * 1.42;
  return [
    ...made('hard', 'black', tube(points, thick, { sides: 8, steps: 8 }), piece(-0.004, long, wide), piece(long + 0.002, long + 0.018, wide)),
    ...made('smooth', 'chalk', piece(long + 0.0002, long + 0.0018, wide * 0.96)),
  ];
}

export function column() {
  // z runs along the column towards the dashboard, y up from it, x to the left
  const place = new THREE.Matrix4().makeRotationX(STEERING.tilt).setPosition(...STEERING.at);
  const collar = around(rectangle(0.104, 0.092, 0.040, 6), [[0, -0.02], ...edge(0.004, 0)]).rotateY(Math.PI).translate(0, -0.004, 0.046);
  return placed(place, [
    ...made('hard', 'charcoal', shell(1), shell(-1), collar),
    ...stalk([[0.045, 0.004, 0.09], [0.085, 0.010, 0.085], [0.135, 0.024, 0.070]], 0.0075, 0.030),
    ...stalk([[-0.045, 0.004, 0.09], [-0.085, 0.010, 0.085], [-0.145, 0.028, 0.066]], 0.0085, 0.036),
  ]);
}
