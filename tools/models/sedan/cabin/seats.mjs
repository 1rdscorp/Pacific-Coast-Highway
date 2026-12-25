// The seats: covers of leather with bolsters, pleats across the middle and seams, on dark shells; headrests on their posts. Two in front and a bench behind.
import { put } from '../../lib.mjs';
import { cushion } from '../../shared/solids.mjs';
import { ease, evenly, lerp } from '../../shared/curves.mjs';
import { block, contour, facing, flowing, lengthOf, lid, loft, oblong, placed, slab, spun, walked } from '../../shared/forms.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { BETWEEN, HEX, SEAT, surfaces } from './plan.mjs';

/** Half of the pleated panel in the middle of a seat, metres; the bolsters begin there. */
const PANEL = 0.150;

/**
 * A cover drawn along a path from the side, points [z, y, radius], which it faces to the left of (upwards and forwards). `across(share)` gives its section
 * there: half of it, points [distance from the middle of the seat, height above the path]. The left and the right half are the same.
 */
function cover(path, count, across, { pieces = 2, x = 0 } = {}) {
  const long = lengthOf(path);
  const shares = Array.isArray(count) ? count : evenly(0, 1, count);
  const spots = walked(path, shares.map((t) => t * long));
  const sections = shares.map((t) => flowing(across(t), { pieces }));
  const lay = (side) => (k, u, v) => [x + side * u, spots[k].q[1] + spots[k].n[1] * v, spots[k].q[0] + spots[k].n[0] * v];
  return [1, -1].map((side) => loft(sections, lay(side)));
}

/** Points on a cover for a seam that runs along it, `u` from the middle and `v` above the path. */
function line(path, from, to, count, u, v, x) {
  const long = lengthOf(path);
  const spots = walked(path, evenly(from, to, count).map((t) => t * long));
  return { points: spots.map(({ q, n }) => [x + u, q[1] + n[1] * v, q[0] + n[0] * v]), ups: spots.map(({ n }) => [0, n[1], n[0]]) };
}
const sewn = (kind, { points, ups }) => surfaces.seam(kind, ribbon(points, ups, surfaces.width(kind)));

/** The panel in the middle, with pleats across it `apart` metres apart between two shares of the way. */
function panel(path, [from, to], apart, x, wide = PANEL) {
  const long = lengthOf(path);
  const pleats = Math.round(((to - from) * long) / apart);
  const DIP = [0, 0.0055, 0.0055]; // height over the groove, a third of a pleat further each time
  const shares = Array.from({ length: pleats * 3 + 1 }, (_, k) => lerp(from, to, k / (pleats * 3)));
  const spots = walked(path, shares.map((t) => t * long));
  const across = [[0, 0.0015], [wide * 0.6, 0.001], [wide * 0.93, -0.0010], [wide + 0.004, -0.008]];
  return surfaces.of('leather', HEX.leather, [1, -1].map((side) => loft(shares.map((_, k) => flowing(across, { pieces: [1, 1, 1] }).map(({ q: [u, v], n }) => (
    { q: [u, v + DIP[k % 3] * (1 - (u / wide) ** 6)], n }))), (k, u, v) => [
      x + side * u, spots[k].q[1] + spots[k].n[1] * v, spots[k].q[0] + spots[k].n[0] * v,
    ])));
}

// ---------------------------------------------------------------- in front
/** From the side: over the cushion from the back to the front and round its edge; and up the backrest, over its top and down behind. */
const CUSHION = contour([[-0.110, 0.492], [0.06, 0.488, 0.4], [0.415, 0.520, 0.045], [0.455, 0.440, 0.10], [0.435, 0.355]], { steps: 4 });
const LEAN = 0.36; // radians
const along = (h, d) => [-0.080 - Math.sin(LEAN) * h + Math.cos(LEAN) * d, 0.470 + Math.cos(LEAN) * h + Math.sin(LEAN) * d]; // up the backrest and out of it
/** The front of the backrest, up to its rounded top edge. */
const FACE = contour([[...along(0.0, 0.006)], [...along(0.24, 0.016), 0.6], [...along(0.545, 0.002)]], { steps: 4, flip: true });
const TALL = 0.605;

/** The backrest in slices from its foot to its top, each a closed line round it: [to the side, out towards the front]. */
function backrest(x) {
  const TOP = 0.042; // radius of the upper edge
  const slices = [
    ...[0, 0.09, 0.22, 0.34, 0.43, 0.50, TALL - TOP].map((h) => [h, 0]),
    ...[0.32, 0.6, 0.82, 1].map((t) => [TALL - TOP + TOP * Math.sin((t * Math.PI) / 2), TOP * (1 - Math.cos((t * Math.PI) / 2))]),
  ];
  const rings = slices.map(([h, inset]) => {
    const b = ease(-0.02, 0.10, h) * (1 - ease(0.28, 0.54, h));
    const w = lerp(0.95, 1, ease(0, 0.10, h)) * lerp(1, 0.87, ease(0.36, 0.60, h));
    const half = flowing([
      [0, 0.002], [0.09 * w, 0.002], [0.144 * w, 0.000], [0.162 * w, 0.003], [0.198 * w, 0.008 + 0.038 * b], [0.228 * w, 0.002 + 0.038 * b],
      [0.248 * w, -0.018 + 0.008 * b], [0.252 * w, -0.050],
      [0.240 * w, -0.088], [0.190 * w, -0.108], [0.10 * w, -0.114], [0, -0.115],
    ], { pieces: [1, 1, 1, 2, 2, 2, 1, 2, 2, 1, 1] });
    const whole = [...half, ...half.slice(1, -1).reverse().map(({ q, n }) => ({ q: [-q[0], q[1]], n: [-n[0], n[1]] }))];
    return whole.map(({ q, n }) => ({ q: q.map((v, i) => v - n[i] * inset), n }));
  });
  /** The shoulders lie lower than the middle. */
  const drop = (h, u) => 0.050 * Math.abs(u / 0.25) ** 2.6 * ease(0.38, 0.60, h);
  const lay = (k, u, v) => {
    const [h] = slices[k];
    const [z, y] = along(h - drop(h, u), 0.010 * Math.sin(Math.min(1, h / 0.5) * Math.PI) + v);
    return [x + u, y, z];
  };
  const top = rings.at(-1).map(({ q }) => ({ p: lay(slices.length - 1, ...q) }));
  return [loft(rings, lay, { ring: true }), lid(top, [0, Math.cos(LEAN), -Math.sin(LEAN)])];
}

function frontSeat(x) {
  /** Bolsters along the cushion, which end where the knees are. */
  const seatAcross = (t) => {
    const b = lerp(0.8, 1, ease(0, 0.2, t)) * lerp(1, 0.25, ease(0.62, 0.86, t));
    const w = lerp(0.97, 1, ease(0, 0.3, t));
    return [
      [PANEL * w, -0.004], [(PANEL + 0.012) * w, 0.004], [0.196 * w, 0.010 + 0.026 * b], [0.228 * w, 0.004 + 0.028 * b], [0.250 * w, -0.022],
      [0.252 * w, -0.075], [0.240 * w, -0.125],
    ];
  };
  const head = put(cushion(0.262, 0.180, 0.104, 3.5, [11, 9, 5]), x, ...along(0.742, -0.036).reverse(), -LEAN + 0.10);
  const [z, y] = along(0.575, -0.054);
  const posts = [-0.058, 0.058].flatMap((u) => placed(spun(contour([[0.0062, 0.09], [0.0062, 0]]), 10), [x + u, y, z], [-(Math.PI / 2 + LEAN), 0, 0]));
  return [
    ...surfaces.of(
      'leather', HEX.leather, cover(CUSHION, [0, 0.2, 0.4, 0.55, 0.64, 0.70, 0.75, 0.80, 0.87, 1], seatAcross, { x, pieces: [1, 2, 2, 2, 1, 1] }), backrest(x),
      head,
    ),
    ...panel(CUSHION, [0.04, 0.80], 0.058, x), ...panel(FACE, [0.03, 0.97], 0.058, x),
    ...[1, -1].flatMap((s) => [
      sewn('plain', line(CUSHION, 0.05, 0.88, 14, s * (PANEL + 0.010), 0.0030, x)), sewn('plain', line(FACE, 0.05, 0.93, 10, s * (PANEL + 0.008), 0.0034, x)),
    ]),
    ...surfaces.of('satin', HEX.metal, posts),
    // the frame under the cushion, with the switches that move the seat on its outer side
    ...surfaces.of(
      'hard', HEX.plastic, block(0.470, 0.115, 0.470, 0.022, { without: ['-y', '+y'] }).map((g) => put(g, x, 0.372, 0.155)),
      block(0.050, 0.05, 0.60, 0.006).flatMap((g) => [-0.17, 0.17].map((u) => put(g.clone(), x + u, 0.293, 0.10))),
    ),
    ...facing(surfaces.of(
      'smooth', HEX.switch, slab(oblong(0.090, 0.018, 0.0085, 4), { high: 0.007, round: 0.002 }),
      slab(oblong(0.018, 0.045, 0.0085, 4), { high: 0.007, round: 0.002 }).map((g) => g.translate(0.068 * Math.sign(x), 0.014, 0)),
    ), [x + Math.sign(x) * 0.235, 0.385, 0.24], { turn: Math.sign(x) * (Math.PI / 2) }),
  ];
}

// ---------------------------------------------------------------- behind
const BENCH = contour([[-1.115, 0.452], [-0.90, 0.446, 0.4], [-0.625, 0.482, 0.045], [-0.588, 0.42, 0.10], [-0.605, 0.335]], { steps: 4 });
const REAR = 0.47; // how far the backrest leans, radians
const up = (h, d) => [-1.085 - Math.sin(REAR) * h + Math.cos(REAR) * d, 0.452 + Math.cos(REAR) * h + Math.sin(REAR) * d];
const REST = contour(
  [[...up(0, 0.006)], [...up(0.22, 0.020), 0.5], [...up(0.620, 0.0), 0.036], [...up(0.622, -0.090), 0.03], [...up(0.55, -0.12)]], { steps: 4, flip: true },
);
/** Half the width of the backrest, which stands between the housings of the wheels, and of the cushion in front of them. */
const [NARROW, WIDE] = [BETWEEN - 0.003, 0.696];
/** From the middle of the car outwards: half of the narrow seat, a groove, the wide seat with a soft edge, which ends `half` from the middle. */
const benchAcross = (high, half) => [
  [0, 0.004], [0.150, 0.004], [0.198, -0.001], [0.206, -0.007], [0.214, 0], [0.260, 0.007 * high], [0.420, 0.002], [half - 0.106, 0.010 * high],
  [half - 0.041, 0.004], [half - 0.006, -0.030], [half, -0.075],
];

function bench() {
  const wide = [1, 1, 1, 1, 1, 2, 1, 2, 2, 1];
  const heads = [[-0.375, 0.250], [0, 0.205], [0.375, 0.250]].map(
    ([x, w]) => put(cushion(w, x ? 0.135 : 0.105, 0.085, 3.5, [6, 4, 3]), x, ...up(x ? 0.688 : 0.672, -0.045).reverse(), -REAR + 0.24),
  );
  const posts = [-0.375, 0.375].flatMap((x) => [-0.05, 0.05].map((u) => {
    const [z, y] = up(0.600, -0.05);
    return placed(spun(contour([[0.006, 0.07], [0.006, 0]]), 8), [x + u, y, z], [-(Math.PI / 2 + REAR), 0, 0]);
  }));
  return [
    ...surfaces.of(
      'leather', HEX.leather, cover(BENCH, [0, 0.19, 0.25, 0.6, 0.72, 0.78, 0.84, 1], (t) => benchAcross(1, t < 0.2 ? NARROW : WIDE), { pieces: wide }),
      cover(REST, [0, 0.25, 0.5, 0.7, 0.76, 0.80, 0.84, 0.92, 1], (t) => benchAcross(1 - ease(0.75, 0.9, t), NARROW), { pieces: wide }), heads,
    ),
    ...surfaces.of('satin', HEX.metal, posts),
    ...[1, -1].flatMap(
      (s) => [sewn('plain', line(BENCH, 0.05, 0.8, 9, s * 0.218, 0.0022, 0)), sewn('plain', line(REST, 0.05, 0.86, 10, s * 0.218, 0.0022, 0))],
    ),
  ];
}

export const seats = () => [...frontSeat(SEAT), ...frontSeat(-SEAT), ...bench()];
