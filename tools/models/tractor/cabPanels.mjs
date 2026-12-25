// What the shell of cab, sleeper and roof is divided into: windows, doors, the joints between the panels, and the rubber edge of
// the side fairings. The lines are flat drawings, as seen from one side; see VIEW.
import { closed, curve, ease, evenly, outline, rounded } from '../shared/curves.mjs';
import { hang } from '../shared/hang.mjs';
import { across } from '../shared/panels.mjs';
import { panelled } from '../shared/shells.mjs';
import { Skin } from '../shared/skin.mjs';
import { thin } from '../shared/thin.mjs';
import { belt, CAP, cab, LINED, lining } from './cabShape.mjs';
import { COLOUR } from './colours.mjs';
import { GAP, LIMITS, TINT } from './finish.mjs';
import { SILL, SLEEPER } from './plan.mjs';

/** Each turns a point and its normal into a place on a drawing, or null if it cannot be seen from there. */
export const VIEW = {
  side: (p, n) => (n[0] > 0.2 ? [p[2], p[1]] : null), // from the left: [z, y]
  front: (p, n) => (n[2] > 0.25 && p[1] > 1.95 && p[2] > -1.3 ? [p[0], p[1]] : null), // [x, y]
  top: (p, n) => (n[1] > 0.3 && p[2] < -1.3 ? [p[2], p[0]] : null), // [z, x]
};

// ---------------------------------------------------------------- windows
/** Rubber round the windows, and the black print along the edge of the windshield, metres. */
const [SEAL, PRINT] = [0.016, 0.045];
const windshield = outline(closed(rounded([
  [0, 2.704], [0.5, 2.700], [0.886, 2.684, 0.085], [0.900, 2.072, 0.06], [0.5, 2.072], [0, 2.072],
], { closed: false })));
const doorWindow = outline(rounded([
  [-0.588, 1.948, 0.045], [-0.890, 2.602, 0.10], [-1.10, 2.646, 0.14], [-1.612, 2.646, 0.055], [-1.60, 2.038, 0.05],
]));
const bunkWindow = outline(rounded([[-2.62, 2.10, 0.06], [-2.62, 2.47, 0.06], [-3.20, 2.47, 0.06], [-3.20, 2.10, 0.06]]));
/** For the lining inside, which has the same openings. */
export const FRAMES = { windshield, doorWindow, bunkWindow, SEAL, PRINT };
/** So far inside the sheet lies the glass, metres. */
export const GLASS = { windshield: 0.004, door: 0.012 };

// ---------------------------------------------------------------- joints
/** The door: it is cut back at the lower front corner, over the wheel. */
const door = outline(rounded([
  [-0.822, 2.684, 0.03], [-0.538, 1.93, 0.25], [-0.538, 1.50, 0.12], [-0.83, 1.118, 0.10], [-1.700, 1.118, 0.035], [-1.700, 2.684, 0.05],
]));
const luggageDoor = outline(rounded([[-2.60, 1.27, 0.09], [-2.60, 1.74, 0.09], [-3.29, 1.74, 0.09], [-3.29, 1.27, 0.09]]));
/** The upright joints, z, and the one that runs round the cab under the roof, y. */
const JOINT = { sleeper: -2.085, fairing: -3.502, roof: CAP - 0.022 };
const upright = (z, to) => outline(evenly(SILL - 0.02, to, 24).map((y) => [z, y]), false);
const SEAMS = [
  { view: VIEW.side, line: door },
  { view: VIEW.side, line: luggageDoor },
  { view: VIEW.side, line: upright(JOINT.sleeper, JOINT.roof) },
  { view: VIEW.side, line: upright(JOINT.fairing, 4) },
  { view: VIEW.top, line: outline(evenly(1.2, -0.1, 12).map((x) => [JOINT.fairing, x]), false) },
  { view: VIEW.side, line: outline(evenly(-0.6, JOINT.fairing, 30).map((z) => [z, JOINT.roof]), false) },
  { view: VIEW.front, line: outline(evenly(1.05, -0.1, 12).map((x) => [x, JOINT.roof]), false) },
];

/** Where the side fairings end: z at a height. Their last few centimetres are a rubber lip. */
const trailing = curve([[1.0, -4.022], [1.6, -4.066], [2.3, -4.092], [3.0, -4.088], [3.6, -4.058], [4.05, -4.012]]);
const LIP = 0.05;
/** The side fairings are open below; in front of them the shell has a floor. */
const OPEN_FROM = SLEEPER.wall - 0.03;
/** Thickness of the side fairings. */
const THICK = 0.032;

/** What the hood hides is left out, or it would show in the wheel housings: ahead of this and below that. */
const HIDDEN = { z: -0.43, y: 1.93 };
const hidden = ([, y, z]) => z > HIDDEN.z && y < HIDDEN.y;
function cutHidden(skin) {
  skin.cut(([, y, z]) => (y < HIDDEN.y + 0.1 ? z - HIDDEN.z : null));
  skin.cut(([, y, z]) => (z > HIDDEN.z - 0.2 ? y - HIDDEN.y : null));
}

function zone(p, n) {
  const [, y, z] = p;
  if (hidden(p)) return 'hidden';
  if (z < trailing(y) || (z < OPEN_FROM && y < SILL + 0.012)) return 'open';
  if (z < trailing(y) + LIP) return 'lip';
  if (n[1] < -0.8 && y < SILL + 0.1) return 'sill';
  const front = VIEW.front(p, n);
  if (front) {
    const d = windshield(...front);
    if (d < -PRINT) return 'windshield';
    if (d < 0) return 'print';
    if (d < 0.008) return 'seal';
  }
  const side = VIEW.side(p, n);
  if (side) {
    for (const [line, glass] of [[doorWindow, 'doorGlass'], [bunkWindow, 'bunkGlass']]) {
      const d = line(...side);
      if (d < 0) return d < -SEAL ? glass : 'seal';
    }
  }
  for (const { view, line } of SEAMS) {
    const q = view(p, n);
    if (q && Math.abs(line(...q)) < GAP.gap / 2) return 'gap';
  }
  return 'paint';
}

const STYLES = {
  paint: { material: 'paint', tint: TINT.open },
  gap: { material: 'paint', tint: TINT.gap },
  sill: { material: 'dull', tint: COLOUR.frame },
  hidden: {},
  open: { depth: THICK + 0.004, wall: 'dull', tint: COLOUR.rubber }, // a little past the lining, so that no light shows between them
  lip: { material: 'dull', tint: COLOUR.rubber },
  seal: { material: 'dull', tint: COLOUR.rubber },
  print: { material: 'gloss' },
  windshield: { material: 'glass', depth: GLASS.windshield, wall: 'dull', wallTint: COLOUR.rubber, tint: [1, 1, 1, 0.34] },
  doorGlass: { material: 'glass', depth: GLASS.door, wall: 'dull', wallTint: COLOUR.rubber, tint: [1, 1, 1, 0.42] },
  bunkGlass: { material: 'glass', depth: GLASS.door, wall: 'dull', wallTint: COLOUR.rubber, tint: [1, 1, 1, 0.8] },
};

/** The net: one row across the truck at each of these places, close together where the shell bends. */
export function cabNet() {
  const at = [
    ...evenly(-0.24, -1.0, 17), ...evenly(-1.08, -2.2, 14), ...evenly(-2.3, -3.42, 10), -3.48, -3.502, -3.52, ...evenly(-3.6, -4.14, 6),
  ];
  const net = new Skin(cab).net(hang(cab, at.map((z) => ({ at: [0, z], to: [1, 0], eye: 1.4 })), { angle: -0.39, far: 2, cells: 34 }));
  return net.refine({ angle: 0.11, shortest: () => 0.01, longest: () => 0.2 });
}

/** Little light gets under the edge of the roof where it hangs over the doors. */
const shade = ([, y], n) => (y > CAP - 0.1 ? 1 - 0.65 * ease(0.1, -0.7, n[1]) : 1);

/** The shell in its colours: [left, right], each [[geometry, material name], ...]. */
export function cabPanels(net) {
  const ledge = ([z]) => z > -3.6;
  const doors = ([z]) => z > -2.03;
  return panelled(net.copy(), {
    cuts: [
      [VIEW.front, windshield, [0.008, 0, -PRINT]],
      [VIEW.side, doorWindow, [0, -SEAL]],
      [VIEW.side, bunkWindow, [0, -SEAL]],
      // points along the ledge of the roof cap and the crease of the doors keep reflections from fraying there
      [VIEW.side, (z, y) => y - CAP, [-0.010, 0.004, 0.018, 0.036], ledge],
      [VIEW.side, (z, y) => y - belt(z), [-0.052, -0.038, -0.025, -0.012, 0.002], doors],
      cutHidden,
      (skin) => skin.cut((p, n) => (p[1] < SILL + 0.12 ? n[1] + 0.8 : null)),
      (skin) => skin.cut((p) => p[2] - trailing(p[1])),
      (skin) => skin.cut((p) => p[2] - trailing(p[1]) - LIP),
      (skin) => skin.cut((p) => (p[2] < OPEN_FROM + 0.05 ? p[1] - SILL - 0.012 : null)),
      (skin) => skin.cut((p) => (p[1] < SILL + 0.02 ? p[2] - OPEN_FROM : null)),
    ],
    seams: SEAMS, gap: GAP, zone, styles: STYLES, shade, limits: LIMITS,
  });
}

/** The inside of the side fairings, seen from behind: the same shape a little further in, dark. */
export function fairingLining(net) {
  const skin = net.copy().keep(([, , z]) => z < -3.42);
  skin.cut((p) => p[2] - trailing(p[1]));
  skin.cut((p) => p[2] - SLEEPER.wall);
  skin.cut((p) => p[1] - SILL - 0.012);
  const sort = ([, y, z]) => (z < trailing(y) || z > SLEEPER.wall || y < SILL + 0.012 ? 'away' : 'lining');
  const zones = thin(skin, skin.t.map((t) => sort(skin.middle(t)[0])), { off: 0.003, line: 0.001, bend: () => 0.12, depth: () => THICK });
  return skin.parts(zones, { away: {}, lining: { material: 'dull', depth: THICK, inward: true, tint: COLOUR.composite } });
}

/** For the plain cabin: the inside of the cab above the belt, with the same windows cut out, back to the curtain. The left half. */
export function cabLining() {
  const [FROM, TO] = [-0.30, -2.02];
  const at = [...evenly(FROM, -1.0, 13), ...evenly(-1.1, TO, 8)].map((z) => ({ at: [0, z], to: [1, 0], eye: 2.0 }));
  const skin = new Skin(lining).net(hang(lining, at, { angle: -0.10, far: 2, cells: 22 }));
  skin.refine({ angle: 0.2, shortest: () => 0.02, longest: () => 0.25 });
  across(skin, VIEW.front, windshield, [-PRINT]);
  across(skin, VIEW.side, doorWindow, [-SEAL]);
  const sort = (p, n) => {
    const [front, side] = [VIEW.front(p, n), VIEW.side(p, n)];
    if (front && windshield(...front) < -PRINT) return 'windshield';
    return side && doorWindow(...side) < -SEAL ? 'doorWindow' : 'lining';
  };
  const limits = { off: 0.004, line: 0.002, bend: (name) => (name === 'lining' ? 0.2 : 1), depth: () => 0 };
  const zones = thin(skin, skin.t.map((t) => sort(...skin.middle(t))), limits);
  const behind = (glass) => ({ depth: glass + 0.001 - LINED }); // from the edge of the hole a wall leads out to the glass
  return skin.parts(zones, {
    windshield: behind(GLASS.windshield), doorWindow: behind(GLASS.door), lining: { material: 'lining', inward: true, wall: 'lining' },
  });
}
