// What the fairings along the chassis are divided into: the steps to the door, the flap over the fuel cap, the dark lower edge.
import { evenly, lerp, outline, rounded } from '../shared/curves.mjs';
import { hang } from '../shared/hang.mjs';
import { onto } from '../shared/onto.mjs';
import { panelled } from '../shared/shells.mjs';
import { Skin } from '../shared/skin.mjs';
import { sheet, towards } from '../shared/solids.mjs';
import { COLOUR } from './colours.mjs';
import { fairing, HOLLOW, LIP, LOW, STEPS, TOP } from './fairingShape.mjs';
import { GAP, LIMITS, TINT } from './finish.mjs';
import { fromArch, SLEEPER } from './plan.mjs';

const VIEW = { side: (p, n) => (n[0] > 0.3 ? [p[2], p[1]] : null) }; // from the left: [z, y]

/** The recess with the lower step: its two ends, z at a height. They lean apart towards the top. */
const ends = (y) => {
  const up = (y - STEPS.low) / (STEPS.high - STEPS.low);
  return [STEPS.from - 0.03 + 0.05 * up, STEPS.to + 0.06 - 0.11 * up];
};
const recess = outline(rounded([
  [ends(STEPS.high)[0], STEPS.high, 0.05], [ends(STEPS.low)[0], STEPS.low, 0.03], [ends(STEPS.low)[1], STEPS.low, 0.03], [ends(STEPS.high)[1], STEPS.high, 0.05],
]));
/** How far its back wall is from the middle of the truck. */
export const RISER = 1.055;
/** The bowl round the fuel cap: middle [z, y], and radius. */
export const FUEL = { at: [-2.52, 0.79], r: 0.088, deep: 0.05 };
const fuel = (z, y) => Math.hypot(z - FUEL.at[0], y - FUEL.at[1]) - FUEL.r;
const END = SLEEPER.fairings + 0.045;
const seamAt = (z) => outline(evenly(LOW - 0.03, TOP + 0.02, 14).map((y) => [z, y]), false);
const SEAMS = [-2.06, -3.08].map((z) => ({ view: VIEW.side, line: seamAt(z) }));

function zone(p, n) {
  const [x, y, z] = p;
  if (y < LOW || z < END || z > -0.3 || fromArch(z, y) < 0) return 'open';
  if (n[1] > 0.85 && x < 1.13) return x < 0.62 ? 'open' : 'tread';
  const q = VIEW.side(p, n);
  if (q) {
    if (recess(...q) < 0) return 'open';
    if (fuel(...q) < 0) return 'bowl';
    if (SEAMS.some(({ line }) => Math.abs(line(...q)) < GAP.gap / 2)) return y < LIP ? 'dark' : 'gap';
  }
  return y < LIP ? 'dark' : 'paint';
}

const STYLES = {
  paint: { material: 'paint', tint: TINT.open },
  gap: { material: 'paint', tint: TINT.gap },
  dark: { material: 'dull', tint: COLOUR.plastic },
  tread: { material: 'dull', tint: COLOUR.composite },
  open: { depth: 0.04, wall: 'dull', tint: COLOUR.black },
  bowl: { material: 'dull', depth: FUEL.deep, wall: 'paint', tint: COLOUR.plastic },
};

export function fairingNet() {
  const at = evenly(-0.36, -4.12, 40).map((z) => ({ at: [0.5, z], to: [1, 0], eye: 0.6 }));
  return new Skin(fairing).net(hang(fairing, at, { angle: -0.42, far: 1.6, cells: 18 })).refine({ angle: 0.10, shortest: () => 0.01, longest: () => 0.2 });
}

/** Floor, back wall, ceiling and ends of the recess, on the left. */
export function stepWell() {
  const [low, high, out] = [STEPS.low - 0.004, STEPS.high + 0.004, 0.03];
  const lip = (y, z) => onto(fairing, [1.6, y, z], [0.6, y, z]).p[0] - out;
  /** Points from the outside in along the floor, up the wall and out along the ceiling, at a share of the way from end to end. */
  const row = (t) => {
    const at = (y, x) => { const z = lerp(ends(y)[0] + 0.012, ends(y)[1] - 0.012, t); return [x ?? lip(y, z), y, z]; };
    return [at(low), at(low, RISER), at(high, RISER - 0.01), at(high)];
  };
  /** The ends follow the hollow in the panel. */
  const end = (t, sign) => sheet(evenly(low, high, 8).map((y) => {
    const z = lerp(ends(y)[0] + 0.012, ends(y)[1] - 0.012, t);
    return [[lip(y, z), y, z], [RISER, y, z]];
  }), towards(0, 0, sign), 0.3);
  return [sheet(evenly(0, 1, 6).map(row), (p, n) => n[0] + n[1] * Math.sign(0.67 - p[1]), 0.3), end(0, -1), end(1, 1)];
}

export const fairingPanels = (net) => panelled(net.copy(), {
  cuts: [
    (skin) => skin.cut((p) => p[1] - LOW),
    (skin) => skin.cut((p) => p[1] - LIP),
    (skin) => skin.cut((p) => p[2] - END),
    (skin) => skin.cut(([, y, z]) => (z > -0.9 ? fromArch(z, y) : null), 0.02),
    (skin) => skin.cut((p, n) => (n[1] > 0.8 ? p[0] - 1.13 : null)),
    (skin) => skin.cut((p, n) => (n[1] > 0.8 ? p[0] - 0.62 : null)),
    [VIEW.side, recess, [0]],
    // rows of points along the ledge, the creases and the upper edge keep reflections from fraying there
    [VIEW.side, (z, y) => y, [0.470, 0.489, 0.508, 0.526, ...HOLLOW.flatMap((y) => [y - 0.004, y + 0.004]), 0.945, 0.965]],
    [VIEW.side, fuel, [0], undefined, 0.012],
  ],
  seams: SEAMS, gap: GAP, zone, styles: STYLES, limits: LIMITS,
});
