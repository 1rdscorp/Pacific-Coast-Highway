// What hangs under the roof: sun visors, the console with the reading lamps, grab handles over the doors and on the front pillars, and the mirror.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE } from '../../lib.mjs';
import { ease, lerp } from '../../shared/curves.mjs';
import { block, contour, facing, gap, lid, loft, moulding, oblong, outline, paced, pipe, placed, plump, shifted, slab, stroke, words } from '../../shared/forms.mjs';
import { vec } from '../../shared/skin.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { THICK } from './lining.mjs';
import { EYE, HEX, made, onTop, surfaces } from './plan.mjs';

const { cross, minus, unit } = vec;

/** The lining at a place on the map: the point, and the way it faces, down into the cabin. */
function ceiling(x, z) {
  const { p, n } = onTop(Math.abs(x), z);
  const s = x < 0 ? -1 : 1;
  return { p: [s * (p[0] - n[0] * THICK), p[1] - n[1] * THICK, p[2] - n[2] * THICK], n: [-s * n[0], -n[1], -n[2]] };
}

/** Puts parts drawn on paper under the lining, facing down: u runs to the left of the car and v ahead. `off` is the distance from the lining. */
function hung(parts, x, z, off = 0) {
  const { p, n } = ceiling(x, z);
  const v = unit(minus([0, 0, 1], n.map((c) => c * n[2])));
  const m = new THREE.Matrix4().makeBasis(...[cross(v, n), v, n].map((c) => new THREE.Vector3(...c))).setPosition(...p.map((c, i) => c + n[i] * off));
  return [parts].flat(Infinity).map((g) => g.applyMatrix4(m));
}

/** Bends parts drawn on paper over a surface that is a little curved. at(u, v, height) is a place { p, n } on it. */
function printed(parts, at) {
  for (const { attributes: { position, normal } } of parts) for (let k = 0; k < position.count; k++) {
    const { p, n } = at(position.getX(k), position.getY(k), position.getZ(k));
    position.setXYZ(k, ...p);
    normal.setXYZ(k, ...n);
  }
  return parts;
}

/** A sun visor folded up against the lining, which it follows, with a sewn edge. Its upper side is left out. `x` is its middle. */
function visor(x) {
  const [half, front, back] = [0.205, 0.345, 0.190];
  const middle = (front + back) / 2;
  const us = [-1, -0.98, -0.94, -0.85, -0.4, 0, 0.4, 0.85, 0.94, 0.98, 1];
  const rings = us.map((u) => {
    const s = Math.sqrt(Math.max(0, 1 - ((Math.abs(u) - 0.9) / 0.1) ** 2 * (Math.abs(u) > 0.9)));
    const [a, h, r] = [((front - back) / 2) * lerp(0.90, 1, s), lerp(0.002, 0.0085, s), lerp(0.0019, 0.0082, s)];
    return contour([[-a, -h], [-a, h, r], [a, h, r], [a, -h]], { steps: 3 });
  });
  /** A place `u` metres to the left of its middle and `v` ahead of it, `off` below its own middle plane. From front to rear it is flat. */
  const lay = (u, v, off) => {
    const [a, b] = [back, front].map((z) => ceiling(x + u, z));
    const mix = (key) => a[key].map((c, i) => lerp(c, b[key][i], (middle + v - back) / (front - back)));
    const n = unit(mix('n'));
    return { p: mix('p').map((c, i) => c + n[i] * (0.014 + off)), n };
  };
  const ends = [[0, -1], [us.length - 1, 1]].map(([k, way]) => lid(rings[k].map(({ q }) => lay(us[k] * half, ...q)), [way, 0, 0]));
  const deep = (front - back) / 2 - 0.011;
  const hem = outline([[-half + 0.011, -deep, 0.012], [half - 0.011, -deep, 0.012], [half - 0.011, deep, 0.012], [-half + 0.011, deep, 0.012]], 3);
  const seam = paced([...hem, hem[0]], 0.09).map((q) => lay(...q, 0.0087));
  const [outer, inner] = [Math.sign(x) * (Math.abs(x) + half - 0.012), Math.sign(x) * (Math.abs(x) - half + 0.020)];
  /** What it hangs on: the hinge at the outer end, and the small clip at the other one. */
  const holder = (at, wide, long, steps) => hung(made('hard', 'lining', plump(oblong(wide, long, long * 0.48, steps), [[1, 0], [1, 0.0105], [0.96, 0.0150], [0.86, 0.0178], [0.6, 0.0186]])), at,
    front - 0.004);
  // the warning that has to be there: seen from below it begins at the car's left and stands with its feet ahead
  const label = printed([
    ...made('paper', 0xc79a1f, slab(shifted(oblong(0.018, 0.017, 0.0015, 1), [-0.0265, 0]), { high: 0.0002, round: 0.0001, steps: 1 }).slice(1)),
    ...made('paper', 0x26231f, [words('AIR BAG', 0.0062, { smooth: 1 }).translate(0.0105, 0.0012, 0.0002), words('FLIP VISOR OVER', 0.0034, { smooth: 1 }).translate(0.0105, -0.0064, 0.0002),
      stroke([[-0.0065, -0.005], [0.0065, -0.005], [0, 0.0062]], 0.0011, { closed: true }).translate(-0.0265, -0.0003, 0.0004), words('!', 0.0056).translate(-0.0265, -0.0032, 0.0004)]),
  ], (u, v, high) => lay(-0.07 - u, -0.022 - v, 0.0094 + high));
  return [
    ...made('cloth', 'visor', loft(rings, (k, u, v) => lay(us[k] * half, u, v).p), ends),
    surfaces.seam('visor', ribbon(seam.map(({ p }) => p), seam.map(({ n }) => n), surfaces.width('visor'), { closed: true })), ...holder(outer, 0.052, 0.030, 5), ...holder(inner, 0.026, 0.020, 2),
    ...label,
  ];
}

/** Between the visors: two reading lamps with their switches and a lid for sunglasses. */
function lamps() {
  const shape = outline([[-0.074, -0.110, 0.018], [0.074, -0.110, 0.018], [0.066, 0.095, 0.024], [-0.066, 0.095, 0.024]], 4);
  const lens = (u) => {
    const glass = outline([[u - 0.022, 0.018, 0.007], [u + 0.022, 0.018, 0.007], [u + 0.020, 0.054, 0.007], [u - 0.020, 0.054, 0.007]], 3);
    return [
      ...made('lens', 0xd9d7cf, plump(glass.map(({ q, n }) => ({ q: [q[0] - u, q[1] - 0.036], n })), [[1, 0], [0.96, 0.0016], [0.8, 0.0026], [0.4, 0.003]]).map((g) => g.translate(u, 0.036, 0))),
      ...made('hard', 'plastic', moulding(glass, contour([[-0.0006, 0], [0.0002, 0.0016, 0.0006], [0.0018, 0.0014, 0.0006], [0.0024, 0]], { steps: 1 }))),
    ];
  };
  const key = (u, v, w, h, sign) => [...made('smooth', 'switch', slab(oblong(w, h, 0.0028), { high: 0.0030, round: 0.0009 }).map((g) => g.translate(u, v, 0))),
    ...made('paper', 'print', sign.map((g) => g.translate(u, v, 0.0032)))];
  const line = outline([[-0.058, -0.096, 0.012], [0.058, -0.096, 0.012], [0.055, -0.010, 0.012], [-0.055, -0.010, 0.012]], 3);
  return hung([
    ...made('hard', 'lining', plump(shape, [[1.03, -0.004], [1.0, 0.012], [0.965, 0.0190], [0.90, 0.0215], [0.6, 0.0220]])),
    ...[...lens(-0.038), ...lens(0.038), ...key(0, 0.036, 0.022, 0.026, [stroke([[0, -0.005], [0, 0.005]], 0.0014)]),
      ...made('hard', null, gap(line.map(({ q }) => [...q, 0]), [0, 0, 1], HEX.lining, { wide: 0.0018, closed: true, dark: 0x3a3833 }))].map((g) => g.translate(0, 0, 0.0221)),
  ], 0, 0.180);
}

/** A thick handle on two feet to hold on to, along points of the lining. */
function handle(x, from, to) {
  const spot = (t, off) => {
    const { p, n } = ceiling(x, lerp(from, to, t));
    return p.map((v, i) => v + n[i] * off);
  };
  const bow = pipe([spot(0, 0.002), spot(0.045, 0.026), spot(0.16, 0.040), spot(0.5, 0.043), spot(0.84, 0.040), spot(0.955, 0.026), spot(1, 0.002)],
    (t) => 0.0110 - 0.0016 * ease(0.2, 0, Math.min(t, 1 - t)), { sides: 8, steps: 14, flat: 0.80 });
  const feet = [0.02, 0.98].flatMap((t) => hung(made('hard', 'plastic', plump(oblong(0.032, 0.050, 0.010, 2), [[1, 0], [1, 0.007], [0.80, 0.0115]])), x, lerp(from, to, t)));
  return [...made('rubber', 'plastic', bow), ...feet];
}

const MIRROR = [0, 1.580, 0.420];
/** What the driver sees in the middle of the glass: the middle of the back window. */
const BEHIND = [0, 1.48, -2.30];
const SIZE = [0.236, 0.062];
/** The way the glass faces lies half way between the eyes and what they see in it. */
function look() {
  const half = unit(unit(minus(EYE, MIRROR)).map((v, k) => v + unit(minus(BEHIND, MIRROR))[k]));
  return { lean: Math.asin(half[1]), turn: Math.atan2(half[0], -half[2]) };
}
/** The mirror on its foot at the upper edge of the windshield: { interior, glass }. */
export function insideMirror() {
  const [wide, high] = SIZE;
  const shape = outline([[-wide / 2, -high / 2, 0.018], [wide / 2, -high / 2, 0.018], [wide / 2, high / 2, 0.018], [-wide / 2, high / 2, 0.018]], 4);
  const rim = contour([[-0.0015, 0.0001], [-0.0010, 0.0022, 0.0009], [0.0028, 0.0020, 0.0022], [0.0042, -0.006, 0.004], [0.0040, -0.012]], { steps: 2 });
  const how = look();
  // a box for the camera and the rain sensor, which leaves room for the glass
  const { p, n } = onTop(0, 0.470);
  const thick = 0.032;
  const [, y, z] = p.map((v, k) => v - n[k] * (0.008 + thick / 2));
  const box = placed(block(0.080, thick, 0.130, 0.010), [0, y, z], [Math.atan2(n[2], n[1]), 0, 0]);
  // its back looks the other way. One shape, or the plain cabin would leave out what closes it: see far.mjs
  const back = [mergeGeometries(made('hard', 'plastic', plump(shape, [[1.03, 0.010], [1.02, 0.022], [0.90, 0.036], [0.55, 0.044]])))].map((g) => g.rotateY(Math.PI));
  const arm = pipe([[0, y - 0.010, z - 0.030], [0, MIRROR[1] + 0.030, MIRROR[2] + 0.048], [0, MIRROR[1] + 0.004, MIRROR[2] + 0.036]], 0.0090, { sides: 8, steps: 5 });
  return {
    interior: [...facing([...made('smooth', 'gloss', moulding(shape, rim)), ...back], MIRROR, how),
      ...made('hard', 'plastic', box, arm)],
    glass: facing(slab(shape, { high: 0.0004, round: 0.0001, steps: 1 }).slice(1), MIRROR, how),
  };
}

export const overhead = () => [...visor(0.385), ...visor(-0.385), ...lamps(), ...handle(-0.600, 0.120, -0.100), ...handle(-0.600, -0.42, -0.64), ...handle(0.600, -0.42, -0.64),
  ...handle(0.600, 0.120, -0.100)];
