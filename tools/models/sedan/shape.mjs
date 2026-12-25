// The outside shape of the sedan as one formula: outside(x, y, z) is negative inside the bodywork and 0 on its surface.
// Meters. x is the distance from the middle (both sides are alike), y the height above the road, z forward from half way
// between the axles.
//
// The body is what a few large, gently curved sheets have in common: side, hood and trunk, nose and tail, each rounded into
// the next. The cabin is made the same way from side windows, windshield, roof and rear window, and stands on top.
// To change the design, change the lines at the top.
import { blend, curve, ease, evenly, join, lerp, root } from '../shared/curves.mjs';

export const AXLE = { front: 1.415, rear: -1.415 };
export const HUB = 0.334;
/**
 * Wheel openings: middle [z, y] and radius. The front ones reach a little higher, so that a wheel steered by 36 degrees and
 * pushed up by 9 cm still comes out through the opening and not through the sheet above it.
 */
export const ARCHES = [{ z: AXLE.front, y: 0.355, r: 0.381 }, { z: AXLE.rear, y: 0.345, r: 0.38 }];
/** Distance from the edge of the nearest wheel opening, seen from the side; negative inside. */
export const fromArch = (z, y) => Math.min(...ARCHES.map((a) => Math.hypot(z - a.z, y - a.y) - a.r));

// ---------------------------------------------------------------- lines seen from the side: [z, height]
/** Top of the body along the middle: trunk lid, then hidden under the cabin, then hood. */
const deck = curve([
  [-2.6, 1.068], [-2.42, 1.072], [-2.1, 1.082], [-1.8, 1.082], [-1.2, 1.062], [-0.6, 1.036], [0, 1.015], [0.6, 1.003],
  [1.02, 0.988], [1.415, 0.95], [1.8, 0.89], [2.1, 0.822], [2.28, 0.766], [2.5, 0.68],
]);
/** Windshield, roof and rear window along the middle. */
const roof = curve([
  [-2.05, 1.01], [-1.9, 1.08], [-1.7, 1.168], [-1.45, 1.268], [-1.2, 1.35], [-0.95, 1.408], [-0.65, 1.443], [-0.35, 1.45],
  [-0.1, 1.442], [0.1, 1.416], [0.3, 1.358], [0.5, 1.27], [0.7, 1.17], [0.9, 1.065], [1.08, 0.968], [1.25, 0.873],
]);
/** The crease along the shoulder, from the headlamp to the tail lamp. */
export const crest = curve([
  [-2.5, 0.93], [-1.9, 0.917], [-1.0, 0.885], [0, 0.852], [1.0, 0.828], [1.45, 0.81], [1.9, 0.772], [2.3, 0.73],
]);
/** Lower edge of the side windows. */
export const belt = curve([[-1.9, 1.052], [-1.5, 1.036], [-1, 1.01], [0, 0.976], [0.6, 0.962], [1.0, 0.952]]);
/** The crease above the sill. */
export const rocker = curve([[-1.5, 0.33], [0, 0.305], [1.5, 0.30]]);
/** Lowest edge of the bodywork. */
export const hem = curve([
  [-2.6, 0.262], [-2.3, 0.25], [-1.9, 0.198], [-1.4, 0.17], [-0.9, 0.165], [1.5, 0.165], [2.0, 0.172], [2.4, 0.19],
]);
/** Nose, trunk lid and rear bumper: [height, z], and [height, -z] for the last two. */
const nose = curve([
  [0.16, 2.23], [0.24, 2.31], [0.34, 2.357], [0.45, 2.375], [0.55, 2.37], [0.66, 2.347], [0.74, 2.313], [0.82, 2.26], [0.95, 2.15],
]);
const lid = curve([[0.6, 2.426], [0.7, 2.413], [0.8, 2.404], [0.9, 2.404], [1.0, 2.418], [1.07, 2.44], [1.15, 2.468]]);
const bumper = curve([[0.2, 2.50], [0.36, 2.524], [0.47, 2.534], [0.56, 2.535], [0.66, 2.525], [0.74, 2.51]]);
/** The rear bumper has a ledge on top, and is tucked in below a crease. Heights. */
export const LEDGE = 0.662;
export const TUCK = 0.465;

// ---------------------------------------------------------------- lines seen from above: [z, x]
/** Half the width at the widest height. */
const hip = curve([
  [-2.5, 0.885], [-2.0, 0.905], [-1.415, 0.915], [-0.7, 0.910], [0.2, 0.906], [0.9, 0.910], [1.415, 0.915], [1.9, 0.898],
  [2.4, 0.86],
]);
/** How far the foot of the cabin stands in from the edge of the body: nothing at the doors, more toward the tail. */
const tuck = curve([
  [-2.3, 0.26], [-2.1, 0.195], [-1.9, 0.135], [-1.7, 0.082], [-1.5, 0.042], [-1.3, 0.014], [-1.1, 0.002], [-0.9, 0],
  [0, 0], [0.8, 0], [1.2, 0.02],
]);
/** How much the sides lean in above the crease (meters per meter), and how much the hood and trunk fall away to the sides. */
const lean = curve([[-2.5, 0.75], [-1.9, 0.62], [-1.3, 0.38], [-0.7, 0.32], [0.8, 0.32], [1.4, 0.42], [2.2, 0.5]]);
const crown = curve([[-2.5, 0.026], [-1.9, 0.026], [-1.3, 0.004], [-0.9, 0], [0.7, 0], [1.1, 0.03], [1.5, 0.055], [2.4, 0.06]]);
/** Radius of the long edges between the sides and the top. */
const edge = curve([
  [-2.5, 0.06], [-2.0, 0.09], [-1.6, 0.095], [-1.1, 0.055], [0, 0.05], [0.9, 0.055], [1.2, 0.105], [1.9, 0.125], [2.35, 0.10],
]);
/** Radius of the corners seen from above, and of the edge across the end of the hood and of the trunk. */
const END = { front: { corner: 0.50, edge: 0.088 }, rear: { corner: 0.34, edge: 0.022 } };

/** The creases on the hood: x of each, and half its width. */
export const DOME = { edge: (z) => 0.36 + 0.13 * ease(2.3, 1.0, z), half: 0.035 };

/** The side of the body, leaving out the edges: x at a height. */
function flank(y, z) {
  let x = hip(z) - 0.1 * (y - 0.64) ** 2;
  // the sheet swells a little round the wheel openings, but nothing may disturb the line along the shoulder
  x += 0.010 * ease(0.02, 0.1, crest(z) - y) * Math.exp(-((Math.max(0, fromArch(z, y)) / 0.07) ** 2));
  const t = (y - rocker(z)) / 0.36; // the doors are hollowed out above the sill
  if (t > 0 && t < 1) x -= 0.013 * 6.75 * t * (1 - t) ** 2 * ease(1.0, 0.6, z) * ease(-1.0, -0.6, z);
  return x;
}

function side(x, y, z) {
  const [top, low] = [crest(z), rocker(z)];
  const up = y - top;
  const shoulder = flank(top, z) - lean(z) * up - (up > 0 ? 1.4 * up * up : 0);
  const sill = flank(low, z) + 0.42 * (y - low) + 0.12 * ease(1.75, 2.15, Math.abs(z)); // moves out of the way at the bumpers
  return blend(0.005, blend(0.002, x - flank(y, z), (x - shoulder) * 0.95), (x - sill) * 0.92);
}

/** The rear end: trunk lid, and below it the bumper that stands out further. `back` is the distance behind the axles' middle. */
function tail(y, back) {
  const under = bumper(TUCK) - 0.42 * (TUCK - y) - (y < TUCK ? 0.9 * (TUCK - y) ** 2 : 0);
  const low = blend(0.003, back - bumper(y), (back - under) * 0.92);
  return join(0.015, back - lid(y), blend(0.027, low, y - LEDGE + 0.2 * (back - 2.44)));
}

/** The body below the windows. */
export function lower(x, y, z) {
  x = Math.abs(x);
  const end = z > 0 ? END.front : END.rear;
  const face = z > 0 ? z - nose(y) + 0.12 * (x / 0.75) ** 2.3 : tail(y, 0.05 * (x / 0.7) ** 2.2 - z);
  const wall = blend(end.corner, side(x, y, z), face);
  // the edge of the top changes from its radius along the side to that across the end as it goes round the corner
  const round = Math.atan2(Math.abs(z) - (z > 0 ? 1.86 : 2.12), Math.max(0.01, x - 0.5));
  // the middle of the hood stands a little higher, with a soft crease on each side
  const dome = z > 0 ? 0.009 * ease(DOME.half, -DOME.half, x - DOME.edge(z)) * ease(0.9, 1.3, z) * ease(2.33, 1.95, z) : 0;
  const top = deck(z) - crown(z) * (x / 0.8) ** 2.2 + dome;
  return blend(lerp(edge(z), end.edge, ease(0.1, 1.2, round)), wall, (y - top) * 0.97);
}

/** Half the width of the body at the belt, where the side windows begin. */
const shoulderWidth = curve(evenly(-2.2, 0.9, 31).map((z) => [z, root((x) => lower(x, belt(z), z), 0.4, 1)]));

/** Cabin: side windows, windshield, roof and rear window. */
export function cabin(x, y, z) {
  x = Math.abs(x);
  const up = y - belt(z);
  const slant = up > -0.04 ? 0.37 * up + 0.3 * up * Math.abs(up) : -0.0153 - 0.8 * (up + 0.04); // out of the way below the belt
  const wall = (x - (shoulderWidth(z) - Math.max(0, tuck(z)) - slant)) * 0.93;
  // seen from above, both big windows are bent: their middle stands out further than their corners
  const bow = (0.17 * ease(-0.1, 0.45, z) - 0.09 * ease(-0.6, -1.3, z)) * (x / 0.65) ** 2;
  const steep = 1 - 0.12 * (ease(0.05, 0.4, z) + ease(-0.9, -1.3, z));
  const ends = Math.abs(z + 0.4) - 1.75; // inside the body, or the slope of the windshield would come out again under the nose
  return blend(0.092, wall, ends, (y - roof(z + bow) + 0.15 * x ** 2.4) * steep);
}

/** Radius of the groove where the cabin meets the body: tight along the glass, wide where the rear pillar flows into the wing. */
const groove = (x, z) => 0.004 + 0.105 * ease(-1.25, -1.6, z) * ease(0.5, 0.66, x);

const plain = (x, y, z) => join(groove(Math.abs(x), z), lower(x, y, z), cabin(x, y, z));

/** Bowls behind the door handles: [z, y], and half their length, height and depth. */
export const BOWLS = [[0.0, 0.806], [-0.88, 0.829]];
const BOWL = [0.066, 0.026, 0.02];
const bowls = BOWLS.map(([z, y]) => [root((x) => plain(x, y, z), 0.6, 1), y, z]);

/** Below 1 inside a bowl, 1 on its rim; seen from the side. */
export const inBowl = (z, y) => Math.min(...BOWLS.map(([cz, cy]) => Math.hypot((z - cz) / BOWL[0], (y - cy) / BOWL[1])));

/** Distance from the bodywork. */
export function outside(x, y, z) {
  const d = plain(x, y, z);
  if (Math.abs(d) > 0.03) return d;
  const deep = Math.min(...bowls.map(([cx, cy, cz]) => (
    (Math.hypot((z - cz) / BOWL[0], (y - cy) / BOWL[1], (Math.abs(x) - cx) / BOWL[2]) - 1) * BOWL[2])));
  return deep > 0.01 ? d : blend(0.002, d, -deep);
}
