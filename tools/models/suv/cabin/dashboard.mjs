// The dashboard from door to door, as straight as a beam: a padded top, a band of painted panel screwed to its face with a vent at each end, a padded shelf under it, and a lower half with the glove
// compartment. In front of the driver the hood over the dials stands in it (cluster.mjs), in the middle the block with the switches (centre.mjs).
import { THREE } from '../../lib.mjs';
import { lerp } from '../../shared/curves.mjs';
import { contour, facing, gap, loft, net, oblong, pipe, slab, spun, stroke, words } from '../../shared/forms.mjs';
import { mirrored } from '../../shared/skin.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { HOOD, panelAt } from './cluster.mjs';
import { knob, screw, vent } from './openings.mjs';
import { across, DASH_END, edgeOf, glassAt, HEX, made, surfaces, topOf, under } from './plan.mjs';

/** The top of it ends so far behind the foot of the windshield. */
const SHORT = 0.030;
/** Half the width of the block in the middle where it meets the dashboard. */
export const BLOCK = 0.134;
/**
 * Sections through the parts of the dashboard at a distance x from the middle of the car, as [z, y, radius], from the windshield towards the people and down. e is the near edge there and h the height
 * of the top. `steps` are the pieces of every rounded corner.
 */
const KNEES = (e, h) => [[e + 0.016, h - 0.245, 0.10], [e + 0.030, h - 0.370, 0.10], [e + 0.085, h - 0.455, 0.05], [e + 0.31, h - 0.480]];
const SECTIONS = {
  top: {
    steps: 3,
    at: (x, e, h) => {
      const far = glassAt(x, h + 0.022) - SHORT;
      return [[far, h - 0.012], [far, h + 0.012, 0.006], [far - 0.07, h + 0.003, 0.2], [e + 0.06, h + 0.0015, 0.3], [e, h - 0.006, 0.019], [e + 0.010, h - 0.045, 0.008], [e + 0.032, h - 0.050]];
    },
  },
  band: { steps: 1, at: (x, e, h) => [[e + 0.030, h - 0.0495], [e + 0.014, h - 0.0515, 0.003], [e + 0.011, h - 0.1275, 0.003], [e + 0.026, h - 0.1300]] },
  shelf: { steps: 3, at: (x, e, h) => [[e + 0.034, h - 0.1295], [e - 0.006, h - 0.1325, 0.011], [e - 0.004, h - 0.1640, 0.012], [e + 0.036, h - 0.1700]] },
  lower: { steps: 2, at: (x, e, h) => [[e + 0.040, h - 0.1695], [e + 0.030, h - 0.1740, 0.006], ...KNEES(e, h)] },
  // in front of the driver it begins at the lower edge of the panel with the dials
  apron: { steps: 2, at: (x, e, h) => [[panelAt(HOOD.low + 0.014) + 0.004, HOOD.low + 0.014], [e + 0.006, HOOD.low + 0.002, 0.012], [e + 0.004, h - 0.160, 0.02], ...KNEES(e, h)] },
};
const drawn = (name, x) => contour(SECTIONS[name].at(x, edgeOf(x), topOf(x)), { flip: true, steps: SECTIONS[name].steps });
/** Joins sections at different distances x from the middle of the car. */
const sweep = (name, xs, part = (row) => row) => loft(xs.map((x) => part(drawn(name, x))), (k, z, y) => [xs[k], y, z]);
/** A place on the straight piece number k of a section, a share of the way down it, and the way it faces. */
function spot(name, x, k, share) {
  const { steps } = SECTIONS[name];
  const row = drawn(name, x);
  const [a, b] = [row[k * (steps + 1)], row[k * (steps + 1) + 1]];
  return { p: [x, lerp(a.q[1], b.q[1], share), lerp(a.q[0], b.q[0], share)], n: [0, a.n[1], a.n[0]] };
}
/** Paper on the painted band, `down` metres below its upper edge. */
const onBand = (parts, x, down = 0.038, how = {}) => facing(parts, [x, topOf(x) - 0.0515 - down, edgeOf(x) + 0.0140 - (0.003 * down) / 0.076], how);

/** From the far end of the dashboard up to the black edge of the windshield, and as black. */
function seal() {
  const rows = across(DASH_END, -DASH_END).map((x) => {
    const { p: [, y, z] } = spot('top', x, 1, 0);
    const ahead = z + SHORT + 0.028;
    return [[y - 0.004, z], [Math.min(y + 0.02, under(x, z + SHORT * 0.9) - 0.006), z + SHORT * 0.9], [under(x, ahead) + 0.0015, ahead]].map(([up, at]) => ({ p: [x, up, at], n: [0, 0.5, -1] }));
  });
  return made('gloss', 'gloss', net(rows));
}

/** Where the hood over the dials stands: the parts beside it end in the middle of its wall. */
const beside = (side) => HOOD.at + side * (HOOD.half + HOOD.thick * 0.5);
/** The two pieces beside it: to the door, and to the middle and on to the passenger's door. */
const PIECES = [[DASH_END, beside(1)], [beside(-1), -DASH_END]];

/** Outlet that blows warm air at the windshield: a long grille close to the glass. */
function defroster() {
  const row = (x, back) => {
    const { p, n } = spot('top', x, 2, 0);
    return { p: [p[0], p[1] + n[1] * 0.0007 - (back * n[2]) / n[1], p[2] - back], n };
  };
  const bed = net(across(0.56, -0.56, 0.05).map((x) => [row(x, 0.002), row(x, 0.028)]));
  const bars = across(0.555, -0.555, 0.016).map((x) => net([x - 0.0025, x + 0.0025].map((q) => [0.002, 0.028].map((back) => {
    const { p, n } = row(q, back);
    return { p: p.map((v, i) => v + n[i] * 0.0010), n };
  }))));
  return [...made('smooth', 'shade', bed), ...made('hard', 'dash', bars)];
}

/** Lid of the glove compartment: the gap round it, and its handle. */
function gloveBox() {
  const [left, right, top, low, corner] = [-0.200, -0.650, 0.195, 0.372, 0.018]; // heights below the top of the dashboard
  const place = (x, down) => { // on the lower half, which bulges: found between the corners of its section
    const row = drawn('lower', x);
    const y = topOf(x) - down;
    const k = row.findIndex(({ q }, i) => i > 2 && q[1] <= y);
    const [a, b] = [row[k - 1], row[k]];
    const t = (a.q[1] - y) / (a.q[1] - b.q[1] || 1);
    const mix = (key, i) => lerp(a[key][i], b[key][i], t);
    return { p: [x, mix('q', 1), mix('q', 0)], n: [0, mix('n', 1), mix('n', 0)] };
  };
  const loop = contour([[left, top, corner], [right, top, corner], [right, low, corner], [left, low, corner]], { closed: true, steps: 3 }).flatMap(({ q }, k, all) => {
    const next = all[(k + 1) % all.length].q;
    const n = Math.max(1, Math.round(Math.abs(next[0] - q[0]) / 0.06 + Math.abs(next[1] - q[1]) / 0.020)); // it bulges from top to bottom
    return Array.from({ length: n }, (_, i) => place(lerp(q[0], next[0], i / n), lerp(q[1], next[1], i / n)));
  });
  const latch = place((left + right) / 2, 0.215);
  return [
    ...made('hard', null, gap(loop.map(({ p, n }) => p.map((v, i) => v + n[i] * 0.0009)), loop.map(({ n }) => n), HEX.lower, { closed: true, wide: 0.003 })),
    ...made('satin', 'metal', facing(slab(oblong(0.110, 0.024, 0.006, 3), { high: 0.008, round: 0.0025 }), latch.p, { lean: Math.asin(latch.n[1]) })),
  ];
}

/** The handle that the passenger holds on to when it gets rough: a bar wrapped in leather on two blocks, over the painted band. */
function grabHandle() {
  const [from, to] = [-0.285, -0.560];
  const at = (x, off) => [x, topOf(x) - 0.088, edgeOf(x) + 0.011 - off];
  const bar = pipe([at(from, 0.040), at((from + to) / 2, 0.042), at(to, 0.040)], 0.0150, { sides: 12, steps: 10, flat: 1.15, caps: true });
  const post = (x) => [
    ...facing(slab(oblong(0.030, 0.054, 0.008, 2), { high: 0.046, round: 0.006 }), at(x, 0), {}),
    ...[-0.020, 0.020].map((v) => facing(spun(contour([[0, 0.0490], [0.0042, 0.0486, 0.0008], [0.0046, 0.0460]], { steps: 1 }), 6).translate(0, v, 0), at(x, 0), {})[0]),
  ];
  const sewn = across(from - 0.018, to + 0.018, 0.03).map((x) => { const [px, py, pz] = at(x, 0.0410); return { p: [px, py - 0.0165, pz + 0.001], n: [0, -1, -0.15] }; });
  return [...made('leather', 'rim', bar), surfaces.seam('wheel', ribbon(sewn.map(({ p }) => p), sewn.map(({ n }) => n), surfaces.width('wheel'))), ...made('hard', 'plastic', post(from), post(to))];
}

/** Screws in the painted band, close to the ends of its pieces. */
const screws = () => [0.735, 0.580, -0.165, -0.235, -0.610,
  -0.735].flatMap((x) => [0.011, 0.065].flatMap((down) => onBand([...screw(), ...made('smooth', 'shade', new THREE.CircleGeometry(0.0017, 6).rotateZ(0.3).translate(0, 0, 0.0024))], x, down)));

/** Things on the face of it: a vent at each end, the switch for the lights beside the driver's, and the button that starts the engine on the other side of the wheel. */
function controls() {
  const ring = (r) => made('satin', 'metal', spun(contour([[r - 0.0010, 0.0036], [r + 0.0008, 0.0050, 0.001], [r + 0.0030, 0.0042, 0.001], [r + 0.0036, 0]], { steps: 1 }), 28));
  const start = [
    ...ring(0.0170), ...made('gloss', 'gloss', spun(contour([[0, 0.0040], [0.0160, 0.0036, 0.001], [0.0163, 0]], { steps: 1 }), 28)),
    ...made('paper', 'print', words('ENGINE', 0.0033).translate(0, 0.0064, 0.0042), words('START', 0.0033).translate(0, 0.0008, 0.0042), words('STOP', 0.0033).translate(0, -0.0048, 0.0042)),
  ];
  const lamp = Array.from({ length: 9 }, (_, k) => [0.0022 * Math.cos((k / 8 - 0.5) * Math.PI) - 0.0004, 0.0024 * Math.sin((k / 8 - 0.5) * Math.PI)]);
  const lights = [...knob(0.0170, { high: 0.017, ribs: 10 }),
    ...made('paper', 'print', [stroke(lamp, 0.0008, { closed: true }), ...[-0.0016, 0, 0.0016].map((v) => stroke([[-0.0050, v - 0.0006], [-0.0020, v]], 0.0007))].map((g) => g.translate(-0.0020, 0.0255, 0.0008)))];
  return [
    ...onBand(vent(0.104, 0.050), 0.664), ...onBand(vent(0.104, 0.050), -0.672), ...onBand(start, 0.158, 0.038), ...facing(lights, [0.655, topOf(0.655) - 0.215, edgeOf(0.655) + 0.0245], { lean: -0.16 }),
  ];
}

/** Beside its end the dashboard goes on to the foot of the pillar, a little lower: a cover over the corner that the door shuts against. For the left. */
function corner() {
  const rows = [0.555, 0.62, 0.68, 0.74, 0.80,
    0.86].map((z) => [0.710, 0.760, 0.800, 0.850, 0.885].map((x) => ({ p: [x, Math.min(1.182 + 0.05 * Math.max(0, z - 0.68) + 0.012 * (x > 0.82), under(x, z) - 0.002), z], n: [0, 1, -0.05] })));
  return made('soft', 'dash', net(rows));
}

export function dashboard() {
  const parts = [...corner(), ...corner().map(mirrored)];
  for (const [from, to] of PIECES) {
    const xs = across(from, to, 0.08);
    parts.push(...made('soft', 'dash', sweep('top', xs)), ...made('satin', 'panel', sweep('band', xs)), ...made('soft', 'dash', sweep('shelf', xs)));
    const seam = xs.map((x) => spot('top', x, 3, 0.86));
    parts.push(surfaces.seam('dash', ribbon(seam.map(({ p }) => p), seam.map(({ n }) => n), surfaces.width('dash'))));
  }
  // under the hood the padded top goes on behind the dials
  parts.push(...made('soft', 'dash', sweep('top', across(beside(1), beside(-1), 0.06), (row) => row.slice(0, 11))));
  for (const [name, from, to] of [['lower', DASH_END, beside(1)], ['apron', beside(1), beside(-1)], ['lower', beside(-1), BLOCK - 0.012],
    ['lower', 0.012 - BLOCK, -DASH_END]]) parts.push(...made('soft', 'lower', sweep(name, across(from, to, 0.08))));
  const word = facing(made('paper', 'pressed', words('AIRBAG', 0.0068)), [-0.600, topOf(0.6) - 0.028, edgeOf(0.6) + 0.0035], { lean: -0.24 });
  return [...parts, ...word, ...seal(), ...defroster(), ...gloveBox(), ...grabHandle(), ...screws(), ...controls()];
}
