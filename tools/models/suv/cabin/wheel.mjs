// The steering wheel, and what stands still behind it: the column and its two stalks. All of it is drawn upright, with the axis along z and the driver looking along +z; the game leans the wheel by
// WHEEL.tilt and turns it, and column() leans the rest in the same way.
import { put } from '../../lib.mjs';
import { evenly, lerp, ease } from '../../shared/curves.mjs';
import { contour, facing, gap, loft, oblong, outline, oval, placed, plump, slab, stroke, words } from '../../shared/forms.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { keyhole } from '../badges.mjs';
import { made, surfaces, WHEEL } from './plan.mjs';

const R = WHEEL.radius;
/** Half the thickness of the rim: from its middle towards the hub, and along the axis. */
const RIM = [0.0172, 0.0182];
/** The hub lies this much deeper than the rim, metres. */
const SUNK = 0.022;

/** The rim swells where the hands lie, at a quarter to three. Angles run from the right-hand spoke towards the top. */
const swell = (a) => 1 + 0.11 * Math.exp(-(((Math.abs(Math.atan2(Math.sin(a), Math.cos(a)) - Math.PI / 2) - 1.10) / 0.30) ** 2));

function rim() {
  const COUNT = 64;
  const angles = Array.from({ length: COUNT }, (_, k) => (k / COUNT) * 2 * Math.PI);
  const shape = loft(angles.map((a) => oval(RIM[0] * swell(a), RIM[1] * swell(a), 12)), (k, u, v) => [(R + u) * Math.cos(angles[k]), (R + u) * Math.sin(angles[k]), v], { loop: true, ring: true });
  // the leather is sewn together on the inner side, where the driver just sees it
  const lies = -2.42; // direction from the middle of the rim: towards the hub and towards the driver, radians
  const spots = [...angles, 0].map((a) => {
    const [u, v] = [RIM[0] * swell(a) * Math.cos(lies), RIM[1] * swell(a) * Math.sin(lies)];
    const [nu, nv] = [Math.cos(lies) / RIM[0], Math.sin(lies) / RIM[1]];
    return { p: [(R + u) * Math.cos(a), (R + u) * Math.sin(a), v], n: [nu * Math.cos(a), nu * Math.sin(a), nv] };
  });
  return [...made('leather', 'rim', shape), surfaces.seam('wheel', ribbon(spots.map(({ p }) => p), spots.map(({ n }) => n), surfaces.width('wheel') * 0.9, { closed: true, off: 0.0006 }))];
}

/** The pad over the airbag with the sign of the maker, on paper: a block with its corners cut off. */
function pad() {
  const shape = outline([[-0.050, -0.060, 0.020], [0.050, -0.060, 0.020], [0.073, -0.030, 0.020], [0.073, 0.028, 0.020], [0.052, 0.050, 0.020], [-0.052, 0.050, 0.020], [-0.073, 0.028, 0.020],
    [-0.073, -0.030, 0.020]], 3);
  return [
    ...made('soft', 'rim', plump(shape, [[1, 0.006], [1.004, 0.018], [0.985, 0.028], [0.93, 0.0345], [0.82, 0.0375], [0.5, 0.0395], [0.2, 0.0400]])),
    ...made('chrome', 'chrome', put(keyhole(0.048), 0, 0.002, 0.0404)), ...made('paper', 'pressed', words('AIRBAG', 0.0042).translate(0, -0.0455, 0.0372)),
  ];
}

/** A button on paper with signs printed on it. */
export function button(shape, [u, v], signs = [], { high = 0.0028, hex = 'switch' } = {}) {
  return [...made('smooth', hex, slab(shape, { high, round: 0.0009, steps: 1 })), ...made('paper', 'print', signs.map((g) => g.translate(0, 0, high + 0.0002)))].map((g) => g.translate(u, v, 0));
}
/** An arrowhead `size` to each side; it points up, or `turn` radians to the left of that. */
export const arrow = (size, turn) => put(stroke([[-size, -size * 0.45], [0, size * 0.55], [size, -size * 0.45]], 0.0009), 0, 0, 0, 0, 0, turn);
const key = (wide, high) => oblong(wide, high, Math.min(wide, high) * 0.28, 2);

/** The spoke on the right, on paper: a flat arm with a dark field full of buttons. `side` -1 draws the one on the left. */
function arm(side) {
  const at = (points) => outline(points.map(([u, v, r]) => [u * side, v, r]), 2);
  const shape = at([[0.058, -0.036, 0.003], [0.110, -0.030, 0.03], [R - 0.004, -0.0195, 0.003], [R - 0.004, 0.0215, 0.003], [0.110, 0.029, 0.03], [0.058, 0.036, 0.003]]);
  const field = at([[0.0770, -0.0245, 0.006], [0.118, -0.0205, 0.006], [0.1405, -0.0130, 0.006], [0.1405, 0.0165, 0.006], [0.118, 0.0220, 0.006], [0.0770, 0.0255, 0.006]]);
  const left = [
    [key(0.0165, 0.0165), [0.1015, 0.001], []], [key(0.0085, 0.014), [0.0845, 0.001], [arrow(0.0021, -Math.PI / 2)]], [key(0.0085, 0.014), [0.1185, 0.001], [arrow(0.0021, Math.PI / 2)]],
    [key(0.014, 0.0075), [0.1015, 0.0145], [arrow(0.0021, 0)]], [key(0.014, 0.0075), [0.1015, -0.0125], [arrow(0.0021, Math.PI)]],
    [key(0.0085, 0.020), [0.1325, 0.002], [words('+', 0.0032).translate(0, 0.0055, 0), words('-', 0.0032).translate(0, -0.0055, 0)]],
  ];
  const right = [
    [key(0.0165, 0.0110), [0.0890, 0.0095], [words('RES', 0.0029)]], [key(0.0165, 0.0110), [0.0890, -0.0070], [words('SET', 0.0029)]], [key(0.0165, 0.0110), [0.1095, 0.0095], [arrow(0.0023, 0)]],
    [key(0.0165, 0.0110), [0.1095, -0.0070], [arrow(0.0023, Math.PI)]],
    [key(0.0110, 0.0240), [0.1285, 0.0015], [words('MODE', 0.0025)]],
  ];
  return [
    ...made('satin', 'arms', slab(shape, { high: 0.014, round: 0.003 })), ...made('lacquer', 'gloss', slab(field, { high: 0.0022, round: 0.0009, steps: 1 }).map((g) => g.translate(0, 0, 0.0138))),
    ...(side < 0 ? left : right).flatMap(([look, [u, v], signs]) => button(look, [u * side, v], signs).map((g) => g.translate(0, 0, 0.0158))),
  ];
}

/** The broad spoke down to the rim, on paper, with two openings that make it lighter. */
const lower = () => made('satin', 'arms', slab(
  outline([[-0.036, -0.052, 0.004], [0.036, -0.052, 0.004], [0.027, -R + 0.003, 0.004], [-0.027, -R + 0.003, 0.004]], 2),
  { high: 0.013, round: 0.003, deep: 0.006,
    holes: [1, -1].map((s) => outline([[s * 0.0065, -0.078, 0.004], [s * 0.0225, -0.078, 0.004], [s * 0.0170, -R + 0.030, 0.004], [s * 0.0065, -R + 0.030, 0.004]], 2)) },
));

/** Paddles for changing gears by hand, behind the wheel: they turn with it. */
const paddles = () => [1, -1].flatMap((s) => [
  ...made('hard', 'plastic',
    slab(outline([[s * 0.090, -0.022, 0.006], [s * 0.114, -0.018, 0.009], [s * 0.126, 0.045, 0.010], [s * 0.101, 0.049, 0.009]], 3), { high: 0.005, round: 0.0018 }).map((g) => g.translate(0, 0, -0.032))),
  ...made('paper', 'print', words(s > 0 ? '+' : '-', 0.0085).translate(s * 0.1140, 0.0365, -0.0268)),
]);

/** The housing behind the pad, which one sees when the wheel is turned. */
const back = () => made('hard', 'plastic', plump(oblong(0.150, 0.116, 0.040, 4), [[1.0, 0.008], [1.03, -0.004], [0.97, -0.022], [0.84, -0.034]]).slice(0, 1));

export const steeringWheel = () => [...rim(), ...facing([...arm(1), ...arm(-1), ...lower(), ...paddles(), ...pad(), ...back()], [0, 0, SUNK])];

/** A stalk that reaches out sideways from the column: round at first, then a flat paddle with a ring that turns. */
function stalk(side) {
  const stations = [[0.040, 0.0078, 0.0078], [0.088, 0.0073, 0.0080], [0.117, 0.0080, 0.0130], [0.145, 0.0080, 0.0142], [0.166, 0.0068, 0.0128], [0.172, 0.0040, 0.0085], [0.1730, 0.0008, 0.002]];
  const way = (x) => [side * x, 0.014 + 0.10 * (x - 0.04), 0.088 - 0.16 * (x - 0.04)]; // up a little, and towards the driver
  const tube = (list) => loft(list.map(([, a, b]) => oval(a, b, 12)), (k, u, v) => {
    const [x, y, z] = way(list[k][0]);
    return [x, y + v, z + u];
  }, { ring: true });
  const [mx, my, mz] = way(0.146);
  const sign = side > 0 // a lamp with its beam; a wiper on a windscreen
    ? [stroke([[-0.0045, -0.0024], [-0.0045, 0.0024], [-0.0015, 0.0017], [-0.0005, 0], [-0.0015, -0.0017]], 0.0008, { closed: true }),
      ...[-0.0018, 0, 0.0018].map((v) => stroke([[0.0010, v], [0.0044, v]], 0.0007))]
    : [stroke([[-0.0048, 0.0008], [-0.0026, 0.0026], [0, 0.0032], [0.0026, 0.0026], [0.0048, 0.0008], [0.0030, -0.0028], [-0.0030, -0.0028]], 0.0007, { closed: true }),
      stroke([[-0.0004, -0.0026], [0.0022, 0.0016]], 0.0008)];
  return [...made('hard', 'switch', tube(stations)), ...made('smooth', 'metal', tube([[0.0985, 0.0084, 0.0102], [0.1025, 0.0088, 0.0111]])), ...made('paper', 'print', facing(sign, [mx, my, mz - 0.0083]))];
}

/** Cover of the steering column, from the wheel into the dashboard: an upper and a lower half with a joint between them. */
function shroud() {
  const [near, far] = [0.064, 0.285];
  const size = (t) => ({ wide: lerp(0.052, 0.064, ease(0, 0.7, t)), up: lerp(0.036, 0.040, ease(0, 0.8, t)), down: lerp(0.042, 0.058, ease(0, 0.9, t)), z: lerp(near, far, t) });
  const stations = evenly(0, 1, 5).map(size);
  const half = (way) => loft(stations.map(({ wide, up, down }) => {
    const h = way > 0 ? up : down;
    return contour([[-wide, 0], [-wide, way * h, 0.022], [wide, way * h, 0.022], [wide, 0]], { steps: 5, flip: way < 0 });
  }), (k, u, v) => [u, v - 0.004, stations[k].z]);
  const joint = [1, -1].map((s) => gap(stations.map(({ wide, z }) => [s * wide, -0.004, z]), [s, 0, 0], 0x393939, { wide: 0.0018 }));
  const { wide, up, down } = stations[0];
  const front = slab(outline([[-wide, -down - 0.004, 0.022], [wide, -down - 0.004, 0.022], [wide, up - 0.004, 0.022], [-wide, up - 0.004, 0.022]], 5),
    { high: 0.001, round: 0.0009, steps: 1 }).map((g) => g.rotateY(Math.PI).translate(0, 0, near + 0.0005));
  return [...made('hard', 'plastic', half(1), half(-1), front), ...made('hard', null, joint)];
}

/** Everything behind the wheel that does not turn with it. */
export const column = () => placed([...shroud(), ...stalk(1), ...stalk(-1)], WHEEL.at, [WHEEL.tilt, 0, 0]);
