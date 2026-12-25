// The two seats: high backs with pleats, armrests, and under each the air spring in its rubber bellows.
import { THREE } from '../../lib.mjs';
import { ease, evenly } from '../../shared/curves.mjs';
import { turned } from '../../shared/solids.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { lock } from './belts.mjs';
import { Kit } from './kit.mjs';
import { surfaces } from './looks.mjs';
import { FLOOR, SEAT } from './plan.mjs';
import { block, pad, padded, placed } from './shapes.mjs';

/** Middle of each cushion, and its top above the floor. The driver's stands further ahead and higher. */
const PLACES = { driver: { x: SEAT, z: -1.255, high: 0.475 }, passenger: { x: -SEAT, z: -1.33, high: 0.445 } };
/** How far the backs lean, radians. */
const LEAN = 0.20;

/** n + 1 lines of points over a pad, for padded(): closer together near its edges, where it is round. */
const lines = (n) => evenly(-1, 1, n).map((t) => Math.sign(t) * Math.abs(t) ** 0.8);
/** The same for a pad with bolsters at both sides. */
const BOLSTERS = [-1, -0.92, -0.80, -0.62, -0.50, 0, 0.50, 0.62, 0.80, 0.92, 1];
/** How far the bolsters stand out at x, as a share. */
const bolster = (x) => ease(0.150, 0.225, Math.abs(x));
/** Pleats that run from side to side. */
const pleat = (v) => 0.0035 * Math.sqrt(Math.abs(Math.cos((v / 0.062) * Math.PI)));

/**
 * Stitches on the inner slopes of both bolsters of a pad: they lie on its triangles between two of its lines of points. `spot(x, row)` is a place
 * on it, `rows` where its other lines cross these, and `up` roughly the way it faces. Every cell between the lines is two triangles; `rising`
 * says which way the edge between them runs on the left side.
 */
function sew(kit, place, spot, rows, up, rising) {
  const [inner, outer, share] = [0.62, 0.80, 0.35];
  const vector = (p) => new THREE.Vector3(...p);
  for (const s of [-1, 1]) {
    const line = rows.map((row) => [inner, outer].map((x) => vector(spot(s * x, row))));
    const [path, faces] = [[], []];
    line.forEach(([a, b], k) => {
      const next = line[k + 1];
      const along = (next ?? line[k - 1])[0].clone().sub(a);
      const n = b.clone().sub(a).cross(along).normalize();
      const face = n.multiplyScalar(Math.sign(n.dot(vector(up)))).toArray();
      path.push(a.clone().lerp(b, share).toArray());
      faces.push(face);
      if (!next) return;
      const [from, to] = (s > 0) === rising ? [a, next[1]] : [next[0], b];
      path.push(from.clone().lerp(to, share).toArray()); // where it crosses that edge
      faces.push(face);
    });
    kit.interior.push(...placed(place, surfaces.seam('seat', ribbon(path, faces, surfaces.width('seat'), { off: 0.0008 }))));
  }
}

/** `rich` seats have finer pleats; the driver sees little of his own but the headrest, which is right behind his eyes. */
function cushions(kit, at, rich) {
  const fine = rich ? 1 : 0.5;
  const falls = (z, far) => ease(0.12, far, z); // the cushion is rounded off in front
  const base = { plump: 6, form: (x, y, z) => [x, y + (y > 0 ? 0.030 * bolster(x) - 0.028 * falls(z, 0.27) : 0), z] };
  const ahead = [-1, -0.88, -0.5, 0, 0.45, 0.75, 0.92, 1];
  kit.add(at(0, -0.062, 0), 'leather', 'sand', padded(0.52, 0.150, 0.53, {
    ...base, lines: [BOLSTERS, lines(4), ahead], hidden: (x, y) => y === -1 || (y === 1 && Math.abs(x) <= 0.5),
  }));
  const onBase = pad(0.52, 0.150, 0.53, base);
  sew(kit, at(0, -0.062, 0), (x, z) => onBase(x, 1, z), ahead.slice(1, -1), [0, 1, 0], false);
  kit.add(at(0, 0.001, 0.004), 'cloth', 'weave', padded(0.312, 0.05, 0.50, {
    plump: 7, lines: [lines(4), [-1, 0, 1], evenly(-1, 1, 28 * fine)], hidden: (x, y) => y <= 0,
    form: (x, y, z) => [x, y + (y > 0 ? pleat(z) - 0.032 * falls(z, 0.26) : 0), z],
  }));

  // wider at the shoulders than at the hips, and fuller where the spine is hollow
  const width = (y) => 1 - 0.10 * ease(0.12, 0.34, y) - 0.03 * ease(-0.1, -0.3, y);
  const lumbar = (y) => 0.022 * Math.exp(-(((y + 0.16) / 0.11) ** 2));
  const back = (y, z) => at(0, 0.02, -0.215, LEAN).multiply(new THREE.Matrix4().makeTranslation(0, y, z));
  const rest = { plump: 6, form: (x, y, z) => [x * width(y), y, z + (z > 0 ? 0.034 * bolster(x) * ease(0.33, 0.2, y) + lumbar(y) : 0)] };
  const upwards = lines(rich ? 12 : 9);
  kit.add(back(0.35, 0), 'leather', 'sand', padded(0.52, 0.70, 0.135, {
    ...rest, lines: [BOLSTERS, upwards, lines(3)], hidden: (x, y, z) => y === -1 || (z === 1 && Math.abs(x) <= 0.5 && Math.abs(y) < 0.8),
  }));
  const onBack = pad(0.52, 0.70, 0.135, rest);
  sew(kit, back(0.35, 0), (x, y) => onBack(x, y, 1), upwards.filter((y) => y > -0.9), [0, 0, 1], true);
  kit.add(back(0.33, 0.052), 'cloth', 'weave', padded(0.306, 0.585, 0.05, {
    plump: 5, lines: [[-1, -0.97, -0.88, -0.65, 0, 0.65, 0.88, 0.97, 1], evenly(-1, 1, 36 * fine), [-1, 0, 1]], hidden: (x, y, z) => z <= 0,
    form: (x, y, z) => [x * width(y + 0.02), y, z + (z > 0 ? pleat(y) + lumbar(y + 0.02) : 0)],
  }));
  kit.add(back(0.785, 0.022), 'leather', 'sand', padded(0.315, 0.215, 0.115, {
    plump: 3.8, lines: [lines(12), lines(10), lines(6)], hidden: (x, y) => y === -1,
    form: (x, y, z) => [x * (1 - 0.12 * ease(0, 0.1, y)), y, z + (z > 0 ? 0.005 * ease(0.06, 0.14, Math.abs(x)) : 0)],
  }));
  for (const s of [-1, 1]) kit.add(back(0.69, 0), 'satin', 'dim', new THREE.CylinderGeometry(0.006, 0.006, 0.09, 10).translate(s * 0.07, 0, 0));
}

/** One seat. `side` is 1 for the driver's, which stands on the left. */
function seat({ x, z, high }, side) {
  const kit = new Kit();
  /** A place on the seat: to the left, up and ahead from the middle of its top, tipped back by `lean`. The axes stay those of the truck. */
  const at = (px, py, pz, lean = 0) => new THREE.Matrix4().makeRotationX(-lean).setPosition(x + px, FLOOR + high + py, z + pz);
  cushions(kit, at, side < 0);
  for (const s of [1, -1]) {
    const arm = at(s * 0.292, 0.235, -0.045);
    kit.add(arm, 'leather', 'charcoal', padded(0.055, 0.058, 0.40, { plump: 5, lines: [lines(4), lines(4), lines(5)] }));
    kit.add(arm, 'hard', 'black', new THREE.CylinderGeometry(0.030, 0.030, 0.045, 16).rotateZ(Math.PI / 2).translate(-s * 0.004, -0.004, -0.185));
  }

  const floor = at(0, -high, 0);
  kit.add(floor, 'hard', 'black', block(0.42, 0.46, 0.115, { r: 0.03, e: 0.012 }).rotateX(-Math.PI / 2));
  const folds = evenly(0, 5, 5).map((k) => [0.168 + (k % 2) * 0.024, 0.115 + k * 0.034]); // [radius, height]
  kit.add(floor, 'rubber', 'rubber', turned(folds, 18, { crease: 0.9 }).rotateZ(Math.PI / 2));
  kit.add(at(0, -0.115, 0), 'hard', 'charcoal', padded(0.47, 0.075, 0.48, { plump: 9, lines: [lines(3), lines(2), lines(3)] }));
  return [...kit.interior, ...lock(x - side * 0.262, FLOOR + high - 0.03, z - 0.12, side)];
}

export const seats = () => [...seat(PLACES.driver, 1), ...seat(PLACES.passenger, -1)];
