// What the driver looks at through the steering wheel: a hood that keeps the sun away, and under it a dark panel with two dials and the display between them.
import { contour, facing, loft, moulding, oblong, slab } from '../../shared/forms.mjs';
import { ease, lerp } from '../../shared/curves.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { DIALS, HEX, surfaces } from './plan.mjs';

/** The opening of the hood: half its width, from the lower edge to the top; and how thick the hood is. */
export const HOOD = { at: DIALS.at[0], half: 0.173, thick: 0.014, low: 0.846, high: 1.017 };
const ROUND = 4; // pieces of its corners
/** The arch of the opening from the lower left over the top to the lower right, as [metres to the left of its middle, height]. */
export const ARCH = contour([
  [HOOD.half, HOOD.low], [HOOD.half - 0.004, HOOD.high - 0.006, 0.042], [0, HOOD.high, 1.2], [0.004 - HOOD.half, HOOD.high - 0.006, 0.042],
  [-HOOD.half, HOOD.low],
], { steps: ROUND, flip: true });

/** The panel stands in this plane: how far ahead it is at a height. */
export const panelAt = (y) => DIALS.at[2] + (y - DIALS.at[1]) * Math.tan(DIALS.lean);
/** The front edge of the hood reaches back over the dials at the top and draws back at the sides. */
const lipAt = (y) => lerp(0.603, 0.568, ease(HOOD.low, HOOD.high, y));

/**
 * Section of the hood at a place on the arch: from the panel along its inner side, round the lip, and over the outer side down into the dashboard: [out, z].
 */
const profile = (y) => contour([
  [-0.001, panelAt(y) + 0.002], [0.003, lipAt(y), 0.0066], [HOOD.thick, lipAt(y) + 0.001, 0.0066], [HOOD.thick + 0.003, 0.66, 0.2], [HOOD.thick, 0.86],
], { steps: 3, flip: true });

/** The outer side comes down behind the dials and dives into the dashboard. */
function lowered(y, z) {
  const base = 0.945;
  return y > base ? base + (y - base) * (1 - ease(0.600, 0.860, z)) : y;
}

function hood() {
  const lay = (k, out, z) => {
    const { q, n } = ARCH[k];
    return [DIALS.at[0] + q[0] + n[0] * out, lowered(q[1] + n[1] * out, z), z];
  };
  const shell = loft(ARCH.map(({ q }) => profile(q[1])), lay);
  // the seam runs along the top, a finger's width behind the lip
  const seam = ARCH.map(({ q, n }) => {
    const z = lipAt(q[1]) + 0.022;
    const p = (out, at) => [DIALS.at[0] + q[0] + n[0] * out, lowered(q[1] + n[1] * out, at), at];
    return { p: p(HOOD.thick + 0.0008, z), n: [n[0], n[1], 0.1] };
  }).filter(({ p }) => p[1] > 0.990);
  return [
    ...surfaces.of('soft', HEX.dash, shell),
    surfaces.seam('dash', ribbon(seam.map(({ p }) => p), seam.map(({ n }) => n), surfaces.width('dash'))),
  ];
}

/** Paper on the panel: everything drawn round its middle, facing the driver, `off` metres above it. */
export const onPanel = (parts, [u, v] = [0, 0], off = 0) => facing([parts].flat(Infinity).map((g) => g.translate(u, v, off)), DIALS.at, { lean: DIALS.lean });

/** Middle and size of the display on the panel. */
export const DISPLAY = { at: [0, 0.0285], wide: 0.092, high: 0.062 };

function display() {
  const { at, wide, high } = DISPLAY;
  const frame = moulding(
    oblong(wide + 0.003, high + 0.003, 0.004, 3), contour([[-0.0022, 0.0008], [-0.0008, 0.0022, 0.0008], [0.0012, 0.0022, 0.0008], [0.002, 0]], { steps: 2 }),
  );
  return {
    frame: surfaces.of('smooth', HEX.gloss, onPanel(frame, at, 0.0010)),
    glass: onPanel(slab(oblong(wide, high, 0.0025, 2), { high: 0.0008, round: 0.0002, steps: 1 }).slice(1), at, 0.0010),
  };
}

/** { interior, display }: the hood and the frame round the display, and the flat piece that the game draws the driver's display on. */
export function cluster() {
  const { frame, glass } = display();
  return { interior: [...hood(), ...frame], display: glass };
}
