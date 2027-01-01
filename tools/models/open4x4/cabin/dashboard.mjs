// The dashboard of the open 4x4: a padded top, below it a pale band from side to side with the vents in it and a handle for the passenger, and a dark lower half with the glove box.
import { ease, evenly } from '../../shared/curves.mjs';
import { block, contour, lid, loft, moulding, oblong, pipe, placed, shifted, slab } from '../../shared/forms.mjs';
import { sheet, towards } from '../../shared/solids.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { BAND, DASH_END, made, on, surfaces, topOf } from './plan.mjs';

const xs = [...evenly(-DASH_END, -0.45, 6), ...evenly(-0.45, 0.45, 8).slice(1), ...evenly(0.45, DASH_END, 6).slice(1)];
/** How far the near edge is from the windshield: it draws back a little towards the doors. */
const edgeOf = (x) => 0.418 + 0.020 * ease(0.42, DASH_END, Math.abs(x));

/** From the foot of the windshield over the top and round its near edge to the band. */
function top() {
  const rows = xs.map((x) => {
    const [y, z] = [topOf(x), edgeOf(x)];
    return contour([[0.652, y - 0.026], [0.610, y - 0.004, 0.05], [z + 0.045, y, 0.3], [z, y - 0.002, 0.016], [z - 0.002, BAND.high - 0.004, 0.012], [BAND.z + 0.006, BAND.high - 0.006]],
      { steps: 3, flip: true });
  });
  const line = xs.slice(1, -1).map((x) => [x, topOf(x) + 0.0012, edgeOf(x) + 0.040]);
  return [...made('soft', 'dash', loft(rows, (k, z, y) => [xs[k], y, z])), surfaces.seam('dash', ribbon(line, line.map(() => [0, 1, 0]), surfaces.width('dash')))];
}

/** Openings in the band, [middle, half the width]. */
export const VENTS = [[0.590, 0.062], [0.120, 0.062], [-0.120, 0.062], [-0.590, 0.062]];
const TALL = BAND.high - BAND.low;
/** The band, painted like the hoop: a strip with the vents cut into it. */
function band() {
  const face = on([0, (BAND.high + BAND.low) / 2, BAND.z], { lean: -0.06 });
  const half = DASH_END - 0.002;
  const outline = [[-half, -TALL / 2], [half, -TALL / 2], [half, TALL / 2], [-half, TALL / 2]].map(([u, v]) => ({ p: [u, v, 0] }));
  const holes = VENTS.map(([x, w]) => shifted(oblong(2 * w, 0.050, 0.012, 3), [-x, 0.002]));
  const well = (hole) => [moulding(hole, contour([[0, 0], [-0.003, -0.045]], { flip: true })), lid(hole.map(({ q, n }) => ({ p: [q[0] - n[0] * 0.003, q[1] - n[1] * 0.003, -0.045] })), [0, 0, 1])];
  const ring = (hole) => moulding(hole, contour([[-0.0015, -0.006], [-0.0012, 0.002, 0.0008], [0.0026, 0.002, 0.0008], [0.0034, 0]], { steps: 1 }));
  const blades = ([x, w]) => [-0.0155, 0, 0.0155].flatMap((v) => block(2 * w - 0.003, 0.0036, 0.022, 0.0014,
    { without: ['-z', '+x', '-x'] }).map((g) => g.rotateX(0.22).translate(-x, 0.002 + v, -0.014)));
  return [
    ...made('lacquer', 'band', face(lid(outline, [0, 0, 1], holes.map((hole) => hole.map(({ q }) => ({ p: [...q, 0] })))))),
    ...made('hard', 'shade', face(holes.map(well))), ...made('satin', 'metal', face(holes.map(ring))), ...made('smooth', 'plastic', face(VENTS.map(blades))),
  ];
}

/** Below the band: a padded edge for the knees, and the underside. */
function lower() {
  const rows = xs.map((x) => contour([[BAND.z + 0.010, BAND.low + 0.004], [0.436, BAND.low - 0.002, 0.010], [0.430, 1.030, 0.03], [0.446, 0.950, 0.05], [0.520, 0.905, 0.03], [0.715, 0.925]],
    { steps: 3, flip: true }));
  return [...made('soft', 'lower', loft(rows, (k, z, y) => [xs[k], y, z])), ...made('hard', 'lower', [1, -1].map(cheek))];
}
/** What closes the ends of the dashboard beside the doors. */
function cheek(s) {
  const x = s * DASH_END;
  const line = [[0.652, topOf(x) - 0.026], [0.60, topOf(x) - 0.004], [edgeOf(x) + 0.012, topOf(x) - 0.002], [edgeOf(x), topOf(x) - 0.016], [0.445, 1.100], [0.431, 1.040], [0.446, 0.950],
    [0.520, 0.905], [0.715, 0.925], [0.700, 1.05]];
  const middle = [x, 1.045, 0.54];
  return sheet([line.map(() => middle), line.map(([z, y]) => [x, y, z])].map((row) => [...row, row[0]]), towards(s, 0, 0), 1);
}

/** The lid of the glove box on the right, with its latch, and the handle above it that one holds on to where the trail is rough. */
function passenger() {
  const face = on([-0.400, 1.000, 0.432], { lean: -0.12 });
  const handle = pipe([[-0.235, 1.106, 0.455], [-0.238, 1.106, 0.405], [-0.262, 1.106, 0.394], [-0.355, 1.106, 0.392], [-0.448, 1.106, 0.394], [-0.472, 1.106, 0.405], [-0.475, 1.106, 0.455]],
    0.0125, { sides: 12, steps: 30, up: [0, 1, 0] });
  return [
    ...made('hard', 'lower', face(slab(oblong(0.330, 0.105, 0.014, 3), { high: 0.005, round: 0.0025 }))),
      ...made('satin', 'metal', face(slab(oblong(0.058, 0.016, 0.005, 2), { high: 0.009, round: 0.002 }).map((g) => g.translate(0, 0.032, 0)))),
    ...made('leather', 'rim', handle), ...made('satin', 'metal',
      [-0.235, -0.475].flatMap((x) => placed(slab(oblong(0.040, 0.040, 0.012, 3), { high: 0.005, round: 0.0015 }), [x, 1.106, 0.4525], [0, Math.PI, 0]))),
  ];
}

export const dashboard = () => [...top(), ...band(), ...lower(), ...passenger()];
