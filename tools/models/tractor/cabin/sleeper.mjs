// Behind the seats: the curtain, half open, and what one sees of the sleeper through the gap: walls with their windows, lockers, the bunk.
import { THREE } from '../../lib.mjs';
import { both, tube } from '../../shared/bars.mjs';
import { evenly, lerp, root } from '../../shared/curves.mjs';
import { sheet, towards } from '../../shared/solids.mjs';
import { FRAMES, GLASS } from '../cabPanels.mjs';
import { cab, flank } from '../cabShape.mjs';
import { SLEEPER } from '../plan.mjs';
import { Kit } from './kit.mjs';
import { made } from './looks.mjs';
import { BACK, FLOOR } from './plan.mjs';
import { around, block, circle, facing, knob, on, padded, placed, rectangle } from './shapes.mjs';

/** The lining lies this far inside the sheet, metres; the back wall and the front of the bunk, z. */
const [LINED, WALL, BUNK] = [0.05, SLEEPER.wall + 0.05, -2.62];
/** Windows beside the bunk, as in ../cabPanels.mjs: from and to along the side, lower and upper edge. */
const WINDOW = { from: -2.62, to: -3.20, low: 2.10, high: 2.47 };

/** Half a section of the lining at z, up from the floor and over the roof to the middle: [x, y]. The lower edge of the window is point 3. */
function section(z) {
  const middle = 3.0; // from this height on it is followed round a point in the middle of the truck
  const side = [FLOOR, 1.5, 1.8, WINDOW.low, WINDOW.high, 2.75, middle].map((y) => [flank(y, z) - LINED, y]);
  const over = evenly(0.10, 1, 12).map((t) => {
    const [c, s] = [Math.cos((t * Math.PI) / 2), Math.sin((t * Math.PI) / 2)];
    const r = root((q) => cab(q * c, middle + q * s, z) + LINED, 0.2, 1.4);
    return [Math.max(0, r * c), middle + r * s];
  });
  return [...side, ...over];
}

/** A flat wall that fills a section at z and looks ahead, above the height `low`. */
function wall(half, z, low = FLOOR) {
  const upper = half.filter(([, y]) => y > low);
  const edge = [[upper[0][0], low], ...upper];
  const outline = [...edge, ...edge.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
  return new THREE.ShapeGeometry(new THREE.Shape(outline.map((p) => new THREE.Vector2(...p))), 1).translate(0, 0, z);
}

function walls() {
  const { from, to, low, high } = WINDOW;
  const rows = [...evenly(BACK - 0.02, from, 4), ...evenly(from, to, 3).slice(1), WALL].map((z) => section(z).map(([x, y]) => [x, y, z]));
  const inwards = (p, n) => -n[0] * p[0] - n[1] * (p[1] - 2.3);
  // four pieces round the window, which lies between rows 4 and 7
  const beside = rows.slice(4, 8);
  const pieces = [rows.slice(0, 5), rows.slice(7), beside.map((r) => r.slice(0, 4)), beside.map((r) => r.slice(4))].map((r) => sheet(r, inwards, 0.6));
  const loop = [[from, low], [to, low], [to, high], [from, high], [from, low]];
  const reveal = sheet([LINED, 0.012].map((out) => loop.map(([z, y]) => [flank(y, z) - out, y, z])), (p, n) => (
    -(n[1] * (p[1] - (low + high) / 2) + n[2] * (p[2] - (from + to) / 2))), 0.3);
  // rubber round the glass, over the edge of the sheet
  const rubber = around(rectangle(from - to + 0.06, high - low + 0.06, 0.09, 6), [[0, 0], [0.03 + FRAMES.SEAL, 0]], { lid: null });
  const place = facing([flank((low + high) / 2, (from + to) / 2) - GLASS.door - 0.0015, (low + high) / 2, (from + to) / 2], { turn: -Math.PI / 2 });
  return [
    ...made('cloth', 'linen', both(pieces), wall(section(WALL), WALL + 0.002)), ...made('hard', 'charcoal', both([reveal])),
    ...made('rubber', 'night', both(placed(place, rubber))),
  ];
}

/** A curtain between two places on its rail, x, in so many folds. The closer it is pushed together, the deeper they are. */
function drape(from, to, folds, deep) {
  const [low, high] = [FLOOR + 0.02, 3.07];
  const rows = evenly(0, 1, folds * 6).map((t) => {
    const a = t * folds * 2 * Math.PI;
    return [low, low + 0.5, 2.0, 2.7, high - 0.06, high].map((y, k) => {
      const loose = 1 - (0.55 * (y - low)) / (high - low); // it hangs wider at the bottom than under the rail
      const sway = 0.010 * Math.sin(a * 0.31 + k * 0.9);
      return [lerp(from, to, t) + 0.35 * deep * Math.sin(2 * a) * loose, y, BACK + (deep * Math.cos(a) + sway) * loose];
    });
  });
  return sheet(rows, towards(0, 0, 1), 1.1);
}

/** A place that faces the front of the truck. */
const ahead = (x, y, z) => facing([x, y, z], { turn: Math.PI });

/** The curtain is drawn behind the driver and pushed together behind the passenger. Its rail hangs under a row of lockers. */
function opening(kit) {
  kit.interior.push(...made('cloth', 'curtain', drape(1.06, 0.16, 11, 0.024), drape(-0.80, -1.05, 7, 0.036)));
  kit.interior.push(...made('satin', 'dim', tube([[-1.10, 3.085, BACK], [1.10, 3.085, BACK]], 0.011, { sides: 10, straight: true })));
  const low = 3.10;
  kit.interior.push(...made('hard', 'oat', wall(section(BACK - 0.01), BACK - 0.01, low)));
  kit.add(facing([0, low, BACK - 0.16], { lean: -Math.PI / 2 }), 'hard', 'oat', new THREE.PlaneGeometry(2.1, 0.30)); // from below
  for (const x of [-0.62, 0, 0.62]) {
    kit.add(ahead(x, low + 0.135, BACK - 0.01), 'hard', 'oat', block(0.58, 0.22, 0.012, { r: 0.018, e: 0.005 }));
    kit.add(ahead(x, low + 0.060, BACK), 'satin', 'dim', block(0.09, 0.016, 0.012, { r: 0.006, e: 0.004 }));
  }
}

/** The bunk on its box with two doors: mattress, blanket, pillow, and a lamp on the wall behind it. */
function bunk(kit) {
  const [wide, deep] = [2.18, BUNK - WALL];
  kit.add(ahead(0, 1.40, BUNK + 0.01), 'hard', 'slate', new THREE.PlaneGeometry(wide, 0.42));
  kit.add(facing([0, 1.61, (BUNK + WALL) / 2], { lean: Math.PI / 2 }), 'hard', 'slate', new THREE.PlaneGeometry(wide, deep + 0.02));
  for (const x of [-0.36, 0.36]) {
    kit.add(ahead(x, 1.41, BUNK + 0.01), 'hard', 'slate', block(0.68, 0.34, 0.008, { r: 0.014, e: 0.003 }));
    kit.add(ahead(x, 1.52, BUNK + 0.018), 'satin', 'dim', block(0.10, 0.018, 0.010, { r: 0.006, e: 0.003 }));
  }
  const at = (x, y, z) => new THREE.Matrix4().setPosition(x, 1.70 + y, (BUNK + WALL) / 2 + z);
  const lines = (...counts) => counts.map((n) => evenly(-1, 1, n));
  const hidden = (x, y, z) => y === -1 || z === -1; // from below and behind
  kit.add(at(0, 0, 0.01), 'cloth', 0xb9b3a6, padded(wide - 0.02, 0.17, deep - 0.02, { plump: 14, lines: lines(4, 3, 4), hidden }));
  const rumpled = (x, y, z) => [x, y + (y > 0 ? 0.008 * Math.sin(x * 9 + z * 5) + 0.006 * Math.sin(z * 17 - x * 4) : 0), z];
  kit.add(at(0.24, 0.018, 0.022), 'cloth', 0x7d5a45, padded(1.52, 0.175, deep + 0.02, { plump: 12, lines: lines(12, 2, 6), form: rumpled, hidden }));
  kit.add(at(-0.80, 0.135, 0.03), 'cloth', 0xd6d1c5, padded(0.36, 0.13, 0.58, { plump: 2.8, lines: lines(6, 4, 7), hidden }));
  kit.add(ahead(0, 2.62, WALL), 'smooth', 'milk', around(circle(0.06, 28), [[0, 0], [0, 0.012], [0.006, 0.018]], { lid: 0.006 }));
}

/** Tall lockers on both sides of the way to the bunk, each with two doors. */
function lockers(kit) {
  for (const s of [1, -1]) {
    const side = facing([s * 0.80, 1.98, -2.33], { turn: (-s * Math.PI) / 2 });
    kit.add(side, 'hard', 'oat', block(0.46, 1.56, 0.03, { r: 0.01, e: 0.004 }));
    for (const [y, high, grip] of [[0.38, 0.74, 0.30], [-0.385, 0.74, -0.30]]) {
      kit.add(on(side, 0, y, 0.03), 'hard', 'oat', block(0.40, high, 0.014, { r: 0.018, e: 0.006 }));
      kit.add(on(side, s * 0.15, grip, 0.044), 'satin', 'dim', knob(0.012, 0.010, { sides: 16 }));
    }
  }
}

export function sleeper() {
  const kit = new Kit();
  kit.interior.push(...walls());
  for (const group of [opening, lockers, bunk]) group(kit);
  return kit.interior;
}

/** What closes the side between door and curtain, up to the belt. For the left side. */
export function pillar() {
  const rows = [[-1.672, 0.030], ...[-1.70, ...evenly(-1.76, BACK - 0.03, 4)].map((z) => [z, 0.056])].map(([z, out]) => (
    [FLOOR, 1.32, 1.6, 1.85, 2.07, 2.20].map((y) => [flank(y, z) - out, y, z])));
  return made('hard', 'slate', sheet(rows, towards(-1, 0, 0), 0.6));
}
