// The middle of the dashboard and the console between the seats: screen, vents, climate controls, a cubby, gear lever, cup holders and armrest.
import { ease, evenly, lerp } from '../../shared/curves.mjs';
import { block, circle, contour, facing, lid, loft, moulding, net, oblong, outline, paced, plump, shifted, slab, spun, stroke, words } from '../../shared/forms.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { HEX, SCREEN, surfaces } from './plan.mjs';
import { arrow, button } from './wheel.mjs';

/** Walls of an opening, seen from inside it: from `from` down to `deep` metres below the paper, and its bottom. */
export function well(hole, deep, { taper = 0, from = 0 } = {}) {
  const walls = moulding(hole, contour([[0, from], [-taper, -deep]], { flip: true }));
  return [walls, lid(hole.map(({ q, n }) => ({ p: [q[0] - n[0] * taper, q[1] - n[1] * taper, -deep] })), [0, 0, 1])];
}
/** A thin raised rim round an opening. */
export const lip = (hole, wide = 0.0026, high = 0.0014) => moulding(
  hole, contour([[-0.0010, -0.004], [-0.0008, high, 0.0008], [wide * 0.6, high, 0.0008], [wide, 0]], { steps: 1 }),
);

/** A vent on paper: blades that lie level, upright ones behind them, and a tab to move them with. The opening itself belongs to what it sits in. */
function vent(wide, high) {
  const level = [-0.26, 0.0, 0.26].flatMap(
    (t) => block(wide - 0.002, 0.0034, 0.020, 0.0015, { without: ['-z', '+x', '-x'] }).map((g) => g.rotateX(0.16).translate(0, t * high, -0.0105)),
  );
  const upright = evenly(-0.5, 0.5, 7).slice(1, -1).map(
    (t) => net([[t * wide, -high / 2], [t * wide, high / 2]].map(([u, v]) => [-0.022, -0.036].map((z) => ({ p: [u, v, z], n: [-1, 0, 0] })))),
  );
  const tab = block(0.014, 0.0070, 0.010, 0.0022, { without: ['-z'] }).map((g) => g.translate(wide * 0.02, 0, -0.001));
  return [
    ...surfaces.of('hard', HEX.shade, well(oblong(wide, high, 0.007, 2), 0.040, { from: -0.004 })), ...surfaces.of('smooth', HEX.plastic, level),
    ...surfaces.of('smooth', HEX.switch, upright), ...surfaces.of('satin', HEX.metal, tab),
  ];
}

// ---------------------------------------------------------------- the block under the screen
/** Middle of the block's face, how much it leans back, and how thick it is. */
const BLOCK = { at: [0, 0.774, 0.624], lean: 0.05, high: 0.070 };
/** Openings in its face, on paper: the vents and the cubby, as [u, v, wide, high, radius of the corners]. */
const VENTS = [-0.0665, 0.0665].map((u) => [u, 0.0895, 0.101, 0.037, 0.008]);
const CUBBY = [0, -0.0370, 0.204, 0.074, 0.013];
const CLIMATE = 0.0420; // height of the climate controls
const opening = ([u, v, wide, high, radius]) => shifted(oblong(wide, high, radius, 3), [u, v]);

/** A round knob for the temperature: a ribbed ring with a flat cap. */
function knob(radius) {
  const ribs = circle(radius, 40).map(({ q, n }, k) => ({ q: k % 2 ? q.map((v) => v * 0.955) : q, n }));
  return [
    ...surfaces.of(
      'satin', HEX.metal,
      loft([ribs, ribs, ribs.map(({ q, n }) => ({ q: q.map((v) => v * 0.93), n }))], (k, u, v) => [u, v, [0, 0.0135, 0.0155][k]], { ring: true }),
    ),
    ...surfaces.of('lacquer', HEX.gloss, spun(contour([[0, 0.0150], [radius * 0.82, 0.0150, 0.001], [radius * 0.94, 0.0156]], { steps: 1 }), 24)),
    ...surfaces.of('paper', HEX.print, stroke([[0, radius * 0.46], [0, radius * 0.74]], 0.0014).translate(0, 0, 0.0154)),
  ];
}

/** Signs on switches, about 5 mm high: warm air at a window, a fan, air that goes round, the triangle for danger. */
const SIGNS = {
  glass: () => [
    stroke([[-0.0032, -0.0016], [-0.0024, 0.0022], [0.0024, 0.0022], [0.0032, -0.0016]], 0.0006, { closed: true }),
    ...[-0.0014, 0, 0.0014].map((u) => stroke([[u, -0.0030], [u + 0.0004, -0.0018], [u - 0.0003, -0.0006], [u, 0.0006]], 0.0005)),
  ],
  fan: () => [0, 1, 2].map((k) => {
    const a = (k / 3) * 2 * Math.PI;
    return stroke([[0, 0], [0.0014 * Math.cos(a), 0.0014 * Math.sin(a)], [0.0028 * Math.cos(a + 0.35), 0.0028 * Math.sin(a + 0.35)]], 0.0013);
  }),
  round: () => [
    stroke(Array.from({ length: 9 }, (_, k) => [0.003 * Math.cos(0.6 + k * 0.56), 0.0021 * Math.sin(0.6 + k * 0.56)]), 0.0006),
    stroke([[0.0010, 0.0024], [0.0026, 0.0014], [0.0036, 0.0030]], 0.0006),
  ],
  hazard: () => [
    stroke([[-0.0052, -0.0040], [0, 0.0052], [0.0052, -0.0040]], 0.0011, { closed: true }),
    stroke([[-0.0027, -0.0026], [0, 0.0021], [0.0027, -0.0026]], 0.0008, { closed: true }),
  ],
};

function climate() {
  const key = (u, v, signs) => button(oblong(0.021, 0.0128, 0.0028, 2), [u, v], signs, { high: 0.0022 });
  const bars = evenly(0, 4, 4).map(
    (k) => stroke([[0, -0.0012 - 0.00035 * k], [0, 0.0012 + 0.00035 * k]], 0.0022).translate(-0.0070 + k * 0.0062, 0.0085, 0.0052),
  );
  return [
    ...surfaces.of('lacquer', HEX.gloss, slab(oblong(0.224, 0.045, 0.012, 3), { high: 0.005, round: 0.0018 })),
    ...[-0.0865, 0.0865].flatMap((u) => knob(0.0185).map((g) => g.translate(u, 0, 0.0046))),
    ...[
      key(-0.036, -0.0095, [words('AUTO', 0.0030)]), key(-0.012, -0.0095, [words('A/C', 0.0032)]),
      key(0.012, -0.0095, SIGNS.round()), key(0.036, -0.0095, SIGNS.glass()),
      key(-0.036, 0.0085, [arrow(0.0024, Math.PI)]), key(0.036, 0.0085, [arrow(0.0024, 0)]),
    ].flat().map((g) => g.translate(0, 0, 0.0048)),
    // between the arrows for the fan: how fast it runs
    ...surfaces.of('paper', HEX.print, SIGNS.fan().map((g) => g.translate(-0.0155, 0.0085, 0.0052)), bars),
  ];
}

/** Everything on the face of the block, on paper. */
function front() {
  const shape = outline(
    [[-0.1265, 0.1185, 0.012], [0.1265, 0.1185, 0.012], [0.1225, -0.02, 0.4], [0.1185, -0.1185, 0.014], [-0.1185, -0.1185, 0.014], [-0.1225, -0.02, 0.4]], 3,
  );
  const holes = [...VENTS, CUBBY].map(opening);
  return [
    ...surfaces.of('hard', HEX.dash, slab(shape, { high: BLOCK.high, round: 0.006, steps: 2, holes, deep: 0.006 })),
    ...[
      ...surfaces.of('satin', HEX.metal, holes.map((hole) => lip(hole))),
      ...VENTS.flatMap(([u, v, wide, high]) => vent(wide, high).map((g) => g.translate(u, v, 0))),
      ...button(oblong(0.0215, 0.0215, 0.0040, 2), [0, VENTS[0][1]], SIGNS.hazard(), { high: 0.0036, hex: HEX.red }),
      ...climate().map((g) => g.translate(0, CLIMATE, 0)),
      ...surfaces.of('hard', HEX.switch, well(opening(CUBBY), 0.095, { taper: 0.004, from: -0.010 })),
    ].map((g) => g.translate(0, 0, BLOCK.high)),
  ];
}

/** The screen: a thin tablet with a dark frame and a satin edge, on a foot. What the game draws on is a flat piece of its own. */
function screen() {
  const { wide, high, at, lean, turn } = SCREEN;
  const [w, h] = [wide + 0.016, high + 0.016];
  const body = [
    ...surfaces.of(
      'satin', HEX.arms, slab(oblong(w + 0.003, h + 0.003, 0.0115, 4), { high: 0.010, round: 0.0012, steps: 1 }).map((g) => g.translate(0, 0, -0.0112)),
    ),
    ...surfaces.of('gloss', HEX.gloss, slab(oblong(w, h, 0.010, 4), { high: 0.0045, round: 0.0014 }).map((g) => g.translate(0, 0, -0.0050))),
    ...surfaces.of(
      'hard', HEX.plastic, lid(oblong(w + 0.002, h + 0.002, 0.011, 4).map(({ q }) => ({ p: [...q, -0.0110] })), [0, 0, -1]),
      block(0.12, 0.06, 0.07, 0.008).map((g) => g.translate(0, -0.02, -0.045)),
    ),
  ];
  // the picture lies a millimetre in front of the glass, or the two would fight for the same pixels
  return {
    interior: facing(body, at, { lean, turn }),
    screen: facing([lid(oblong(wide, high, 0.004, 3).map(({ q }) => ({ p: [...q, 0.0006] })), [0, 0, 1])], at, { lean, turn }),
  };
}

// ---------------------------------------------------------------- the console between the seats
/** The console by z: half its width and the height of its rails. */
const wideAt = (z) => lerp(0.1165, 0.107, ease(0.545, 0.245, z));
const deckAt = (z) => lerp(0.668, 0.650, ease(0.565, 0.145, z));
const ENDS = [0.585, -0.390];

function body() {
  const zs = [ENDS[0], 0.50, 0.42, 0.34, 0.26, 0.18, 0.08, -0.05, -0.20, ENDS[1]];
  const shell = loft(zs.map((z) => {
    const [w, d] = [wideAt(z), deckAt(z)];
    return contour(
      [[w - 0.014, 0.29], [w, 0.52, 0.10], [w + 0.001, d, 0.013], [w - 0.021, d + 0.0005, 0.007], [w - 0.024, d - 0.020]], { flip: true, steps: 3 },
    );
  }), (k, x, y) => [x, y, zs[k]]);
  const seam = surfaces.seam('plain', ribbon(zs.map((z) => [wideAt(z) - 0.0105, deckAt(z) + 0.0004, z]), [0, 1, 0], surfaces.width('plain')));
  const w = wideAt(ENDS[1]);
  const end = lid([[w - 0.014, 0.29], [w, 0.52], [w, 0.648], [-w, 0.648], [-w, 0.52], [0.014 - w, 0.29]].map((q) => ({ p: [...q, ENDS[1]] })), [0, 0, -1]);
  return { sided: [...surfaces.of('leather', HEX.leather, shell), seam], one: surfaces.of('hard', HEX.plastic, end) };
}

/** Something that lies on the console and looks up, drawn on paper with its upper edge ahead. */
export const lying = (parts, z, up = 0) => facing(parts, [0, deckAt(z) - 0.004 + up, z], { lean: Math.PI / 2 });

/** The dark plate on the console with two cup holders in it: where they are, and their radius. */
export const CUPS = [0.178, 0.090];
const CUP = 0.0385;

function deck() {
  const [front, back] = [0.556, 0.042];
  const middle = (front + back) / 2;
  const [w, long] = [0.0855, (front - back) / 2];
  const shape = outline([[-w - 0.006, long, 0.012], [w + 0.006, long, 0.012], [w, -long, 0.012], [-w, -long, 0.012]], 3);
  const rims = CUPS.map((z) => circle(CUP, 28, [0, z - middle]));
  return lying([
    ...surfaces.of('lacquer', HEX.gloss, slab(shape, { high: 0.003, round: 0.001, steps: 1, holes: rims, deep: 0.002 })),
    ...rims.flatMap((rim, k) => [
      ...surfaces.of('hard', HEX.shade, well(rim, 0.062, { taper: 0.004 })),
      ...surfaces.of('rubber', HEX.rubber, spun(contour([[0, 0.003], [CUP * 0.84, 0.003]]), 20).translate(0, CUPS[k] - middle, -0.062)),
      ...surfaces.of(
        'satin', HEX.metal, moulding(rim, contour([[-0.0006, 0], [-0.0004, 0.0052, 0.0014], [0.0036, 0.0048, 0.0014], [0.0046, 0.0028]], { steps: 1 })),
      ),
    ]),
  ], middle);
}

/**
 * The gear selector: a leather boot in a satin ring and a grip that fits the hand. It is a switch that springs back to the middle, whichever gear is in, so it
 * may always stand in one place. The print beside it says which way to push it, and P is a button on top. Only the display between the dials tells the gear.
 */
function lever() {
  const u = 0.012; // it stands a little to the right of the middle, the letters to the left
  const foot = oblong(0.060, 0.086, 0.022, 4);
  const folds = [[1, 0.002], [0.97, 0.012], [0.80, 0.017], [0.84, 0.024], [0.62, 0.029], [0.65, 0.036], [0.44, 0.042], [0.40, 0.056]];
  const boot = loft(folds.map(() => foot), (k, a, b) => [u + a * folds[k][0], b * folds[k][0] - 0.10 * folds[k][1], folds[k][1]], { ring: true });
  const grip = oblong(0.044, 0.050, 0.021, 4);
  const upright = (parts) => [parts].flat(Infinity).map((g) => g.rotateX(0.10).translate(u, -0.006, 0.050)); // it leans back a little
  return lying([
    ...surfaces.of(
      'satin', HEX.metal,
      moulding(shifted(foot, [u, 0]), contour([[-0.001, 0.003], [-0.0005, 0.0062, 0.0016], [0.0040, 0.0056, 0.0016], [0.0052, 0.0026]], { steps: 1 })),
    ),
    ...surfaces.of('leather', HEX.dash, boot),
    ...surfaces.of('paper', HEX.print, [
      arrow(0.0034, 0).translate(0, 0.0275, 0), words('R', 0.0060).translate(0, 0.0150, 0), words('N', 0.0060), words('D/M', 0.0060).translate(0, -0.0150, 0),
      arrow(0.0034, Math.PI).translate(0, -0.0275, 0),
    ].map((g) => g.translate(-0.047, 0, 0.0032))),
    ...surfaces.of(
      'leather', HEX.dash,
      upright(plump(grip, [[0.42, 0], [0.62, 0.005], [0.84, 0.017], [0.96, 0.032], [1.0, 0.044], [0.975, 0.056], [0.86, 0.064], [0.60, 0.068], [0.25, 0.069]])),
    ),
    ...upright(
      button(oblong(0.018, 0.012, 0.0035, 2), [0, 0], [words('P', 0.0066)], { high: 0.0030 }).map((g) => g.rotateX(0.50).translate(0, -0.0165, 0.0650)),
    ),
    ...surfaces.of(
      'satin', HEX.metal,
      upright(moulding(grip, contour([[-0.0006, 0.0375], [0.0010, 0.0383, 0.0006], [0.0010, 0.0445, 0.0006], [-0.0006, 0.0453]], { steps: 1, flip: true }))),
      spun(contour([[0.0075, 0.075], [0.0085, 0.030]]), 12).translate(u, -0.005, 0),
      block(0.004, 0.017, 0.012, 0.0018).map((g) => g.translate(u - 0.0225, 0.004, 0.092)),
    ),
  ], LEVER);
}
const LEVER = 0.350;

/** Switches behind the lever: parking brake, which has a ring round its P, hold, and how sporty the car feels. */
const switches = () => lying([
  ...button(
    oblong(0.030, 0.017, 0.0045, 2), [-0.034, -0.066],
    [words('P', 0.0052), stroke(circle(0.0051, 14).map(({ q }) => q), 0.0007, { closed: true })], { high: 0.0042 },
  ),
  ...button(oblong(0.026, 0.017, 0.0045, 2), [-0.001, -0.066], [words('HOLD', 0.0034)], { high: 0.0034 }),
  ...button(oblong(0.030, 0.017, 0.0045, 2), [0.032, -0.066], [words('SPORT', 0.0034)], { high: 0.0034 }),
].map((g) => g.translate(0, 0, 0.0028)), LEVER);

/** The armrest is the lid of a box: a cushion with a seam all round. */
function armrest() {
  const [front, back] = [0.036, -0.364];
  const long = (front - back) / 2;
  const shape = outline([[-0.099, -long, 0.026], [0.099, -long, 0.026], [0.099, long, 0.030], [-0.099, long, 0.030]], 5);
  const run = paced([...shape, shape[0]], 0.06).map(([a, b]) => [a * 0.915, b * 0.915, 0.0478]);
  return lying([
    ...surfaces.of(
      'leather', HEX.leather,
      plump(shape, [[0.975, 0.004], [1, 0.012], [1.005, 0.026], [0.992, 0.038], [0.955, 0.0455], [0.88, 0.049], [0.70, 0.0515], [0.40, 0.053]]),
    ),
    surfaces.seam('leather', ribbon(run, [0, 0, 1], surfaces.width('leather'), { closed: true })),
    ...surfaces.of('hard', HEX.shade, slab(oblong(0.188, 2 * long - 0.010, 0.024, 2), { high: 0.006, round: 0.001, steps: 1 })),
  ], (front + back) / 2, 0.012);
}

/** { interior, sided, screen }: `sided` is for the left and needs a mirror image on the right. */
export function centre() {
  const [s, b] = [screen(), body()];
  return {
    interior: [...s.interior, ...facing(front(), BLOCK.at, { lean: BLOCK.lean }), ...b.one, ...deck(), ...lever(), ...switches(), ...armrest()],
    sided: b.sided,
    screen: s.screen,
  };
}
