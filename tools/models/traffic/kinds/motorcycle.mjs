// Tarnwick Dotterel, a cruiser with bags of no real brand, and whoever rides it. The sign of Tarnwick is a thin bright line, here along tank and bags.
import { box, put, THREE } from '../../lib.mjs';
import { tube } from '../../shared/bars.mjs';
import { evenly } from '../../shared/curves.mjs';
import { cushion, sheet, towards, turned } from '../../shared/solids.mjs';
import { brick, carve, clay, egg, figure, from, fuse, posed, shared, side, stripe } from '../clay.mjs';
import { airCleaner, cycleWheel, engine, exhaust, fender, forkLeg, handlebar } from '../cycle.mjs';
import { COLOR, inColor, inSatin } from '../finish.mjs';
import { plate } from '../fittings.mjs';
import { rider } from '../rider.mjs';
import { shapes, simpler } from '../simpler.mjs';

const BLACK = 0x17181a;
const AHEAD = towards(0, 0, 1);
const BEHIND = towards(0, 0, -1);
/** Paper for lines that are drawn on the left side: [z, y]. */
const fromSide = ([, y, z], n) => (n[0] > 0.2 ? [z, y] : null);

/** Where the hands and the feet of the rider belong. */
const GRIP = [0.385, 1.030, 0.120];
const BOARD = [0.275, 0.290, 0.370];
const SADDLE = [0, 0.690, -0.255];

function tank() {
  const body = carve(
    0.03, fuse(0.09, egg([0, 0.868, 0.225], [0.142, 0.092, 0.180]), egg([0, 0.852, 0.040], [0.118, 0.078, 0.205])), brick([0, 0.74, 0.1], [0.045, 0.09, 0.5], 0.03),
  );
  return figure(clay(body, { from: [-0.17, 0.74, -0.20], to: [0.17, 0.98, 0.43], cell: 0.0135, half: true }), {
    finish: 'paint', tint: [1, 1, 1], bend: 0.12, off: 0.0025,
    zones: [{ in: stripe(from(fromSide, [[-0.14, 0.842], [0.05, 0.862], [0.22, 0.875], [0.40, 0.872]]), 0.0045), finish: 'chrome' }],
  });
}

/** The saddle: low for the rider, with a step behind, and a pad for somebody who stayed at home. */
function saddle() {
  const body = fuse(
    0.05, egg([0, 0.655, -0.245], [0.165, 0.062, 0.185]), egg([0, 0.705, -0.455], [0.150, 0.066, 0.085]), brick([0, 0.722, -0.620], [0.105, 0.036, 0.150], 0.034),
    brick([0, 0.70, -0.09], [0.070, 0.05, 0.10], 0.04),
  );
  return figure(
    clay(body, { from: [-0.19, 0.57, -0.80], to: [0.19, 0.80, 0.04], cell: 0.0150, half: true }), { finish: 'satin', color: 0x1d1a18, bend: 0.32, off: 0.004 },
  );
}

/** A painted bag beside the rear wheel, with a lid, a latch and a reflector at the back. */
function bag() {
  const body = shared(
    0.045, posed(brick([0, 0, 0], [0.104, 0.158, 0.315], 0.045), [0.300, 0.555, -0.815], [0.03, 0, 0.05]), side([0.300, 0.420, -0.545], [0, -0.62, 0.78]),
    side([0.300, 0.555, -1.115], [0, 0.10, -1]),
  );
  const lid = 0.632;
  const shell = figure(clay(body, { from: [0.17, 0.36, -1.18], to: [0.45, 0.76, -0.44], cell: 0.0165 }), {
    finish: 'paint', tint: [1, 1, 1], bend: 0.12, off: 0.0025, zones: [
      { in: stripe(([, y]) => y - lid, 0.0045), finish: 'dull', color: COLOR.frame },
      { in: stripe(from(fromSide, [[-1.10, 0.600], [-0.46, 0.590]]), 0.0045), finish: 'chrome' },
    ],
  });
  return [
    ...shell, [[put(cushion(0.016, 0.055, 0.040, 4, [1, 1, 1]), 0.408, lid - 0.004, -0.80)], 'chrome'],
    [[put(box(0.080, 0.032, 0.012), 0.298, 0.480, -1.112, 0.10)], 'reflector'],
  ];
}

/** A roll of canvas on the pad behind the rider, held by two straps. */
const roll = () => {
  const [at, r, half] = [[0, 0.858, -0.655], 0.098, 0.225];
  const end = [[0, half + 0.004], [r * 0.80, half], [r * 0.98, half - 0.030], [r, half - 0.09]];
  const drum = turned([...end, ...end.map(([q, x]) => [q, -x]).reverse()], 14, { crease: 0.7 });
  const straps = [0.12, -0.12].map((x) => put(turned([[r - 0.004, x + 0.016], [r + 0.005, x], [r - 0.004, x - 0.016]], 14, { crease: 1 }), ...at));
  return [inColor(0x4a4a34, put(drum, ...at)), inColor(0x1a1612, ...straps)];
};

/** A lens that bulges to the front (way 1) or to the back (-1), and the bowl of chrome that it sits in, `deep` metres. */
const lens = (r, bulge, at, way, segments) => put(
  turned([[r, 0], [r * 0.72, bulge * 0.62], [0, bulge]], segments, { facing: towards(1, 0, 0), crease: 0.8 }).rotateY((-way * Math.PI) / 2), ...at,
);
const bowl = (r, deep, at, way, segments) => put(
  turned([[r * 0.98, -0.006], [r * 1.09, 0.004], [r * 1.12, -0.020], [r * 0.90, -deep * 0.62], [0, -deep]], segments, { crease: 0.7 }).rotateY((-way * Math.PI) / 2),
  ...at,
);

/** A round headlamp with a passing lamp on each side, turn signals on short stalks, and the tail lamp on the fender. */
function lamps() {
  const [head, pass, front, rear] = [[0, 0.905, 0.655], [0.165, 0.800, 0.625], [0.235, 0.880, 0.585], [0.182, 0.655, -1.115]];
  const stalk = (points, r) => tube(points, r, { sides: 5, straight: true });
  const onFender = (g) => g.map((q) => put(q, 0, 0.668, -1.066, 0.20));
  return {
    half: [
      [[lens(0.050, 0.012, pass, 1, 10)], 'headlight'], [[lens(0.040, 0.016, front, 1, 9), lens(0.040, 0.016, rear, -1, 9)], 'indicator'],
      [[
        bowl(0.050, 0.075, pass, 1, 10), stalk([[pass[0], pass[1], pass[2] - 0.03], [0.04, 0.80, 0.55]], 0.012),
        bowl(0.040, 0.068, front, 1, 9), stalk([[front[0], front[1] - 0.01, front[2] - 0.03], [0.09, 0.86, 0.53]], 0.008),
        bowl(0.040, 0.068, rear, -1, 9), stalk([[rear[0], rear[1], rear[2] + 0.03], [0, 0.640, -1.030]], 0.009),
      ], 'chrome'],
    ],
    whole: [
      [[lens(0.082, 0.020, head, 1, 18)], 'headlight'], [[bowl(0.082, 0.150, head, 1, 18)], 'chrome'],
      [onFender([cushion(0.180, 0.104, 0.075, 5, [2, 2, 1])]), 'chrome'], [onFender([put(cushion(0.163, 0.088, 0.050, 5, [3, 2, 1]), 0, 0, -0.032)]), 'taillight'],
      [onFender([box(0.128, 0.046, 0.012, 0, 0.006, -0.054)]), 'brakelight'],
    ],
  };
}

/** The windshield, a bent sheet that is seen from both sides, on two brackets. */
function windshield(far) {
  const [low, high] = [1.000, 1.375];
  const wide = (y) => [0.205, 0.225, 0.232, 0.222, 0.190, 0.120][Math.round(((y - low) / (high - low)) * 5)];
  const rows = (back) => evenly(low, high, 5).map((y) => evenly(-1, 1, far ? 4 : 6).map((t) => {
    const x = t * wide(y);
    return [x, y - (y > 1.3 ? 0.02 * t * t : 0), 0.625 - 0.42 * (y - low) - 1.9 * x * x - back];
  }));
  const clear = (g) => {
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 4).map((_, k) => (k % 4 < 3 ? 1 : 0.30)), 4));
    return g;
  };
  return [[clear(sheet(rows(0), AHEAD, 1)), clear(sheet(rows(0.004), BEHIND, 1))], 'glass'];
}
const brackets = () => [[[
  tube([[0.110, 0.930, 0.500], [0.150, 1.020, 0.548], [0.155, 1.170, 0.500]], 0.008, { sides: 5, steps: 6 }), box(0.170, 0.022, 0.010, 0.085, 1.012, 0.600),
  put(box(0.055, 0.022, 0.010), 0.190, 1.012, 0.570, 0, 0.85),
], 'chrome']];

const TUBE = [
  [0.028, 0.900, 0.430], [0.075, 0.560, 0.360], [0.105, 0.250, 0.260], [0.112, 0.172, 0.120], [0.112, 0.172, -0.230], [0.112, 0.300, -0.430], [0.105, 0.600, -0.500],
];
const GUARD = [[0.045, 0.640, 0.385], [0.200, 0.625, 0.410], [0.300, 0.560, 0.420], [0.322, 0.440, 0.415], [0.250, 0.320, 0.385], [0.090, 0.290, 0.300]];
/** What holds it all together: tubes of the frame, the swing arm, floorboards, the bar that saves engine and legs in a fall. */
const frame = () => [
  inSatin(BLACK, tube(TUBE, 0.017, { sides: 5, steps: 16 }), box(0.036, 0.055, 0.44, 0.108, 0.328, -0.610), box(0.125, 0.22, 0.25, 0.0625, 0.545, -0.345)),
  [[tube(GUARD, 0.0155, { sides: 6, steps: 11 }), turned([[0.028, 0.150], [0.026, 0.160], [0, 0.162]], 8, { facing: towards(1, 0, 0) }).translate(0, 0.325, -0.815)], 'chrome'],
  inSatin(BLACK, box(0.105, 0.020, 0.300, BOARD[0], BOARD[1] - 0.012, BOARD[2] - 0.055), box(0.16, 0.022, 0.03, 0.18, BOARD[1] - 0.03, BOARD[2] - 0.08)),
];

/** So far it leans to the left on its kickstand, radians, as in the game (PARKED in src/traffic/move.ts): the foot has to stand on the road then. */
const PARKED = 0.17;
const kickstand = (far) => {
  const [x, z, high] = [0.300, -0.060, 0.012];
  const road = x * Math.tan(PARKED); // the road below the foot, for whoever leans along
  return [inSatin(BLACK, tube([[0.112, 0.205, 0.045], [x, road + high, z]], 0.012, { sides: far ? 3 : 5, steps: 1, straight: true }), put(box(0.075, high * 2, 0.060), x, road + high, z, 0, 0, PARKED))];
};

/** Pipes that cross the middle at an angle end exactly there. */
function onMiddle(list) {
  for (const [shape] of list) {
    for (const { attributes: { position: { array: at } } } of shapes(shape)) for (let k = 0; k < at.length; k += 3) at[k] = Math.max(0, at[k]);
  }
  return list;
}

/** For the rider in the plainer levels: how far his surface may move, metres. */
const PLAIN = [0.013, 0.036];

export const motorcycle = (size) => {
  const [front, back] = size.axles;
  const { radius } = size.wheel;
  const lights = lamps();
  const people = rider({ seat: SADDLE, hands: [GRIP, [-GRIP[0], GRIP[1], GRIP[2]]], feet: [BOARD, [-BOARD[0], BOARD[1], BOARD[2]]], turn: 0.07 });
  const plainer = simpler(
    people.map(([g, finish]) => [g, finish === 'satin' ? 'dull' : finish]), { off: PLAIN[0], crease: 0.8, colored: (f) => f === 'dull', soft: (f) => f === 'dull' },
  );
  const fenders = [
    fender([radius, front], { r: radius + 0.030, wide: 0.094, from: 0.28, to: 2.55, segments: 16 }),
    fender([0.345, back + 0.015], { r: 0.400, wide: 0.112, from: 1.25, to: 3.28, deep: 0.10, segments: 16 }),
  ];
  const dark = fenders.map(({ inner }) => inner); // from far away the two sheets of a fender would run through one another
  return {
    half: onMiddle([
      ...tank(), ...saddle(), ...bag(), ...lights.half, ...frame(), ...brackets(), ...engine([0.415, 0.050]),
      ...fenders.map(({ outer }) => outer),
      ...forkLeg([radius, front], [0.950, 0.455], 0.106),
      ...handlebar(
        [[0, 1.040, 0.430], [0.090, 1.062, 0.425], [0.200, 1.080, 0.360], [0.300, 1.062, 0.245], [0.360, 1.040, 0.160], [0.450, 1.008, 0.032]],
        [0.405, 1.190, 0.250],
      ),
      [[tube([[0.045, 0.94, 0.450], [0.045, 1.045, 0.428]], 0.018, { sides: 6, straight: true })], 'chrome'],
      ...exhaust([[0.050, 0.600, 0.235], [0.120, 0.590, 0.325], [0.190, 0.440, 0.330], [0.218, 0.300, 0.170], [0.222, 0.270, -0.140]], [0.262, 0.272, -1.080]),
    ]),
    whole: [
      ...roll(), ...lights.whole, ...airCleaner([0.120, 0.640, 0.055]),
      ...plate(0.515, -1.213, -1, { size: [0.178, 0.102], lean: 0.10 }),
      [[turned([[0.052, -0.02], [0.054, 0.012], [0.046, 0.018]], 14, { crease: 0.6 }).rotateZ(Math.PI / 2).rotateX(-0.22).translate(0, 0.945, 0.13)], 'chrome'],
      [[new THREE.CircleGeometry(0.046, 14).rotateX(-Math.PI / 2 - 0.22).translate(0, 0.962, 0.127)], 'gloss'],
    ],
    only: [
      { half: dark, whole: [windshield(false)], people, kickstand: kickstand(false) }, { half: dark, whole: [windshield(true)], people: plainer, kickstand: kickstand(true) },
      { whole: simpler(plainer, { off: PLAIN[1], crease: 0.9, colored: (f) => f === 'dull', soft: () => true }) },
    ],
    wheels: { own: (_, level) => cycleWheel(size.wheel, {}, level) }, off: [0.014, 0.045],
  };
};
