// Somebody on a motorcycle, in full view and often for minutes: jacket, gloves, jeans, boots and a helmet, each a body of its own that comes out from under the
// other, as clothes
// do. They are modelled like clay (clay.mjs), so an arm grows out of the shoulder and leather makes folds.
//
//   rider({ seat, hands, feet, turn })      gives [[shapes, finish], ...], as person() in people.mjs does
//
// `seat` is where the hips rest on the saddle. `hands` are the middles of the left and the right grip, `feet` the soles below the balls of the feet, both [x, y, z].
// `turn` is how far the
// head is turned to the left, radians.
import { rounded } from '../shared/curves.mjs';
import { bone, brick, clay, egg, figure, fuse, posed, shared, side, stripe, within } from './clay.mjs';
import { joint } from './people.mjs';

const WEARS = {
  jacket: 0x35251a, panel: 0x4a3525, trim: 0x15100c, band: 0x8f8f8a, jeans: 0x2c3a4e, boots: 0x241a14, sole: 0x0d0d0d, gloves: 0x17130f, skin: 0x9a6a50,
};
const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
const plus = (a, b) => a.map((v, k) => v + b[k]);
/** Folds in what is worn round an elbow or a knee. */
const folds = (body, at) => (x, y, z) => {
  const far = Math.hypot(x - at[0], y - at[1], z - at[2]);
  return body(x, y, z) + (far > 0.2 ? 0 : 0.0045 * Math.sin(far * 88 + 0.9 * Math.sin(y * 34 + x * 20)) * Math.exp(-((far / 0.10) ** 2)));
};

export function rider({ seat, hands, feet, turn = 0, wears = {} }) {
  const color = { ...WEARS, ...wears };
  /** Places in the body are given from the saddle: aside, up, ahead. */
  const at = (x, y, z) => plus(seat, [x, y, z]);
  const sides = [1, -1];
  const shoulders = sides.map((s) => at(s * 0.180, 0.535, -0.005));
  const wrists = hands.map((hand, k) => plus(hand, [-0.022 * sides[k], 0.034, -0.078]));
  const elbows = sides.map((s, k) => joint(shoulders[k], wrists[k], 0.290, 0.255, [s * 0.80, -1, -0.30]));
  const ankles = feet.map((foot, k) => plus(foot, [-0.012 * sides[k], 0.105, -0.17]));
  const hips = sides.map((s) => at(s * 0.088, 0.085, 0.02));
  const knees = sides.map((s, k) => joint(hips[k], ankles[k], 0.435, 0.415, [s * 0.40, 1, 0.45]));

  return [
    ...jacket({ at, color, shoulders, elbows, wrists }), ...jeans({ at, color, hips, knees, ankles }), ...helmet(at(0, 0.770, 0.045), turn, color),
    ...sides.flatMap((s, k) => [...boot(ankles[k], feet[k], knees[k], color), ...glove(hands[k], wrists[k], elbows[k], s, color)]),
    ...figure(
      clay(bone(at(0, 0.58, 0), at(0, 0.71, 0.035), 0.062, 0.058), { from: at(-0.09, 0.50, -0.09), to: at(0.09, 0.80, 0.12), cell: 0.018 }),
      { color: color.skin, bend: 0.5, off: 0.006 },
    ),
  ];
}

function jacket({ at, color, shoulders, elbows, wrists }) {
  const arms = shoulders.map((shoulder, k) => folds(
    fuse(0.045, bone(shoulder, elbows[k], 0.070, 0.053), bone(elbows[k], mix(elbows[k], wrists[k], 0.97), 0.055, 0.040)), elbows[k],
  ));
  const [low, high] = [at(0, 0.115, 0), at(0, 0.640, 0)];
  const trunk = fuse(0.10,
    egg(at(0, 0.21, -0.045), [0.172, 0.15, 0.126]), egg(at(0, 0.385, -0.022), [0.188, 0.20, 0.135]),
    bone(at(-0.112, 0.525, -0.020), at(0.112, 0.525, -0.020), 0.082),
    bone(at(0, 0.56, -0.018), at(0, 0.612, 0.002), 0.078, 0.066));
  // the hollow along the spine, and the leather bulging over the band round the waist
  const back = (x, y, z) => trunk(x, y, z) + (z < low[2] - 0.05 ? 0.011 * Math.exp(-((x / 0.028) ** 2)) : 0)
    - 0.007 * Math.sin((y - low[1]) * 78 + 1.3 * Math.sin(x * 14 + 0.6)) * Math.exp(-(((y - low[1] - 0.10) / 0.055) ** 2));
  const whole = shared(0.012, fuse(0.035, back, ...arms), side(low, [0, -1, -0.12]), side(high, [0, 1, -0.25]));
  const up = (y) => at(0, y, 0)[1];
  /** How far along the upper arm a place is, metres, or null if it is not on it. */
  const onArm = ([x, y, z]) => {
    const k = x > 0 ? 0 : 1;
    const way = elbows[k].map((v, i) => v - shoulders[k][i]);
    const long = Math.hypot(...way);
    const from = [x, y, z].map((v, i) => v - shoulders[k][i]);
    const t = from.reduce((s, v, i) => s + v * way[i], 0) / long;
    return Math.hypot(...from.map((v, i) => v - (way[i] / long) * t)) < 0.078 ? t : null;
  };
  /** How far above the seam across the shoulder blades. */
  const yoke = ([x, y]) => y - up(0.470) + 0.25 * Math.abs(x) ** 1.5;
  const [from, to] = [at(-0.52, 0.06, -0.28), at(0.52, 0.70, 0)];
  return figure(clay(whole, { from, to: [to[0], to[1], Math.max(...wrists.map((w) => w[2])) + 0.08], cell: 0.0135 }), {
    finish: 'satin', color: color.jacket, bend: 0.42, off: 0.005, zones: [
      { in: ([, y]) => y - low[1] - 0.040, color: color.trim }, // the band round the waist
      { in: stripe((p) => { const t = onArm(p); return t && t - 0.165; }, 0.012), color: color.band },
      { in: stripe((p, n) => (n[2] < 0 ? yoke(p) : null), 0.004), color: color.trim },
      { in: (p) => -yoke(p), color: color.panel }, // the shoulders, in lighter leather,
    ],
  });
}

function jeans({ at, color, hips, knees, ankles }) {
  const legs = fuse(0.05, egg(at(0, 0.10, -0.035), [0.172, 0.115, 0.150]), ...hips.map((hip, k) => (
    folds(fuse(0.03, bone(hip, knees[k], 0.098, 0.068), bone(knees[k], mix(knees[k], ankles[k], 0.86), 0.065, 0.056)), knees[k]))));
  const [low, ahead] = [Math.min(...ankles.map(([, y]) => y)), Math.max(...knees.map(([, , z]) => z))];
  const [from, to] = [at(-0.42, 0, -0.24), at(0.42, 0.32, 0)];
  return figure(clay(
    shared(0.01, legs, side(at(0, 0.004, 0), [0, -0.35, -1])), { from: [from[0], low - 0.02, from[2]], to: [to[0], to[1], ahead + 0.12], cell: 0.0145 },
  ), {
    color: color.jeans, bend: 0.38, off: 0.0055,
  });
}

function boot(ankle, ball, knee, color) {
  const foot = fuse(
    0.035, bone(mix(ankle, knee, 0.36), ankle, 0.066, 0.052), bone(plus(ankle, [0, -0.045, -0.005]), plus(ball, [0, 0.048, 0]), 0.046, 0.045),
    egg(plus(ball, [0, 0.042, 0.050]), [0.047, 0.036, 0.062]),
  );
  const sole = fuse(
    0.015, brick(plus(ball, [0, 0.012, 0.02]), [0.050, 0.013, 0.088], 0.012), brick(plus(ankle, [0, -0.088, -0.006]), [0.040, 0.022, 0.040], 0.012),
    bone(plus(ankle, [0, -0.082, 0]), plus(ball, [0, 0.012, 0]), 0.018),
  );
  const middle = mix(ankle, ball, 0.5);
  const box = { from: plus(middle, [-0.10, -0.12, -0.20]), to: plus(middle, [0.10, 0.24, 0.23]), cell: 0.015 };
  return [
    ...figure(clay(foot, box), { finish: 'satin', color: color.boots, bend: 0.55, off: 0.005 }),
    ...figure(clay(sole, box), { color: color.sole, bend: 0.7, off: 0.006 }),
  ];
}

/** A hand round the grip; `s` is 1 for the left and -1 for the right one. */
function glove(hand, wrist, elbow, s, color) {
  const turned = [0.25, s * 0.32, -s * 0.08];
  const fist = fuse(0.022,
    posed(brick([0, 0.004, 0], [0.046, 0.036, 0.040], 0.024), hand, turned),
    posed(bone([-s * 0.052, 0, 0.022], [-s * 0.060, -0.018, -0.012], 0.016, 0.014), hand, turned),
    bone(plus(hand, [-0.012 * s, 0.014, -0.028]), wrist, 0.036, 0.034), bone(wrist, mix(wrist, elbow, 0.24), 0.043, 0.053));
  const middle = mix(hand, wrist, 0.6);
  return figure(
    clay(fist, { from: plus(middle, [-0.13, -0.11, -0.15]), to: plus(middle, [0.13, 0.11, 0.13]), cell: 0.0125 }),
    { finish: 'satin', color: color.gloves, bend: 0.55, off: 0.0045 },
  );
}

/** A helmet that covers the chin. It is painted like the motorcycle, so that two who ride together do not look alike. */
function helmet(head, turn, color) {
  const shell = fuse(
    0.05, egg([0, 0.012, -0.008], [0.126, 0.137, 0.150]), egg([0, -0.062, 0.062], [0.088, 0.072, 0.090]), egg([0, -0.055, -0.045], [0.106, 0.085, 0.108]),
  );
  /** Round the head: how far from straight ahead, radians, times its radius; and up. */
  const round = ([x, y, z]) => [Math.atan2(Math.abs(x), z + 0.02) * 0.13, y];
  const opening = rounded([[-0.2, 0.062], [0.10, 0.056], [0.183, 0.030, 0.03], [0.187, -0.022, 0.03], [0.12, -0.050], [-0.2, -0.058]]);
  return figure(clay(shared(0.014, shell, side([0, -0.124, 0], [0, -1, -0.10])), { from: [-0.15, -0.15, -0.18], to: [0.15, 0.17, 0.18], cell: 0.0125 }), {
    finish: 'paint', tint: [1, 1, 1], bend: 0.17, off: 0.0025, zones: [
      { in: within(round, opening), finish: 'gloss' }, { in: ([, y]) => y + 0.106, color: color.trim, finish: 'dull' }, // visor, and the padding round the neck,
    ],
  }).map(([g, finish]) => [g.rotateY(turn).translate(...head), finish]);
}
