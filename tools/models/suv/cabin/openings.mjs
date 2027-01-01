// Small things that several parts of the cabin need: openings with their walls and rims, vents, screws and round knobs. All of them are drawn on paper, which faces +z.
import { block, circle, contour, lid, loft, moulding, net, oblong, spun, stroke } from '../../shared/forms.mjs';
import { evenly } from '../../shared/curves.mjs';
import { made } from './plan.mjs';

/** Walls of an opening, seen from inside it: from `from` down to `deep` metres below the paper, and its bottom. */
export function well(hole, deep, { taper = 0, from = 0 } = {}) {
  const walls = moulding(hole, contour([[0, from], [-taper, -deep]], { flip: true }));
  return [walls, lid(hole.map(({ q, n }) => ({ p: [q[0] - n[0] * taper, q[1] - n[1] * taper, -deep] })), [0, 0, 1])];
}
/** A thin raised rim round an opening. */
export const lip = (hole, wide = 0.0026, high = 0.0014) => moulding(hole, contour([[-0.0010, -0.004], [-0.0008, high, 0.0008], [wide * 0.6, high, 0.0008], [wide, 0]], { steps: 1 }));

/** A vent: a broad bevelled frame on the paper, blades that lie level in it, upright ones behind them, and a tab to move them with. */
export function vent(wide, high, { deep = 0.040 } = {}) {
  const hole = oblong(wide, high, 0.008, 3);
  const level = [-0.28, 0.0, 0.28].flatMap((t) => block(wide - 0.002, 0.0036, 0.020, 0.0015, { without: ['-z', '+x', '-x'] }).map((g) => g.rotateX(0.16).translate(0, t * high, -0.0105)));
  const upright = evenly(-0.5, 0.5, 7).slice(1, -1).map((t) => net([[t * wide, -high / 2], [t * wide, high / 2]].map(([u, v]) => [-0.022, -0.036].map((z) => ({ p: [u, v, z], n: [-1, 0, 0] })))));
  return [
    ...made('satin', 'arms', moulding(hole, contour([[-0.0006, -0.006], [0.0004, 0.0052, 0.0010], [0.0068, 0.0040, 0.0016], [0.0084, -0.001]], { steps: 1 }))),
    ...made('hard', 'shade', well(hole, deep, { from: -0.004 })), ...made('smooth', 'plastic', level), ...made('smooth', 'switch', upright),
    ...made('satin', 'metal', block(0.014, 0.0070, 0.010, 0.0022, { without: ['-z'] }).map((g) => g.translate(wide * 0.02, 0, -0.001))),
  ];
}

/** The flat head of a screw, `r` metres. */
export const screw = (r = 0.0038) => made('satin', 'metal', spun(contour([[0, r * 0.58], [r * 0.78, r * 0.52], [r, 0]], { steps: 1 }), 8));

/** A round knob that one can turn with gloves on: coarse ribs, a dark cap and a mark on it. */
export function knob(radius, { high = 0.020, ribs = 12, mark = true } = {}) {
  const ring = circle(radius, ribs * 4).map(({ q, n }, k) => ({ q: k % 4 < 2 ? q : q.map((v) => v * 0.93), n }));
  const at = [0, high - 0.002, high];
  return [
    ...made('hard', 'plastic', loft([ring, ring, ring.map(({ q, n }) => ({ q: q.map((v) => v * 0.93), n }))], (k, u, v) => [u, v, at[k]], { ring: true })),
    ...made('satin', 'metal',
      spun(contour([[radius * 0.80, high - 0.0006], [radius * 0.83, high + 0.0008, 0.0006], [radius * 0.90, high + 0.0006, 0.0006], [radius * 0.935, high - 0.0006]], { steps: 1, flip: true }), 20)),
    ...made('lacquer', 'gloss', spun(contour([[0, high - 0.0004], [radius * 0.82, high - 0.0004]], { steps: 1 }), 20)),
    ...(mark ? made('paper', 'print', stroke([[0, radius * 0.40], [0, radius * 0.72]], 0.0018).translate(0, 0, high + 0.0002)) : []),
  ];
}
