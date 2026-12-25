// What the skin of the car is divided into: where it is cut, what every place on it belongs to, and what that is made of.
import { FLANGE } from './chassis.mjs';
import { outline } from '../shared/curves.mjs';
import * as LINES from './lines.mjs';
import { belt, cabin, crest, DOME, fromArch, inBowl, lower, outside, rocker, TUCK } from './shape.mjs';

const { BARS, VIEW } = LINES;

// ---------------------------------------------------------------- widths, metres
/**
 * The dark gaps between panels, and the strip on either side over which the paint gets darker towards the gap. The gap alone is
 * thinner than a pixel from the usual distance and would come out as a dotted line.
 */
export const GAP = 0.0025;
export const LIP = 0.0085;
/** Half the joint in the tail lamps where the boot lid opens. */
const SPLIT = 0.0015;
/** Round the windows: a metal strip outside, rubber, and the black print along the edge of the big windows. */
const STRIP = 0.009;
export const RUBBER = 0.012;
export const PRINT = 0.035;
/** Black frames of the lamps and grilles. */
const [TAIL_FRAME, HEAD_FRAME, GRILLE_FRAME, INTAKE_FRAME] = [0.005, 0.004, 0.012, 0.008];
export { TAIL_FRAME, HEAD_FRAME };
/** Forward of this the side windows are a black triangle that carries the mirror. */
const MIRROR = 0.68;

// ---------------------------------------------------------------- where to cut
export const arch = (p) => (p[0] > 0.6 ? fromArch(p[2], p[1]) : null);
/** Distance from a bar that divides the side windows; negative on it. */
export const bar = ([at, half]) => (z, y) => Math.abs(z - at + 0.1 * (y - 1)) - half;
export const inWindow = ([z, y]) => y > belt(z) + 0.005;
export const inTail = (q) => LINES.tailLamp(...q) < 0.001;
const inHead = (q) => LINES.headlamp(...q) < 0.001;

/** Joints between panels, and the zone each of them belongs to. */
export const SEAMS = Object.entries(LINES.SEAMS).flatMap(([view, list]) => (
  list.map((points) => ({ view: VIEW[view], line: outline(points, false), name: 'gap' }))));
SEAMS.push({ view: VIEW.side, line: outline(LINES.FLAP), name: 'flap' });

/** Everything else: [view, distance from a line, levels to cut at, where (everywhere if left out), length of the steps]. */
export const CUTS = [
  [VIEW.side, LINES.sideWindows, [STRIP, 0, -RUBBER]],
  ...Object.values(BARS).map((b) => [VIEW.side, bar(b), [0], (q) => inWindow(q) && Math.abs(q[0] - b[0]) < 0.3]),
  [VIEW.side, (z) => z - MIRROR, [0], (q) => LINES.sideWindows(...q) < STRIP + 0.001],
  [VIEW.top, LINES.windscreen, [0.005, 0, -PRINT]],
  [VIEW.top, LINES.rearWindow, [0.005, 0, -PRINT]],
  [VIEW.top, LINES.highLamp, [0]],
  [VIEW.top, LINES.sunroof, [0.004, 0]],
  [VIEW.top, LINES.cowl, [0]],
  [VIEW.tail, LINES.tailLamp, [0.003, 0, -TAIL_FRAME]],
  [VIEW.tail, LINES.tailLine, [0], inTail],
  [VIEW.tail, LINES.blockTop, [0], inTail],
  ...Object.values(LINES.tailBlocks).flat().map((w) => [VIEW.tail, (u) => u - w, [0], inTail]),
  [VIEW.tail, (w) => w - LINES.LID, [-SPLIT, SPLIT], inTail],
  [VIEW.tail, LINES.plateRecess, [0]],
  [VIEW.tail, (w, y) => y - LINES.diffuser(w), [0]],
  [VIEW.tail, LINES.catEyes, [0]],
  [VIEW.nose, LINES.headlamp, [0.003, 0, -HEAD_FRAME]],
  [VIEW.nose, LINES.browLine, [0], inHead],
  [VIEW.nose, LINES.underBrow, [0], (q) => inHead(q) && q[0] > 0.8],
  ...LINES.mainLights.map((l) => [VIEW.nose, l, [0.006, 0], inHead]),
  ...LINES.headBlocks.indicator.map((w) => [VIEW.nose, (u) => u - w, [0], inHead]),
  [VIEW.nose, LINES.upperGrille, [0]],
  [VIEW.nose, LINES.lowerGrille, [0, -GRILLE_FRAME]],
  ...LINES.grilleBars.map((h) => [VIEW.nose, (_, y) => y - h, [0], (q) => LINES.lowerGrille(...q) < 0.001]),
  [VIEW.nose, LINES.intake, [0, -INTAKE_FRAME]],
  // creases, and the bowls behind the door handles: nothing changes there, but the skin needs points along them
  [VIEW.side, (z, y) => (inBowl(z, y) - 1) * 0.026, [-0.012, -0.004, 0], (q) => inBowl(...q) < 1.6, 0.009],
  [VIEW.side, (z, y) => y - crest(z), [-0.005, 0, 0.005], ([z]) => z > -2.2 && z < 1.9],
  [VIEW.side, (z, y) => y - rocker(z), [-0.009, 0, 0.009], ([z]) => z > -1.1 && z < 1.1],
  [VIEW.tail, (w, y) => y - TUCK, [-0.006, 0, 0.006], ([w]) => w < 1.1],
  [VIEW.top, (x, z) => x - DOME.edge(z), [-1, -0.33, 0.33, 1].map((v) => v * DOME.half), ([, z]) => z > 0.95 && z < 2.33],
];

// ---------------------------------------------------------------- what a place belongs to; null = none of these
function sideZone(z, y) {
  if (y < belt(z)) return null;
  const d = LINES.sideWindows(z, y);
  if ((d < STRIP && z > MIRROR) || (d < 0 && Object.values(BARS).some((b) => bar(b)(z, y) < 0))) return 'pillar';
  if (d < -RUBBER) return 'glass';
  if (d < 0) return 'seal';
  return d < STRIP ? 'strip' : null;
}

function topZone(x, z) {
  for (const [line, glass] of [[LINES.windscreen, 'windscreen'], [LINES.rearWindow, 'glass']]) {
    const d = line(x, z);
    if (d < -PRINT) return glass;
    if (d < 0) return LINES.highLamp(x, z) < 0 ? 'highlamp' : 'print';
    if (d < 0.005) return 'seal';
  }
  const d = LINES.sunroof(x, z);
  if (d < 0.004) return d < 0 ? 'print' : 'seal';
  return LINES.cowl(x, z) < 0 ? 'cowl' : null;
}

/** Name of the block that lies `w` out from the middle of the car. */
export const block = (blocks, w) => Object.keys(blocks).find((name) => w > blocks[name][0] && w < blocks[name][1]);

function tailZone(w, y) {
  const d = LINES.tailLamp(w, y);
  if (d < 0) {
    if (d > -TAIL_FRAME || Math.abs(w - LINES.LID) < SPLIT) return 'bezel';
    if (LINES.tailLine(w, y) < 0) return 'taillight';
    return (LINES.blockTop(w, y) < 0 && block(LINES.tailBlocks, w)) || 'lampback';
  }
  if (d < 0.003) return 'gap';
  if (LINES.plateRecess(w, y) < 0) return 'plate';
  if (LINES.catEyes(w, y) < 0) return 'cateye';
  return y < LINES.diffuser(w) ? 'cladding' : null;
}

function headZone(w, y, d) {
  if (d > -HEAD_FRAME) return 'headframe';
  if (LINES.browLine(w, y) < 0) return 'headlight';
  const main = Math.min(...LINES.mainLights.map((l) => l(w, y)));
  if (main < 0.006) return main < 0 ? 'mainlight' : 'reflector';
  return LINES.underBrow(w, y) < 0 && w > 0.8 && block(LINES.headBlocks, w) ? 'frontindicator' : 'headback';
}

function noseZone(w, y) {
  const lamp = LINES.headlamp(w, y);
  if (lamp < 0.003) return lamp < 0 ? headZone(w, y, lamp) : 'gap';
  if (LINES.upperGrille(w, y) < 0) return 'upper';
  const grille = LINES.lowerGrille(w, y);
  if (grille < 0) {
    if (grille > -GRILLE_FRAME) return 'frame';
    if (y < LINES.grilleBars[0]) return 'opening';
    return LINES.grilleBars.some((h, k) => k % 2 === 0 && y > h && y < LINES.grilleBars[k + 1]) ? 'slat' : 'mesh';
  }
  const side = LINES.intake(w, y);
  return side < 0 ? (side > -INTAKE_FRAME ? 'frame' : 'opening') : null;
}

const BY_VIEW = [[VIEW.side, sideZone], [VIEW.top, topZone], [VIEW.tail, tailZone], [VIEW.nose, noseZone]];

/** The zone of a place on the skin with the normal n. */
export function zone(p, n) {
  if ((arch(p) ?? 1) < 0) return 'arch';
  for (const [view, name] of BY_VIEW) {
    const q = view(p, n);
    const found = q && name(...q);
    if (found) return found;
  }
  if (p[1] < LINES.cladding(p[2])) return 'cladding';
  for (const { view, line, name } of SEAMS) {
    const q = view(p, n);
    if (q && Math.abs(line(...q)) < GAP / 2) return name;
  }
  return 'paint';
}

// ---------------------------------------------------------------- what the zones are made of: see Skin.parts()
/** How much of the light behind the glass gets lost: little in front, more behind the front seats, hardly any over the lamps. */
const [CLEAR, TINTED] = [[1, 1, 1, 0.62], [1, 1, 1, 1]];
export const COVER = [1, 1, 1, 0.3];
/** Paint in the open, in hollows that get little light from the sky, and deep in the gaps between panels. */
const [OPEN, HOLLOW, DEEP] = [[1, 1, 1], [0.42, 0.42, 0.44], [0.62, 0.62, 0.63]];
/** Along the belt the doors end in a sharp edge; elsewhere the body flows into the cabin. */
const doorsOrBody = (x, y, z) => (z > -1.2 && z < 0.9 && y < belt(z) + 0.001 ? lower : outside)(x, y, z);

export const STYLES = {
  paint: { material: 'paint', tint: OPEN, normals: doorsOrBody },
  gap: { material: 'paint', tint: DEEP },
  flap: { material: 'paint', tint: DEEP },
  arch: { depth: FLANGE, wall: 'trim' },
  plate: { material: 'paint', depth: 0.024, wall: 'paint', tint: HOLLOW },
  cladding: { material: 'trim' },
  cowl: { material: 'trim', depth: 0.018, wall: 'trim' },
  cateye: { material: 'taillight' },
  // windows
  strip: { material: 'chrome', normals: cabin },
  seal: { material: 'trim', normals: cabin },
  pillar: { material: 'gloss', normals: cabin },
  print: { material: 'gloss', normals: cabin },
  highlamp: { material: 'brakelight', normals: cabin },
  glass: { material: 'glass', depth: 0.003, wall: 'trim', tint: TINTED, normals: cabin },
  windscreen: { material: 'glass', depth: 0.003, wall: 'trim', tint: CLEAR, normals: cabin },
  // tail lamps; dull walls, or their upper sides would flash in the sun
  bezel: { material: 'gloss' },
  lampback: { material: 'gloss', depth: 0.016, wall: 'trim' },
  taillight: { material: 'taillight', depth: 0.005, wall: 'trim' },
  brakelight: { material: 'brakelight', depth: 0.009, wall: 'trim' },
  indicator: { material: 'indicator', depth: 0.009, wall: 'trim' },
  reverselight: { material: 'reverselight', depth: 0.009, wall: 'trim' },
  // headlamps
  headframe: { material: 'gloss' },
  headback: { material: 'gloss', depth: 0.034, wall: 'trim' },
  headlight: { material: 'headlight', depth: 0.010, wall: 'gloss' },
  mainlight: { material: 'headlight', depth: 0.024, wall: 'chrome' },
  reflector: { material: 'chrome', depth: 0.014, wall: 'gloss' },
  frontindicator: { material: 'indicator', depth: 0.018, wall: 'gloss' },
  // grilles; only the slats shine
  upper: { material: 'gloss', depth: 0.008, wall: 'trim' },
  frame: { material: 'gloss', depth: 0.004, wall: 'trim' },
  opening: { material: 'trim', depth: 0.045, wall: 'trim' },
  slat: { material: 'gloss', depth: 0.016, wall: 'gloss' },
  mesh: { material: 'trim', depth: 0.045, wall: 'gloss' },
};
