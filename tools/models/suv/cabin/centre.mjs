// The middle of the dashboard and the console between the seats: the map on its stand, vents, a row of switches, the climate controls, a cubby, the gear lever, the knob of the transfer case, cup
// holders and the armrest.
import { ease, evenly, lerp } from '../../shared/curves.mjs';
import { block, circle, contour, facing, lid, loft, moulding, oblong, outline, oval, paced, plump, shifted, slab, spun, stroke, words } from '../../shared/forms.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { BLOCK } from './dashboard.mjs';
import { knob, lip, screw, vent, well } from './openings.mjs';
import { CENTRE, edgeOf, made, SCREEN, surfaces } from './plan.mjs';
import { arrow, button } from './wheel.mjs';

// ---------------------------------------------------------------- the block under the screen
/** Middle of the face of the block, how much it leans back, and how thick it is. */
const FACE = { at: [0, 0.958, edgeOf(0) + 0.060], lean: 0.10, high: 0.080 };
/** Openings in its face, on paper: the vents and the cubby, as [u, v, wide, high, radius of the corners]. */
const VENTS = [-0.0620, 0.0620].map((u) => [u, 0.1120, 0.096, 0.040, 0.008]);
const CUBBY = [0, -0.1000, 0.206, 0.076, 0.012];
const [SWITCHES, CLIMATE] = [0.0560, -0.0070]; // heights of the switches and of the climate controls
const opening = ([u, v, wide, high, radius]) => shifted(oblong(wide, high, radius, 3), [u, v]);

/** Signs on switches, about 5 mm high: warm air at a window, a fan, air that goes round, the triangle for danger, a car on a slope, an axle with a lock. */
const SIGNS = {
  glass: () => [stroke([[-0.0032, -0.0016], [-0.0024, 0.0022], [0.0024, 0.0022], [0.0032, -0.0016]], 0.0006, { closed: true }),
    ...[-0.0014, 0, 0.0014].map((u) => stroke([[u, -0.0030], [u + 0.0004, -0.0018], [u - 0.0003, -0.0006], [u, 0.0006]], 0.0005))],
  fan: () => [0, 1, 2].map((k) => {
    const a = (k / 3) * 2 * Math.PI;
    return stroke([[0, 0], [0.0014 * Math.cos(a), 0.0014 * Math.sin(a)], [0.0028 * Math.cos(a + 0.35), 0.0028 * Math.sin(a + 0.35)]], 0.0013);
  }),
  hazard: () => [stroke([[-0.0052, -0.0040], [0, 0.0052], [0.0052, -0.0040]], 0.0011, { closed: true }), stroke([[-0.0027, -0.0026], [0, 0.0021], [0.0027, -0.0026]], 0.0008, { closed: true })],
};

/** The row of broad rockers that one finds with gloves on, each with its word and a small lamp on it. */
function rockers() {
  const names = ['LOCK', 'HILL', 'WINCH', 'AIR', 'LAMPS'];
  return [
    ...made('lacquer', 'gloss', slab(oblong(0.226, 0.044, 0.007, 3), { high: 0.004, round: 0.0014 })),
    ...evenly(-0.0872, 0.0872, names.length - 1).flatMap((u, k) => [
      ...made('hard', 'plastic', [1, -1].flatMap((s) => block(0.0390, 0.0190, 0.0120, 0.0024, { without: ['-z'] }).map((g) => g.rotateX(s * 0.20).translate(u, s * 0.0088, 0.0070)))),
      ...[words(names[k], 0.0042)].flatMap((g) => made('paper', 'print', g.rotateX(0.20).translate(u, 0.0085, 0.0134))),
      ...made('lens', 0xb5652a, slab(oblong(0.0100, 0.0024, 0.0010, 1), { high: 0.0004, round: 0.0002, steps: 1 }).map((g) => g.rotateX(-0.20).translate(u, -0.0095, 0.0130))),
    ]),
  ];
}

function climate() {
  const key = (u, v, signs) => button(oblong(0.022, 0.0135, 0.0028, 2), [u, v], signs, { high: 0.0022 });
  return [
    ...made('lacquer', 'gloss', slab(oblong(0.226, 0.058, 0.010, 3), { high: 0.005, round: 0.0018 })),
    ...[-0.0820, 0, 0.0820].flatMap((u) => knob(0.0205).map((g) => g.translate(u, 0.0005, 0.0048))),
    ...[key(-0.041, 0.0105, [words('AUTO', 0.0030)]), key(-0.041, -0.0095, [words('A/C', 0.0034)]), key(0.041, 0.0105, SIGNS.glass()),
      key(0.041, -0.0095, SIGNS.fan())].flat().map((g) => g.translate(0, 0, 0.0048)),
    // blue and red beside the knob for the heat
    ...made('paper', 0x3d78b0, stroke(evenly(3.9, 2.9, 5).map((a) => [-0.0820 + 0.0240 * Math.cos(a), 0.0005 + 0.0240 * Math.sin(a)]), 0.0014).translate(0, 0, 0.0053)),
    ...made('paper', 'red', stroke(evenly(0.25, -0.76, 5).map((a) => [-0.0820 + 0.0240 * Math.cos(a), 0.0005 + 0.0240 * Math.sin(a)]), 0.0014).translate(0, 0, 0.0053)),
  ];
}

/** Everything on the face of the block, on paper. */
function front() {
  const shape = outline([[-BLOCK, 0.1560, 0.010], [BLOCK, 0.1560, 0.010], [BLOCK - 0.004, -0.1700, 0.014], [0.004 - BLOCK, -0.1700, 0.014]], 3);
  const holes = [...VENTS, CUBBY].map(opening);
  return [
    ...made('hard', 'dash', slab(shape, { high: FACE.high, round: 0.006, steps: 2, holes, deep: 0.006 })),
    ...[
      ...made('satin', 'arms', lip(holes[2], 0.0036, 0.0018)), ...VENTS.flatMap(([u, v, wide, high]) => vent(wide, high).map((g) => g.translate(u, v, 0))),
      ...button(oblong(0.0200, 0.0240, 0.0040, 2), [0, VENTS[0][1]], SIGNS.hazard(), { high: 0.0036, hex: 'red' }), ...rockers().map((g) => g.translate(0, SWITCHES, 0)),
      ...climate().map((g) => g.translate(0, CLIMATE, 0)),
      ...made('hard', 'switch', well(opening(CUBBY), 0.100, { taper: 0.004, from: -0.010 })),
      ...made('rubber', 'rubber', slab(oblong(0.190, 0.080, 0.008, 2), { high: 0.003, round: 0.001, steps: 1 }).map((g) => g.rotateX(-Math.PI / 2).translate(0, CUBBY[1] - 0.0345, -0.050))),
    ].map((g) => g.translate(0, 0, FACE.high)),
  ];
}

/** The screen: a slab with a bolt in every corner on a foot of metal. What the game draws on is a flat piece of its own. */
function screen() {
  const { wide, high, at, lean, turn } = SCREEN;
  const [w, h] = [wide + 0.020, high + 0.020];
  const body = [
    ...made('hard', 'plastic', slab(oblong(w + 0.010, h + 0.010, 0.0110, 3), { high: 0.018, round: 0.003, steps: 2 }).map((g) => g.translate(0, 0, -0.0200)),
      lid(oblong(w + 0.010, h + 0.010, 0.011, 3).map(({ q }) => ({ p: [...q, -0.0198] })), [0, 0, -1])),
    ...made('gloss', 'gloss', slab(oblong(w, h, 0.0070, 3), { high: 0.0045, round: 0.0012 }).map((g) => g.translate(0, 0, -0.0050))),
    ...made('satin', 'arms', block(0.14, 0.095, 0.085, 0.008).map((g) => g.translate(0, -0.048, -0.062))),
    ...[-1, 1].flatMap((a) => [-1, 1].flatMap((b) => screw(0.0030).map((g) => g.translate((a * (w + 0.0035)) / 2, (b * (h + 0.0035)) / 2, -0.0022)))),
  ];
  // the picture lies a millimetre in front of the glass, or the two would fight for the same pixels
  return { interior: facing(body, at, { lean, turn }), screen: facing([lid(oblong(wide, high, 0.003, 3).map(({ q }) => ({ p: [...q, 0.0006] })), [0, 0, 1])], at, { lean, turn }) };
}

// ---------------------------------------------------------------- the console between the seats
/** The console by z: half its width and the height of its rails. */
const wideAt = (z) => lerp(CENTRE, CENTRE - 0.012, ease(0.52, 0.22, z));
const deckAt = (z) => lerp(0.862, 0.838, ease(0.54, 0.12, z));
const ENDS = [0.560, -0.420];

function body() {
  const zs = [ENDS[0], 0.48, 0.38, 0.28, 0.18, 0.08, -0.05, -0.20, ENDS[1]];
  const shell = loft(zs.map((z) => {
    const [w, d] = [wideAt(z), deckAt(z)];
    return contour([[w - 0.010, 0.57], [w, 0.72, 0.10], [w + 0.001, d, 0.015], [w - 0.024, d + 0.0005, 0.008], [w - 0.027, d - 0.020]], { flip: true, steps: 3 });
  }), (k, x, y) => [x, y, zs[k]]);
  const seam = surfaces.seam('plain', ribbon(zs.map((z) => [wideAt(z) - 0.0120, deckAt(z) + 0.0004, z]), [0, 1, 0], surfaces.width('plain')));
  const w = wideAt(ENDS[1]);
  const end = lid([[w - 0.010, 0.57], [w, 0.72], [w, 0.834], [-w, 0.834], [-w, 0.72], [0.010 - w, 0.57]].map((q) => ({ p: [...q, ENDS[1]] })), [0, 0, -1]);
  return { sided: [...made('soft', 'lower', shell), seam], one: made('hard', 'plastic', end) };
}

/** Something that lies on the console and looks up, drawn on paper with its upper edge ahead. */
export const lying = (parts, z, up = 0, x = 0) => facing(parts, [x, deckAt(z) - 0.004 + up, z], { lean: Math.PI / 2 });

/** The plate on the console with two cup holders in it: where they are, [to the left, z], and their radius. */
export const CUPS = [[0.048, 0.098], [-0.048, 0.098]];
const CUP = 0.0400;
const PLATE = [0.540, 0.040];

function deck() {
  const [front, back] = PLATE;
  const middle = (front + back) / 2;
  const [w, long] = [0.0935, (front - back) / 2];
  const shape = outline([[-w - 0.008, long, 0.010], [w + 0.008, long, 0.010], [w, -long, 0.010], [-w, -long, 0.010]], 3);
  const rims = CUPS.map(([x, z]) => circle(CUP, 26, [-x, z - middle]));
  return lying([
    ...made('hard', 'plastic', slab(shape, { high: 0.003, round: 0.001, steps: 1, holes: rims, deep: 0.002 })),
    ...rims.flatMap((rim, k) => [
      ...made('hard', 'shade', well(rim, 0.066, { taper: 0.004 })), ...made('rubber', 'rubber', spun(contour([[0, 0.003], [CUP * 0.84, 0.003]]), 20).translate(-CUPS[k][0], CUPS[k][1] - middle, -0.066)),
      ...made('satin', 'arms', moulding(rim, contour([[-0.0006, 0], [-0.0004, 0.0052, 0.0014], [0.0036, 0.0048, 0.0014], [0.0046, 0.0028]], { steps: 1 }))),
    ]),
  ], middle);
}

/**
 * The gear selector: a boot of leather and a grip like the handle of a spade. It is a switch that springs back to the middle, whichever gear is in, so it may always stand in one place. The print beside it
 * says which way to push it, and P is a button on top. Only the display between the dials tells the gear.
 */
const LEVER = { at: [0.040, 0.370] };
function lever() {
  const [x, z] = LEVER.at;
  const foot = oblong(0.064, 0.094, 0.020, 4);
  const folds = [[1, 0.002], [0.97, 0.014], [0.80, 0.020], [0.84, 0.028], [0.62, 0.034], [0.65, 0.042], [0.44, 0.050], [0.40, 0.066]];
  const boot = loft(folds.map(() => foot), (k, a, b) => [a * folds[k][0], b * folds[k][0] - 0.10 * folds[k][1], folds[k][1]], { ring: true });
  const upright = (parts) => [parts].flat(Infinity).map((g) => g.rotateX(0.14).translate(0, -0.006, 0.058)); // it leans back a little
  const ts = [-1, -0.97, -0.88, -0.6, 0, 0.6, 0.88, 0.97, 1];
  const grip = loft(ts.map((t) => oval(0.0215 * Math.sqrt(1 - 0.96 * t ** 12), 0.0165 * Math.sqrt(1 - 0.96 * t ** 12), 14)),
    (k, u, v) => [0.052 * ts[k], u * (1 + 0.10 * (1 - ts[k] ** 2)), 0.072 - 0.010 * ts[k] ** 2 + v], { ring: true });
  return lying([
    ...made('satin', 'arms', moulding(foot, contour([[-0.001, 0.003], [-0.0005, 0.0066, 0.0016], [0.0046, 0.0060, 0.0016], [0.0062, 0.0026]], { steps: 1 }))), ...made('leather', 'dash', boot),
    ...made('paper', 'print', [arrow(0.0034, 0).translate(0, 0.0290, 0), words('R', 0.0064).translate(0, 0.0155, 0), words('N', 0.0064), words('D/M', 0.0064).translate(0, -0.0155, 0),
      arrow(0.0034, Math.PI).translate(0, -0.0290, 0)].map((g) => g.translate(-0.0465, 0, 0.0032))),
    ...made('leather', 'rim', upright(grip)), ...made('satin', 'metal', upright([spun(contour([[0.0105, 0], [0.0100, 0.058]]), 12)])),
    ...upright(button(oblong(0.018, 0.012, 0.0035, 2), [0, 0], [words('P', 0.0066)], { high: 0.0030 }).map((g) => g.rotateX(0.35).translate(0, -0.0060, 0.0872))),
  ], z, 0.0025, x);
}

/** The knob that chooses which wheels pull, in a round plate with the four places printed round it, and the switches beside it. */
const DIAL = [-0.050, 0.360];
function transfer() {
  const [x, z] = DIAL;
  const r = 0.0235;
  const place = (a, text) => words(text, 0.0054).translate(0.0330 * Math.sin(a), 0.0330 * Math.cos(a), 0.0036);
  return [
    ...lying([
      ...made('lacquer', 'gloss', spun(contour([[0, 0.0030], [0.0405, 0.0030, 0.0010], [0.0420, 0]], { steps: 1 }), 32)),
      ...made('satin', 'metal', spun(contour([[0.0405, 0.0030], [0.0412, 0.0046, 0.0008], [0.0438, 0.0040, 0.0008], [0.0446, 0]], { steps: 1, flip: true }), 32)),
      ...knob(r, { high: 0.026, ribs: 12 }).map((g) => g.translate(0, 0, 0.0030)), ...made('paper', 'print', place(-0.95, '2H'), place(0, '4H'), place(0.95, '4L')),
      ...made('paper', 'print', words('4X4', 0.0050).translate(0, -0.0330, 0.0036)),
    ], z, 0.0025, x),
    ...lying([
      ...button(oblong(0.030, 0.018, 0.0040, 2), [-0.050, 0], [words('P', 0.0054), stroke(circle(0.0053, 14).map(({ q }) => q), 0.0007, { closed: true })], { high: 0.0042 }),
      ...button(oblong(0.030, 0.018, 0.0040, 2), [-0.0125, 0], [words('HOLD', 0.0036)], { high: 0.0034 }),
      ...button(oblong(0.030, 0.018, 0.0040, 2), [0.025, 0], [words('ESC', 0.0036)], { high: 0.0034 }),
      ...button(oblong(0.024, 0.018, 0.0040, 2), [0.0575, 0], [words('CAM', 0.0036)], { high: 0.0034 }),
    ], 0.255, 0.0028),
  ];
}

/** The armrest is the lid of a box: a cushion with a seam all round. */
function armrest() {
  const [front, back] = [0.030, -0.400];
  const long = (front - back) / 2;
  const shape = outline([[-0.108, -long, 0.024], [0.108, -long, 0.024], [0.108, long, 0.028], [-0.108, long, 0.028]], 4);
  const run = paced([...shape, shape[0]], 0.06).map(([a, b]) => [a * 0.915, b * 0.915, 0.0528]);
  return lying([
    ...made('leather', 'seat', plump(shape, [[0.975, 0.004], [1, 0.012], [1.005, 0.030], [0.992, 0.043], [0.955, 0.0505], [0.88, 0.054], [0.70, 0.0565], [0.40, 0.058]])),
    surfaces.seam('seat', ribbon(run, [0, 0, 1], surfaces.width('seat'), { closed: true })),
    ...made('hard', 'shade', slab(oblong(0.206, 2 * long - 0.010, 0.022, 2), { high: 0.006, round: 0.001, steps: 1 })),
    ...made('satin', 'metal', slab(oblong(0.050, 0.012, 0.004, 2), { high: 0.006, round: 0.002, steps: 1 }).map((g) => g.rotateX(Math.PI / 2).translate(0, long + 0.004, 0.024))),
  ], (front + back) / 2, 0.012);
}

/** { interior, sided, screen }: `sided` is for the left and needs a mirror image on the right. */
export function centre() {
  const [s, b] = [screen(), body()];
  return { interior: [...s.interior, ...facing(front(), FACE.at, { lean: FACE.lean }), ...b.one, ...deck(), ...lever(), ...transfer(), ...armrest()], sided: b.sided, screen: s.screen };
}
