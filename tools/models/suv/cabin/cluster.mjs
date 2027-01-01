// What the driver looks at through the steering wheel: a hood that keeps the sun away, and under it a dark panel with two dials and the display between them.
import { contour, facing, loft, moulding, oblong, slab } from '../../shared/forms.mjs';
import { ease, lerp } from '../../shared/curves.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { DIALS, edgeOf, made, surfaces, under } from './plan.mjs';

const [X, Y, Z] = DIALS.at;
/** The opening of the hood: half its width, from the lower edge to the top; and how thick the hood is. */
export const HOOD = { at: X, half: 0.184, thick: 0.014, low: Y - 0.080, high: Y + 0.097 };
/** The arch of the opening from the lower left over the top to the lower right, as [metres to the left of its middle, height]. Its upper corners are cut off, like those of a tool box. */
export const ARCH = contour([
  [HOOD.half, HOOD.low], [HOOD.half, HOOD.high - 0.028, 0.020], [HOOD.half - 0.030, HOOD.high, 0.020], [0.030 - HOOD.half, HOOD.high, 0.020], [-HOOD.half, HOOD.high - 0.028, 0.020], [-HOOD.half, HOOD.low],
], { steps: 3, flip: true });

/** The panel stands in this plane: how far ahead it is at a height. */
export const panelAt = (y) => Z + (y - Y) * Math.tan(DIALS.lean);
/** The front edge of the hood reaches back over the dials at the top and draws back at the sides. */
const lipAt = (y) => lerp(edgeOf(X) + 0.030, edgeOf(X) + 0.006, ease(HOOD.low, HOOD.high, y));

/** Section of the hood at a place on the arch: from the panel along its inner side, round the lip, and over the outer side down into the dashboard: [out, z]. */
const profile = (y) => contour([
  [-0.001, panelAt(y) + 0.002], [0.003, lipAt(y), 0.007], [HOOD.thick, lipAt(y) + 0.001, 0.007], [HOOD.thick + 0.002, Z + 0.020, 0.1], [HOOD.thick + 0.001, Z + 0.065, 0.1], [HOOD.thick, Z + 0.135],
], { steps: 3, flip: true });

/** The outer side comes down behind the dials and dives into the dashboard; it stays clear of the windshield, which is close there. */
function lowered(x, y, z) {
  const base = 1.172;
  const high = y > base ? base + (y - base) * (1 - ease(Z + 0.045, Z + 0.135, z)) : y;
  return z > Z ? Math.min(high, under(x, z) - 0.004) : high;
}

function hood() {
  const lay = (k, out, z) => {
    const { q, n } = ARCH[k];
    const x = X + q[0] + n[0] * out;
    return [x, lowered(x, q[1] + n[1] * out, z), z];
  };
  const shell = loft(ARCH.map(({ q }) => profile(q[1])), lay);
  // the seam runs along the top, a finger's width behind the lip
  const seam = ARCH.map(({ q, n }) => {
    const z = lipAt(q[1]) + 0.022;
    return { p: [X + q[0] + n[0] * (HOOD.thick + 0.0008), q[1] + n[1] * (HOOD.thick + 0.0008), z], n: [n[0], n[1], 0.1] };
  }).filter(({ p }) => p[1] > HOOD.high - 0.030);
  return [...made('soft', 'dash', shell), surfaces.seam('dash', ribbon(seam.map(({ p }) => p), seam.map(({ n }) => n), surfaces.width('dash')))];
}

/** Paper on the panel: everything drawn round its middle, facing the driver, `off` metres above it. */
export const onPanel = (parts, [u, v] = [0, 0], off = 0) => facing([parts].flat(Infinity).map((g) => g.translate(u, v, off)), DIALS.at, { lean: DIALS.lean });

/** Middle and size of the display on the panel. */
const DISPLAY = { at: [0, 0.0315], wide: 0.100, high: 0.066 };

/** { interior, display }: the hood and the frame round the display, and the flat piece that the game draws the driver's display on. */
export function cluster() {
  const { at, wide, high } = DISPLAY;
  const frame = moulding(oblong(wide + 0.003, high + 0.003, 0.004, 3), contour([[-0.0022, 0.0008], [-0.0008, 0.0022, 0.0008], [0.0012, 0.0022, 0.0008], [0.002, 0]], { steps: 2 }));
  return {
    interior: [...hood(), ...made('smooth', 'gloss', onPanel(frame, at, 0.0010))],
    display: onPanel(slab(oblong(wide, high, 0.0025, 2), { high: 0.0008, round: 0.0002, steps: 1 }).slice(1), at, 0.0010),
  };
}
