// The lining of roof and pillars with the frames of the doors, all of it folded from the skin of the bodywork: the same shape a little further in, with the same windows.
// Its edges are rolled over towards the glass, so nothing in the driver's view ends in a sharp sheet.
import { blend, ease, lerp, outline, rounded } from '../../shared/curves.mjs';
import { between, folded, steps } from '../../shared/folded.mjs';
import { across } from '../../shared/panels.mjs';
import { thin } from '../../shared/thin.mjs';
import { BLADE, POST, WINDOWS } from '../body.mjs';
import { shape } from '../shape.mjs';
import { HEX, surfaces } from './plan.mjs';

/** Thickness of roof and pillars, metres. */
export const THICK = 0.032;
/** Width of the seal round a side window and of the black print on the others, as they are seen from outside. */
const [RUBBER, PRINT, BACK_PRINT] = [0.013, 0.035, 0.028];
/** Width of the frame of a door round its window, and of the rubber seal round the frame. */
const [FRAME, SEAL] = [0.024, 0.011];
/** From inside one looks at the edges of the windows aslant, past the lining: so all openings are so much smaller than the glass, and the post between the doors is so much wider. */
const [LESS, WIDER] = [0.007, 0.012];
/** So much of the black print along the edge of the big windows can be seen from inside; the lining hides the rest. */
const SHOWN = 0.022;

const blade = outline(rounded(BLADE));
/** Distance from the glass of the nearest side window, seen from the side: negative on the glass. */
const fromSide = (z, y) => {
  const [at, half, slant] = POST;
  const foot = shape.belt(z) + 0.014;
  return blend(0.022, WINDOWS.side.line(z, y) + RUBBER + LESS, half + WIDER - Math.abs(z - at + slant * (y - foot)), LESS - blade(z, y));
};
const { side: besides, windshield: ahead, back: behind } = shape.views;
const fromFront = (x, y) => WINDOWS.front.line(x, y) + PRINT + LESS;
const fromBack = (x, y) => WINDOWS.back.line(x, y) + BACK_PRINT + LESS;

const NOWHERE = 1;
/** Distances of a place from the windows on the sides, and from the two big ones; far away from those that cannot be seen from there. */
function distances(p, n) {
  const [q, f, b] = [n[0] > 0.2 ? besides(p, n) : null, ahead(p, n), behind(p, n)];
  return [q ? fromSide(...q) : NOWHERE, f ? fromFront(...f) : b ? fromBack(...b) : NOWHERE];
}

/** Where the big windows come down to the dashboard, and to the tailgate. */
const bow = (x, by) => by * (Math.min(x, 0.6) / 0.65) ** 2;
const atFoot = ([x, y, z]) => (z > 0 ? y < 1.32 && z > shape.wind(1.275) - bow(x, shape.d.bow.front) : y < 1.42 && -z > shape.back(1.350) - bow(x, shape.d.bow.rear));
/** The pillars beside the windshield stand in a foot of black plastic that ends at this height. */
const FOOT = { high: 1.268, from: 0.42 };
/** Positive where there is a lining: in the cabin above the doors, but not at the feet of the big windows. */
const inCabin = (p) => (p[1] < 1.15 || atFoot(p) ? null : shape.lower(...p) - 0.003);

/** A share of the way from 0 to 1 that stays 0 and 1 for a hundredth at both ends: the lines between two zones are only exact to some hundredths of a millimetre. */
const calm = (t) => Math.min(1, Math.max(0, (t - 0.01) / 0.98));
/** Steep at first and level at the end, like a quarter of a circle. */
const roll = (t) => Math.sqrt(1 - (1 - calm(t)) ** 2);

/** How far each kind of surface lies below the skin, by the distances from the windows beside and ahead. */
const DEPTH = {
  frame: (side) => lerp(0.0028, 0.013, ease(0, 0.0065, side)),
  seal: (side) => {
    const t = calm((side - FRAME) / SEAL);
    return lerp(0.013, 0.019, t) + 0.0095 * Math.max(0, Math.sin(Math.PI * t)) ** 0.8;
  },
  print: (side, top) => lerp(0.0028, 0.0042, ease(0, 0.012, top)) + 0.0058 * ease(0.012, SHOWN, top), // in the end as deep as the shell, or a crack would open between them
  shell: () => 0.010, // the back of the bodywork round the cabin: what one would see through the gaps between dashboard and doors. Behind the lamps of the tail it lies deeper
  lining: (side, top) => Math.min(lerp(0.019, THICK, roll((side - FRAME - SEAL) / 0.015)), lerp(0.0100, THICK, roll((top - SHOWN) / 0.022))),
};
const deep = (name, p, n) => DEPTH[name](...distances(p, n)) + (name === 'shell' && p[2] < -1.9 ? 0.016 : 0);
const LOOKS = { frame: ['hard', HEX.plastic], seal: ['rubber', HEX.rubber], print: ['gloss', HEX.gloss], lining: ['cloth', HEX.lining], shell: ['rubber', HEX.rubber] };

/** Distances from the windows between which the edges of the lining roll over and the seal bulges. */
const [F, S] = [FRAME, FRAME + SEAL];
const [AT_SIDE, AT_TOP] = [[0, 0.0055, F, F + SEAL * 0.3, F + SEAL * 0.7, S, S + 0.005, S + 0.015], [0, 0.012, SHOWN, SHOWN + 0.004, SHOWN + 0.011, SHOWN + 0.022]];
/** Behind this place, metres, nobody is near enough to see a dent in the edge of the lining. */
const CLOSE = -0.55;

/** The zone of a place at such distances from the windows; `inside` is what inCabin() says about it. */
function look(p, side, top, inside) {
  if (top < 0) return 'away';
  if ((top < SHOWN && top < side) || (top < 0.18 && atFoot(p))) return 'print';
  if (side < 0) return 'away';
  if (p[1] < FOOT.high && p[2] > FOOT.from && (inside ?? -1) > 0) return 'print';
  if ((inside ?? -1) < 0) return p[1] > 1.12 && p[2] < 0.92 && p[2] > -2.45 ? 'shell' : 'away';
  return side < FRAME ? 'frame' : side < FRAME + SEAL ? 'seal' : 'lining';
}

/** The zone of every triangle, and its band: bands are kept apart when points are taken away, or the rolled edges would get dents. */
function zonesOf(skin) {
  const values = (p, n) => [...distances(p, n), inCabin(p)];
  const corners = skin.p.map((p, k) => values(p, skin.n[k]));
  const band = (levels, d) => levels.findIndex((level) => d < level);
  return skin.t.map((t) => {
    const [p, n] = skin.middle(t);
    const middle = values(p, n);
    const [side, top, inside] = [AT_SIDE, AT_TOP, [0]].map((levels, i) => between(levels, t.map((k) => corners[k][i]), middle[i]));
    const name = look(p, side, top, inside);
    if (name === 'print' || name === 'away' || p[2] < CLOSE) return name;
    return `${name} ${top < SHOWN + 0.022 ? `t${band(AT_TOP, top)}` : band(AT_SIDE, side)}`;
  });
}

/** One side of the lining as geometries, for the left; the right side is a mirror image. `bare` is the skin of the bodywork before anything was cut into it. */
export function linings(bare) {
  const skin = bare.copy().keep(([, y]) => y > 1.08);
  skin.cut(inCabin);
  skin.cut((p) => (p[2] > FOOT.from && p[1] < 1.35 ? p[1] - FOOT.high : null));
  across(skin, (p, n) => (n[0] > 0.2 ? besides(p, n) : null), fromSide, AT_SIDE, ([, y]) => y > 1.15, 0.02);
  across(skin, ahead, fromFront, AT_TOP, undefined, 0.02);
  across(skin, behind, fromBack, AT_TOP, undefined, 0.03);
  const limits = { off: 0.0014, line: 0.0007, bend: () => 0.09, depth: (name) => (name === 'away' ? 0 : THICK) };
  const zones = thin(skin, zonesOf(skin), limits).map((name) => name.split(' ')[0]);
  return [
    ...Object.keys(DEPTH).flatMap((name) => surfaces.of(...LOOKS[name], folded(skin, skin.t.filter((_, k) => zones[k] === name), (p, n) => deep(name, p, n)))),
    ...surfaces.of(...LOOKS.shell, steps(skin, zones, deep)),
  ];
}
