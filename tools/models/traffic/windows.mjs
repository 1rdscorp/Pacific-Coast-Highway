// The windows of a vehicle, for the list that dress() takes. Where they end comes from the shape of the cabin; the numbers say how far they stay away from there.
import { closed, curve, evenly, outline, root, rounded } from '../shared/curves.mjs';
import { COLOR, rgb } from './finish.mjs';

const [RUBBER, PRINT] = [0.013, 0.035]; // width of the seal round a side window, and of the black border that is printed on the others, metres
const OPEN = { closed: false };

/**
 * The side windows, one long shape with posts across it.
 *   rear [[z, share, radius], ...]     its rear end from top to bottom; `share` is 1 at the upper edge and 0 at the foot
 *   posts [[z, half its width, slant], ...]     between the panes, black; slant is how far they lean back for each metre up
 *   post, head, sill     how far it stays away from the edge of the windshield, from the roof and from the belt
 *   strip     finish of the strip along the foot, or null
 *   high      z of a place where the roof is at its full height, if the middle of the cabin is not one
 */
export function sideWindows(s, { rear, posts = [], post = 0.045, head = 0.04, sill = 0.014, strip = 'chrome', from = 0.05, corner = 0.03, high = (s.d.house[0] + s.d.house[1]) / 2 }) {
  const { side } = s.views;
  const foot = (z) => s.belt(z) + sill;
  const back = rear.at(-1)[0];
  const front = curve(evenly(foot(s.d.house[1]) + 0.01, s.rail(high) - from, 9).map((y) => [y, s.pillar(y, 1)[1] - post])); // z of its front end at a height
  const over = curve(evenly(Math.min(...rear.map(([z]) => z)), front(s.rail(high) - 0.06), 20).map((z) => [z, s.rail(z) - head]));
  const past = (y) => y - over(front(y));
  if (past(foot(high)) > -0.004) throw new Error('The upper edge of the side windows runs beside their front end and never meets it: the glass would reach over the roof. Try a smaller `head`, a larger `post`, or give `high`');
  const top = root(past, foot(high), s.d.height); // where front end and upper edge meet
  const low = root((y) => y - foot(front(y)), foot(high) - 0.3, foot(high) + 0.3);
  const at = ([z, share, r = 0]) => [z, foot(z) + (over(z) - foot(z)) * share, r];
  const line = outline(rounded([
    [front(low), low, 0.012], ...evenly(low + 0.05, top - 0.04, 6).map((y) => [front(y), y]), [front(top), top, corner],
    ...evenly(front(top) - 0.1, rear[0][0] + 0.08, 12).map((z) => [z, over(z)]), ...rear.map(at), ...evenly(back + 0.12, front(low) - 0.12, 14).map((z) => [z, foot(z)]),
  ]));
  const bars = posts.map(([z, half, slant = 0]) => (u, y) => Math.abs(u - z + slant * (y - foot(z))) - half);
  const under = (q) => q[1] < foot(q[0]) + 0.006;
  return {
    zone(p, n) {
      const q = side(p, n);
      const far = q ? line(...q) : 1;
      if (far >= 0) return strip && far < 0.009 && under(q) ? 'strip' : null;
      if (bars.some((bar) => bar(...q) < 0)) return 'post';
      return far < -RUBBER ? 'pane' : 'seal';
    },
    styles: {
      pane: { material: 'glass', normals: s.cabin, tint: [1, 1, 1, 1] }, seal: { material: 'dull', normals: s.cabin, tint: rgb(COLOR.trim) }, post: { material: 'gloss', normals: s.cabin },
      ...(strip ? { strip: { material: strip, normals: s.cabin } } : {}),
    },
    cuts: [[side, line, strip ? [0.009, 0, -RUBBER] : [0, -RUBBER]], ...bars.map((bar) => [side, bar, [0], (q) => line(...q) < 0.02])],
    line,
  };
}

/** A big window at the front or the back, `points` [[x, height, radius], ...] from the middle outwards and back to the middle. `clear` is how much of the tint of its glass it has. */
function pane(s, view, points, clear, print = PRINT) {
  const look = s.views[view];
  const line = outline(closed(rounded(points, OPEN)));
  return {
    zone(p, n) {
      const q = look(p, n);
      const far = q ? line(...q) : 1;
      return far >= 0 ? null : far < -print ? 'pane' : 'print';
    },
    styles: { pane: { material: 'glass', normals: s.cabin, tint: [1, 1, 1, clear] }, print: { material: 'gloss', normals: s.cabin } },
    cuts: [[look, line, [0, -print]]],
    line,
  };
}

/** The windshield, from the hood (`foot` metres above it) up to `head` metres below the roof, and `side` metres short of the corner to the side windows. */
export function windshield(s, { foot = 0.012, head = 0.022, side = 0.012 } = {}) {
  const { bow } = s.d;
  const z = (x, y) => s.wind(y) - bow.front * (x / 0.65) ** 2;
  const hood = (x) => root((y) => s.lower(x, y, z(x, y)), s.belt(s.d.house[1]) - 0.25, s.belt(s.d.house[1]) + 0.35);
  const roof = (x) => root((y) => y + s.d.camber * x ** 2.4 - s.roof(z(x, y)), s.belt(0), s.d.height + 0.2) - head;
  const [low, high] = [hood(0.6) + foot + 0.02, roof(0.5) - 0.045];
  const wide = s.pillar(high, 1)[0] - side - 0.05;
  return pane(s, 'windshield', [
    ...evenly(0, s.pillar(low, 1)[0] - side - 0.03, 6).map((x) => [x, hood(x) + foot]), ...evenly(low, high, 8).map((y) => [s.pillar(y, 1)[0] - side, y]), ...evenly(wide, 0, 5).map((x) => [x, roof(x)]),
  ], 0.66);
}

/** The back window between two heights, `side` metres short of the corners below and above, which have the radius `round`. */
export function backWindow(s, { foot, head, side = [0.03, 0.035], round = 0.05, sag = 0.012, clear = 1 }) {
  const body = root((y) => s.lower(0, y, -s.back(y)), head, head - 0.6) + 0.015; // it must not reach down into the bodywork
  if (foot < body) throw new Error(`The back window begins at ${foot}, but the cabin only at ${body.toFixed(3)}`);
  const corner = (y, off) => s.pillar(y, -1)[0] - off;
  return pane(s, 'back', [
    [0, foot], [corner(foot, side[0]) * 0.6, foot], [corner(foot + 0.02, side[0]), foot + 0.02, round], [corner(head - sag, side[1]), head - sag, round], [corner(head, side[1]) * 0.55, head - sag * 0.1], [0, head],
  ], clear, 0.028);
}
