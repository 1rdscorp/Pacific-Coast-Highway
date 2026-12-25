// The dashboard from door to door: a padded top with a seam along its edge, a slot with the vents, a band of wood over a metal strip, and a padded lower half
// with the glove compartment. In front of the driver the hood over the dials stands in it (cluster.mjs), in the middle the block with the controls
// (centre.mjs).
import { contour, facing, gap, loft, net, oblong, slab, spun, stroke, words } from '../../shared/forms.mjs';
import { lerp } from '../../shared/curves.mjs';
import { mirrored } from '../../shared/skin.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { onTop } from '../fittings.mjs';
import { HOOD, panelAt } from './cluster.mjs';
import { across, CENTRE, DASH_END, edgeOf, glassFoot, grained, HEX, surfaces, topOf } from './plan.mjs';

/** The top ends so far behind the foot of the windscreen: ahead of that is the recess for the wipers, and its floor lies lower than the dashboard. */
const SHORT = 0.038;
/**
 * Sections through the parts of the dashboard at a distance x from the middle of the car, as [z, y, radius], from the windscreen towards the people and down. e
 * is the near edge there and h the height of the top. `steps` are the pieces of every rounded corner.
 */
const SECTIONS = {
  top: {
    steps: 3,
    at: (x, e, h) => {
      const glass = glassFoot(x);
      const high = lerp(glass.y, h, SHORT / 0.09) + 0.002; // it rises towards the glass at both ends of the dashboard
      return [
        [glass.z - SHORT, high - 0.024], [glass.z - SHORT, high, 0.006], [glass.z - 0.09, h + 0.002, 0.3], [e + 0.06, h + 0.0015, 0.3],
        [e, h - 0.007, 0.019], [e + 0.012, h - 0.071, 0.009], [e + 0.05, h - 0.079],
      ];
    },
  },
  slot: { steps: 1, at: (x, e, h) => [[e + 0.05, h - 0.078], [e + 0.054, h - 0.079, 0.002], [e + 0.054, h - 0.112, 0.006], [e + 0.02, h - 0.1145]] },
  strip: { steps: 1, at: (x, e, h) => [[e + 0.03, h - 0.1125], [e + 0.004, h - 0.1125, 0.002], [e + 0.004, h - 0.1195, 0.002], [e + 0.016, h - 0.1200]] },
  lower: { steps: 2, at: (x, e, h) => [[e + 0.030, h - 0.1735], [e + 0.001, h - 0.1755, 0.011], ...KNEES(e, h)] },
  // in front of the driver it begins at the lower edge of the panel with the dials
  apron: { steps: 2, at: (x, e, h) => [[panelAt(HOOD.low + 0.014) + 0.004, HOOD.low + 0.014], [e + 0.006, HOOD.low + 0.002, 0.014], ...KNEES(e, h)] },
};
/** The lower half bulges towards the knees and leans away below them. */
const KNEES = (e, h) => [[e - 0.013, h - 0.240, 0.12], [e + 0.006, h - 0.365, 0.10], [e + 0.060, h - 0.446, 0.05], [e + 0.30, h - 0.470]];

const drawn = (name, x) => contour(SECTIONS[name].at(x, edgeOf(x), topOf(x)), { flip: true, steps: SECTIONS[name].steps });
/** Joins sections at different distances x from the middle of the car. */
const sideways = (xs, contours) => loft(contours, (k, z, y) => [xs[k], y, z]);
const sweep = (name, xs) => sideways(xs, xs.map((x) => drawn(name, x)));
/** A place on the straight piece number k of a section, a share of the way down it, and the way it faces. */
function spot(name, x, k, share) {
  const { steps } = SECTIONS[name];
  const row = drawn(name, x);
  const [a, b] = [row[k * (steps + 1)], row[k * (steps + 1) + 1]];
  return { p: [x, lerp(a.q[1], b.q[1], share), lerp(a.q[0], b.q[0], share)], n: [0, a.n[1], a.n[0]] };
}

/** From the far end of the dashboard up to the black edge of the windscreen, and as black. Or one would see the recess for the wipers along the dashboard. */
function seal() {
  const rows = across(DASH_END, -DASH_END).map((x) => {
    const { p: [, y, z] } = spot('top', x, 1, 0);
    const ahead = z + 0.003;
    return [[y - 0.004, z], [onTop(Math.abs(x), ahead).p[1] - 0.0042, ahead]].map(([up, at]) => ({ p: [x, up, at], n: [0, 0.2, -1] }));
  });
  return surfaces.of('gloss', HEX.gloss, net(rows));
}

/** Where the hood over the dials stands: the parts beside it end in the middle of its wall. */
const beside = (side) => HOOD.at + side * (HOOD.half + HOOD.thick * 0.5);
/** The two pieces beside it: to the door, and to the middle and on to the passenger's door. */
const PIECES = [[DASH_END, beside(1)], [beside(-1), -DASH_END]];

/** Blades in the slot: level ones in front, and upright ones behind them, of which the driver only sees the side towards him. */
function vanes(from, to) {
  const xs = across(from, to, 0.08);
  const level = [0.0875, 0.0990].map((down) => sideways(xs, xs.map((x) => {
    const [e, h] = [edgeOf(x), topOf(x)];
    return contour(
      [[e + 0.036, h - down], [e + 0.012, h - down - 0.0015, 0.0011], [e + 0.012, h - down - 0.0040, 0.0011], [e + 0.030, h - down - 0.0046]],
      { flip: true, steps: 1 },
    );
  })));
  const upright = across(from, to, 0.021).slice(1, -1).map((x) => {
    const [e, h] = [edgeOf(x), topOf(x)];
    const look = Math.sign(HOOD.at - x);
    return net([[e + 0.030, h - 0.079], [e + 0.030, h - 0.113]].map(([z, y]) => [0, 0.022].map((back) => ({ p: [x, y, z + back], n: [look, 0, 0] }))));
  });
  return [...surfaces.of('smooth', HEX.plastic, level), ...surfaces.of('smooth', HEX.switch, upright)];
}

/** The band of wood. It is a finer net than the other parts, for the lines of its grain. */
function wood(xs) {
  const rows = xs.map((x) => {
    const [e, h] = [edgeOf(x), topOf(x)];
    return Array.from({ length: 11 }, (_, k) => {
      const t = k / 5 - 1; // from the upper edge to the lower one
      return { q: [e + 0.0125 - 0.0035 * (1 - t * t), h - 0.1466 - 0.0275 * t], n: [-1, -0.2 * t] };
    });
  });
  return surfaces.of('wood', HEX.inlay, sideways(xs, rows)).map((g) => grained(g, 'x'));
}

/** Outlet that blows warm air at the windscreen: a long grille close to the glass. */
function defroster() {
  const row = (x, back) => {
    const { p, n } = spot('top', x, 2, 0);
    return { p: [p[0], p[1] + n[1] * 0.0006 - (back * n[2]) / n[1], p[2] - back], n };
  };
  const xs = across(0.54, -0.54, 0.05);
  const bed = net(xs.map((x) => [row(x, 0.002), row(x, 0.026)]));
  const bars = across(0.535, -0.535, 0.013).map((x) => net([x - 0.002, x + 0.002].map((q) => [0.002, 0.026].map((back) => {
    const { p, n } = row(q, back);
    return { p: p.map((v, i) => v + n[i] * 0.0010), n };
  }))));
  return [...surfaces.of('smooth', HEX.shade, bed), ...surfaces.of('hard', HEX.dash, bars)];
}

/** Lid of the glove compartment: the gap round it, and its handle. */
function gloveBox() {
  const [left, right, top, low, corner] = [-0.168, -0.645, 0.200, 0.375, 0.02]; // heights below the top of the dashboard
  const place = (x, down) => { // on the lower half, which bulges: found between the corners of its section
    const row = drawn('lower', x);
    const y = topOf(x) - down;
    const k = row.findIndex(({ q }, i) => i > 2 && q[1] <= y);
    const [a, b] = [row[k - 1], row[k]];
    const t = (a.q[1] - y) / (a.q[1] - b.q[1] || 1);
    const mix = (key, i) => lerp(a[key][i], b[key][i], t);
    return { p: [x, mix('q', 1), mix('q', 0)], n: [0, mix('n', 1), mix('n', 0)] };
  };
  const loop = contour(
    [[left, top, corner], [right, top, corner], [right, low, corner], [left, low, corner]], { closed: true, steps: 3 },
  ).flatMap(({ q }, k, all) => {
    const next = all[(k + 1) % all.length].q;
    const n = Math.max(1, Math.round(Math.abs(next[0] - q[0]) / 0.05 + Math.abs(next[1] - q[1]) / 0.012)); // it bulges from top to bottom
    return Array.from({ length: n }, (_, i) => place(lerp(q[0], next[0], i / n), lerp(q[1], next[1], i / n)));
  });
  const latch = place((left + right) / 2, 0.206);
  return [
    ...surfaces.of(
      'leather', null, gap(loop.map(({ p, n }) => p.map((v, i) => v + n[i] * 0.0009)), loop.map(({ n }) => n), HEX.leather, { closed: true, wide: 0.003 }),
    ),
    ...surfaces.of('satin', HEX.metal, facing(slab(oblong(0.13, 0.022, 0.0105, 3), { high: 0.007, round: 0.0025 }), latch.p, { lean: Math.asin(latch.n[1]) })),
  ];
}

/** Things on the band of wood: the switch for the lights at the door, the button that starts the engine beside the wheel. */
function controls() {
  const on = (parts, x) => facing(parts, [x, topOf(x) - 0.1466, edgeOf(x) + 0.0090], {});
  const ring = (r) => surfaces.of(
    'satin', HEX.metal, spun(contour([[r - 0.0010, 0.0036], [r + 0.0008, 0.0048, 0.001], [r + 0.0026, 0.0040, 0.001], [r + 0.0032, 0]], { steps: 1 }), 28),
  );
  const lamp = Array.from({ length: 9 }, (_, k) => [0.0022 * Math.cos((k / 8 - 0.5) * Math.PI) - 0.0004, 0.0024 * Math.sin((k / 8 - 0.5) * Math.PI)]);
  const start = [
    ...ring(0.0165), ...surfaces.of('gloss', HEX.gloss, spun(contour([[0, 0.0040], [0.0155, 0.0036, 0.001], [0.0158, 0]], { steps: 1 }), 28)),
    ...surfaces.of(
      'paper', HEX.print, words('ENGINE', 0.0032).translate(0, 0.0062, 0.0042), words('START', 0.0032).translate(0, 0.0008, 0.0042),
      words('STOP', 0.0032).translate(0, -0.0046, 0.0042),
    ),
  ];
  const lights = [
    ...ring(0.0195), ...surfaces.of(
      'smooth', HEX.switch, spun(contour([[0, 0.0050], [0.0185, 0.0042, 0.001], [0.0188, 0]], { steps: 1 }), 28),
      slab(oblong(0.030, 0.0085, 0.0040, 3), { high: 0.012, round: 0.002 }).map((g) => g.rotateZ(0.5)),
    ),
    ...surfaces.of('paper', HEX.print, stroke([[0, 0], [0.006, 0]], 0.0012).rotateZ(0.5).translate(0.0068, 0.0037, 0.0122),
      [
        stroke(lamp, 0.0007, { closed: true }), ...[-0.0016, 0, 0.0016].map((v) => stroke([[-0.0050, v - 0.0006], [-0.0020, v]], 0.0006)),
      ].map((g) => g.translate(-0.0125, 0.0105, 0.0048))),
  ];
  return [...on(start, 0.156), ...on(lights, 0.645)];
}

/** Beside its end the dashboard goes on to the foot of the pillar, a little lower: a cover over the corner that the door shuts against. For the left. */
function corner() {
  const rows = [0.60, 0.66, 0.72, 0.78, 0.84, 0.90].map((z) => [0.690, 0.735, 0.775, 0.845].map((x) => (
    { p: [x, Math.min(0.962 + 0.05 * Math.max(0, z - 0.68), onTop(x, z).p[1] - 0.0045), z], n: [0, 1, -0.05] })));
  return surfaces.of('soft', HEX.dash, net(rows));
}

export function dashboard() {
  const parts = [...corner(), ...corner().map(mirrored)];
  for (const [from, to] of PIECES) {
    const xs = across(from, to);
    parts.push(
      ...surfaces.of('soft', HEX.dash, sweep('top', xs)), ...surfaces.of('smooth', HEX.shade, sweep('slot', across(from, to, 0.08))),
      ...surfaces.of('satin', HEX.metal, sweep('strip', xs)), ...wood(across(from, to, 0.024)), ...vanes(from, to),
    );
    const seam = xs.map((x) => spot('top', x, 3, 0.88));
    parts.push(surfaces.seam('dash', ribbon(seam.map(({ p }) => p), seam.map(({ n }) => n), surfaces.width('dash'))));
  }
  // under the hood the padded top goes on behind the dials
  const behind = across(beside(1), beside(-1), 0.06);
  parts.push(...surfaces.of('soft', HEX.dash, sideways(behind, behind.map((x) => drawn('top', x).slice(0, 11)))));
  const below = [
    ['lower', DASH_END, beside(1)], ['apron', beside(1), beside(-1)], ['lower', beside(-1), CENTRE - 0.012], ['lower', 0.012 - CENTRE, -DASH_END],
  ];
  for (const [name, from, to] of below) parts.push(...surfaces.of('leather', HEX.leather, sweep(name, across(from, to, 0.05))));
  // over the air bag in front of the passenger, on the padded edge, which leans towards his knees
  const word = facing(
    surfaces.of('paper', HEX.pressed, words('AIRBAG', 0.0065)), [-0.59, topOf(0.59) - 0.052, edgeOf(0.59) + 0.0075], { lean: -0.185, turn: 0.134 },
  );
  return [...parts, ...word, ...seal(), ...defroster(), ...gloveBox(), ...controls()];
}
