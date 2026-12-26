// A windshield wiper at rest: a flat blade that hangs by its middle on an arm, and the cap over the axle on which that turns.
//
// It is drawn on the windshield as if that had been rolled out flat, and `glass` bends it into shape. The game turns it about its origin, which is the axle, and
// lays it on the windshield again at every angle (src/vehicles/Wipers.ts).
import { evenly, lerp } from './curves.mjs';
import { sheet } from './solids.mjs';

/** The blade in section, metres: [across, above the glass]. A rubber lip, and over it a spoiler that leans into the wind. */
const BLADE = [[-0.0008, 0.0008], [-0.0012, 0.0045], [-0.0062, 0.0060], [-0.0050, 0.0095], [0.0015, 0.0135], [0.0040, 0.0125], [0.0066, 0.0062], [0.0012, 0.0045], [0.0008, 0.0008]];
/** The arm: half its width and how thick it is at the axle and at the blade, how high it runs, and how far beside the blade it begins. */
const ARM = { wide: [0.0105, 0.0055], thick: [0.008, 0.005], high: [0.004, 0.026, 0.0165], beside: 0.02 };
/** The clip that holds the blade: half its length and width, and from where to where it stands above the glass. */
const CLIP = { long: 0.026, wide: 0.0075, from: 0.011, to: 0.0215 };
const CAP = { radius: 0.0155, from: -0.022, to: 0.014, sides: 14 };

/**
 * `glass(u, v, off)` gives the place { p } `off` metres above the windshield, where u runs to the left and v up on it, metres. `pivot` is the axle [u, v], `turned` the
 * angle of the blade from straight to the right up, radians, and it wipes from `from` to `to` metres from the axle. Gives { at, list }: the place of the axle and the shapes,
 * measured from there.
 */
export function wiper(glass, { pivot: [u0, v0], turned, from, to }) {
  const [c, s] = [Math.cos(turned), Math.sin(turned)];
  /** A place so far along the blade, beside it (upwards) and above the glass. */
  const place = (along, beside, off) => glass(u0 - along * c + beside * s, v0 + along * s + beside * c, off).p;
  const middle = (from + to) / 2;
  /** A long shape: `section(t)` gives its corners [beside, above] at a share t of the way from a to b. It looks away from its own middle line. */
  const long = (a, b, steps, section, crease) => {
    const rows = evenly(0, 1, steps).map((t) => section(t).map(([beside, off]) => place(lerp(a, b, t), beside, off)));
    const core = rows.map((row) => row.reduce((sum, p) => sum.map((v, k) => v + p[k] / row.length), [0, 0, 0]));
    return sheet(rows, (p, n) => {
      const near = core.reduce((best, q) => (distance(p, q) < distance(p, best) ? q : best));
      return n.reduce((sum, v, k) => sum + v * (p[k] - near[k]), 0);
    }, crease);
  };
  const box = (wide, low, high) => [[-wide, low], [-wide, high], [wide, high], [wide, low], [-wide, low]];
  const blade = long(from, to, 12, (t) => {
    const size = Math.min(1, 0.45 + 5 * Math.min(t, 1 - t));
    return BLADE.map(([beside, off]) => [beside, off > 0.005 ? lerp(0.005, off, size) : off]);
  }, 0.5);
  const clip = long(middle - CLIP.long, middle + CLIP.long, 1, () => box(CLIP.wide, CLIP.from, CLIP.to), 0.3);
  const arm = long(-0.004, middle, 10, (t) => {
    const wide = lerp(...ARM.wide, t);
    const [low, top, end] = ARM.high;
    const high = t < 0.25 ? lerp(low, top, Math.sin((t / 0.25) * (Math.PI / 2))) : lerp(top, end, ((t - 0.25) / 0.75) ** 1.4);
    const beside = -ARM.beside * (1 - t) ** 1.5;
    return box(wide, high, high + lerp(...ARM.thick, t)).map(([b, off]) => [b + beside, off]);
  }, 0.3);
  const round = evenly(0, 2 * Math.PI, CAP.sides);
  const cap = sheet([[1, CAP.from], [1, CAP.to * 0.75], [0.85, CAP.to], [0, CAP.to]].map(([size, off]) => (
    round.map((a) => place(CAP.radius * size * Math.cos(a), CAP.radius * size * Math.sin(a) - ARM.beside, off)))), (p, n) => {
    const m = place(0, -ARM.beside, 0);
    return n.reduce((sum, v, k) => sum + v * (p[k] - m[k]), 0);
  }, 0.9);
  const at = place(0, 0, 0);
  return { at, list: [blade, clip, arm, cap].map((g) => g.translate(...at.map((v) => -v))) };
}

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
