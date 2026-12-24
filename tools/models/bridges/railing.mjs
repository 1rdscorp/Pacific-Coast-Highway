// The concrete railings: kerb, base, posts, top rail, and hundreds of small windows between them.
import { extrude, loft } from '../lib.mjs';
import { KERB, steps } from './frame.mjs';

// Caltrans' published dimensions of the 1930s railing, shared by all four arch bridges
export const RAIL = { kerb: KERB, line: 4.07, sill: 0.305, head: 0.79, top: 1.067, pitch: 0.406, gap: 0.254, deep: 0.127, topDeep: 0.305, baseDeep: 0.254, kerbHigh: 0.229 };
// The 1953 river bridge has a wide kerb and pointed openings (estimated from a photo)
const POINTED = { kerb: 4.27, line: 4.72, sill: 0.33, head: 0.83, top: 1.04, pitch: 0.38, gap: 0.24, deep: 0.13, topDeep: 0.28, baseDeep: 0.28, kerbHigh: 0.25 };

/** One window: a slab the width of the pitch with a round-headed or pointed hole through it. */
function windowPanel(r, pointed) {
  const w = r.gap / 2;
  const h = r.head - r.sill;
  const head = [];
  if (pointed) head.push([w, h - w], [0, h - 0.01], [-w, h - w]);
  else for (let k = 0; k <= 6; k++) head.push([w * Math.cos((k * Math.PI) / 6), h - w - 0.015 + w * Math.sin((k * Math.PI) / 6)]);
  const p = r.pitch / 2;
  return extrude([[-p, 0], [p, 0], [p, h], [-p, h]], r.deep, { holes: [[[-w, 0.004], [w, 0.004], ...head]] }).rotateY(Math.PI / 2);
}

/** Solid block that finishes a railing, its top sweeping down away from the bridge. `out` is -1 or 1 along the road. */
function endBlock(frame, r, u, side, out) {
  const length = 2.7;
  const deep = 0.19;
  const ring = Array.from({ length: 9 }, (_, k) => {
    const t = k / 8;
    const high = r.top + 0.16 - 0.52 * Math.max(0, (t - 0.12) / 0.88) ** 1.6;
    const v = u + out * t * length;
    const [i, o] = side > 0 ? [r.line - deep, r.line + deep] : [-r.line - deep, -r.line + deep];
    return [frame.at(v, i, high), frame.at(v, o, high), frame.at(v, o, -0.4), frame.at(v, i, -0.4)];
  });
  return loft(out > 0 ? ring : ring.reverse());
}

export function railing(m, frame, spec, concrete) {
  const r = spec.rail === 'pointed' ? POINTED : RAIL;
  const posts = spec.posts ?? steps(...spec.ends, 6.1); // the river bridge has only thin joints, drawn as slim posts
  const slim = !spec.posts;
  const [a, b] = [posts[0], posts.at(-1)];
  const solid = [];
  const windows = [];
  const distant = [];
  const strip = (from, to, side, d0, d1, h0, h1, list = solid) => {
    const [i, o] = side > 0 ? [d0, d1] : [-d1, -d0];
    list.push(loft(steps(from, to, 2).map((u) => [frame.at(u, i, h1), frame.at(u, o, h1), frame.at(u, o, h0), frame.at(u, i, h0)])));
  };
  // the railing breaks at each pylon, where the alcove's own walls take over
  const gaps = (spec.piers ?? []).filter((p) => p.kind === 'pylon').map((p) => [p.u - p.length / 2, p.u + p.length / 2]);
  const runs = [a, ...gaps.flat(), b];
  const half = slim ? 0.07 : 0.3;
  for (const side of [-1, 1]) {
    strip(a, b, side, r.kerb, r.line + r.baseDeep / 2, -0.06, r.kerbHigh);
    for (let q = 0; q < runs.length; q += 2) {
      const [from, to] = [runs[q], runs[q + 1]];
      strip(from, to, side, r.line - r.baseDeep / 2, r.line + r.baseDeep / 2, r.kerbHigh - 0.02, r.sill);
      strip(from, to, side, r.line - r.topDeep / 2, r.line + r.topDeep / 2, r.head, r.top);
      strip(from, to, side, r.line - r.deep / 2, r.line + r.deep / 2, r.sill, r.head, distant);
      const own = posts.filter((u) => u >= from && u <= to);
      for (const u of own) {
        const at = Math.min(Math.max(u, a + half), b - half);
        const deep = slim ? r.topDeep / 2 : 0.18;
        const high = slim ? r.top : r.top + 0.07;
        const [i, o] = side > 0 ? [r.line - deep, r.line + deep] : [-r.line - deep, -r.line + deep];
        solid.push(loft([at - half, at + half].map((v) => [frame.at(v, i, high), frame.at(v, o, high), frame.at(v, o, 0), frame.at(v, i, 0)])));
      }
      // windows fill the space between one post (or pylon) and the next
      const stops = [...(from > a ? [from - half] : []), ...own, ...(to < b ? [to + half] : [])];
      for (let k = 0; k < stops.length - 1; k++) windowRow(frame, r, side, stops[k] + half, stops[k + 1] - half, windows);
    }
    if (!slim) solid.push(endBlock(frame, r, a, side, -1), endBlock(frame, r, b, side, 1));
  }
  m.mesh('railing', [[solid, concrete]]);
  m.instances('railing_windows', [[windowPanel(r, spec.rail === 'pointed'), concrete]], windows);
  // a plain band the game shows instead of the windows once they are too small to see
  m.mesh('railing_distant', [[distant, m.material('concrete', 0xaaa292)]]);
}

function windowRow(frame, r, side, from, to, windows) {
  if (to - from < 0.25) return;
  const n = Math.max(1, Math.round((to - from) / r.pitch));
  const step = (to - from) / n;
  for (let q = 0; q < n; q++) {
    const u = from + step * (q + 0.5);
    const f = frame.at(u + step / 2, side * r.line, r.sill);
    const g = frame.at(u - step / 2, side * r.line, r.sill);
    const len = Math.hypot(f[0] - g[0], f[2] - g[2]);
    windows.push({ position: frame.at(u, side * r.line, r.sill), yaw: Math.atan2(f[0] - g[0], f[2] - g[2]), scale: [1, 1, (len * 1.01) / r.pitch] });
  }
}
