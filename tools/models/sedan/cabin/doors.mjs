// The trims of the doors: a padded top that goes on where the dashboard ends, the metal strip and the band of wood, leather above the armrest, and below it a
// plain panel with a pocket and a loudspeaker. Drawn for the left; the right side is a mirror image, but for the switches.
import { ease, evenly, lerp } from '../../shared/curves.mjs';
import { block, circle, contour, facing, lid, loft, moulding, oblong, outline, oval, shifted, slab, spun, stroke } from '../../shared/forms.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { belt } from '../shape.mjs';
import { lip, well } from './centre.mjs';
import { backTo, DASH_END, grained, HEX, surfaces, topOf, wallAt } from './plan.mjs';

/** Pieces of every rounded corner. */
const STEPS = 2;
/** Front and rear end of both trims; between them stands the pillar. */
export const FRONT = [0.690, -0.107];
export const REAR = [-0.236, -1.06];

/** Middle of the band of wood: it leaves the dashboard at the height of its own and rises with the windows towards the rear. */
const bandAt = (z) => topOf(DASH_END) - 0.1466 + 0.050 * ease(0.55, -0.30, z);
const bandHalf = (z) => lerp(0.0272, 0.018, ease(0.55, -0.15, z));
/** How far the trims stand in from the numbers below: 1.47 m lie between them at the elbows, and less beside the rear seat, where the wheels are. */
const inwards = (z) => 0.020 + 0.030 * ease(-0.72, -1.12, z);
/** Top of the armrest. */
export const armAt = (z) => 0.738 + 0.075 * Math.max(z, -0.2);

/**
 * Sections at a place z, as [x, y, radius], from the window down. b is the lower edge of the window glass, m and h the middle and half the height of the band
 * of wood. Only the edge at the glass (x above 0.8) stays where it is, everything else moves inwards().
 */
const SECTIONS = {
  sweep: (z, b) => [[Math.min(0.830, wallAt(b, z)), b], [0.814, b - 0.001, 0.002], [0.8135, b - 0.012]],
  top: (z, b, m, h) => [
    [0.8155, b - 0.010], [0.807, b - 0.004, 0.005], [0.780, b - 0.008, 0.021], [0.758, b - 0.075, 0.07], [0.7575, m + h + 0.0095, 0.004],
    [0.764, m + h + 0.007],
  ],
  strip: (z, b, m, h) => [[0.766, m + h + 0.0072], [0.7535, m + h + 0.0072, 0.002], [0.7535, m + h + 0.0004, 0.002], [0.763, m + h]],
  insert: (z, b, m, h) => [[0.766, m - h + 0.0005], [0.7565, m - h - 0.0015, 0.007], [0.7545, (m - h + armAt(z)) / 2, 0.15], [0.759, armAt(z) - 0.02]],
  lower: (z) => [[0.758, armAt(z) + 0.002], [0.763, armAt(z) - 0.10, 0.05], [0.776, 0.52, 0.12], [0.774, 0.36, 0.06], [0.792, 0.295]],
};
/** Lower edge of the window glass; ahead of the window the top of the door dives under the foot of the pillar. */
const sillAt = (z) => belt(z) + 0.0235 - 0.030 * ease(0.56, 0.69, z);
const drawn = (name, z) => contour(
  SECTIONS[name](z, sillAt(z), bandAt(z), bandHalf(z)).map(([x, y, r]) => [x > 0.8 ? x : x - inwards(z), y, r]), { flip: true, steps: STEPS },
);
/** Joins sections at different places z. Low down the rear door ends where the housing of the wheel begins. */
const lengthwise = (zs, contours) => loft(contours, (k, x, y) => [x, y, Math.max(zs[k], backTo(y))]);
const sweep = (name, zs) => lengthwise(zs, zs.map((z) => drawn(name, z)));
const steps = ([from, to], step) => evenly(from, to, Math.max(1, Math.round(Math.abs(from - to) / step)));

function wood(zs) {
  const rows = zs.map((z) => {
    const [m, h] = [bandAt(z), bandHalf(z)];
    return evenly(1, -1, 8).map((t) => ({ q: [0.7612 - 0.0035 * (1 - t * t) - inwards(z), m + t * h], n: [-1, 0.2 * t] }));
  });
  return surfaces.of('wood', HEX.inlay, lengthwise(zs, rows)).map((g) => grained(g, 'z'));
}

/**
 * The seam along the padded top, and one on the leather above the armrest. They have their corners where the surface below has them, or they would sink into
 * it.
 */
function seams(zs) {
  const along = (name, piece, share) => zs.map((z) => {
    const row = drawn(name, z);
    const [a, b] = [row[piece * (STEPS + 1)], row[piece * (STEPS + 1) + 1]];
    return { p: [lerp(a.q[0], b.q[0], share), lerp(a.q[1], b.q[1], share), z], n: [...a.n, 0] };
  });
  const sewn = (kind, spots) => surfaces.seam(kind, ribbon(spots.map(({ p }) => p), spots.map(({ n }) => n), surfaces.width(kind)));
  return [sewn('dash', along('top', 2, 0.10)), sewn('leather', along('insert', 1, 0.10))];
}

/** Closes a trim at its end, where one can look at its edge: `way` is 1 for the front end and -1 for the rear one. */
function edge(z, way) {
  const row = [...drawn('top', z).slice(0, -1), ...drawn('strip', z).slice(1, -1), ...drawn('insert', z).slice(1), ...drawn('lower', z)];
  const places = [...row.map(({ q }) => ({ p: [...q, z] })), { p: [0.826, 0.295, z] }, { p: [0.826, belt(z) + 0.012, z] }];
  return surfaces.of('hard', HEX.plastic, lid(places, [0, 0, way]));
}

/**
 * The armrest lies on the panel like a shelf with rounded edges. On paper u runs from the door inwards and v ahead, so it is drawn as the driver sees it on his
 * left. `ends` are its front and rear end, `cup` the place of the hollow that one pulls the door shut with.
 */
function armrest(ends, cup, wide) {
  const middle = (ends[0] + ends[1]) / 2;
  const long = (ends[0] - ends[1]) / 2;
  const shape = outline(
    [[-0.010, -long, 0.013], [wide, -long, 0.026], [wide + 0.002, long * 0.35, 0.3], [wide - 0.024, long, 0.028], [-0.010, long, 0.013]], 3,
  );
  const hole = shifted(oblong(0.036, 0.092, 0.0165, 3), [wide * 0.47, cup - middle]);
  const at = [0.757 - inwards(middle), armAt(middle), middle];
  const how = { lean: Math.PI / 2 - Math.atan(0.075) };
  const seam = shape.filter(({ q }) => q[0] > 0.004).map(({ q, n }) => [q[0] - n[0] * 0.017, q[1] - n[1] * 0.017, 0]);
  return {
    parts: facing([
      ...surfaces.of(
        'leather', HEX.leather, slab(shape, { high: 0.048, round: 0.012, steps: 3, holes: [hole], deep: 0.004 }).map((g) => g.translate(0, 0, -0.048)),
      ),
      ...surfaces.of('hard', HEX.switch, well(hole, 0.034, { taper: 0.003, from: -0.010 })), ...surfaces.of('smooth', HEX.plastic, lip(hole, 0.0024, 0.0012)),
      surfaces.seam('leather', ribbon(seam, [0, 0, 1], surfaces.width('leather'))),
    ], at, how),
    /** Puts something on the armrest, with its middle at z. */
    on: (parts, z) => facing([parts].flat(Infinity).map((g) => g.translate(wide * 0.47, z - middle, 0)), at, how),
  };
}

/** A switch for a window: a rocker that one lifts with a finger tip. */
const rocker = (u, v) => [
  ...surfaces.of('smooth', HEX.switch, block(0.0165, 0.024, 0.009, 0.0022, { without: ['-z', '-y'] }).map((g) => g.rotateX(-0.16).translate(u, v, 0.0040))),
  ...surfaces.of('paper', HEX.print, stroke([[u - 0.0032, v + 0.0060], [u + 0.0032, v + 0.0060]], 0.0010).translate(0, 0, 0.0078)),
];

/** Switches in the armrest: on the driver's door for four windows, the lock and the mirrors, elsewhere for one window. */
function switches(driver) {
  const plate = surfaces.of('lacquer', HEX.gloss, slab(oblong(0.050, driver ? 0.128 : 0.062, 0.009, 3), { high: 0.0024, round: 0.0009, steps: 1 }));
  const parts = !driver ? rocker(0, 0) : [
    ...[-0.0105, 0.0105].flatMap((u) => [0.010, -0.030].flatMap((v) => rocker(u, v))),
    ...surfaces.of(
      'smooth', HEX.switch, spun(contour([[0, 0.0078], [0.0068, 0.0078, 0.0016], [0.0084, 0]], { steps: 1 }), 18).translate(0.0095, 0.044, 0),
      slab(oblong(0.013, 0.013, 0.003, 2), { high: 0.0030, round: 0.001, steps: 1 }).map((g) => g.translate(-0.0115, 0.044, 0)),
    ),
    ...surfaces.of(
      'paper', HEX.print, stroke([[-0.0140, 0.0425], [-0.0140, 0.0455], [-0.0090, 0.0455], [-0.0090, 0.0425]], 0.0008).translate(0, 0, 0.0033),
      stroke([[0.0095, 0.0465], [0.0095, 0.0490]], 0.001).translate(0, 0, 0.0081),
    ),
  ];
  return [...plate, ...parts.map((g) => g.translate(0, 0, 0.0022))];
}

/** The handle that opens the door, in a hollow in the band of wood. */
function handle(z) {
  const cup = oblong(0.128, 0.040, 0.0195, 4);
  const lever = evenly(0, 1, 5);
  const bow = (t, u, v) => [lerp(-0.046, 0.050, t), v, 0.0062 + 0.0062 * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 0.7 + u];
  const slice = (t) => oval(lerp(0.0042, 0.0032, t), lerp(0.0125, 0.0095, t), 10);
  return onDoor([
    ...surfaces.of(
      'satin', HEX.metal, moulding(cup, contour([[-0.0012, 0.0012], [-0.0006, 0.0052, 0.0013], [0.0022, 0.0046, 0.0013], [0.0034, 0]], { steps: 1 })),
    ),
    ...surfaces.of('hard', HEX.shade, lid(cup.map(({ q }) => ({ p: [...q, 0.0012] })), [0, 0, 1])),
    ...surfaces.of(
      'satin', HEX.metal, loft(lever.map(slice), (k, u, v) => bow(lever[k], u, v), { ring: true }),
      ...[0, 1].map((t) => lid(slice(t).map(({ q }) => ({ p: bow(t, ...q) })), [t ? 1 : -1, 0, 0])),
    ),
  ], [0.7580, bandAt(z), z]);
}

/** Something in the pocket of the front door on the left, drawn on paper that stands up in it: v = 0 is the upper edge of the pocket. */
export const inPocket = (parts, z) => facing(parts, [0.7745 - inwards(z) - 0.024, 0.482, z], { turn: -Math.PI / 2, lean: 0.06 });

/** Paper on the inner face of the left door: u runs ahead, v up, and +z points into the cabin. */
const onDoor = (parts, [x, y, z], lean = 0) => facing(parts, [x - inwards(z), y, z], { turn: -Math.PI / 2, lean });

/** A round grille: a ring, and rows of small holes. */
function speaker(radius, [y, z], rows) {
  const holes = Array.from({ length: rows }, (_, k) => k + 1).flatMap((k) => Array.from({ length: k * 6 }, (_, i) => {
    const [r, a] = [(k / (rows + 0.7)) * radius, (i / (k * 6)) * 2 * Math.PI];
    return lid(circle((radius * 0.32) / rows, 4, [r * Math.cos(a), r * Math.sin(a)]).map(({ q }) => ({ p: [...q, 0.0034] })), [0, 0, 1]);
  }));
  const x = drawn('lower', z).reduce((best, { q }) => (Math.abs(q[1] - y) < Math.abs(best[1] - y) ? q : best), [0, 9])[0] + inwards(z);
  return onDoor([
    ...surfaces.of(
      'hard', HEX.plastic, spun(contour([[0, 0.0032], [radius, 0.0030, 0.002], [radius + 0.004, 0.0052, 0.0015], [radius + 0.0085, 0]], { steps: 1 }), 28),
    ),
    ...surfaces.of('smooth', HEX.shade, holes),
  ], [x, y, z], 0.02);
}

/** The pocket: a wall that stands off the panel, open at the top. */
function pocket([from, to]) {
  const zs = steps([from, to], 0.07);
  const deep = (z) => 0.050 * Math.min(ease(from + 0.001, from - 0.09, z), ease(to - 0.001, to + 0.06, z)) + 0.002;
  const wall = zs.map((z) => {
    const x = 0.7745 - inwards(z) - deep(z);
    return contour(
      [[x + 0.008, 0.37], [x + 0.007, 0.482, 0.003], [x, 0.482, 0.003], [x + 0.001, 0.36, 0.05], [x + 0.020 + deep(z) * 0.4, 0.292]],
      { steps: STEPS, flip: true },
    );
  });
  return surfaces.of('hard', HEX.pocket, lengthwise(zs, wall));
}

function trim(ends, step) {
  const zs = steps(ends, step);
  return [
    ...surfaces.of('rubber', HEX.rubber, sweep('sweep', zs)), ...surfaces.of('soft', HEX.dash, sweep('top', zs)),
    ...surfaces.of('satin', HEX.metal, sweep('strip', zs)),
    ...wood(steps(ends, 0.04)), ...surfaces.of('leather', HEX.leather, sweep('insert', zs)),
    ...surfaces.of('hard', HEX.plastic, sweep('lower', steps(ends, step * 1.6))), ...seams(zs),
  ];
}

/** { sided, left, right }: `sided` is for the left and needs a mirror image on the right, `right` is drawn for the left as well. */
export function doors() {
  const front = armrest([0.385, -0.098], 0.100, 0.070);
  const back = armrest([-0.36, -0.80], -0.50, 0.058);
  const sided = [
    ...trim(FRONT, 0.07), ...edge(FRONT[1], -1), ...front.parts, ...handle(0.300), ...speaker(0.076, [0.455, 0.500], 5), ...pocket([0.37, -0.090]),
    ...trim(REAR, 0.12), ...edge(REAR[0], 1), ...back.parts, ...handle(-0.42), ...back.on(switches(false), -0.41), ...pocket([-0.36, -0.86]),
  ];
  return { sided, left: front.on(switches(true), 0.245), right: front.on(switches(false), 0.225) };
}
