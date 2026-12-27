// The parts of a motorcycle: wheels, fenders, engine, fork and handlebar. Everything but the wheels is the left half, or lies on one side alone where that is said.
// kinds/motorcycle.mjs puts them together.
import { box, put, THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { beam, tube } from '../shared/bars.mjs';
import { evenly, lerp } from '../shared/curves.mjs';
import { cushion, sheet, towards, turned } from '../shared/solids.mjs';
import { bone, brick, clay, figure, fuse, shared, side } from './clay.mjs';
import { COLOR, inColor, inSatin } from './finish.mjs';

const OUT = towards(1, 0, 0);
const BACK = towards(-1, 0, 0);

/**
 * A wheel of cast aluminum that one can look through: a round tire, a rim, a hub, `count` spokes and brake discs of the radius `disc`. The middle is on the origin,
 * and both sides are
 * outside. From further away there are fewer of everything.
 */
export function cycleWheel({ radius, width }, { rim = radius * 0.68, count = 7, disc = 0.145 }, level) {
  const segments = [24, 14, 9][level];
  const half = width / 2;
  const inward = (p, n) => -(n[1] * p[1] + n[2] * p[2]);
  const side = [
    [[rim, 0.80], [lerp(rim, radius, 0.35), 0.98], [lerp(rim, radius, 0.72), 0.94], [lerp(rim, radius, 0.94), 0.55]], [[rim, 0.80], [lerp(rim, radius, 0.62), 0.97]],
    [[rim, 0.80], [radius * 0.97, 0.80]],
  ][level]
    .map(([r, x]) => [r, x * half]);
  const tire = turned([...side, ...(level === 2 ? [] : [[radius, 0]]), ...side.map(([r, x]) => [r, -x]).reverse()], segments, { crease: 1.2 });
  const [lip, bed] = [rim * 1.01, rim * 0.90];
  const profile = [
    [[lip, 0.78], [rim * 0.95, 0.82], [bed, 0.45], [bed, -0.45], [rim * 0.95, -0.82], [lip, -0.78]], [[lip, 0.80], [bed, 0.40], [bed, -0.40], [lip, -0.80]],
    [[lip, 0.80], [lip, -0.80]],
  ][level];
  const hoop = turned(profile.map(([r, x]) => [r, x * half]), segments, { crease: 0.6, facing: inward });
  const hub = turned(level ? [[0, half * 0.80], [0.040, half * 0.70], [0.040, -half * 0.70], [0, -half * 0.80]] : [
    [0, half * 0.80], [0.030, half * 0.80], [0.036, half * 0.60], [
      0.036, -half * 0.60,
    ], [0.030, -half * 0.80], [0, -half * 0.80]], [10, 5, 4][level], { crease: 0.7 });
  /** One spoke, wider at its foot, thick enough to have flanks. */
  const spoke = (turn) => {
    const [foot, end] = [0.026, bed + 0.004];
    const [w0, w1, d0, d1] = [0.026, 0.016, half * 0.46, half * 0.34];
    const ring = (r, w, d) => [[d, r, -w], [d, r, w], [-d, r, w], [-d, r, -w], [d, r, -w]];
    return sheet([ring(foot, w0, d0), ring(end, w1, d1)], (p, n) => n[0] * p[0] + n[2] * p[2]).rotateX(turn);
  };
  const discs = [1, -1].map((s) => turned([[disc, half * 0.86 * s], [disc * 0.62, half * 0.86 * s]], [18, 8, 5][level], { facing: s > 0 ? OUT : BACK }));
  return [
    inColor(COLOR.tire, tire), [[...paint(0x9a9ea2, hoop, ...(level === 2 ? [] : [hub])), ...paint(0x8b8f92, ...discs)], 'rim'],
    ...(level === 2 ? [] : [[evenly(0, 2 * Math.PI, count).slice(1).map((a) => paint(COLOR.face, spoke(a))[0]), 'spoke']]),
  ];
}

/** What a shape has on the left side, if it has corners in the middle. */
function leftHalf(g) {
  const { position } = g.attributes;
  const index = [...g.index.array];
  g.setIndex(index.filter((_, k) => [0, 1, 2].every((i) => position.getX(index[k - (k % 3) + i]) > -1e-6)));
  return g;
}

/**
 * A fender over a wheel, round the axle `at` [y, z]: `r` how far away, `wide` half its width, from one angle to another (0 is ahead, a quarter turn is above).
 * `inner` is its dark inside.
 */
export function fender([y, z], { r, wide, from, to, deep = 0.075, segments = 18 }) {
  const section = [[0, 0], [wide * 0.55, -0.004], [wide * 0.86, -0.016], [wide * 0.985, -0.038], [wide, -deep]];
  const rows = (list, off) => evenly(from, to, segments).map((a) => list.map(([x, down]) => [
    Math.max(0, x - off), y + (r + down - off) * Math.sin(a), z + (r + down - off) * Math.cos(a),
  ]));
  const away = (s) => (p, n) => s * (n[0] * p[0] * 3 + n[1] * (p[1] - y) + n[2] * (p[2] - z));
  return {
    outer: [[sheet(rows(section, 0), away(1), 1)], 'paint'],
    inner: inColor(COLOR.frame, sheet(rows([section[0], section[2], section[4]], 0.012).filter((_, k) => k % 2 === 0), away(-1), 1)),
  };
}

/** Two cylinders in a V on a crankcase, with fins, chrome covers and an exhaust pipe on each side. `at` [y, z] is where the crankshaft lies. */
export function engine([y, z]) {
  const LEAN = 0.40; // of each cylinder from upright, radians
  const cylinders = [1, -1].flatMap((way) => {
    const place = (g, up) => put(g.translate(0, up, 0), 0, y, z, way * LEAN);
    const fins = evenly(0.135, 0.265, 6).map((up) => place(box(0.084, 0.011, 0.150 + 0.02 * Math.sin(up * 30), 0.042, 0, 0), up));
    return [
      inSatin(0x17181a, place(box(0.060, 0.17, 0.112, 0.030, 0, 0), 0.19)), [fins, 'silver'],
      [[place(leftHalf(cushion(0.152, 0.078, 0.152, 6, [2, 2, 2])), 0.310)], 'chrome'],
    ];
  });
  const crank = figure(clay(fuse(0.05, brick([0, y - 0.045, z], [0.115, 0.150, 0.150], 0.05), brick([0, y - 0.060, z - 0.215], [0.105, 0.110, 0.110], 0.04)), {
    from: [-0.14, y - 0.23, z - 0.36], to: [0.16, y + 0.14, z + 0.18], cell: 0.020, half: true }), { finish: 'satin', color: 0x3c3e41, bend: 0.4, off: 0.005 });
  // the long cover over the chain between engine and gearbox, and a round one on it
  const primary = figure(clay(shared(
    0.016, bone([0.10, y - 0.005, z + 0.045], [0.10, y - 0.030, z - 0.235], 0.112, 0.098), side([0.158, 0, 0], [1, 0, 0]), side([0.10, 0, 0], [-1, 0, 0]),
  ), {
    from: [0.05, y - 0.16, z - 0.37], to: [0.18, y + 0.14, z + 0.19], cell: 0.016 }), { finish: 'chrome', bend: 0.30, off: 0.004 });
  const cap = turned([[0.052, 0.156], [0.048, 0.164], [0, 0.167]], 14, { facing: OUT, crease: 0.5 }).translate(0, y - 0.005, z + 0.045);
  return [...cylinders, ...crank, ...primary, [[cap], 'silver']];
}

/** The air cleaner, a chrome drum that stands out on the right side of the engine only. */
export function airCleaner([x, y, z], radius = 0.082) {
  const drum = turned(
    [[0, 0], [radius * 0.96, 0], [radius, -0.050], [radius * 0.90, -0.064], [0, -0.066]], 16, { crease: 0.5, facing: (p, n) => n[1] * p[1] + n[2] * p[2] },
  );
  return [[[drum.translate(-x, y, z)], 'chrome'], inSatin(0x17181a, box(0.09, 0.05, 0.06, -x + 0.045, y, z))];
}

/** An exhaust: `pipe` is a line of points from a cylinder to the muffler, which reaches from its last point to `end`. */
export function exhaust(pipe, end, radius = 0.047) {
  const from = pipe.at(-1);
  const along = end.map((v, k) => v - from[k]);
  const long = Math.hypot(...along);
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(...along).normalize());
  const laid = (g) => g.applyQuaternion(turn).translate(...from);
  const can = turned([[0.021, -0.02], [radius * 0.80, 0.05], [radius, 0.12], [radius, long - 0.02], [radius * 0.93, long]], 12, { crease: 0.5 });
  const hole = turned([[radius * 0.93, long], [radius * 0.70, long - 0.004], [0, long - 0.030]], 12, { facing: OUT, crease: 0.3 });
  return [[[tube(pipe, 0.021, { sides: 6, steps: 11 }), laid(can)], 'chrome'], inColor(COLOR.frame, laid(hole))];
}

/** One leg of the fork on the left, from the axle [y, z] up to `head` [y, z], `x` from the middle, with half of the axle and a brake caliper. */
export function forkLeg([y, z], head, x) {
  const at = (t, ahead = 0) => [x, lerp(y, head[0], t), lerp(z, head[1], t) + ahead];
  return [
    [[tube([at(0.40), at(1)], 0.021, { sides: 7, straight: true })], 'chrome'],
    inSatin(0x8e9296, tube([at(-0.03), at(0.46)], 0.031, { sides: 7, straight: true }), box(0.050, 0.07, 0.06, x - 0.004, y, z)),
    [[turned([[0.030, 0], [0.027, 0.006], [0, 0.008]], 8, { facing: OUT }).translate(x + 0.024, y, z)], 'chrome'],
    inSatin(0x232527, box(0.030, 0.095, 0.050, x - 0.028, y + 0.075, z - 0.105)),
    inSatin(
      0x17181a, box(x + 0.034, 0.032, 0.075, (x + 0.034) / 2, head[0] - 0.02, head[1] + 0.01),
      box(x + 0.034, 0.030, 0.070, (x + 0.034) / 2, head[0] - 0.19, head[1] + 0.12),
    ),
  ];
}

/** The left half of a handlebar along `points` from the middle outwards, with grip, lever and mirror. The mirror stands at `glass` [x, y, z]. */
export function handlebar(points, glass) {
  const end = points.at(-1);
  const before = points.at(-2);
  const way = end.map((v, k) => v - before[k]);
  const long = Math.hypot(...way);
  const back = (d) => end.map((v, k) => v - (way[k] / long) * d);
  const shell = turned([[0.066, -0.021], [0.071, -0.012], [0.050, 0.012], [0, 0.022]], 12, { facing: OUT, crease: 1.2 }).rotateY(-Math.PI / 2).scale(1, 0.65, 1);
  const placed = (g) => put(g, ...glass, 0, 0.10);
  const pane = placed(new THREE.CircleGeometry(1, 14).scale(0.064, 0.040, 1).rotateY(Math.PI).translate(0, 0, -0.0205));
  const clutch = back(0.155);
  return [
    [
      [
        tube(points, 0.0135, { sides: 6, steps: 10 }),
        tube([clutch, [glass[0] - 0.035, glass[1] - 0.075, glass[2] + 0.02], [glass[0], glass[1], glass[2] + 0.01]], 0.0055, { sides: 5, steps: 6 }), placed(shell),
      ],
      'chrome',
    ],
    inColor(COLOR.trim, ...beam(back(0.125), back(-0.012), 0.036, 0.036, { caps: true })),
    [beam([clutch[0], clutch[1] + 0.004, clutch[2] + 0.028], [end[0] - 0.012, end[1] + 0.004, end[2] + 0.055], 0.014, 0.010), 'silver'],
    inSatin(0x17181a, put(box(0.050, 0.036, 0.040), clutch[0], clutch[1] + 0.006, clutch[2] + 0.010)),
    [[pane], 'mirror'],
  ];
}
