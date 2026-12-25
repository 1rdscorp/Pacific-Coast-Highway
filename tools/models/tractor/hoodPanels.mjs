// What the shell of hood and fenders is divided into: grille opening, headlamps, vents and the edges. The lines are flat drawings,
// as seen from one side; see VIEW.
import { closed, evenly, outline, rounded } from '../shared/curves.mjs';
import { front, hang } from '../shared/hang.mjs';
import { across } from '../shared/panels.mjs';
import { panelled, unroll } from '../shared/shells.mjs';
import { Skin } from '../shared/skin.mjs';
import { thin } from '../shared/thin.mjs';
import { COLOUR } from './colours.mjs';
import { GAP, LIMITS, TINT } from './finish.mjs';
import { hood } from './hoodShape.mjs';
import { fromArch } from './plan.mjs';

/** The corner of the fender, and the way round it. */
const unrolled = unroll({ x: 0.83, z: 0.70, r: 0.36 });
/** Each turns a point and its normal into a place on a drawing, or null if it cannot be seen from there. */
const VIEW = {
  side: (p, n) => (n[0] > 0.3 ? [p[2], p[1]] : null), // from the left: [z, y]
  nose: (p, n) => (n[2] > 0.3 && p[2] > 0.8 && p[0] < 0.66 ? [p[0], p[1]] : null), // from the front: [x, y]
  round: (p, n) => (p[2] > 0.35 && n[1] < 0.8 ? [unrolled(p), p[1]] : null), // unrolled: [w, y]
};

/** The hood ends here: in front above the bumper, behind the wheel above the steps, and along the cab. */
const LOWER = { front: 0.803, rear: 1.0 };
const back = outline(rounded([[-0.475, 2.6], [-0.475, 1.52, 0.30], [-0.80, 1.075, 0.12], [-0.86, 0.6]], { closed: false }), false);
/** At the top it leaves room for the wipers: z of its edge at a distance from the middle. */
export const rearEdge = (x) => -0.215 - 0.235 * (x / 0.93) ** 2;

/** The grille opening, wider at the bottom, and its frame. */
const grille = outline(closed(rounded([[0, 1.498], [0.452, 1.480, 0.07], [0.548, 0.862, 0.06], [0, 0.852]], { closed: false })));
const FRAME = 0.024;
const headlamp = outline(rounded([
  [0.672, 0.893, 0.03], [0.700, 1.012, 0.04], [1.02, 1.082, 0.5], [1.400, 1.132, 0.03], [1.452, 1.060, 0.05], [1.388, 0.930, 0.05], [1.02, 0.886, 0.6],
]));
const BEZEL = 0.010;
const vent = outline(rounded([[0.275, 1.652, 0.02], [0.17, 1.772, 0.04], [-0.315, 1.892, 0.03], [-0.315, 1.742, 0.03]]));
/** Louvers in the vent: they lean like the hood. */
const louver = (z, y) => (y + 0.232 * z - 1.652) / 0.041;

function zone(p, n) {
  const [x, y, z] = p;
  if (fromArch(z, y) < 0 || y < (z > 0 ? LOWER.front : LOWER.rear) || back(z, y) > 0 || (n[1] > 0.5 && y > 1.85 && z < rearEdge(x))) return 'open';
  const nose = VIEW.nose(p, n);
  if (nose) {
    const d = grille(...nose);
    if (d < 0) return 'grille';
    if (d < FRAME) return 'frame';
  }
  const round = VIEW.round(p, n);
  if (round) {
    const d = headlamp(...round);
    if (d < -BEZEL) return 'lamp';
    if (d < 0) return 'bezel';
    if (d < 0.004) return 'gap';
  }
  const side = VIEW.side(p, n);
  if (side && vent(...side) < 0) return Math.abs((louver(...side) % 1) - 0.5) < 0.27 ? 'louver' : 'vent';
  return 'paint';
}

const STYLES = {
  paint: { material: 'paint', tint: TINT.open, wall: 'paint' },
  gap: { material: 'paint', tint: TINT.gap },
  open: { depth: 0.045, wall: 'dull', tint: COLOUR.black },
  grille: { material: 'dull', depth: 0.12, wall: 'dull', tint: COLOUR.black },
  frame: { material: 'metal', depth: -0.007, tint: [1, 1, 1] },
  lamp: { material: 'gloss', depth: 0.075, wall: 'gloss' },
  bezel: { material: 'gloss' },
  vent: { material: 'dull', depth: 0.024, wall: 'dull', tint: COLOUR.black },
  louver: { material: 'dull', depth: 0.005, wall: 'dull', tint: COLOUR.frame },
};

/** The net: rows across the hood, then fanned out round the corner of the nose. */
export function hoodNet() {
  const planes = front({ back: evenly(-0.88, 0.55, 18), corner: [0.42, 0.55], fan: 14, eye: 0.72 });
  return new Skin(hood).net(hang(hood, planes, { angle: -0.12, far: 2.4, cells: 32 })).refine({ angle: 0.10, shortest: () => 0.009, longest: () => 0.16 });
}

/** The shell in its colours: [left, right], each [[geometry, material name], ...]. */
export function hoodPanels(net) {
  const steps = evenly(0, 3, 3).flatMap((k) => [k + 0.23, k + 0.77]);
  return panelled(net.copy(), {
    cuts: [
      (skin) => skin.cut(([, y, z]) => fromArch(z, y), 0.02),
      (skin) => skin.cut(([, y, z]) => (z > 0.3 ? y - LOWER.front : z < -0.3 ? y - LOWER.rear : null)),
      (skin) => skin.cut(([, y, z]) => (z < -0.3 && y < 1.99 ? back(z, y) : null), 0.02),
      (skin) => skin.cut(([x, y, z]) => (z < 0.1 && y > 1.85 ? z - rearEdge(x) : null), 0.03),
      [VIEW.nose, grille, [FRAME, 0]],
      [VIEW.round, headlamp, [0.004, 0, -BEZEL]],
      [VIEW.side, vent, [0]],
      [VIEW.side, louver, steps, (q) => vent(...q) < 0.001],
      // points along both edges of the band round the wheel keep it crisp
      [VIEW.side, fromArch, [0.063, 0.069, 0.074, 0.079, 0.085], ([, y]) => y > 0.8, 0.02],
    ],
    gap: GAP, zone, styles: STYLES, limits: LIMITS,
  });
}

/** Clear covers over the headlamps, flush with the fenders. */
export function lampCovers(net) {
  const skin = net.copy().keep(([, y, z]) => z > 0.4 && y > 0.75 && y < 1.3);
  skin.halve((a, b, length) => length > 0.04); // or an edge could span the lamp without noticing it
  across(skin, VIEW.round, headlamp, [-BEZEL]);
  const sort = (p, n) => {
    const q = VIEW.round(p, n);
    return q && headlamp(...q) < -BEZEL ? 'cover' : 'away';
  };
  const limits = { off: 0.001, line: 0.0008, bend: (name) => (name === 'away' ? 1 : 0.03), depth: () => 0 };
  const zones = thin(skin, skin.t.map((t) => sort(...skin.middle(t))), limits);
  return skin.parts(zones, { away: {}, cover: { material: 'glass', tint: [1, 1, 1, 0.2] } });
}
