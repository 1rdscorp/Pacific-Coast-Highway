// What the shell of the bumper is divided into: three painted pieces over a dark lip, the opening in the middle and the pockets of
// the fog lamps.
import { closed, evenly, outline, rounded } from '../shared/curves.mjs';
import { front, hang } from '../shared/hang.mjs';
import { panelled, unroll } from '../shared/shells.mjs';
import { Skin } from '../shared/skin.mjs';
import { bumper, CREASE, hem, LIP, TOP } from './bumperShape.mjs';
import { COLOUR } from './colours.mjs';
import { GAP, LIMITS, TINT } from './finish.mjs';

/** The corner of the bumper, and the way round it. */
const unrolled = unroll({ x: 0.74, z: 0.72, r: 0.47 });
const VIEW = { round: (p, n) => (n[1] < 0.8 ? [unrolled(p), p[1]] : null) }; // [w, y]

const opening = outline(closed(rounded([[0, 0.698], [0.590, 0.698, 0.03], [0.505, 0.548, 0.035], [0, 0.548]], { closed: false })));
/** The pocket of a fog lamp, [w, y]. */
const pocket = outline(rounded([[0.800, 0.692, 0.03], [1.050, 0.692, 0.03], [1.050, 0.576, 0.03], [0.842, 0.576, 0.03]]));
/** The joint between the middle piece and the corner. */
const joint = outline(evenly(LIP, TOP + 0.05, 8).map((y) => [0.665 + 0.12 * (y - LIP), y]), false);
/** The bumper ends here in front of the wheel. */
const END = 0.612;

function zone(p, n) {
  const [x, y, z] = p;
  if (z < END || y < hem(x)) return 'open';
  const q = VIEW.round(p, n);
  if (q) {
    if (opening(...q) < 0) return 'opening';
    if (pocket(...q) < 0) return 'pocket';
    if (y > LIP && Math.abs(joint(...q, true) ?? 1) < GAP.gap / 2) return 'gap';
  }
  if (n[1] > 0.9) return 'top';
  return y < LIP ? 'lip' : 'paint';
}

const STYLES = {
  paint: { material: 'paint', tint: TINT.open },
  gap: { material: 'paint', tint: TINT.gap },
  top: { material: 'paint', tint: [0.7, 0.7, 0.7] },
  lip: { material: 'dull', tint: COLOUR.plastic },
  open: { depth: 0.04, wall: 'dull', tint: COLOUR.frame },
  opening: { material: 'dull', depth: 0.10, wall: 'dull', tint: COLOUR.black },
  pocket: { material: 'dull', depth: 0.055, wall: 'dull', tint: COLOUR.black },
};

export function bumperNet() {
  const planes = front({ back: evenly(0.52, 0.60, 2), corner: [0.6, 0.62], fan: 13, inward: 6, eye: 0.5, closed: false });
  return new Skin(bumper).net(hang(bumper, planes, { angle: -0.62, far: 1.5, cells: 18 })).refine({ angle: 0.10, shortest: () => 0.009, longest: () => 0.14 });
}

export const bumperPanels = (net) => panelled(net.copy(), {
  cuts: [
    (skin) => skin.cut((p) => p[2] - END),
    (skin) => skin.cut((p) => p[1] - hem(p[0])),
    // points along both edges of a crease keep it crisp
    [VIEW.round, (w, y) => y, [LIP, CREASE - 0.007, CREASE, CREASE + 0.007]],
    [VIEW.round, opening, [0]],
    [VIEW.round, pocket, [0]],
  ],
  seams: [{ view: VIEW.round, line: joint }], gap: GAP, zone, styles: STYLES, limits: LIMITS,
});
