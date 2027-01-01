// The steering wheel, and what stands still behind it: the column with its two stalks. All of it is drawn upright, with the axis along z and the driver looking along +z: the game
// leans the wheel and turns it, and column() leans the rest in the same way.
import { THREE } from '../../lib.mjs';
import { ease, evenly, lerp } from '../../shared/curves.mjs';
import { circle, facing, loft, oblong, outline, oval, pipe, placed, plump, slab, words } from '../../shared/forms.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { made, surfaces, WHEEL } from './plan.mjs';

const R = WHEEL.radius;
/** Half the thickness of the rim: from its middle towards the hub, and along the axis. The hub lies so much deeper than the rim. */
const [THICK, SUNK] = [[0.0155, 0.0170], 0.018];

function rim() {
  const angles = circle(1, 64).map((_, k) => (k / 64) * 2 * Math.PI);
  const shape = loft(angles.map(() => oval(...THICK, 12)), (k, u, v) => [(R + u) * Math.cos(angles[k]), (R + u) * Math.sin(angles[k]), v], { loop: true, ring: true });
  const lies = -2.42; // where it is sewn together: on the inner side, towards the driver, radians
  const spots = [...angles, 0].map((a) => {
    const [u, v] = [THICK[0] * Math.cos(lies), THICK[1] * Math.sin(lies)];
    return { p: [(R + u) * Math.cos(a), (R + u) * Math.sin(a), v], n: [Math.cos(lies) * Math.cos(a), Math.cos(lies) * Math.sin(a), Math.sin(lies)] };
  });
  return [...made('leather', 'rim', shape), surfaces.seam('wheel', ribbon(spots.map(({ p }) => p), spots.map(({ n }) => n), surfaces.width('wheel') * 0.9, { closed: true, off: 0.0006 }))];
}

/** The sign of the maker: a hill, and below it its image in a lake. `size` metres wide, flat, facing +z. */
export const sign = (size) => [[[-0.5, 0.054], [0.5, 0.054], [0.13, 0.435]],
  [[0.5, -0.054], [-0.5, -0.054], [0.13, -0.261]]].map((points) => new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x * size, y * size)))));

/** On paper: the pad in the middle, two arms to the sides with buttons, and one down. */
function middle() {
  const pad = outline([[-0.058, -0.046, 0.022], [0.058, -0.046, 0.022], [0.066, 0.044, 0.022], [-0.066, 0.044, 0.022]], 4);
  const arm = (s) => slab(outline([[0.050, -0.026, 0.004], [0.110, -0.020, 0.03], [R - 0.004, -0.018, 0.003], [R - 0.004, 0.018, 0.003], [0.110, 0.020, 0.03],
    [0.050, 0.030, 0.004]].map(([u, v, r]) => [u * s, v, r]), 2), { high: 0.014, round: 0.004 });
  // two slim bars, between which one still sees the display when the wheel is upside down
  const down = [1, -1].map((s) => slab(outline([[s * 0.026, -0.040, 0.004], [s * 0.040, -0.040, 0.004], [s * 0.034, -R + 0.004, 0.004], [s * 0.020, -R + 0.004, 0.004]], 2),
    { high: 0.012, round: 0.003 }));
  const keys = (s) => [[0.090, 0.008], [0.090, -0.010], [0.116, 0.007],
    [0.116, -0.009]].map(([u, v]) => slab(oblong(0.020, 0.0125, 0.0035, 2), { high: 0.0025, round: 0.0008, steps: 1 }).map((g) => g.translate(s * u, v, 0.0140)));
  const signs = (s) => [[0.090, 0.008, '+'], [0.090, -0.010, '-'], [0.116, 0.007, s > 0 ? 'SET' : 'MODE'],
    [0.116, -0.009, s > 0 ? 'OFF' : 'VOL']].map(([u, v, word]) => words(word, word.length > 1 ? 0.0032 : 0.0050).translate(s * u, v, 0.0167));
  return [
    ...made('satin', 'metal', arm(1), arm(-1), down), ...made('smooth', 'switch', keys(1), keys(-1)), ...made('paper', 'print', signs(1), signs(-1)),
    ...made('soft', 'rim', plump(pad, [[1, 0.004], [1.004, 0.016], [0.985, 0.025], [0.93, 0.0310], [0.80, 0.0350], [0.5, 0.0375], [0.2, 0.0380]])),
      ...made('chrome', 'chrome', sign(0.050).map((g) => g.translate(0, -0.004, 0.0384))),
    ...made('hard', 'plastic', plump(oblong(0.130, 0.104, 0.040, 3), [[1.0, 0.006], [1.02, -0.006], [0.92, -0.026]]).slice(0, 1)),
  ];
}
export const steeringWheel = () => [...rim(), ...facing(middle(), [0, 0, SUNK])];

/** A stalk that reaches out sideways from the column, and ends in a flat paddle. */
function stalk(s) {
  const stations = [[0.036, 0.0058, 0.0058], [0.088, 0.0050, 0.0058], [0.112, 0.0054, 0.0092], [0.140, 0.0050, 0.0090], [0.146, 0.0030, 0.0055], [0.147, 0.0006, 0.0012]];
  const way = (x) => [s * x, 0.012 + 0.10 * (x - 0.04), 0.080 - 0.14 * (x - 0.04)];
  return loft(stations.map(([, a, b]) => oval(a, b, 10)), (k, u, v) => way(stations[k][0]).map((c, i) => c + [0, v, u][i]), { ring: true });
}
export const column = () => {
  const stations = evenly(0, 1, 3).map((t) => ({ half: lerp(0.046, 0.056, ease(0, 0.8, t)), up: lerp(0.032, 0.040, t), down: lerp(0.038, 0.050, t), z: lerp(0.055, 0.30, t) }));
  const shroud = loft(stations.map(({ half, up, down }) => outline([[-half, -down, 0.022], [half, -down, 0.022], [half, up, 0.022], [-half, up, 0.022]], 4)), (k, u, v) => [u, v, stations[k].z],
    { ring: true });
  const shaft = pipe([[0, -0.01, 0.28], [0, -0.01, 0.46]], 0.022, { sides: 10, steps: 1 });
  return placed([...made('hard', 'plastic', shroud, stalk(1), stalk(-1)), ...made('satin', 'metal', shaft)], WHEEL.at, [WHEEL.tilt, 0, 0]);
};
