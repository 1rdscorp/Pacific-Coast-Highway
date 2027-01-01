// The trims of the doors: a padded top that goes on where the dashboard ends, the same painted band with its screws, an armrest like a shelf, and below it a panel of plastic that one can hose down, with a
// pocket and a loudspeaker. Drawn for the left; the right side is a mirror image, but for the switches.
import { ease, evenly, lerp } from '../../shared/curves.mjs';
import { block, circle, contour, facing, lid, loft, oblong, outline, pipe, shifted, slab, spun, stroke } from '../../shared/forms.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { shape } from '../shape.mjs';
import { lip, screw, well } from './openings.mjs';
import { aheadTo, backTo, DASH_END, made, surfaces, topOf, wallAt } from './plan.mjs';

/** Pieces of every rounded corner. */
const STEPS = 2;
/** Front and rear end of both trims; between them stands the pillar. */
export const FRONT = [0.640, -0.096];
export const REAR = [-0.226, -0.985];

/** Upper edge of the painted band: it leaves the dashboard at the height of its own and rises with the windows towards the rear. */
const bandAt = (z) => topOf(DASH_END) - 0.0515 + 0.020 * ease(0.55, -0.60, z);
const BAND = 0.070;
/** How far the trims stand in from the numbers below. */
const inwards = (z) => 0.012 * ease(-0.55, -0.95, z);
/** Top of the armrest. */
const armAt = (z) => 0.965 + 0.060 * Math.max(z, -0.2);

/**
 * Sections at a place z, as [x, y, radius], from the window down. b is the lower edge of the window glass, m the upper edge of the band. Only the edge at the
 * glass stays where it is, everything else moves inwards().
 */
const SECTIONS = {
  sweep: (z, b) => [[wallAt(b, z) + 0.0055, b], [0.852, b - 0.001, 0.002], [0.8515, b - 0.014]],
  top: (z, b, m) => [[0.8535, b - 0.012], [0.845, b - 0.005, 0.005], [0.812, b - 0.008, 0.022], [0.790, b - 0.050, 0.05], [0.7895, m + 0.0080, 0.006], [0.799, m + 0.0015]],
  band: (z, b, m) => [[0.800, m + 0.0020], [0.7935, m, 0.003], [0.7915, m - BAND, 0.003], [0.801, m - BAND - 0.0020]],
  insert: (z, b, m) => [[0.802, m - BAND - 0.0015], [0.7875, m - BAND - 0.0050, 0.009], [0.7865, (m - BAND + armAt(z)) / 2, 0.15], [0.792, armAt(z) - 0.02]],
  lower: (z) => [[0.791, armAt(z) + 0.002], [0.796, armAt(z) - 0.11, 0.05], [0.808, 0.78, 0.12], [0.806, 0.66, 0.06], [0.826, 0.590]],
};
/** Lower edge of the window glass. */
const sillAt = (z) => shape.belt(z) + 0.0285 - 0.014 * ease(0.60, 0.64, z);
const drawn = (name, z) => contour(SECTIONS[name](z, sillAt(z), bandAt(z)).map(([x, y, r]) => [x > 0.85 ? x : x - inwards(z), y, r]), { flip: true, steps: STEPS });
/** Joins sections at different places z. Low down the front door begins behind the housing of a wheel, and the rear door ends ahead of another one. */
const lengthwise = (zs, contours) => loft(contours, (k, x, y) => [x, y, Math.min(Math.max(zs[k], backTo(y)), aheadTo(y))]);
const sweep = (name, zs) => lengthwise(zs, zs.map((z) => drawn(name, z)));
const steps = ([from, to], step) => evenly(from, to, Math.max(1, Math.round(Math.abs(from - to) / step)));

/** The seam along the padded top, and one on the panel above the armrest. They have their corners where the surface below has them, or they would sink into it. */
function seams(zs) {
  const spots = zs.map((z) => {
    const row = drawn('top', z);
    const [a, b] = [row[2 * (STEPS + 1)], row[2 * (STEPS + 1) + 1]];
    return { p: [lerp(a.q[0], b.q[0], 0.10), lerp(a.q[1], b.q[1], 0.10), z], n: [...a.n, 0] };
  });
  return [surfaces.seam('dash', ribbon(spots.map(({ p }) => p), spots.map(({ n }) => n), surfaces.width('dash')))];
}

/** Closes a trim at its end, where one can look at its edge: `way` is 1 for the front end and -1 for the rear one. */
function edge(z, way) {
  const row = [...drawn('top', z).slice(0, -1), ...drawn('band', z).slice(1, -1), ...drawn('insert', z).slice(1), ...drawn('lower', z)];
  const at = ([x, y]) => ({ p: [x, y, Math.min(Math.max(z, backTo(y)), aheadTo(y))] });
  return made('hard', 'plastic', lid([...row.map(({ q }) => at(q)), at([0.862, 0.590]), at([0.862, shape.belt(z) + 0.014])], [0, 0, way]));
}

/**
 * The armrest lies on the panel like a shelf with rounded edges. On paper u runs from the door inwards and v ahead. `ends` are its front and rear end, `cup` the place of the hollow that one pulls
 * the door shut with.
 */
function armrest(ends, cup, wide) {
  const middle = (ends[0] + ends[1]) / 2;
  const long = (ends[0] - ends[1]) / 2;
  const plan = outline([[-0.010, -long, 0.010], [wide, -long, 0.022], [wide, long * 0.45, 0.2], [wide - 0.030, long, 0.022], [-0.010, long, 0.010]], 3);
  const hole = shifted(oblong(0.036, 0.096, 0.0140, 3), [wide * 0.47, cup - middle]);
  const [at, how] = [[0.790 - inwards(middle), armAt(middle), middle], { lean: Math.PI / 2 - Math.atan(0.060) }];
  const seam = plan.filter(({ q }) => q[0] > 0.004).map(({ q, n }) => [q[0] - n[0] * 0.018, q[1] - n[1] * 0.018, 0]);
  return {
    parts: facing([
      ...made('leather', 'seat', slab(plan, { high: 0.052, round: 0.012, steps: 3, holes: [hole], deep: 0.004 }).map((g) => g.translate(0, 0, -0.052))),
      ...made('hard', 'switch', well(hole, 0.036, { taper: 0.003, from: -0.010 })), ...made('smooth', 'plastic', lip(hole, 0.0026, 0.0014)),
      surfaces.seam('seat', ribbon(seam, [0, 0, 1], surfaces.width('seat'))),
    ], at, how),
    /** Puts something on the armrest, with its middle at z. */
    on: (parts, z) => facing([parts].flat(Infinity).map((g) => g.translate(wide * 0.47, z - middle, 0)), at, how),
  };
}

/** A switch for a window: a rocker that one lifts with a finger tip. */
const rocker = (u, v) => [
  ...made('smooth', 'switch', block(0.0170, 0.025, 0.010, 0.0020, { without: ['-z', '-y'] }).map((g) => g.rotateX(-0.16).translate(u, v, 0.0042))),
  ...made('paper', 'print', stroke([[u - 0.0034, v + 0.0062], [u + 0.0034, v + 0.0062]], 0.0011).translate(0, 0, 0.0086)),
];

/** Switches in the armrest: on the driver's door for four windows, the lock and the mirrors, elsewhere for one window. */
function switches(driver) {
  const plate = made('lacquer', 'gloss', slab(oblong(0.052, driver ? 0.132 : 0.064, 0.007, 3), { high: 0.0024, round: 0.0009, steps: 1 }));
  const parts = !driver ? rocker(0, 0) : [
    ...[-0.0110, 0.0110].flatMap((u) => [0.010, -0.031].flatMap((v) => rocker(u, v))),
    ...made('smooth', 'switch', spun(contour([[0, 0.0078], [0.0070, 0.0078, 0.0016], [0.0086, 0]], { steps: 1 }), 18).translate(0.0100, 0.046, 0),
      slab(oblong(0.014, 0.014, 0.003, 2), { high: 0.0030, round: 0.001, steps: 1 }).map((g) => g.translate(-0.0120, 0.046, 0))),
    ...made('paper', 'print', stroke([[-0.0145, 0.0445], [-0.0145, 0.0475], [-0.0095, 0.0475], [-0.0095, 0.0445]], 0.0009).translate(0, 0, 0.0033),
      stroke([[0.0100, 0.0485], [0.0100, 0.0512]], 0.0011).translate(0, 0, 0.0081)),
  ];
  return [...plate, ...parts.map((g) => g.translate(0, 0, 0.0022))];
}

/** Paper on the inner face of the left door: u runs ahead, v up, and +z points into the cabin. */
const onDoor = (parts, [x, y, z], lean = 0) => facing(parts, [x - inwards(z), y, z], { turn: -Math.PI / 2, lean });

/** The lever that opens the door, in the painted band: a bar that one pulls, on two posts. */
const handle = (z) => onDoor([
  ...made('satin', 'metal', pipe([[-0.052, 0, 0.002], [-0.050, 0, 0.022], [-0.040, 0, 0.030], [0.034, 0, 0.034], [0.046, 0, 0.026], [0.048, 0, 0.002]], 0.0072, { sides: 8, steps: 13, flat: 1.5 })),
  ...made('hard', 'shade', slab(oblong(0.128, 0.044, 0.010, 3), { high: 0.0018, round: 0.0008, steps: 1 })),
], [0.7930, bandAt(z) - BAND / 2, z]);

/** A strap of webbing above the armrest to pull the door shut with, screwed down at both ends. */
function strap(from, to) {
  const at = (z, off) => [0.7875 - inwards(z) - off, 1.012 + 0.03 * ease(from, to, z), z];
  const middle = (from + to) / 2;
  return [
    ...made('cloth', 'strap',
      pipe([at(from, 0.003), at(lerp(from, middle, 0.35), 0.014), at(middle, 0.022), at(lerp(to, middle, 0.35), 0.014), at(to, 0.003)], 0.0125, { sides: 8, steps: 14, flat: 0.30, up: [1, 0, 0] })),
    ...[from,
      to].flatMap((z) => onDoor([...made('hard', 'plastic', slab(oblong(0.030, 0.030, 0.006, 2), { high: 0.007, round: 0.002, steps: 1 })), ...screw().map((g) => g.translate(0, 0, 0.007))],
        [at(z, 0)[0] + inwards(z), at(z, 0)[1], z])),
  ];
}

/** A round grille with rows of small holes and four screws. */
function speaker(radius, [y, z], rows) {
  const holes = Array.from({ length: rows }, (_, k) => k + 1).flatMap((k) => Array.from({ length: k * 6 }, (_, i) => {
    const [r, a] = [(k / (rows + 0.7)) * radius, (i / (k * 6)) * 2 * Math.PI];
    return lid(circle((radius * 0.32) / rows, 4, [r * Math.cos(a), r * Math.sin(a)]).map(({ q }) => ({ p: [...q, 0.0054] })), [0, 0, 1]);
  }));
  const x = drawn('lower', z).reduce((best, { q }) => (Math.abs(q[1] - y) < Math.abs(best[1] - y) ? q : best), [0, 9])[0] + inwards(z);
  return onDoor([
    ...made('hard', 'plastic', spun(contour([[0, 0.0052], [radius, 0.0050, 0.002], [radius + 0.004, 0.0080, 0.0015], [radius + 0.0130, 0.0060, 0.002], [radius + 0.0145, 0]], { steps: 1 }), 22)),
    ...made('smooth', 'shade', holes),
    ...[1, 3, 5, 7].flatMap((k) => screw().map((g) => g.translate((radius + 0.0085) * Math.cos((k * Math.PI) / 4), (radius + 0.0085) * Math.sin((k * Math.PI) / 4), 0.0060))),
  ], [x, y, z], 0.02);
}

/** The pocket: a wall that stands off the panel, open at the top. */
function pocket([from, to]) {
  const zs = steps([from, to], 0.07);
  const deep = (z) => 0.055 * Math.min(ease(from + 0.001, from - 0.07, z), ease(to - 0.001, to + 0.05, z)) + 0.002;
  const wall = zs.map((z) => {
    const x = 0.8065 - inwards(z) - deep(z);
    return contour([[x + 0.008, 0.650], [x + 0.007, 0.755, 0.003], [x, 0.755, 0.003], [x + 0.001, 0.640, 0.05], [x + 0.020 + deep(z) * 0.4, 0.588]], { steps: STEPS, flip: true });
  });
  return made('hard', 0x45433f, lengthwise(zs, wall));
}

function trim(ends, step) {
  const zs = steps(ends, step);
  return [
    ...made('rubber', 'rubber', sweep('sweep', zs)), ...made('soft', 'dash', sweep('top', zs)), ...made('satin', 'panel', sweep('band', zs)), ...made('soft', 'lower', sweep('insert', zs)),
    ...made('hard', 'plastic', sweep('lower', steps(ends, step))), ...seams(zs),
    ...[ends[0] - 0.050, (ends[0] + ends[1]) / 2 - 0.02, ends[1] + 0.035].flatMap((z) => onDoor(screw(), [0.7925, bandAt(z) - BAND / 2, z])),
  ];
}

/** { sided, left, right }: `sided` is for the left and needs a mirror image on the right, `right` is drawn for the left as well. */
export function doors() {
  const front = armrest([0.340, -0.088], 0.060, 0.074);
  const back = armrest([-0.33, -0.76], -0.47, 0.062);
  const sided = [
    ...trim(FRONT, 0.07), ...edge(FRONT[1], -1), ...front.parts, ...handle(0.330), ...strap(0.250, 0.020), ...speaker(0.080, [0.735, 0.440], 5), ...pocket([0.330, -0.085]),
    ...trim(REAR, 0.10), ...edge(REAR[0], 1), ...back.parts, ...handle(-0.400), ...strap(-0.50, -0.72), ...back.on(switches(false), -0.385), ...pocket([-0.34, -0.80]),
  ];
  return { sided, left: front.on(switches(true), 0.215), right: front.on(switches(false), 0.195) };
}
