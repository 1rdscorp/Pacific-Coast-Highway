// What stands up out of the tub: the windshield in its frame, the hoop over the seats, and the tubes between them.
import { THREE } from '../lib.mjs';
import { evenly, ease, lerp } from '../shared/curves.mjs';
import { block, contour, loft, oblong, pipe, placed, spun } from '../shared/forms.mjs';
import { both } from '../shared/bars.mjs';
import { vec } from '../shared/skin.mjs';
import { sheet } from '../shared/solids.mjs';
import { fitted, HEX } from './plan.mjs';
import { shape } from './shape.mjs';

const { cross, dot, minus, unit } = vec;

// ---------------------------------------------------------------- the windshield
/** Its lower and its upper edge: [x, y, z] at a share of the way from the middle to the side. */
const foot = (u) => [0.720 * u, 1.170 - 0.010 * u * u, 0.690 - 0.060 * u * u];
const head = (u) => [0.668 * u, 1.722 - 0.014 * Math.abs(u) ** 2.4, 0.398 - 0.035 * u * u];
/** A place on the glass: u from -1, right, to 1, left, and v from 0 at its foot to 1. */
export function onGlass(u, v, off = 0) {
  const [a, b] = [foot(Math.abs(u)), head(Math.abs(u))];
  const p = a.map((c, k) => lerp(c, b[k], v));
  const q = [Math.sign(u) * p[0], p[1], p[2] + BULGE * 4 * v * (1 - v)];
  return off ? q.map((c, k) => c + facing(u, v)[k] * off) : q;
}
const BULGE = 0.012;
/** The way the glass faces, forward and up. */
export function facing(u, v) {
  const H = 0.01;
  return unit(cross(minus(onGlass(u + H, v), onGlass(u - H, v)), minus(onGlass(u, v + H), onGlass(u, v - H))));
}

/** The way of the frame: up the pillar, round the corner and along the upper edge to the middle. */
const [CU, CV] = [0.900, 0.880];
const WAY = [...evenly(-0.05, CV, 6).map((v) => [1, v]), ...evenly(0, Math.PI / 2, 6).slice(1, -1).map((a) => [CU + (1 - CU) * Math.sin(Math.PI / 2 - a), CV + (1 - CV) * Math.sin(a)]),
  ...evenly(CU, 0, 5).map((u) => [u, 1])];
/** The frame in section, [metres out of the glass, metres ahead of it]: painted outside, and dark where the people in the seats see it. */
const OUTSIDE = contour([[-0.020, 0.001], [-0.018, 0.013, 0.004], [0.016, 0.017, 0.012], [0.034, 0.002, 0.012], [0.034, -0.030, 0.008], [0.014, -0.040]], { steps: 2 });
const INSIDE = contour([[0.014, -0.040], [-0.012, -0.040, 0.010], [-0.024, -0.022, 0.010], [-0.021, 0.001]], { steps: 2 });

function along() {
  const middle = onGlass(0, 0.5);
  return WAY.map(([u, v], k) => {
    const [p, n] = [onGlass(u, v), facing(Math.max(u, 1e-3), v)];
    const last = k === WAY.length - 1;
    const way = last ? [-1, 0, 0] : unit(minus(onGlass(...WAY[k + 1]), onGlass(...WAY[Math.max(0, k - 1)])));
    const side = unit(cross(way, n));
    return { p, n: last ? unit([0, n[1], n[2]]) : n, side: dot(side, minus(p, middle)) > 0 ? side : side.map((c) => -c) };
  });
}
export function windshield() {
  const rows = along();
  const lay = (k, out, ahead) => rows[k].p.map((c, i) => c + rows[k].side[i] * out + rows[k].n[i] * ahead);
  const frame = (section) => both([loft(rows.map(() => section), lay)]);
  const us = evenly(-0.985, 0.985, 12);
  /** A strip of the pane between two heights, seen from the front (1) or from the seats (-1). */
  const strip = (from, to, way, off) => sheet(evenly(from, to, 1).map((v) => us.map((u) => onGlass(u, v, off))), (p, n) => way * n[2], 1);
  return {
    paint: frame(OUTSIDE), inner: frame(INSIDE),
    // on which the pane stands
    rubber: [strip(-0.05, 0.035, 1, 0.003), strip(-0.05, 0.035, -1, -0.003)],
    glass: [sheet(evenly(0.02, 0.995, 6).map((v) => us.map((u) => onGlass(u, v))), (p, n) => n[2], 1)],
  };
}

// ---------------------------------------------------------------- the hoop
/** The way of its middle from the left foot to the middle of the roof, [x, y]. It leans ahead like a fin. */
const HOOP = [[0.779, 1.060], [0.770, 1.18], [0.757, 1.340], [0.735, 1.540], [0.716, 1.655], [0.690, 1.735], [0.640, 1.795], [0.560, 1.831], [0.440, 1.845], [0.220, 1.850], [0, 1.851]];
const leaning = (y) => -0.690 + 0.225 * ((y - 1.085) / 0.765);
/** Where it stands on the edge of the tub, and how much that edge rises to the back there, radians. */
const FOOT = { z: -0.690, rise: Math.atan2(shape.deck(-0.79) - shape.deck(-0.59), 0.20) };
const broad = (y) => 0.170 - 0.060 * ease(1.1, 1.75, y);
const THICK = 0.034;
export function hoop() {
  const line = new THREE.CatmullRomCurve3(HOOP.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
  const ts = [...evenly(0, 0.42, 4), ...evenly(0.42, 0.72, 11).slice(1), ...evenly(0.72, 1, 4).slice(1)];
  const rows = ts.map((t) => ({ p: line.getPointAt(t), d: t === 1 ? new THREE.Vector3(-1, 0, 0) : line.getTangentAt(t) }));
  const sections = rows.map(({ p }) => oblong(THICK, broad(p.y), 0.014, 2));
  const lay = (k, out, ahead) => {
    const { p, d } = rows[k];
    return [p.x + d.y * out, p.y - d.x * out, leaning(p.y) + ahead];
  };
  const half = loft(sections, lay, { ring: true });
  // it stands on plates that are bolted to the edge of the tub
  const plate = placed(block(0.088, 0.016, 0.262, 0.005, { steps: 2, without: ['-y'] }), [0, 0.003, 0]);
  const foot = placed([...plate, ...[-0.112, 0.112].flatMap((d) => bolt([0, 0.011, d]))], [0.778, shape.deck(FOOT.z), FOOT.z], [FOOT.rise, 0, -0.03]);
  return { paint: both([half]), dark: both(foot) };
}
/** The head of a bolt that looks up. */
const bolt = (at, radius = 0.009) => placed(spun(contour([[radius, 0], [radius, 0.007, 0.002], [0, 0.008]], { steps: 1 }), 6), at, [-Math.PI / 2, 0, 0]);

/** Round tubes of steel: from the windshield along the edge of an open roof to the hoop, one across behind the seats, and from the hoop down to the corners at the back. */
export function tubes() {
  const clamp = (at, way, radius) => placed(spun(contour([[radius, -0.022], [radius + 0.007, -0.020, 0.003], [radius + 0.007, 0.020, 0.003], [radius, 0.022]], { steps: 1, flip: true }), 12), at,
    turnTo(way));
  const rear = [[0.729, 1.585, -0.592], [0.752, 1.380, -1.010], [0.772, 1.150, -1.520], [0.775, 1.100, -1.640]]; // it begins at the rear edge of the hoop
  return both([
    ...pipe([[0.640, 1.716, 0.355], [0.648, 1.752, 0.18], [0.655, 1.778, -0.10], [0.655, 1.788, -0.445]], 0.021, { sides: 12, steps: 14, up: [1, 0, 0], caps: true }),
    ...pipe(rear, 0.021, { sides: 12, steps: 12, up: [1, 0, 0], caps: true }),
    ...pipe([[0.755, 1.330, leaning(1.33) - 0.004], [0, 1.330, leaning(1.33) - 0.004]], 0.019, { sides: 12, steps: 1, up: [0, 0, 1] }),
    ...clamp([0.655, 1.787, -0.414], [0, 0.03, -1], 0.021), // it holds the tube to the front edge of the hoop
    ...clamp([0.732, 1.560, -0.640], [0.05, -0.44, -0.90], 0.021),
    ...placed(block(0.066, 0.030, 0.095, 0.006, { steps: 1, without: ['-y'] }), [0.776, 1.134, -1.640]),
  ]);
}
/** The turn that lets a shape which was made along z point this way. */
function turnTo(way) {
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...unit(way))));
  return [e.x, e.y, e.z];
}

/** What is fastened to the edge of the tub: a fire extinguisher behind the right foot of the hoop, and an aerial of rubber in front of the windshield on the same side. */
export function bolted() {
  const [x, z] = [-0.776, -0.872];
  const y = shape.deck(z) - 0.004;
  const bottle = spun(contour([[0.036, 0], [0.041, 0.006, 0.004], [0.041, 0.205, 0.022], [0.018, 0.232, 0.01], [0.014, 0.245]], { steps: 2, flip: true }), 16);
  const valve = [...placed(block(0.030, 0.026, 0.034, 0.005), [0, 0.258, 0]), ...placed(block(0.016, 0.008, 0.088, 0.003), [0, 0.276, -0.022], [0.10, 0, 0]),
    ...pipe([[0, 0.258, 0.014], [0, 0.250, 0.046], [0, 0.150, 0.052], [0, 0.070, 0.050]], 0.0062, { sides: 7, steps: 12, up: [1, 0, 0] })];
  const straps = [0.060, 0.165].flatMap((h) => placed(spun(contour([[0.0425, -0.009], [0.0435, 0.009]], { flip: true }), 16), [0, h, 0], [-Math.PI / 2, 0, 0]));
  const turned = (list) => placed(list, [x, y, z]);
  const [ax, az] = [-0.690, 0.800];
  const ay = shape.deck(az) - shape.crown(az) * 0.7 - 0.012;
  return [
    ...fitted('lacquer', 0xa3271f, turned(placed(bottle, [0, 0, 0], [-Math.PI / 2, 0, 0]))),
    ...fitted('satin', HEX.trim, turned([...valve, ...straps]), placed(block(0.030, 0.220, 0.050, 0.005), [x, y + 0.110, z + 0.055])),
    ...fitted('rubber', HEX.trim, pipe([[ax, ay, az], [ax, ay + 0.03, az - 0.006], [ax, ay + 0.34, az - 0.135]], (t) => 0.011 - 0.0075 * Math.min(1, t * 3),
      { sides: 7, steps: 9, caps: true, up: [1, 0, 0] })),
  ];
}
