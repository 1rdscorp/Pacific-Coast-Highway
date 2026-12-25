// What hangs under the roof: sun visors, the console with the reading lamps, the blind of the sunroof, grab handles, and a lamp for those in the back.
import { THREE } from '../../lib.mjs';
import { ease, lerp } from '../../shared/curves.mjs';
import { contour, gap, lid, loft, moulding, oblong, outline, paced, pipe, plump, shifted, slab, spun, stroke, words } from '../../shared/forms.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { vec } from '../../shared/skin.mjs';
import { onTop } from '../fittings.mjs';
import { HEX, surfaces } from './plan.mjs';
import { THICK } from './roof.mjs';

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
  const u = cross(v, n);
  const m = new THREE.Matrix4().makeBasis(...[u, v, n].map((c) => new THREE.Vector3(...c))).setPosition(...p.map((c, i) => c + n[i] * off));
  return [parts].flat(Infinity).map((g) => g.applyMatrix4(m));
}

/** Bends parts drawn on paper over a surface that is a little curved. at(u, v, height) is a place { p, n } on it. */
function printed(parts, at) {
  for (const g of parts) {
    const { position, normal } = g.attributes;
    for (let k = 0; k < position.count; k++) {
      const { p, n } = at(position.getX(k), position.getY(k), position.getZ(k));
      position.setXYZ(k, ...p);
      normal.setXYZ(k, ...n);
    }
  }
  return parts;
}

/** A sun visor folded up against the lining, which it follows, with a sewn edge. Its upper side is left out. `x` is its middle. */
function visor(x) {
  const [half, front, back] = [0.190, 0.246, 0.106]; // its rear edge stays 20 cm away from the driver's eyes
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
    return { p: mix('p').map((c, i) => c + n[i] * (0.013 + off)), n };
  };
  const ends = [[0, -1], [us.length - 1, 1]].map(([k, way]) => lid(rings[k].map(({ q }) => lay(us[k] * half, ...q)), [way, 0, 0]));
  const hem = outline([[-half + 0.011, -0.059, 0.012], [half - 0.011, -0.059, 0.012], [half - 0.011, 0.059, 0.012], [-half + 0.011, 0.059, 0.012]], 3);
  const sewn = paced([...hem, hem[0]], 0.09).map((q) => lay(...q, 0.0087));
  const outer = Math.sign(x) * (Math.abs(x) + half - 0.012);
  const inner = Math.sign(x) * (Math.abs(x) - half + 0.020);
  /** What it hangs on: the hinge at the outer end, close to the driver's eyes, and the small clip at the other one. */
  const holder = (at, wide, long, steps) => hung(
    surfaces.of('hard', HEX.lining, plump(oblong(wide, long, long * 0.48, steps), [[1, 0], [1, 0.0105], [0.96, 0.0150], [0.86, 0.0178], [0.6, 0.0186]])), at,
    front - 0.004,
  );
  // the warning that has to be there: seen from below it begins at the car's left and stands with its feet ahead
  const label = printed([
    ...surfaces.of('paper', 0xc79a1f, slab(shifted(oblong(0.018, 0.017, 0.0015, 1), [-0.0265, 0]), { high: 0.0002, round: 0.0001, steps: 1 }).slice(1)),
    ...surfaces.of('paper', 0x26231f, [
      words('AIR BAG', 0.0062).translate(0.0105, 0.0012, 0.0002), words('FLIP VISOR OVER', 0.0034).translate(0.0105, -0.0064, 0.0002),
      stroke([[-0.0065, -0.005], [0.0065, -0.005], [0, 0.0062]], 0.0011, { closed: true }).translate(-0.0265, -0.0003, 0.0004),
      words('!', 0.0056).translate(-0.0265, -0.0032, 0.0004),
    ]),
  ], (u, v, high) => lay(-0.07 - u, -0.012 - v, 0.0094 + high)); // the visor is made of flat pieces, which hang up to half a millimetre lower
  return [
    ...surfaces.of('cloth', HEX.visor, loft(rings, (k, u, v) => lay(us[k] * half, u, v).p), ends),
    surfaces.seam('visor', ribbon(sewn.map(({ p }) => p), sewn.map(({ n }) => n), surfaces.width('visor'), { closed: true })),
    ...holder(outer, 0.052, 0.030, 5), ...holder(inner, 0.026, 0.020, 2), ...label,
  ];
}

/** Between the visors: two reading lamps with their switches, the switch of the sunroof and a lid for sunglasses. */
function lamps() {
  const shape = outline([[-0.070, -0.095, 0.022], [0.070, -0.095, 0.022], [0.062, 0.090, 0.030], [-0.062, 0.090, 0.030]], 5);
  const lens = (u) => {
    const glass = outline([[u - 0.021, 0.018, 0.009], [u + 0.021, 0.018, 0.009], [u + 0.019, 0.052, 0.009], [u - 0.019, 0.052, 0.009]], 4);
    return [
      ...surfaces.of(
        'lens', 0xd9d7cf,
        plump(
          glass.map(({ q, n }) => ({ q: [q[0] - u, q[1] - 0.035], n })), [[1, 0], [0.96, 0.0016], [0.8, 0.0026], [0.4, 0.003]],
        ).map((g) => g.translate(u, 0.035, 0)),
      ),
      ...surfaces.of(
        'hard', HEX.plastic, moulding(glass, contour([[-0.0006, 0], [0.0002, 0.0016, 0.0006], [0.0016, 0.0014, 0.0006], [0.0020, 0]], { steps: 2 })),
      ),
    ];
  };
  const key = (u, v, w, h, sign) => [
    ...surfaces.of('smooth', HEX.switch, slab(oblong(w, h, 0.0028), { high: 0.0030, round: 0.0009 }).map((g) => g.translate(u, v, 0))),
    ...surfaces.of('paper', HEX.print, sign.map((g) => g.translate(u, v, 0.0032))),
  ];
  const line = outline([[-0.056, -0.083, 0.014], [0.056, -0.083, 0.014], [0.053, -0.008, 0.014], [-0.053, -0.008, 0.014]], 4);
  return hung([
    ...surfaces.of('hard', HEX.lining, plump(shape, [[1.03, -0.004], [1.0, 0.010], [0.965, 0.0165], [0.90, 0.0190], [0.6, 0.0195]])),
    ...[
      ...lens(-0.036), ...lens(0.036),
      ...key(0, 0.049, 0.020, 0.012, [spun([{ q: [0, 0], n: [0, 1] }, { q: [0.0016, 0], n: [0, 1] }], 8)]),
      ...key(
        0, 0.026, 0.020, 0.022,
        [stroke([[-0.004, -0.004], [0.004, -0.004], [0.004, 0.004], [-0.004, 0.004]], 0.0008, { closed: true }), stroke([[-0.004, 0], [0.004, 0]], 0.0008)],
      ),
      ...surfaces.of('hard', null, gap(line.map(({ q }) => [...q, 0]), [0, 0, 1], HEX.lining, { wide: 0.0018, closed: true, dark: 0x3a3833 })),
    ].map((g) => g.translate(0, 0, 0.0196)),
  ], 0, 0.108);
}

/** The blind under the glass of the sunroof: a panel of the lining with a gap all round and a hollow to pull it by. */
function blind() {
  const shape = outline([[-0.385, -0.535, 0.05], [0.385, -0.535, 0.05], [0.385, -0.030, 0.05], [-0.385, -0.030, 0.05]], 4);
  const run = paced(shape, 0.08).map((q) => ceiling(...q));
  const cup = oblong(0.11, 0.026, 0.0125, 4);
  return [
    ...surfaces.of(
      'cloth', null,
      gap(run.map(({ p, n }) => p.map((v, i) => v + n[i] * 0.0012)), run.map(({ n }) => n), HEX.lining, { wide: 0.005, closed: true, dark: 0x2a2927 }),
    ),
    ...hung([
      ...surfaces.of(
        'hard', HEX.lining, moulding(cup, contour([[-0.001, 0.0012], [-0.0004, 0.0045, 0.0014], [0.0034, 0.0040, 0.0014], [0.0046, 0]], { steps: 2 })),
      ),
      ...surfaces.of('hard', 0x5d5a54, lid(cup.map(({ q }) => ({ p: [...q, 0.0014] })), [0, 0, 1])),
    ], 0, -0.075),
  ];
}

/** A handle to hold on to over a door, from one place to another along the roof. */
function handle(x, from, to) {
  const spot = (t, off) => {
    const { p, n } = ceiling(x, lerp(from, to, t));
    return p.map((v, i) => v + n[i] * off);
  };
  const bow = pipe(
    [spot(0, 0.002), spot(0.045, 0.024), spot(0.16, 0.036), spot(0.5, 0.039), spot(0.84, 0.036), spot(0.955, 0.024), spot(1, 0.002)],
    (t) => 0.0098 - 0.0016 * ease(0.2, 0, Math.min(t, 1 - t)), { sides: 8, steps: 12, flat: 0.72 },
  );
  const feet = [0.02, 0.98].flatMap(
    (t) => hung(surfaces.of('hard', HEX.lining, plump(oblong(0.030, 0.046, 0.013, 2), [[1, 0], [1, 0.006], [0.80, 0.0105]])), x, lerp(from, to, t)),
  );
  return [...surfaces.of('hard', HEX.lining, bow), ...feet];
}

/** The lamp over the rear seat. */
const rearLamp = () => hung([
  ...surfaces.of('hard', HEX.lining, plump(oblong(0.135, 0.075, 0.018, 4), [[1.02, -0.002], [1, 0.007], [0.95, 0.011], [0.6, 0.0118]])),
  ...surfaces.of('lens', 0xd9d7cf, slab(oblong(0.085, 0.045, 0.008, 3), { high: 0.003, round: 0.001 }).map((g) => g.translate(0, 0, 0.0115))),
], 0, -0.655);

export const overhead = () => [
  ...visor(0.372), ...visor(-0.372), ...lamps(), ...blind(), ...handle(-0.560, 0.130, -0.080), ...handle(-0.560, -0.44, -0.65), ...handle(0.560, -0.44, -0.65),
  ...rearLamp(),
];
