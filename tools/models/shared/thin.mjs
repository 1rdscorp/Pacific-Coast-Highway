// Takes away the points of a skin that nobody would miss. Cutting leaves many tiny triangles behind; here points are merged into
// a neighbour as long as every point that was ever removed still lies on the skin that is left, with the same normal and
// brightness, within the tolerances. Lines between zones and the outer edge stay where they are.
import { edge, vec } from './skin.mjs';

const { cross, dot, length, minus } = vec;

/** Where the skin turns sharply, normals may be off by this share of the turn within a triangle, on top of the limit. */
const IN_BENDS = 0.12;
/** The brightness may be off by this much. */
const SHADE = 0.06;
/** The points that matter least go first: the tolerances start as small shares of the limits. */
const ROUNDS = [0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1, 1, 1];

/** Position within a triangle as shares of its corners, and the distance from its plane. */
function within(p, a, b, c) {
  const [u, v, w] = [minus(b, a), minus(c, a), minus(p, a)];
  const n = cross(u, v);
  const area = dot(n, n);
  if (area < 1e-18) return null;
  const sb = dot(cross(w, v), n) / area;
  const sc = dot(cross(u, w), n) / area;
  return { shares: [1 - sb - sc, sb, sc], off: Math.abs(dot(w, n)) / Math.sqrt(area) };
}

/** Distance from a point to the straight line between two others. */
function beside(p, a, b) {
  const [u, w] = [minus(b, a), minus(p, a)];
  const t = Math.min(1, Math.max(0, dot(w, u) / dot(u, u)));
  return length([w[0] - u[0] * t, w[1] - u[1] * t, w[2] - u[2] * t]);
}

/** Triangles { t, zone, lost } that know their neighbours. `lost` are the points that used to lie inside one of them. */
class Patchwork {
  constructor(count) {
    this.at = Array.from({ length: count }, () => new Set()); // triangles round each point
    this.beside = new Map(); // triangles on both sides of an edge
  }

  add(f) {
    f.t.forEach((a, k) => {
      const id = edge(a, f.t[(k + 1) % 3]);
      this.at[a].add(f);
      if (!this.beside.has(id)) this.beside.set(id, new Set());
      this.beside.get(id).add(f);
    });
  }

  remove(f) {
    f.t.forEach((a, k) => {
      this.at[a].delete(f);
      this.beside.get(edge(a, f.t[(k + 1) % 3])).delete(f);
    });
  }

  /** True when an edge lies between two zones, or at the end of the skin. */
  divides(a, b) {
    const [one, two] = this.beside.get(edge(a, b));
    return !two || one.zone !== two.zone;
  }

  around(a) {
    const near = new Set([...this.at[a]].flatMap((f) => f.t));
    near.delete(a);
    return [...near];
  }
}

/**
 * `zones[i]` names the zone of triangle i. The limits: { off, line } in metres, how far the surface and the lines may move, and
 * bend(zone) in radians, how far the normals may turn there: little on shiny paint, a lot on black plastic. depth(zone) tells how
 * far the zone will be sunk below the skin; thin triangles could turn over on the way down.
 * Returns the zones of the triangles that are left.
 */
export function thin(skin, zones, limits) {
  const { p } = skin;
  const n = p.map((_, k) => skin.bent.get(k) ?? skin.n[k]);
  const shade = p.map((_, k) => skin.shade.get(k) ?? 1);
  const work = new Patchwork(p.length);
  const all = new Set(skin.t.map((t, i) => ({ t, zone: zones[i], lost: [] })));
  for (const f of all) work.add(f);
  const lineLost = new Map(); // points removed from a line between zones, by the edge that replaced them
  let share = 1; // of the limits, in this round

  /** Where a point ends up when its zone is sunk. */
  const sunk = (k, depth) => (depth ? p[k].map((v, i) => v - skin.n[k][i] * depth) : p[k]);

  /** The triangle with a -> b, or null if that would turn it over or make it a sliver. */
  const bentOver = (f, a, b) => {
    const t = f.t.map((k) => (k === a ? b : k));
    const [q0, q1, q2] = t.map((k) => sunk(k, limits.depth(f.zone)));
    const [u, v, w] = [minus(q1, q0), minus(q2, q0), minus(q2, q1)];
    const face = cross(u, v);
    const size = length(face);
    const longest = Math.max(length(u), length(v), length(w));
    if (size < longest * Math.min(0.0006, longest * 0.03) || t.some((k) => dot(face, n[k]) < 0.35 * size)) return null;
    return { t, zone: f.zone, lost: [] };
  };

  /** The triangle among `list` that lies over a removed point, if it stands in for that point well enough. */
  const covered = (q, list) => {
    let best = null;
    for (const f of list) {
      if (q.zone && f.zone !== q.zone) continue;
      const w = within(q.p, ...f.t.map((k) => p[k]));
      if (!w) continue;
      const out = -Math.min(...w.shares, 0);
      if (!best || out < best.out - 1e-6 || (out < best.out + 1e-6 && w.off < best.off)) best = { ...w, f, out };
    }
    if (!best || best.off > limits.off * share) return null;
    const { t, zone } = best.f;
    const bright = best.shares.reduce((s, v, i) => s + v * shade[t[i]], 0);
    if (Math.abs(bright - q.shade) > SHADE) return null;
    const normal = [0, 1, 2].map((k) => best.shares.reduce((s, v, i) => s + Math.max(0, v) * n[t[i]][k], 0));
    const [na, nb, nc] = t.map((k) => n[k]);
    const turn = Math.sqrt(Math.max(0, 2 - 2 * Math.min(dot(na, nb), dot(nb, nc), dot(nc, na))));
    const allowed = limits.bend(zone) * share + IN_BENDS * turn;
    return 1 - dot(normal, q.n) / length(normal) > allowed ** 2 / 2 ? null : best.f;
  };

  /** Moves point a into its neighbour b if nobody notices. On a line between zones, `other` is its neighbour on the other side. */
  const merge = (a, b, other) => {
    const ring = [...work.at[a]];
    const stay = ring.filter((f) => !f.t.includes(b));
    const common = work.around(a).filter((k) => k !== b && work.beside.get(edge(k, b))?.size);
    if (common.length !== ring.length - stay.length) return false; // would fold the skin onto itself
    const gone = other === undefined ? null : [...(lineLost.get(edge(a, b)) ?? []), ...(lineLost.get(edge(a, other)) ?? []), p[a]];
    if (gone?.some((q) => beside(q, p[b], p[other]) > limits.line * share)) return false;
    const fresh = stay.map((f) => bentOver(f, a, b));
    if (fresh.includes(null)) return false;
    const lost = [...ring.flatMap((f) => f.lost), { p: p[a], n: n[a], shade: shade[a], zone: gone ? null : ring[0].zone }];
    for (const q of lost) {
      const f = covered(q, fresh);
      if (!f) return false;
      f.lost.push(q);
    }
    if (gone) lineLost.set(edge(b, other), gone);
    for (const f of ring) { work.remove(f); all.delete(f); }
    for (const f of fresh) { work.add(f); all.add(f); }
    return true;
  };

  for (share of ROUNDS) {
    for (let a = 0; a < p.length; a++) {
      if (!work.at[a].size) continue;
      const near = work.around(a);
      const line = near.filter((b) => work.divides(a, b));
      if (line.length !== 0 && line.length !== 2) continue; // lines meet here
      const nearest = (line.length ? line : near).map((b) => [length(minus(p[a], p[b])), b]).sort((s, t) => s[0] - t[0]);
      nearest.some(([, b]) => merge(a, b, line.find((c) => c !== b)));
    }
  }
  skin.t = [...all].map((f) => f.t);
  return [...all].map((f) => f.zone);
}
