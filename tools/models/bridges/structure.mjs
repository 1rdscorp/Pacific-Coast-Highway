// Decks, arches, columns and piers.
import { loft } from '../lib.mjs';
import { DECK_HALF, steps } from './frame.mjs';
import { RAIL } from './railing.mjs';

/** An upright post from depth `top` to model height `foot`, `len` along the road by `wide` across, tapering out. */
function post(frame, u, d, top, foot, len, wide, footLen = len, footWide = wide) {
  const ring = (at, l, w, y) => [[-l / 2, w / 2], [l / 2, w / 2], [l / 2, -w / 2], [-l / 2, -w / 2]].map(([a, b]) => {
    const p = frame.plumb(at + a, d + b, top);
    return [p[0], y ?? p[1], p[2]];
  });
  return loft([ring(u, len, wide, null), ring(u, footLen, footWide, foot)].reverse());
}

/** The same, standing on the ground. */
function stand(frame, u, d, top, foot, len, wide, footLen = len, footWide = wide) {
  for (const a of [-footLen / 2, footLen / 2]) for (const b of [-footWide / 2, footWide / 2]) {
    const p = frame.plumb(u + a, d + b, 0);
    frame.feet.push([p[0], foot, p[2]]);
  }
  return post(frame, u, d, top, foot, len, wide, footLen, footWide);
}

/** A level beam across the road at `u`, from d0 to d1, its top `depth` below the road. */
function beam(frame, u, d0, d1, depth, len, tall) {
  const ring = (d) => [[-len / 2, 0], [len / 2, 0], [len / 2, tall], [-len / 2, tall]].map(([a, b]) => frame.plumb(u + a, d, depth + b));
  return loft([ring(d0), ring(d1)]);
}

/** Top of a slab from edge to edge. Each lane can tilt its own way, so it bends in the middle, and it keeps well below the road the game draws. */
const slabTop = (half) => [[-half, -0.03], [-3.5, -0.08], [0, -0.08], [3.5, -0.08], [half, -0.03]];

/** Slab with overhanging edges and a solid girder zone beneath, as deep as the soffit at each point. */
export function deck(frame, spec) {
  const half = spec.arch.half;
  const soffit = (u) => {
    // approach girders are deeper on some bridges and ease into the thinner deck over the arch
    const t = Math.min(1, Math.max(0, (Math.abs(u) - half - 0.5) / 2.5));
    return spec.soffit + (spec.approachSoffit - spec.soffit) * t;
  };
  const section = (u) => {
    const s = soffit(u);
    const outline = [...slabTop(DECK_HALF), [DECK_HALF, -0.3], [3.2, -0.44], [3.05, -s], [-3.05, -s], [-3.2, -0.44], [-DECK_HALF, -0.3]];
    return outline.map(([d, h]) => frame.at(u, d, h));
  };
  const [a, b] = spec.ends;
  return [loft(steps(a, b, 2.5).map(section)), ...abutments(frame, spec, spec.approachSoffit)];
}

/** Two parallel ribs whose top follows the measured curve and which thicken towards the ground. */
export function archRibs(frame, { arch }) {
  const depth = (u) => arch.top[0] + arch.top[1] * u * u + arch.top[2] * u ** 4;
  const out = [];
  for (const side of [-1, 1]) {
    const d = (side * arch.spacing) / 2;
    const rings = steps(-arch.half - 1.2, arch.half + 1.2, 2.2).map((u) => {
      const slope = (depth(u + 0.1) - depth(u - 0.1)) / 0.2;
      const len = Math.hypot(1, slope);
      const thick = arch.thickness[0] + arch.thickness[1] * Math.min(1, Math.abs(u) / arch.half) ** 4;
      const [nu, nd] = [(-slope / len) * thick, (1 / len) * thick]; // from the top of the rib towards its underside
      const w = arch.width / 2;
      return [frame.plumb(u, d - w, depth(u)), frame.plumb(u, d + w, depth(u)), frame.plumb(u + nu, d + w, depth(u) + nd), frame.plumb(u + nu, d - w, depth(u) + nd)];
    });
    out.push(loft(rings));
  }
  // concrete blocks the ribs push against
  for (const end of [-1, 1]) {
    const u = end * (arch.half + 1);
    const top = depth(arch.half) - 0.6;
    const y = frame.plumb(u, 0, top)[1];
    out.push(stand(frame, u, 0, top, Math.min(frame.footAt(u), y - 5), 4.2, arch.spacing + arch.width + 0.8, 5.4, arch.spacing + arch.width + 2));
  }
  return out;
}

/** Columns standing on the ribs, tied across the road by beams. */
export function spandrels(frame, spec) {
  const { arch, soffit, columns, column } = spec;
  const depth = (u) => arch.top[0] + arch.top[1] * u * u + arch.top[2] * u ** 4;
  const out = [];
  for (const a of columns) {
    for (const u of [-a, a]) {
      const foot = depth(u) + 0.35;
      if (foot - soffit < 0.25) continue; // the rib has merged into the deck here
      for (const side of [-1, 1]) {
        const d = (side * arch.spacing) / 2;
        const tall = foot - soffit;
        const spread = 1 + Math.min(0.4, tall * 0.012);
        out.push(post(frame, u, d, soffit - 0.1, frame.plumb(u, d, foot)[1], column[0], column[1], column[0] * spread, column[1] * spread));
        if (tall > 2.5) out.push(post(frame, u, d, soffit - 0.1, frame.plumb(u, d, soffit + 0.55)[1], column[0] + 0.7, column[1] + 0.1, column[0], column[1]));
      }
      out.push(beam(frame, u, -arch.spacing / 2, arch.spacing / 2, soffit, 0.55, 0.7));
      for (let h = soffit + 8.5; h < foot - 3; h += 9) out.push(beam(frame, u, -arch.spacing / 2, arch.spacing / 2, h, 0.45, 0.6));
    }
  }
  return out;
}

/** Two columns from the deck down to the ground, with struts between. */
export function bent(frame, spec, u) {
  if (!spec.arch) { // the river bridge stands on plain walls
    return [stand(frame, u, 0, spec.girderDepth + 0.15, frame.footAt(u), 0.7, spec.half * 1.55, 0.8, spec.half * 1.65)];
  }
  const d = spec.arch.spacing / 2;
  const top = spec.approachSoffit;
  const tall = frame.plumb(u, 0, top)[1] - frame.groundAt(u);
  if (tall < 0.4) return [];
  const w = Math.min(1.25, 0.75 + tall * 0.013);
  const out = [beam(frame, u, -d - 0.5, d + 0.5, top - 0.1, 0.75, 0.75)];
  for (const side of [-1, 1]) out.push(stand(frame, u, side * d, top, frame.footAt(u), 0.75, 0.75, w, w));
  for (let h = top + 8; h < top + tall - 3; h += 10) out.push(beam(frame, u, -d, d, h, 0.55, 0.7));
  return out;
}

export function columnPier(frame, spec, { u, size }) {
  const d = spec.arch.spacing / 2;
  const foot = Math.min(frame.footAt(u), frame.plumb(u, 0, spec.arch.top[0] + spec.arch.top[1] * spec.arch.half ** 2)[1] - 2.5);
  const out = [];
  for (const side of [-1, 1]) out.push(stand(frame, u, side * d, spec.soffit - 0.05, foot, size, size, size * 1.15, size * 1.15));
  const middle = (frame.plumb(u, 0, 0)[1] - Math.max(foot, frame.groundAt(u))) * 0.5;
  out.push(beam(frame, u, -d, d, middle, size * 0.8, 0.8), beam(frame, u, -d, d, spec.soffit, size, 0.8));
  return out;
}

/** Rocky Creek: broad wall piers with a ledge, ending at the deck. */
export function wallPier(frame, spec, { u, length, half, ledge, ledgeHalf }) {
  const foot = frame.footAt(u);
  const mid = frame.plumb(u, 0, ledge)[1];
  const out = [];
  for (const side of [-1, 1]) {
    out.push(post(frame, u, side * (half - 0.7), 0.35, mid, length, 1.9, length, 1.9));
    out.push(stand(frame, u, side * (ledgeHalf - 1.2), ledge, foot, length + 0.5, 2.4, length + 1.2, 3));
  }
  out.push(post(frame, u, 0, spec.soffit, mid, length * 0.55, half * 1.5, length * 0.55, half * 1.5));
  out.push(stand(frame, u, 0, ledge, foot, length * 0.8, ledgeHalf * 1.6, length, ledgeHalf * 1.8));
  return out;
}

/**
 * Bixby's two great hollow pylons. At the top each side opens into a small alcove off the road, with a floor
 * level with the kerb and a solid parapet on three sides, a little higher than the railing beside it.
 */
export function pylon(frame, _spec, p) {
  const { u, length, baseLength, half, baseHalf, depth, parapet, inland = 0 } = p;
  const deckY = frame.plumb(u, 0, 0)[1];
  const foot = Math.min(frame.footAt(u), deckY - depth - 5);
  const grow = (deckY - foot) / depth; // carry the taper on to the buried foot
  const outer = half + (baseHalf - half) * grow;
  const footLen = length + (baseLength - length) * grow;
  const inner = 4.1; // where the deck slab ends
  const wall = 0.3;
  const out = [];
  for (const side of [-1, 1]) {
    // a block between two level rings; each ring is [near d, far d, from u, to u, height]
    const block = (top, bottom) => {
      const r = [top, bottom].map(([d0, d1, a, b, y]) => [[a, d1], [b, d1], [b, d0], [a, d0]].map(([v, d]) => {
        const q = frame.plumb(u + v, side * d, 0);
        return [q[0], y, q[2]];
      }));
      if (side < 0) r.forEach((k) => k.reverse());
      out.push(loft(r.reverse()));
    };
    const face = half - side * inland; // the road curves off centre between the south pylons
    const foreFace = outer - side * inland;
    for (const a of [-footLen / 2, footLen / 2]) {
      const p = frame.plumb(u + a, side * foreFace, 0);
      frame.feet.push([p[0], foot, p[2]]);
    }
    const floor = frame.at(u, side * RAIL.line, RAIL.kerbHigh)[1];
    const top = frame.at(u, side * RAIL.line, RAIL.top)[1] + parapet;
    const at = (y) => (floor - y) / (floor - foot);
    const mix = (a, b, y) => a + (b - a) * at(y);
    // two pilasters with a deep vertical groove between them, up to the alcove floor
    for (const end of [-1, 1]) {
      const w0 = length * 0.36;
      const w1 = footLen * 0.36;
      const o0 = (end * (length - w0)) / 2;
      const o1 = (end * (footLen - w1)) / 2;
      block([inner, face, o0 - w0 / 2, o0 + w0 / 2, floor], [inner - 1.4, foreFace, o1 - w1 / 2, o1 + w1 / 2, foot]);
    }
    block([inner, face - 0.45, -length * 0.25, length * 0.25, floor], [inner - 1.4, foreFace - 0.45, -footLen * 0.25, footLen * 0.25, foot]);
    const ledge = deckY - 32;
    const l = mix(length, footLen, ledge) / 2 + 0.35;
    block([inner - 1.2, mix(face, foreFace, ledge) + 0.45, -l, l, ledge], [inner - 1.6, foreFace + 0.45, -footLen / 2 - 0.35, footLen / 2 + 0.35, foot]);
    // the alcove: a parapet on three sides, each wall with a slightly wider cap
    const e = length / 2;
    const near = RAIL.line - 0.15;
    for (const [d0, d1, a, b] of [[face - wall, face, -e, e], [near, face - wall + 0.02, -e, -e + wall], [near, face - wall + 0.02, e - wall, e]]) {
      block([d0, d1, a, b, top - 0.12], [d0, d1, a, b, floor - 0.3]);
      block([d0 - 0.04, d1 + 0.04, a - 0.04, b + 0.04, top], [d0 - 0.04, d1 + 0.04, a - 0.04, b + 0.04, top - 0.14]);
    }
  }
  // wall between the legs, stopping short of the deck to leave a tall window
  const d = inner - 0.7;
  out.push(stand(frame, u, 0, 5, foot, length * 0.42, d * 2, footLen * 0.42, d * 2));
  out.push(beam(frame, u, -inner, inner, 1.1, length * 0.8, 1.3));
  return out;
}

/** The 1953 river bridge: a slab on several beams. */
export function girders(frame, spec) {
  const [a, b] = spec.ends;
  const us = steps(a, b, 2.5);
  const w = spec.half;
  const slab = us.map((u) => [...slabTop(w), [w, -0.26], [-w, -0.26]].map(([d, h]) => frame.at(u, d, h)));
  const out = [loft(slab)];
  for (let k = 0; k < spec.girders; k++) {
    const d = -w + 0.9 + ((2 * w - 1.8) * k) / (spec.girders - 1);
    out.push(loft(us.map((u) => [[d - 0.22, -0.2], [d + 0.22, -0.2], [d + 0.2, -spec.girderDepth - 0.2], [d - 0.2, -spec.girderDepth - 0.2]].map(([x, h]) => frame.at(u, x, h)))));
  }
  return [...out, ...abutments(frame, spec, spec.girderDepth + 0.2, w)];
}

/** Solid ends with wing walls that hold back the road embankment. */
function abutments(frame, spec, soffit, half = DECK_HALF) {
  const out = [];
  for (const [u, dir] of [[spec.ends[0], -1], [spec.ends[1], 1]]) {
    const top = 0.35;
    const foot = Math.min(frame.footAt(u), frame.footAt(u - dir * 3), frame.plumb(u, 0, soffit)[1] - 3);
    const block = (y, long) => [[-long, half], [long, half], [long, -half], [-long, -half]].map(([a, d]) => {
      const p = frame.at(u + dir * 0.4 + a, d, -top); // the top follows the banking of the road
      return [p[0], y ?? p[1], p[2]];
    });
    out.push(loft([block(foot, 1), block(null, 0.75)]));
    for (const side of [-1, 1]) {
      const rings = steps(0, 5.5, 1.4).map((k) => {
        const v = u + dir * k;
        const drop = 3.4 - k * 0.35;
        return [frame.at(v, side * (half - 0.35), -0.05), frame.at(v, side * half, -0.05), frame.at(v, side * half, -drop), frame.at(v, side * (half - 0.35), -drop)];
      });
      // keep faces pointing outwards whichever way the wall runs
      if (side * dir < 0) rings.forEach((r) => r.reverse());
      out.push(loft(rings));
    }
  }
  return out;
}
