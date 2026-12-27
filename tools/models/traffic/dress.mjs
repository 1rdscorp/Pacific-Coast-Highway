// Dresses the skin of a vehicle: arches, windows, joints between panels, lamps, grilles, plastic, each from a few lines drawn in one of the views of shell.mjs.
//
//   dress(s, s.net(), [arches(s, ...), sideWindows(s, ...), patch(s, 'nose', ...), joint(s, 'top', ...)])       gives [[geometry, finish], ...] of the left half
//
// What comes first in the list lies on top. Everything in it has the same form, so a kind of vehicle can add things of its own:
//   { zone(point, normal) => name of a zone or null, styles { zone: what it is made of, see Skin.parts() }, cuts: see panelled(), seams: [{ view, line }] }
import { closed, curve, ease, evenly, outline, rounded } from '../shared/curves.mjs';
import { panelled } from '../shared/shells.mjs';
import { COLOR, isColored, rgb } from './finish.mjs';

const OPEN = { closed: false };
/** Joints: wide enough to be a pixel from some yards away. `shade` is the brightness of the paint in them. */
const GAP = { gap: 0.0045, lip: 0.011, shade: 0.42, roll: 0.16 };
/** How far the thinned-out skin may be off, metres, and its normals, radians. */
export const LIMITS = { off: 0.006, line: 0.005, bend: { paint: 0.085, stripe: 0.12, gap: 0.6, glass: 0.15, dull: 1, chrome: 0.5, gloss: 0.8, others: 0.5 } };
const TINT = { open: [1, 1, 1], gap: [0.6, 0.6, 0.62] };
/** The paint in a hollow that gets little light from the sky, such as the one for the license plate: `tint` for patch(). */
export const HOLLOW = [0.5, 0.5, 0.52];

export function dress(s, skin, list, { limits = LIMITS } = {}) {
  const named = (k, name) => `${k} ${name}`;
  const styles = Object.fromEntries(list.flatMap((f, k) => Object.entries(f.styles ?? {}).map(([name, style]) => [named(k, name), style])));
  const seams = list.flatMap((f) => f.seams ?? []);
  const zone = (p, n) => {
    for (const [k, f] of list.entries()) {
      const name = f.zone?.(p, n);
      if (name) return named(k, name);
    }
    for (const { view, line } of seams) {
      const q = view(p, n);
      if (q && Math.abs(line(...q)) < GAP.gap / 2) return 'gap';
    }
    return 'paint';
  };
  /** Under the sills the sky does not reach. */
  const shade = ([, y], [, up]) => 1 - 0.6 * ease(s.hem(0) + 0.2, s.hem(0), y) * ease(0.1, -0.35, up);
  const [left] = panelled(skin, {
    cuts: list.flatMap((f) => f.cuts ?? []), seams, gap: GAP, zone, shade, limits,
    styles: { ...styles, paint: { material: 'paint', tint: TINT.open }, gap: { material: 'paint', tint: TINT.gap } },
  });
  return left;
}

/** Black plastic. */
const PLASTIC = rgb(COLOR.trim);
const own = (material) => (material === 'dull' ? PLASTIC : TINT.open);
/** What a zone is made of. A wall that leads down to it is black and glossy if nothing else is said. */
const style = ({ material, depth = 0, wall = 'gloss', tint = own(material) }) => (
  { material, depth, wall, ...(isColored(material) ? { tint } : {}), ...(isColored(wall) ? { wallTint: own(wall) } : {}) });

/**
 * A panel, lamp, grille or hollow, `points` [[w, y, radius], ...] in one of the views. With `middle` the points run from the middle, x = 0, outwards and back to the middle,
 * and the other half is the mirror image.
 *   material, depth, wall, tint     what its ground is made of, how deep it lies, what the walls down to it are made of
 *   edge { wide, material }         a frame round it, level with the paint
 *   inner [{ in, material, depth, wall }, ...]     what lies in it: `in` is a line like `points`, or slats(), between() or above(). The first one counts.
 *   step                            length of the pieces in which its lines are cut, metres, if the usual 15 mm are finer than a large vehicle needs
 */
export function patch(s, view, points, { middle = false, material = 'gloss', depth = 0, wall, tint, edge, inner = [], step } = {}) {
  const look = s.views[view];
  const line = outline(middle ? closed(rounded(points, OPEN)) : rounded(points));
  const parts = inner.map(({ in: area, ...rest }) => ({ ...rest, at: typeof area === 'function' ? area : outline(rounded(area)) }));
  const within = (q) => line(...q) < 0.001;
  return {
    zone(p, n) {
      const q = look(p, n);
      const far = q ? line(...q) : 1;
      if (far >= 0) return null;
      if (edge && far > -edge.wide) return 'edge';
      const k = parts.findIndex(({ at }) => at(...q) < 0);
      return k < 0 ? 'ground' : `inner ${k}`;
    },
    styles: {
      ground: style({ material, depth, wall, tint }),
      ...(edge ? { edge: style(edge) } : {}),
      ...Object.fromEntries(parts.map((part, k) => [`inner ${k}`, style(part)])),
    },
    cuts: [[look, line, edge ? [0, -edge.wide] : [0], undefined, step], ...parts.flatMap(({ at }) => (at.edges ?? [at]).map((f) => [look, f, [0], within, step]))],
  };
}
// For `inner`: functions that are below 0 in the area, with its edges one by one, because a triangle can only be cut along one line at a time.
const area = (inside, ...edges) => Object.assign(inside, { edges });
/** Bars lying across, at these heights and so thick. */
export const slats = (heights, thick) => (
  area((_, y) => Math.min(...heights.map((h) => Math.abs(y - h))) - thick / 2, ...heights.flatMap((h) => [1, -1].map((way) => (_, y) => y - h - (way * thick) / 2))));
/** Upright bars, or whatever lies between the places [from, to] beside one another. */
export const between = (...bars) => area((w) => Math.min(...bars.map(([from, to]) => Math.max(from - w, w - to))), ...bars.flat().map((v) => (w) => w - v));
/** Everything above a height, or above a line that is a function of w. */
export const above = (line) => (w, y) => (typeof line === 'function' ? line(w) : line) - y;

/** A joint between two panels, along points of a view. */
export const joint = (s, view, points) => ({ seams: [{ view: s.views[view], line: outline(rounded(points, OPEN), false) }] });

/**
 * The joints of the doors. `posts` are the upright ones from the front to the back, each a line [[height, z], ...], and `low` is the height at which the doors end.
 * They run up to the foot of the windows.
 */
export function doors(s, { posts, low, round = 0.045 }) {
  const lines = posts.map(curve);
  const up = (line, from) => {
    let y = low;
    while (y < s.belt(line(y))) y += 0.005;
    return evenly(from, y, 9).map((h) => [line(h), h]);
  };
  const [ahead, ...others] = lines;
  const cut = (points) => ({ view: s.views.side, line: outline(points, false) });
  /** Along the lower edge from one post to the next one behind it, and up that. */
  const along = (from, line, start) => [...rounded([...start, [line(low) + 0.02, low, round], [line(low + 0.07), low + 0.07]], OPEN), ...up(line, low + 0.09)];
  return {
    seams: others.map((line, k) => (k === 0
      ? cut([...up(ahead, low + 0.07).reverse(), ...along(ahead, line, [[ahead(low + 0.05), low + 0.05], [ahead(low) - 0.02, low, round], [(ahead(low) + line(low)) / 2, low]])])
      : cut(along(lines[k], line, [[lines[k](low), low], [(lines[k](low) + line(low)) / 2, low]])))),
  };
}

/** The openings for the wheels, with plastic round them `clad` metres wide, and along the lower edge of the bodywork up to the line `skirt` [[z, height], ...]. */
export function arches(s, { clad = 0, skirt, material = 'dull' } = {}) {
  const low = skirt && curve(skirt);
  const far = ([x, y, z]) => (x > 0.55 ? s.fromArch(z, y) : 1);
  return {
    zone(p) {
      const off = far(p);
      if (off < 0) return 'open';
      return off < clad || (low && p[1] < low(p[2])) ? 'clad' : null;
    },
    styles: { open: { depth: 0.03, wall: 'dull', wallTint: PLASTIC }, clad: style({ material }) },
    cuts: [
      (skin) => skin.cut((p) => (p[0] > 0.55 ? s.fromArch(p[2], p[1]) : null)),
      ...(clad ? [(skin) => skin.cut((p) => (p[0] > 0.6 ? s.fromArch(p[2], p[1]) - clad : null))] : []),
      ...(low ? [(skin) => skin.cut((p) => p[1] - low(p[2]))] : []),
    ],
  };
}

/** Leaves out the skin where f(x, y, z) is below 0: the open top of a convertible, the back of a van that becomes a motorhome. */
export const cutAway = (f) => ({ zone: (p) => (f(...p) < 0 ? 'none' : null), styles: { none: {} }, cuts: [(skin) => skin.cut((p) => f(...p))] });
