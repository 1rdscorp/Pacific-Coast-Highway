// The panel behind the steering wheel, drawn as one picture: revs on the left, speed on the right, and below the display between them the heat of the engine and the fuel. The scales come from
// src/config/gauges.ts, so that the faces always fit what the game does with the needles.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';
import { THREE } from '../../lib.mjs';
import { needle, scales } from '../../shared/dials.mjs';
import { arc, disc, Drawing, stroke, width } from '../../shared/drawing.mjs';
import { contour, lid, paper, spun } from '../../shared/forms.mjs';
import { ARCH, onPanel } from './cluster.mjs';
import { DIALS, made } from './plan.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const INK = { ground: [13, 14, 13], dish: [24, 27, 22], line: [74, 80, 62], white: [236, 234, 224], soft: [170, 170, 158], red: [214, 62, 30], needle: [236, 96, 34] };

/** Where each dial is, to the right and up from the middle of the panel, and the radius of its rim. Metres. */
const LARGE = { needle_revs: [-0.1155, 0.002], needle_speed: [0.1155, 0.002] };
const SMALL = { needle_coolant: [-0.0265, -0.0430], needle_fuel: [0.0265, -0.0430] };
const RIM = { large: 0.0540, small: 0.0260 };

const rad = (degrees) => (degrees * Math.PI) / 180;
const moved = (loops, [u, v]) => loops.map((loop) => loop.map(([x, y]) => [x + u, y + v]));
/** A mark across the rim: from `rim` inwards, wider at its outer end. */
const mark = (a, rim, long, wide) => {
  const [s, c] = [Math.sin(a), Math.cos(a)];
  return [[rim, -1], [rim, 1], [rim - long, 0.7], [rim - long, -0.7]].map(([r, side]) => [r * s + (side * wide * c) / 2, r * c - (side * wide * s) / 2]);
};

/** A round dial with numbers inside its marks. `marks` are [distance between them, length, width], the longest first; `zone` is where it turns red. */
function round(room, at, scale, { step, write = String, marks, unit, zone = null }) {
  const angle = (v) => rad(((v - scale.from) / (scale.to - scale.from) - 0.5) * scale.turns);
  const rim = RIM.large - 0.0015;
  const fill = (loops, colour) => room.fill(moved(loops, at), colour);
  fill([disc(RIM.large * 0.55)], INK.line);
  fill([disc(RIM.large * 0.55 - 0.0009)], INK.dish);
  fill([arc(rim - 0.0008, rim, angle(scale.from), angle(scale.to))], INK.soft);
  if (zone !== null) fill([arc(rim - 0.0038, rim, angle(zone), angle(scale.to))], INK.red);
  const done = new Set();
  for (const [apart, long, wide] of marks) {
    for (let v = scale.from; v <= scale.to + 1e-6; v += apart) {
      if (done.has(v)) continue;
      done.add(v);
      fill([mark(angle(v), rim, long, wide)], apart === marks[0][0] ? INK.white : INK.soft);
    }
  }
  const FIGURES = 0.0102;
  for (let v = scale.from; v <= scale.to; v += step) {
    const [words, a] = [write(v), angle(v)];
    const half = width(words, FIGURES, { narrow: 0.90 }) / 2;
    const far = rim - marks[0][1] - 0.0014 - Math.hypot(half * Math.sin(a), (FIGURES / 2) * Math.cos(a)); // its box stays clear of the mark
    room.text(words, at[0] + far * Math.sin(a), at[1] + far * Math.cos(a), FIGURES, INK.white, { narrow: 0.90 });
  }
  room.text(unit, at[0], at[1] - 0.0190, 0.0052, INK.soft, { weight: 700, gap: 0.1 });
}

/** A quarter of a dial, its scale like an eyebrow over the needle, with a letter at each end and a sign over the axle. */
function quarter(room, at, scale, { letters, red, sign }) {
  const angle = (v) => rad(((v - scale.from) / (scale.to - scale.from) - 0.5) * scale.turns);
  const fill = (loops, colour) => room.fill(moved(loops, at), colour);
  fill([arc(RIM.small - 0.0010, RIM.small, angle(scale.from), angle(scale.to))], INK.white);
  fill([arc(RIM.small - 0.0034, RIM.small, angle(red[0]), angle(red[1]))], INK.red);
  for (let k = 0; k <= 4; k++) fill([mark(rad((k / 4 - 0.5) * scale.turns), RIM.small, k % 2 ? 0.0030 : 0.0045, 0.0015)], INK.white);
  letters.forEach((letter, k) => room.text(letter, at[0] + (k ? 0.0168 : -0.0168), at[1] + 0.0062, 0.0080, INK.white));
  fill(sign, INK.soft);
}

/** A fuel pump and a thermometer in water, about 7 mm high, round (0, 0.0118). */
const SIGNS = {
  pump: () => [
    [[-0.0030, 0.0085], [0.0008, 0.0085], [0.0008, 0.0150], [-0.0030, 0.0150]], [[-0.0022, 0.0122], [-0.0022, 0.0141], [0.0000, 0.0141], [0.0000, 0.0122]],
    ...stroke([[0.0010, 0.0098], [0.0022, 0.0098], [0.0022, 0.0128], [0.0030, 0.0134], [0.0030, 0.0092]], 0.0006),
  ],
  heat: () => [
    disc(0.0013, 0, 0.0108), ...stroke([[0, 0.0108], [0, 0.0152]], 0.0011), ...[0.0128, 0.0141].flatMap((v) => stroke([[0.0008, v], [0.0022, v]], 0.0005)),
    ...[-1, 1].flatMap((s) => stroke([[s * 0.0022, 0.0098], [s * 0.0030, 0.0104], [s * 0.0038, 0.0098]], 0.0005)),
    ...stroke([[-0.0036, 0.0085], [-0.0018, 0.0090], [0, 0.0085], [0.0018, 0.0090], [0.0036, 0.0085]], 0.0005),
  ],
};

/** The ring round a large dial: a bevelled bezel with four small screws in it. */
const bezel = (r) => [
  spun(contour([[r - 0.0004, 0], [r + 0.0009, 0.0046, 0.0010], [r + 0.0030, 0.0046, 0.0012], [r + 0.0046, -0.001]], { steps: 1 }), 44),
  ...[45, 135, 225, 315].map((a) => spun(contour([[0, 0.0054], [0.0012, 0.0052], [0.0013, 0.0040]], { steps: 1 }), 6).translate((r + 0.0020) * Math.sin(rad(a)), (r + 0.0020) * Math.cos(rad(a)), 0)),
];

/** { panel, rings, needles: [[name, shapes, where it stands], ...], picture } */
export async function gauges() {
  const scale = await scales('suv');
  const { module: { PHYSICS } } = await runnerImport(resolve(root, 'src/config/physics.ts'), { configFile: false, logLevel: 'error' });
  // the panel fills the opening of the hood: on paper u runs to the driver's right
  const edge = ARCH.map(({ q: [x, y] }) => ({ p: [-x, (y - DIALS.at[1]) / Math.cos(DIALS.lean), 0] }));
  const [low, high] = [Math.min, Math.max].map((most) => most(...edge.map(({ p }) => p[1])));
  const wide = 2 * Math.max(...edge.map(({ p }) => p[0])) + 0.002;
  const drawing = new Drawing(1024, 512, { density: 2640, ground: INK.ground });
  const middle = (low + high) / 2;
  const sheet = drawing.room(wide, high - low + 0.002);
  /** The same sheet with its zero in the middle of the panel. */
  const room = { fill: (loops, colour) => sheet.fill(moved(loops, [0, -middle]), colour), text: (words, u, v, ...rest) => sheet.text(words, u, v - middle, ...rest) };

  round(room, LARGE.needle_revs, scale.needle_revs, { step: 1000, write: (v) => String(v / 1000), marks: [[1000, 0.0072, 0.0024], [500, 0.0044, 0.0013]], unit: 'x1000', zone: PHYSICS.suv.engine.redline });
  round(room, LARGE.needle_speed, scale.needle_speed, { step: 20, marks: [[20, 0.0072, 0.0024], [10, 0.0054, 0.0015], [5, 0.0034, 0.0010]], unit: 'mph' });
  quarter(room, SMALL.needle_coolant, scale.needle_coolant, { letters: ['C', 'H'], red: [245, 270], sign: SIGNS.heat() });
  quarter(room, SMALL.needle_fuel, scale.needle_fuel, { letters: ['E', 'F'], red: [0, 0.125], sign: SIGNS.pump() });

  const panel = sheet.onto(lid(edge, [0, 0, 1]).translate(0, -middle, 0)).translate(0, middle, 0);
  const rings = Object.values(LARGE).flatMap((at) => onPanel(made('satin', 'metal', bezel(RIM.large)), at));
  const place = paper(DIALS.at, { lean: DIALS.lean });
  const needles = [
    ...Object.entries(LARGE).map(([name, at]) => [name, at, { long: 0.0420, tail: 0.011, wide: 0.0034, cap: 0.0082 }, 0.0030]),
    ...Object.entries(SMALL).map(([name, at]) => [name, at, { long: 0.0208, tail: 0.0030, wide: 0.0022, cap: 0.0036 }, 0.0022]),
  ].map(([name, at, size, clear]) => [name, needle(drawing, { ...size, colour: INK.needle }), standing(place, at, clear, -scale[name].turns / 2)]);
  return { panel: onPanel(panel), rings, needles, picture: drawing.png() };
}

/**
 * Where a needle stands on the panel, `clear` metres above it: its own z axis points away from the driver, as that of the steering wheel does, and it points `begins` degrees to the right of straight up.
 */
function standing(place, [u, v], clear, begins) {
  const m = place.clone().multiply(new THREE.Matrix4().makeTranslation(u, v, clear)).multiply(new THREE.Matrix4().makeRotationY(Math.PI)).multiply(new THREE.Matrix4().makeRotationZ(rad(begins)));
  const euler = new THREE.Euler().setFromRotationMatrix(m);
  return { position: new THREE.Vector3().setFromMatrixPosition(m).toArray(), rotation: [euler.x, euler.y, euler.z] };
}
