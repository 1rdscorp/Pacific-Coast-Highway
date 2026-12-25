// What shows that somebody uses this car: coffee in the cup holder, a phone in the cubby, sunglasses and a key on the console, a map in the pocket of the door,
// and on the windscreen a sticker that tells when the next service is due.
import { THREE } from '../../lib.mjs';
import { mirrored, vec } from '../../shared/skin.mjs';
import { contour, facing, oblong, outline, pipe, plump, shifted, slab, spun, stroke, words } from '../../shared/forms.mjs';
import { badge } from '../badges.mjs';
import { onTop } from '../fittings.mjs';
import { CUPS, lying } from './centre.mjs';
import { inPocket } from './doors.mjs';
import { HEX, surfaces } from './plan.mjs';

const { cross, minus, unit } = vec;

/** A paper cup with a sleeve and a lid. */
const coffee = () => lying([
  ...surfaces.of('paper', 0xd9d4c9, spun(contour([[0.0405, 0.052], [0.0290, -0.058]]), 24)),
  ...surfaces.of('cloth', 0x7d6e5e, spun(contour([[0.0392, 0.033], [0.0400, 0.032], [0.0352, -0.012]]), 24)),
  ...surfaces.of(
    'smooth', 0x3a3532,
    spun(
      contour(
        [[0, 0.0555], [0.0335, 0.0555, 0.001], [0.0345, 0.0610, 0.0015], [0.0395, 0.0610, 0.002], [0.0425, 0.0530, 0.001], [0.0425, 0.0495]], { steps: 1 },
      ),
      24,
    ),
  ),
  ...surfaces.of('paper', 0x141210, spun([{ q: [0, 0], n: [0, 1] }, { q: [0.0042, 0], n: [0, 1] }], 8).translate(0, 0.024, 0.0557)),
], CUPS[0]);

/** On the floor of the cubby. */
const phone = () => facing([
  ...surfaces.of('satin', 0x565656, slab(oblong(0.149, 0.072, 0.012, 3), { high: 0.0076, round: 0.0018, steps: 1 })),
  ...surfaces.of('gloss', 0x101010, slab(oblong(0.146, 0.069, 0.0105, 3), { high: 0.0006, round: 0.0003, steps: 1 }).map((g) => g.translate(0, 0, 0.0076))),
], [0.018, 0.7035, 0.592], { lean: Math.PI / 2 - 0.05, turn: 0.10 });

/** A key with three buttons on a ring. */
const key = () => lying([
  ...surfaces.of('smooth', 0x2b2b2b, plump(oblong(0.034, 0.066, 0.015, 3), [[0.96, 0], [1, 0.004], [0.97, 0.0095], [0.86, 0.0125], [0.5, 0.0138]])),
  ...surfaces.of(
    'hard', 0x4b4b4b,
    [0.014, 0.001, -0.012].flatMap(
      (v) => slab(oblong(0.017, 0.0095, 0.003, 2), { high: 0.0012, round: 0.0004, steps: 1 }).map((g) => g.translate(0, v, 0.0132)),
    ),
  ),
  ...surfaces.of(
    'chrome', HEX.chrome, badge(0.013, 0.0006).map((g) => g.translate(0, -0.0225, 0.0135)),
    pipe([[0, 0.036, 0.004], [0.010, 0.046, 0.003], [0, 0.056, 0.002], [-0.010, 0.046, 0.003]], 0.0009, { sides: 5, steps: 14, closed: true, up: [0, 0, 1] }),
  ),
].map((g) => g.rotateZ(0.7).translate(-0.056, 0.010, 0.0032)), 0.470);

/** Sunglasses, folded, lying on their arms. */
function glasses() {
  const lens = outline([[0.012, -0.013, 0.012], [0.052, -0.017, 0.016], [0.064, 0.014, 0.010], [0.012, 0.018, 0.008]], 3);
  const half = [
    ...surfaces.of(
      'lens', 0x15100d,
      plump(lens.map(({ q, n }) => ({ q: [q[0] - 0.036, q[1]], n })), [[0.97, 0.0004], [0.8, 0.0018], [0.4, 0.0030]]).map((g) => g.translate(0.036, 0, 0)),
    ),
    ...surfaces.of(
      'smooth', 0x3a2416, pipe([...lens.filter((_, k) => k % 2 === 0)].map(({ q }) => [...q, 0]), 0.0017, { sides: 6, steps: 20, closed: true, up: [0, 0, 1] }),
      pipe([[0.064, 0.013, -0.001], [0.069, 0.012, -0.006], [0.055, 0.009, -0.011], [-0.040, 0.004, -0.011]], 0.0019, { sides: 5, steps: 8, up: [0, 1, 0] }),
    ),
  ];
  const bridge = surfaces.of(
    'smooth', 0x3a2416, pipe([[-0.012, 0.010, 0], [0, 0.013, 0.002], [0.012, 0.010, 0]], 0.0018, { sides: 6, steps: 4, up: [0, 0, 1] }),
  );
  return lying([...half, ...half.map(mirrored), ...bridge].map((g) => g.rotateX(0.30).rotateZ(-0.22).translate(0.012, 0.004, 0.0195)), 0.490);
}

/** A road map in the pocket of the driver's door. */
function map() {
  const shape = oblong(0.108, 0.225, 0.003, 1);
  const coast = [[-0.050, 0.052], [-0.022, 0.060], [-0.012, 0.046], [0.004, 0.040], [0.010, 0.022], [0.026, 0.016], [0.034, -0.004], [0.052, -0.010]];
  return inPocket([
    ...surfaces.of('paper', 0xd8d0bb, slab(shape, { high: 0.007, round: 0.001, steps: 1 })),
    ...surfaces.of(
      'paper', 0x37667a,
      slab(
        outline([...coast, [0.052, -0.030], [-0.050, -0.030]].map(([u, v]) => [u, v]), 1), { high: 0.0004, round: 0.0001, steps: 1 },
      ).slice(1).map((g) => g.translate(0, 0, 0.0070)),
    ),
    ...surfaces.of('paper', 0xb4572f, stroke(coast.map(([u, v]) => [u, v + 0.006]), 0.0016).translate(0, 0, 0.0074)),
    ...surfaces.of('paper', 0x2f3b3f, words('BIG SUR', 0.0125).translate(0, 0.090, 0.0074), words('ROADS AND BEACHES', 0.0050).translate(0, 0.076, 0.0074)),
  ].map((g) => g.rotateZ(-0.05).translate(0, -0.018, -0.004)), 0.205);
}

/** Puts parts drawn on paper on the inside of the windscreen: v runs up along the glass and u to the driver's right. */
function onGlass(parts, x, z) {
  const { p, n } = onTop(Math.abs(x), z);
  const look = [-n[0] * Math.sign(x), -n[1], -n[2]];
  const up = unit(minus([0, 1, 0], look.map((c) => c * look[1])));
  const m = new THREE.Matrix4().makeBasis(...[cross(up, look), up, look].map((c) => new THREE.Vector3(...c))).setPosition(
    ...[p[0] * Math.sign(x), p[1], p[2]].map((c, i) => c + look[i] * 0.0052),
  );
  return [parts].flat(Infinity).map((g) => g.applyMatrix4(m));
}

const sticker = () => onGlass([
  ...surfaces.of('paper', 0xd9d8d0, slab(oblong(0.0378, 0.0328, 0.0033, 2), { high: 0.0003, round: 0.0001, steps: 1 }).slice(1)),
  ...surfaces.of('paper', 0x24506b, slab(shifted(oblong(0.0378, 0.0082, 0.0007, 1), [0, 0.0119]), { high: 0.0005, round: 0.0001, steps: 1 }).slice(1)),
  ...surfaces.of(
    'paper', 0x2b2b2b, words('NEXT SERVICE', 0.0028).translate(0, 0.0037, 0.0006), words('15,000', 0.0056).translate(0, -0.0049, 0.0006),
    words('MILES', 0.0028).translate(0, -0.0119, 0.0006),
  ),
], 0.612, 0.352);

export const things = () => [...coffee(), ...phone(), ...key(), ...glasses(), ...map(), ...sticker()];
