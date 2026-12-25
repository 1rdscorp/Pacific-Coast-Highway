// The steering wheel, and what stands still behind it: the column and its two stalks. All of it is drawn upright, with the axis along z and the driver looking
// along +z; the game leans the wheel by WHEEL.tilt and turns it, and column() leans the rest in the same way.
import { put } from '../../lib.mjs';
import { badge } from '../badges.mjs';
import { ease, evenly, lerp } from '../../shared/curves.mjs';
import { contour, facing, gap, loft, oblong, outline, oval, placed, plump, slab, stroke, words } from '../../shared/forms.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { HEX, surfaces, WHEEL } from './plan.mjs';

const R = WHEEL.radius;
/** Half the thickness of the rim: from its middle towards the hub, and along the axis. */
const RIM = [0.0158, 0.0172];
/** The hub lies this much deeper than the rim, metres. */
const SUNK = 0.020;

/** The rim swells where the thumbs lie, a little above the spokes. Angles run from the right-hand spoke towards the top. */
const swell = (a) => 1 + 0.10 * Math.exp(-(((Math.abs(Math.atan2(Math.sin(a), Math.cos(a)) - Math.PI / 2) - 1.05) / 0.28) ** 2));

function rim() {
  const COUNT = 76;
  const angles = Array.from({ length: COUNT }, (_, k) => (k / COUNT) * 2 * Math.PI);
  const shape = loft(
    angles.map((a) => oval(RIM[0] * swell(a), RIM[1] * swell(a), 14)), (k, u, v) => [(R + u) * Math.cos(angles[k]), (R + u) * Math.sin(angles[k]), v],
    { loop: true, ring: true },
  );
  // the leather is sewn together on the inner side, where the driver just sees it
  const lies = -2.42; // direction from the middle of the rim: towards the hub and towards the driver, radians
  const spots = [...angles, 0].map((a) => {
    const [u, v] = [RIM[0] * swell(a) * Math.cos(lies), RIM[1] * swell(a) * Math.sin(lies)];
    const [nu, nv] = [Math.cos(lies) / RIM[0], Math.sin(lies) / RIM[1]];
    return { p: [(R + u) * Math.cos(a), (R + u) * Math.sin(a), v], n: [nu * Math.cos(a), nu * Math.sin(a), nv] };
  });
  return [
    ...surfaces.of('leather', HEX.rim, shape),
    surfaces.seam('wheel', ribbon(spots.map(({ p }) => p), spots.map(({ n }) => n), surfaces.width('wheel') * 0.9, { closed: true, off: 0.0006 })),
  ];
}

/** The pad over the airbag with the badge, on paper. */
function pad() {
  const shape = outline(
    [
      [-0.055, -0.056, 0.026], [0.055, -0.056, 0.026], [0.075, 0.012, 0.05], [0.065, 0.047, 0.026], [0, 0.054, 0.3], [-0.065, 0.047, 0.026],
      [-0.075, 0.012, 0.05],
    ],
    4,
  );
  return [
    ...surfaces.of('soft', HEX.rim, plump(shape, [[1, 0.006], [1.004, 0.016], [0.985, 0.025], [0.93, 0.0315], [0.80, 0.0360], [0.5, 0.0390], [0.2, 0.0400]])),
    ...surfaces.of('chrome', HEX.chrome, badge(0.048, 0.0022).map((g) => put(g, 0, 0.002, 0.0402))),
    ...surfaces.of('paper', HEX.pressed, words('AIRBAG', 0.0042).translate(0, -0.0412, 0.0375)),
  ];
}

/** A button on paper with signs printed on it. */
export function button(shape, [u, v], signs = [], { high = 0.0028, hex = HEX.switch } = {}) {
  return [
    ...surfaces.of('smooth', hex, slab(shape, { high, round: 0.0009, steps: 1 })),
    ...surfaces.of('paper', HEX.print, signs.map((g) => g.translate(0, 0, high + 0.0002))),
  ].map((g) => g.translate(u, v, 0));
}
/** An arrowhead `size` to each side; it points up, or `turn` radians to the left of that. */
export const arrow = (size, turn) => put(stroke([[-size, -size * 0.45], [0, size * 0.55], [size, -size * 0.45]], 0.0009), 0, 0, 0, 0, 0, turn);
const key = (wide, high) => oblong(wide, high, Math.min(wide, high) * 0.32, 2);

/** The spoke on the right, on paper: a flat arm with a dark field full of buttons. `side` -1 draws the one on the left. */
function arm(side) {
  const shape = outline(
    [
      [0.058, -0.030, 0.003], [0.105, -0.024, 0.03], [R - 0.004, -0.0165, 0.003], [R - 0.004, 0.0205, 0.003], [0.105, 0.026, 0.03], [0.058, 0.034, 0.003],
    ].map(([u, v, r]) => [u * side, v, r]),
    2,
  );
  const field = outline(
    [[0.0745, -0.0205], [0.108, -0.0180], [0.1335, -0.0125], [0.1335, 0.0160], [0.108, 0.0205], [0.0745, 0.0225]].map(([u, v]) => [u * side, v, 0.0085]), 2,
  );
  const left = [
    [oblong(0.0165, 0.0165, 0.008, 4), [0.097, 0.001], []], [key(0.0085, 0.013), [0.0805, 0.001], [arrow(0.0021, -Math.PI / 2)]],
    [key(0.0085, 0.013), [0.1135, 0.001], [arrow(0.0021, Math.PI / 2)]],
    [key(0.013, 0.0075), [0.097, 0.0140], [arrow(0.0021, 0)]], [key(0.013, 0.0075), [0.097, -0.0120], [arrow(0.0021, Math.PI)]],
    [key(0.0085, 0.019), [0.1270, 0.002], [words('+', 0.0032).translate(0, 0.0055, 0), words('-', 0.0032).translate(0, -0.0055, 0)]],
  ];
  const right = [
    [key(0.0155, 0.0105), [0.085, 0.0090], [words('RES', 0.0029)]], [key(0.0155, 0.0105), [0.085, -0.0070], [words('SET', 0.0029)]],
    [key(0.0155, 0.0105), [0.1045, 0.0090], [arrow(0.0023, 0)]], [key(0.0155, 0.0105), [0.1045, -0.0070], [arrow(0.0023, Math.PI)]],
    [key(0.0110, 0.0235), [0.1225, 0.0015], [words('MODE', 0.0025)]],
  ];
  return [
    ...surfaces.of('satin', HEX.arms, slab(shape, { high: 0.013, round: 0.003 })), ...surfaces.of(
      'lacquer', HEX.gloss, slab(field, { high: 0.0022, round: 0.0009, steps: 1 }).map((g) => g.translate(0, 0, 0.0128)),
    ),
    ...(side < 0 ? left : right).flatMap(([look, [u, v], signs]) => button(look, [u * side, v], signs).map((g) => g.translate(0, 0, 0.0148))),
  ];
}

/** Two slim bars from the pad down to the rim, on paper. */
const lower = () => [1, -1].flatMap((s) => surfaces.of('satin', HEX.arms, slab(
  outline(
    [[s * 0.0155, -0.048, 0.004], [s * 0.0300, -0.048, 0.004], [s * 0.0275, -R + 0.003, 0.004], [s * 0.0140, -R + 0.003, 0.004]], 2,
  ), { high: 0.012, round: 0.003 },
)));

/** Paddles for changing gears by hand, behind the wheel: they turn with it. */
const paddles = () => [1, -1].flatMap((s) => [
  ...surfaces.of(
    'hard', HEX.plastic,
    slab(
      outline([[s * 0.086, -0.020, 0.006], [s * 0.110, -0.016, 0.009], [s * 0.121, 0.043, 0.010], [s * 0.097, 0.047, 0.009]], 3),
      { high: 0.005, round: 0.0018 },
    ).map((g) => g.translate(0, 0, -0.030)),
  ),
  ...surfaces.of('paper', HEX.print, words(s > 0 ? '+' : '-', 0.0085).translate(s * 0.1095, 0.0345, -0.0248)),
]);

/** The housing behind the pad, which one sees when the wheel is turned. */
const back = () => surfaces.of(
  'hard', HEX.plastic, plump(oblong(0.150, 0.112, 0.045, 4), [[1.0, 0.008], [1.03, -0.004], [0.97, -0.022], [0.84, -0.034]]).slice(0, 1),
);

export const steeringWheel = () => [...rim(), ...facing([...arm(1), ...arm(-1), ...lower(), ...paddles(), ...pad(), ...back()], [0, 0, SUNK])];

/** A stalk that reaches out sideways from the column: round at first, then a flat paddle with a ring that turns. */
function stalk(side) {
  const stations = [
    [0.040, 0.0075, 0.0075], [0.084, 0.0070, 0.0078], [0.112, 0.0076, 0.0125], [0.138, 0.0076, 0.0138], [0.158, 0.0066, 0.0125], [0.164, 0.0040, 0.0085],
    [0.1650, 0.0008, 0.002],
  ];
  const way = (x) => [side * x, 0.014 + 0.10 * (x - 0.04), 0.086 - 0.16 * (x - 0.04)]; // up a little, and towards the driver
  const tube = (list) => loft(list.map(([, a, b]) => oval(a, b, 12)), (k, u, v) => {
    const [x, y, z] = way(list[k][0]);
    return [x, y + v, z + u];
  }, { ring: true });
  const [mx, my, mz] = way(0.140);
  const sign = side > 0 // a lamp with its beam; a wiper on a windscreen
    ? [
      stroke([[-0.0045, -0.0024], [-0.0045, 0.0024], [-0.0015, 0.0017], [-0.0005, 0], [-0.0015, -0.0017]], 0.0008, { closed: true }),
      ...[-0.0018, 0, 0.0018].map((v) => stroke([[0.0010, v], [0.0044, v]], 0.0007)),
    ]
    : [
      stroke(
        [[-0.0048, 0.0008], [-0.0026, 0.0026], [0, 0.0032], [0.0026, 0.0026], [0.0048, 0.0008], [0.0030, -0.0028], [-0.0030, -0.0028]], 0.0007,
        { closed: true },
      ),
      stroke([[-0.0004, -0.0026], [0.0022, 0.0016]], 0.0008),
    ];
  return [
    ...surfaces.of('hard', HEX.switch, tube(stations)), ...surfaces.of('smooth', HEX.metal, tube([[0.0935, 0.0080, 0.0098], [0.0975, 0.0083, 0.0106]])),
    ...surfaces.of('paper', HEX.print, facing(sign, [mx, my, mz - 0.0079])),
  ];
}

/** Cover of the steering column, from the wheel into the dashboard: an upper and a lower half with a joint between them. */
function shroud() {
  const [near, far] = [0.062, 0.27];
  const size = (t) => ({
    wide: lerp(0.050, 0.062, ease(0, 0.7, t)), up: lerp(0.034, 0.040, ease(0, 0.8, t)), down: lerp(0.040, 0.056, ease(0, 0.9, t)), z: lerp(near, far, t),
  });
  const stations = evenly(0, 1, 5).map(size);
  const half = (way) => loft(stations.map(({ wide, up, down }) => {
    const h = way > 0 ? up : down;
    return contour([[-wide, 0], [-wide, way * h, 0.026], [wide, way * h, 0.026], [wide, 0]], { steps: 7, flip: way < 0 });
  }), (k, u, v) => [u, v - 0.004, stations[k].z]);
  const joint = [1, -1].map((s) => gap(stations.map(({ wide, z }) => [s * wide, -0.004, z]), [s, 0, 0], HEX.plastic, { wide: 0.0018 }));
  const { wide, up, down } = stations[0];
  const front = slab(
    outline([[-wide, -down - 0.004, 0.026], [wide, -down - 0.004, 0.026], [wide, up - 0.004, 0.026], [-wide, up - 0.004, 0.026]], 7),
    { high: 0.001, round: 0.0009, steps: 1 },
  ).map((g) => g.rotateY(Math.PI).translate(0, 0, near + 0.0005));
  return [...surfaces.of('hard', HEX.plastic, half(1), half(-1), front), ...surfaces.of('hard', null, joint)];
}

/** Everything behind the wheel that does not turn with it. */
export const column = () => placed([...shroud(), ...stalk(1), ...stalk(-1)], WHEEL.at, [WHEEL.tilt, 0, 0]);
