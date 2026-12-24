// The skin of the car: takes the net, cuts it into the zones of zones.mjs and thins it out again.
import { ease } from './curves.mjs';
import * as LINES from './lines.mjs';
import { LEDGE } from './shape.mjs';
import { slope, vec } from './skin.mjs';
import { thin } from './thin.mjs';
import { arch, block, CUTS, GAP, inTail, LIP, SEAMS, STYLES, zone } from './zones.mjs';

const { VIEW } = LINES;
/** At the gaps between panels: brightness of the paint, and how far the sheet is rolled over. More would catch the sun as sparks. */
const AT_GAP = { shade: 0.36, roll: 0.2 };
/** Lines are cut in steps of this length, metres; those with small round corners in shorter ones. */
const [STEP, FINE_STEP] = [0.03, 0.015];
/** How far the thinned-out skin may be off, metres, and its normals, radians. Holes and black plastic reflect nothing. */
const LIMITS = { off: 0.0008, line: 0.0005 };
const PRECISION = { paint: 0.014, glass: 0.028, trim: 1, undefined: 1 };
const OTHERS = 0.08;

/** Cuts along a line drawn in one of the views, at several distances from it. */
export function across(skin, view, line, levels, where = () => true, step = line.closed ? FINE_STEP : STEP) {
  for (const level of levels) {
    skin.cut((p, n) => {
      const q = view(p, n);
      return q && where(q) ? line(...q) - level : null;
    }, step);
  }
}

/**
 * Along narrow bends reflections break off sharply, and they look ragged unless rows of points run along the bend. So the skin
 * is cut where it leans back by certain amounts: at the edge of the boot lid, and on the ledge of the bumper.
 */
function bends(skin) {
  const near = ([, y, z]) => z < -2.05 && (y > 1.0 || (y > LEDGE - 0.06 && y < LEDGE + 0.09));
  for (const lean of [0.12, 0.35, 0.6, 0.8, 0.93]) skin.cut((p, n) => (near(p) ? n[1] - lean : null));
}

/** Gives the coloured lenses at the back horizontal ribs, which break up what they reflect. */
function ribs(skin) {
  const [FROM, TO, RIB] = [0.812, 0.905, 0.0115]; // heights, and the distance from crest to groove
  const inBlock = (q) => inTail(q) && LINES.blockTop(...q) < 0.001 && !!block(LINES.tailBlocks, q[0]);
  for (let k = 0; FROM + k * RIB < TO; k++) {
    const line = skin.cut((p, n) => {
      const q = VIEW.tail(p, n);
      return q && inBlock(q) ? q[1] - FROM - k * RIB : null;
    });
    for (const i of line) {
      const [a, b, c] = skin.n[i];
      skin.bent.set(i, vec.unit([a, b + (k % 2 ? 0.42 : -0.42), c]));
    }
  }
}

/** Cuts a gap between two panels, rolls the edges of both over a little and darkens the paint towards it. */
function seam(skin, { view, line, name }) {
  const [a, b, c, d] = line.box;
  const REACH = 0.2; // metres round the line, more than the longest side of a triangle
  const place = (p, n) => {
    const q = view(p, n);
    return q && q[0] > a - REACH && q[0] < b + REACH && q[1] > c - REACH && q[1] < d + REACH ? q : null;
  };
  /** Distance from a parallel on both sides of the line. */
  const beside = (off) => (p, n) => {
    const q = place(p, n);
    return q && Math.abs(line(...q)) - off;
  };
  skin.cut((p, n) => {
    const q = place(p, n);
    return q && line(...q, true);
  }, FINE_STEP);
  skin.cut(beside(GAP / 2), FINE_STEP);
  skin.cut(beside(GAP / 2 + LIP), FINE_STEP);
  skin.p.forEach((p, k) => {
    const n = skin.n[k];
    const far = beside(GAP / 2)(p, n);
    if (far === null || far > LIP) return;
    const near = 1 - Math.max(0, far) / LIP; // 1 at the edge of the gap and in it
    const shade = 1 - (1 - AT_GAP.shade) * near;
    if (shade > (skin.shade.get(k) ?? 1)) return; // another gap is closer
    skin.shade.set(k, shade);
    if (name === 'flap') skin.leftOnly.add(k);
    if (far < -1e-4) return;
    const away = slope((x, y, z) => beside(0)([x, y, z], n) ?? 0, p);
    const flat = vec.unit(away.map((v, i) => v - n[i] * vec.dot(away, n)));
    skin.bent.set(k, vec.unit(n.map((v, i) => v - AT_GAP.roll * near * flat[i])));
  });
}

/** Paint that looks down onto the road close below it lies in the shade of the car itself. */
const underneath = ([, y], [, up]) => 1 - 0.6 * ease(0.42, 0.2, y) * ease(0.1, -0.35, up);

/** Cuts the net into panels, windows and lamps. Returns the left and the right side, each [[geometry, material name], ...]. */
export function panels(net) {
  const skin = net.copy();
  skin.cut((p) => arch(p));
  for (const cut of CUTS) across(skin, ...cut);
  skin.cut((p) => p[1] - LINES.cladding(p[2]));
  bends(skin);
  ribs(skin);
  for (const s of SEAMS) seam(skin, s);
  skin.p.forEach((p, k) => skin.shade.set(k, (skin.shade.get(k) ?? 1) * underneath(p, skin.n[k])));
  const bend = (name) => PRECISION[STYLES[name].material] ?? OTHERS;
  const depth = (name) => STYLES[name].depth ?? 0;
  const zones = thin(skin, skin.t.map((t) => zone(...skin.middle(t))), { ...LIMITS, bend, depth });
  return [skin.parts(zones, STYLES), skin.parts(zones, { ...STYLES, flap: STYLES.paint }, true)];
}
