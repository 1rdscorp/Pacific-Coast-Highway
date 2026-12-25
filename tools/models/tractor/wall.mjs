// The back of the sleeper between its side fairings, and the floor under it all: the wall with its window and handles, the holder for the lines to
// the trailer, and the braces that keep the fairings in place.
import { box, put, THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { beam, both, tube } from '../shared/bars.mjs';
import { evenly, root, rounded } from '../shared/curves.mjs';
import { sheet, towards, turned } from '../shared/solids.mjs';
import { cab } from './cabShape.mjs';
import { HEX } from './colours.mjs';
import { FRAME, SILL, SLEEPER } from './plan.mjs';
import { tape } from './reflectors.mjs';

const Z = SLEEPER.wall;
/** The rear window: half its width, lower and upper edge, radius of its corners. */
const WINDOW = { half: 0.40, low: 2.10, high: 2.52, r: 0.07 };

/** That outline, grown by so much on all sides. */
const pane = (grow = 0) => {
  const [x, low, high, r] = [WINDOW.half + grow, WINDOW.low - grow, WINDOW.high + grow, WINDOW.r + grow];
  return rounded([[-x, low, r], [x, low, r], [x, high, r], [-x, high, r]], { step: 0.32 });
};

/** The outline of the sleeper at the wall, half of it: x at each height, up to the middle of the roof. */
function halfSection() {
  const top = root((y) => cab(0, y, Z), 3, 4.2);
  const side = evenly(SILL + 0.005, 3.62, 8).map((y) => [root((x) => cab(x, y, Z), 0.8, 1.5), y]);
  const round = evenly(0.12, 1, 26).map((t) => { // round the corner and over the roof, as seen from inside
    const a = t * (Math.PI / 2);
    const at = (r) => [r * Math.cos(a), 3.4 + r * Math.sin(a)];
    const r = root((q) => cab(...at(q), Z), 0.3, 1.4);
    return at(r);
  });
  return [...side.filter(([, y]) => y < round[0][1] - 0.02), ...round.slice(0, -1), [0, top]];
}

/** The wall itself, painted like the truck, with pressed swages and the window set into it. */
function wall() {
  const half = halfSection().map(([x, y]) => [x - (x > 0 ? 0.012 : 0), y - 0.012]);
  const outline = [...half, ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const flatten = (points) => points.map(([x, y]) => new THREE.Vector2(x, y));
  shape.holes.push(new THREE.Path(flatten(pane())));
  const flat = put(new THREE.ShapeGeometry(shape, 1), 0, 0, Z, 0, Math.PI, 0); // turned round to look back; it is the same on both sides
  /** A broad, shallow swage that keeps the sheet from drumming. */
  const swage = (x, wide, y0, y1) => {
    const bulge = [[-1, 0], [-0.72, 0.55], [-0.4, 0.95], [0, 1], [0.4, 0.95], [0.72, 0.55], [1, 0]]; // [across, how far it stands out]
    return sheet([[y0, 0], [y0 + 0.05, 1], [y1 - 0.05, 1], [y1, 0]].map(([y, h]) => (
      bulge.map(([t, d]) => [x + t * wide, y, Z - 0.0004 - 0.016 * d * h]))), towards(0, 0, -1), 1.2);
  };
  const swages = [swage(0.62, 0.10, 1.17, 3.42), swage(0.95, 0.08, 1.17, 3.24)]; // the outer ones end below the tape
  const ring = (grow, z) => [...pane(grow), pane(grow)[0]].map(([x, y]) => [x, y, z]);
  const seal = sheet([ring(0.028, Z - 0.001), ring(0.020, Z - 0.012), ring(-0.012, Z - 0.012), ring(-0.018, Z + 0.004)], (_, n) => -n[2], 0.4);
  const glass = put(new THREE.ShapeGeometry(new THREE.Shape(flatten(pane())), 1), 0, 0, Z + 0.004, 0, Math.PI, 0);
  return { paint: [flat, ...both(swages)], rubber: [seal], glass: [glass] };
}

/**
 * Where the lines for the trailer come out behind the cab, and the rack on the wall that they are plugged into while there is no
 * trailer: the place of the electric cable, with the two air hoses APART to its left and right. The game draws the lines, because they
 * have to stretch when the trailer turns; it looks for the empty nodes lines_cab and lines_hook.
 */
export const LINES = { cab: [0.30, 1.925, Z - 0.195], hook: [-0.08, 1.33, Z - 0.075] };
const APART = 0.125;

/** The post that holds the lines up, with a clamp for each of them, and the rack. */
function holder() {
  const [x, y, z] = LINES.cab;
  const [back, half] = [z + 0.025, APART + 0.05];
  const post = tube([[x, FRAME.top, back], [x, y, back]], 0.014, { sides: 8, straight: true });
  const bar = tube([[x - half, y, back], [x + half, y, back]], 0.013, { sides: 8, straight: true });
  const stays = [-1, 1].map((s) => tube([[x + s * half, y, back], [x + s * half, y, Z]], 0.010, { sides: 6, straight: true }));
  const clamps = [-1, 0, 1].map((s) => put(new THREE.CylinderGeometry(0.021, 0.021, 0.034, 10).rotateX(Math.PI / 2), x + s * APART, y, z + 0.017));
  const [hx, hy, hz] = LINES.hook;
  const plugs = [-1, 0, 1].map((s) => put(new THREE.CylinderGeometry(0.026, 0.031, Z - hz, 10).rotateX(-Math.PI / 2), hx + s * APART, hy, (Z + hz) / 2));
  return { steel: [post, bar, ...stays], dark: [...clamps, box(0.40, 0.10, 0.014, hx, hy, Z - 0.007)], plugs };
}

/** Everything by material. */
export function wallParts() {
  const w = wall();
  const { steel, dark, plugs: [blue, plain, red] } = holder(); // from right to left
  const handle = (points) => tube(points, 0.0145, { sides: 8, steps: 14 });
  const upright = [[1.24, 0], [1.245, 0.055], [1.29, 0.068], [1.86, 0.068], [1.905, 0.055], [1.91, 0]]; // [height, how far from the wall]
  const level = [[0.36, 0], [0.355, 0.05], [0.31, 0.062], [-0.31, 0.062], [-0.355, 0.05], [-0.36, 0]]; // [x, the same]
  const handles = [handle(upright.map(([y, off]) => [0.76, y, Z - off])), handle(level.map(([x, off]) => [x, 2.66, Z - off]))];
  const lamp = turned([[0, 0.03], [0.05, 0.026], [0.062, 0.014], [0.064, -0.03]], 16, { facing: towards(1, 0, 0), crease: 0.5 })
    .rotateY(Math.PI / 2).translate(0, 2.83, Z - 0.05);
  // white tape marks the upper corners at night
  const corners = [tape('white', 0.30, 0.05, 0.004, 0.86, 3.60, Z - 0.003), tape('white', 0.05, 0.30, 0.004, 1.03, 3.42, Z - 0.003)];
  const braces = [1.30, 2.70, 3.34].flatMap((y) => beam([1.085, y, Z], [1.195, y, Z - 0.33], 0.045, 0.018));
  return {
    paint: paint(0xffffff, ...w.paint),
    gloss: w.glass,
    dull: [
      ...paint(HEX.rubber, ...w.rubber, ...dark), ...paint(0x9c1a16, red), ...paint(0x1a3f86, blue),
      ...paint(HEX.steel, plain, ...both(braces)), ...paint(HEX.plastic, lamp),
      // closes the shell from below; without the thick part in the middle one could look through between cab and frame
      ...paint(HEX.frame, box(1.78, 0.01, 3.02, 0, SILL + 0.012, -2.04), box(1.5, 0.10, 3.0, 0, SILL - 0.04, -2.03)),
    ],
    metal: paint(0xb4b8bb, ...handles, ...steel),
    reflector: both(corners),
  };
}
